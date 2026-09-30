/*
 * Terra keyword: build a 256-byte MiGS DCF GEN4 file from JSON testdata.
 * No SOURCE_FILE_PATH and no embedded/copied transaction record.
 * Uses 1-based byte positions from Mastercard Gateway DCF v4.4.3.
 *
 * INPUT (testdata JSON)
 * ---------------------
 * Root:  OUTPUT_PATH (folder or full .txt path), ACQUIRER_ICA, optional
 *        BUSINESS_DATE (YYYY-MM-DD, defaults to current LOCAL date),
 *        SETTLEMENT_DATE, FILE_LABEL, FILE_CYCLE, LINE_ENDING, SEED,
 *        TRANSACTIONS[] (or a single transaction at root level).
 *        Root-level TRANSACTION fields (POS_ENTRY_MODE, MCC, CURRENCY_CODE,
 *        MID, TID, CARD_SCHEME, MERCHANT_*) act as defaults for every txn.
 *
 * Per transaction, mandatory: TRANSACTION_TYPE, CARD_SCHEME, CARD_NUMBER,
 *        AMOUNT, CURRENCY_CODE, MID, TID, MCC, POS_ENTRY_MODE.
 * Auto-generated when omitted (seeded, so a reversal always inherits the
 *        exact values of its original): STAN, RRN, AUTH_CODE,
 *        TRANSACTION_DATE, TRANSACTION_TIME, TRANSMISSION_UTC.
 * Aliases: TXN_TYPE, CARD_NO, AUTH, ENTRY_MODE, NAME.
 *
 * TRANSACTION_TYPE: PURCHASE (SALE), REFUND, REVERSAL, PURCHASE_AND_REVERSAL.
 *   Compact reversal: { "TRANSACTION_TYPE": "REVERSAL" } placed right after
 *   its original (or with "REVERSAL_OF": <zero-based txn index>) inherits
 *   every field from the original; nothing else is regenerated.
 *
 * OUTPUT
 * ------
 *   global.retvalue   = full path of the generated file (undefined on failure)
 *   global.retmessage = result message
 *   Return string starts with "Success." or "Failed."
 *   If OUTPUT_PATH does not end with .txt, the file name is
 *   MIGS_DCF_<D><M><YYYY>_<HHMMSS>.txt inside that folder.
 *
 * The source samples use MTI 0100 for purchase/refund and 0420 for reversal.
 * Structural generation does not prove a processor accepts the file as input.
 */
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  // Reset so a value left over from a previous run can never be mistaken
  // for this run's output path.
  global.retvalue = undefined;
  global.retmessage = undefined;

  let fs, path;
  try {
    fs = require('fs');
    path = require('path');
  } catch (e) {
    return 'Failed. Core Node "fs"/"path" modules are not available: ' + e.message;
  }

  const fail = (details) => {
    const list = Array.isArray(details) ? details : [details];
    const message = 'Failed. ' + list.join(' | ');
    global.retvalue = undefined;
    global.retmessage = message;
    return message;
  };

  // ---------------------------------------------------------------------
  // testdata parsing (tolerates Windows paths with single backslashes)
  // ---------------------------------------------------------------------
  let data;
  if (testdata && typeof testdata === 'object') {
    data = testdata;
  } else {
    let jsonText = String(testdata);
    try {
      data = JSON.parse(jsonText);
    } catch (firstError) {
      jsonText = jsonText.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
      try {
        data = JSON.parse(jsonText);
      } catch (secondError) {
        return fail('testdata is not valid JSON: ' + secondError.message);
      }
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return fail('testdata must be a JSON object');
  }

  let createdPath = null;
  try {
    // -------------------------------------------------------------------
    // 1. GENERIC HELPERS
    // -------------------------------------------------------------------
    const own = (o, key) => Object.prototype.hasOwnProperty.call(o, key) && o[key] != null && String(o[key]).trim() !== '';
    const val = (o, key, fallback = '') => own(o, key) ? String(o[key]).trim() : fallback;
    const req = (o, key, fallback = '') => { const v = val(o, key, fallback); if (!v) throw new Error(`${key} is required`); return v; };
    const firstSupplied = (source, keys) => {
      for (const key of keys) {
        if (source[key] !== undefined && source[key] !== null && String(source[key]).trim() !== '') return source[key];
      }
      return undefined;
    };
    const chars = (value, name, max, required = false) => {
      const s = String(value || '');
      if (required && !s) throw new Error(`${name} is required`);
      if (!/^[\x20-\x7e]*$/.test(s) || s.length > max) throw new Error(`${name} must be printable ASCII, at most ${max} bytes`);
      return s;
    };
    const digits = (value, name, min, max = min) => {
      const s = String(value ?? '');
      if (!/^\d+$/.test(s) || s.length < min || s.length > max) throw new Error(`${name} must be ${min}${min === max ? '' : `-${max}`} digits`);
      return s;
    };
    const date = (value, name) => {
      const s = String(value ?? '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${name} must be YYYY-MM-DD`);
      const [year, month, day] = s.split('-').map(Number);
      const d = new Date(Date.UTC(year, month - 1, day));
      if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) throw new Error(`${name} is not a valid date`);
      return s;
    };
    const time = (value, name) => {
      const s = digits(value, name, 6);
      if (+s.slice(0,2)>23 || +s.slice(2,4)>59 || +s.slice(4,6)>59) throw new Error(`${name} must be HHMMSS`);
      return s;
    };
    const utcTimestamp = (value, name) => {
      const s = String(value ?? '');
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s)) throw new Error(`${name} must be YYYY-MM-DDTHH:MM:SSZ (UTC)`);
      date(s.slice(0,10), name);
      time(s.slice(11,13)+s.slice(14,16)+s.slice(17,19), name);
      return s;
    };
    const minor = (value, name) => {
      const s = String(value ?? '').trim().replace(/,/g, '');
      if (!/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(s)) throw new Error(`${name} must be decimal, e.g. 12.34`);
      const [i, f = ''] = s.split('.');
      const n = (BigInt(i) * 100n + BigInt(f.padEnd(2, '0') || '0')).toString();
      if (n.length > 12) throw new Error(`${name} exceeds the 12-digit amount field`);
      return n.padStart(12, '0');
    };
    const mmdd = s => s.slice(5,7) + s.slice(8,10);
    const yymmdd = s => s.slice(2,4) + mmdd(s);
    const yyyymmdd = s => s.replaceAll('-', '');
    const record = type => type + ' '.repeat(252);
    const put = (r, p, width, value) => {
      if (r.length !== 256 || value.length !== width || p < 1 || p - 1 + width > 256) throw new Error(`Internal field width error at ${p}`);
      return r.slice(0, p - 1) + value + r.slice(p - 1 + width);
    };
    const left = (r,p,w,v,name) => put(r,p,w,chars(v,name,w).padEnd(w,' '));
    const right = (r,p,w,v,name) => put(r,p,w,digits(v,name,1,w).padStart(w,'0'));

    // -------------------------------------------------------------------
    // 2. DATE / TIME / RUN-STAMP HELPERS (all LOCAL except TRANSMISSION_UTC)
    // -------------------------------------------------------------------
    const pad2 = n => String(n).padStart(2, '0');
    const localDate = () => {
      const d = new Date();
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    };
    const localTime = () => {
      const d = new Date();
      return pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
    };
    const utcNow = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    // File-name stamp: same construction as the Visa keywords (D M YYYY _ HHMMSS).
    const runNow = new Date();
    const currentDate = `${runNow.getDate()}${runNow.getMonth() + 1}${runNow.getFullYear()}_${localTime()}`;
    console.log(currentDate);

    // -------------------------------------------------------------------
    // 3. SEEDED VALUE GENERATORS (same hashDigits approach as the Visa keyword)
    //    The seed includes the run stamp, so every run produces fresh
    //    STAN/RRN/AUTH values, while a reversal still inherits its original's.
    //    Supply SEED in testdata to make the values repeatable.
    // -------------------------------------------------------------------
    const seedInput = firstSupplied(data, ['SEED']);
    const runSeed = seedInput !== undefined ? String(seedInput) : currentDate;
    const hashDigits = (seed, length) => {
      let state = 2166136261;
      let output = '';
      for (const character of seed) {
        state ^= character.charCodeAt(0);
        state = Math.imul(state, 16777619) >>> 0;
      }
      while (output.length < length) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        output += String(state).padStart(10, '0');
      }
      return output.slice(0, length);
    };
    const nonZero = s => /^0+$/.test(s) ? s.slice(0, -1) + '1' : s;

    // -------------------------------------------------------------------
    // 4. ROOT INPUT
    // -------------------------------------------------------------------
    const businessDate = date(val(data, 'BUSINESS_DATE', localDate()), 'BUSINESS_DATE');
    const settlementDate = date(val(data, 'SETTLEMENT_DATE', businessDate), 'SETTLEMENT_DATE');
    const acquirer = digits(req(data, 'ACQUIRER_ICA'), 'ACQUIRER_ICA', 6);
    const label = chars(val(data, 'FILE_LABEL', 'MIGS Draft Capture'), 'FILE_LABEL', 32, true);
    const fileCycle = digits(val(data, 'FILE_CYCLE', '00'), 'FILE_CYCLE', 2);
    const outputPathRaw = req(data, 'OUTPUT_PATH');
    const eolName = val(data, 'LINE_ENDING', 'CRLF').toUpperCase();
    const eol = { CRLF: '\r\n', LF: '\n', NONE: '' }[eolName];
    if (eol === undefined) throw new Error('LINE_ENDING must be CRLF, LF or NONE');

    // -------------------------------------------------------------------
    // 5. TRANSACTION NORMALIZATION, AUTO VALUES, COMPACT REVERSALS
    // -------------------------------------------------------------------
    const ALIASES = {
      TRANSACTION_TYPE: ['TRANSACTION_TYPE', 'TXN_TYPE'],
      CARD_NUMBER: ['CARD_NUMBER', 'CARD_NO'],
      AUTH_CODE: ['AUTH_CODE', 'AUTH'],
      POS_ENTRY_MODE: ['POS_ENTRY_MODE', 'ENTRY_MODE'],
      MERCHANT_NAME: ['MERCHANT_NAME', 'NAME']
    };
    const ROOT_DEFAULT_KEYS = [
      'CARD_SCHEME', 'CURRENCY_CODE', 'MID', 'TID', 'MCC', 'POS_ENTRY_MODE',
      'MERCHANT_NAME', 'MERCHANT_CITY', 'MERCHANT_COUNTRY_CODE'
    ];

    const normalizeTxn = t => {
      const out = Object.assign({}, t);
      Object.keys(ALIASES).forEach(target => {
        const v = firstSupplied(t, ALIASES[target]);
        if (v !== undefined) out[target] = v;
      });
      ROOT_DEFAULT_KEYS.forEach(k => {
        if (!own(out, k) && own(data, k)) out[k] = data[k];
      });
      return out;
    };

    const canonicalType = v => {
      const s = String(v || '').toUpperCase();
      return s === 'SALE' ? 'PURCHASE' : s;
    };

    const fillAuto = (n, index) => {
      const out = Object.assign({}, n);
      const type = canonicalType(out.TRANSACTION_TYPE);
      const seed = [runSeed, index, type, String(out.CARD_NUMBER || ''), String(out.AMOUNT || '')].join('|');
      if (!own(out, 'TRANSACTION_DATE')) out.TRANSACTION_DATE = businessDate;
      if (!own(out, 'TRANSACTION_TIME')) out.TRANSACTION_TIME = localTime();
      if (!own(out, 'TRANSMISSION_UTC')) out.TRANSMISSION_UTC = utcNow();
      if (type === 'REVERSAL') {
        if (!own(out, 'STAN') && own(out, 'ORIGINAL_STAN')) out.STAN = out.ORIGINAL_STAN;
        if (!own(out, 'RRN') && own(out, 'ORIGINAL_RRN')) out.RRN = out.ORIGINAL_RRN;
      }
      if (!own(out, 'STAN')) out.STAN = nonZero(hashDigits(seed + '|STAN', 6));
      if (!own(out, 'RRN')) out.RRN = nonZero(hashDigits(seed + '|RRN', 12));
      if (!own(out, 'AUTH_CODE')) out.AUTH_CODE = nonZero(hashDigits(seed + '|AUTH', 6));
      return out;
    };

    // A reversal copies every field of its original. Only the type, the
    // MTI and the ORIGINAL_* references are set; STAN and RRN stay identical
    // to the original, which the MiGS reversal samples require.
    const inheritReversal = (source, n) => {
      const out = Object.assign({}, source, n);
      out.TRANSACTION_TYPE = 'REVERSAL';
      out.STAN = source.STAN;
      out.RRN = source.RRN;
      out.ORIGINAL_STAN = source.STAN;
      out.ORIGINAL_RRN = source.RRN;
      out.ORIGINAL_TRANSMISSION_UTC = source.TRANSMISSION_UTC;
      out.ORIGINAL_AMOUNT = source.AMOUNT;
      out.ORIGINAL_CARD_NUMBER = source.CARD_NUMBER;
      if (!own(n, 'TRANSMISSION_UTC')) out.TRANSMISSION_UTC = source.TRANSMISSION_UTC;
      if (!own(n, 'MTI')) delete out.MTI;
      delete out.REVERSAL_OF;
      return out;
    };

    const hasCore = n => own(n, 'CARD_NUMBER') && own(n, 'AMOUNT') && own(n, 'CURRENCY_CODE');

    const rawTxns = Array.isArray(data.TRANSACTIONS) ? data.TRANSACTIONS.slice() : [data];
    const txns = [];
    const indexMap = [];   // input index -> position in txns

    rawTxns.forEach((raw, index) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`TRANSACTIONS[${index}] must be an object`);
      const n = normalizeTxn(raw);
      const type = canonicalType(n.TRANSACTION_TYPE);

      if (type === 'PURCHASE_AND_REVERSAL') {
        const purchase = fillAuto(Object.assign({}, n, { TRANSACTION_TYPE: 'PURCHASE' }), index);
        indexMap[index] = txns.length;
        txns.push(purchase);
        txns.push(inheritReversal(purchase, {}));
        return;
      }

      const hasExplicitSource = own(n, 'REVERSAL_OF');
      if (type === 'REVERSAL' && (hasExplicitSource || !hasCore(n))) {
        const srcInput = hasExplicitSource ? Number(n.REVERSAL_OF) : index - 1;
        if (!Number.isInteger(srcInput) || srcInput < 0 || srcInput >= index || indexMap[srcInput] === undefined) {
          throw new Error(`TRANSACTIONS[${index}] REVERSAL must follow (or set REVERSAL_OF to) an earlier zero-based transaction index`);
        }
        const source = txns[indexMap[srcInput]];
        const sourceType = canonicalType(source.TRANSACTION_TYPE);
        if (!['PURCHASE', 'REFUND'].includes(sourceType)) {
          throw new Error(`TRANSACTIONS[${index}] REVERSAL must reference a PURCHASE or REFUND, but TRANSACTIONS[${srcInput}] is ${sourceType || 'unknown'}`);
        }
        indexMap[index] = txns.length;
        txns.push(inheritReversal(source, n));
        return;
      }

      indexMap[index] = txns.length;
      txns.push(fillAuto(n, index));
    });

    if (!txns.length || txns.length > 99999999) throw new Error('TRANSACTIONS must contain 1 to 99999999 transactions');

    // -------------------------------------------------------------------
    // 6. HEADER
    // -------------------------------------------------------------------
    let header = record('6200');
    header = left(header,5,32,label,'FILE_LABEL');
    header = right(header,37,6,acquirer,'ACQUIRER_ICA');
    header = put(header,43,6,yymmdd(settlementDate));
    header = put(header,49,3,'256');
    header = put(header,52,2,fileCycle);
    if (own(data,'REGION_CODE')) header = put(header,54,2,digits(data.REGION_CODE,'REGION_CODE',2));

    // -------------------------------------------------------------------
    // 7. TRANSACTION RECORDS
    // -------------------------------------------------------------------
    const lines = [header];
    const seen = new Set();
    for (let idx = 0; idx < txns.length; idx++) {
      const t = txns[idx];
      const mode = canonicalType(req(t,'TRANSACTION_TYPE'));
      if (!['PURCHASE','REFUND','REVERSAL'].includes(mode)) throw new Error(`Transaction ${idx+1} TRANSACTION_TYPE must be PURCHASE, SALE, REFUND, REVERSAL or PURCHASE_AND_REVERSAL`);
      const scheme = req(t,'CARD_SCHEME').toUpperCase();
      if (!['VISA','MASTERCARD'].includes(scheme)) throw new Error('CARD_SCHEME must be VISA or MASTERCARD');
      const pan = digits(req(t,'CARD_NUMBER'),'CARD_NUMBER',12,19);
      const currency = digits(req(t,'CURRENCY_CODE'),'CURRENCY_CODE',3);
      const txnDate = date(val(t,'TRANSACTION_DATE',businessDate),'TRANSACTION_DATE');
      const txnTime = time(val(t,'TRANSACTION_TIME',localTime()),'TRANSACTION_TIME');
      const transmissionUTC = utcTimestamp(val(t,'TRANSMISSION_UTC',utcNow()),'TRANSMISSION_UTC');
      const amt = minor(req(t,'AMOUNT'),'AMOUNT');
      const stan = digits(req(t,'STAN'),'STAN',1,6).padStart(6,'0');
      const rrn = chars(req(t,'RRN'),'RRN',12,true);
      const mid = chars(req(t,'MID'),'MID',15,true);
      const tid = chars(req(t,'TID'),'TID',8,true);
      const key = [pan,stan,rrn,mode].join('|');
      if (seen.has(key)) throw new Error(`Duplicate PAN/STAN/RRN/mode at transaction ${idx+1}`);
      seen.add(key);
      const mti = val(t,'MTI',mode === 'REVERSAL' ? '0420':'0100');
      if (mode === 'REVERSAL' ? mti !== '0420' : !['0100','0120'].includes(mti)) throw new Error(`${mode} MTI is invalid for this generator`);
      const origStan = mode === 'REVERSAL' ? digits(req(t,'ORIGINAL_STAN'),'ORIGINAL_STAN',1,6).padStart(6,'0') : '000000';
      const origRrn = mode === 'REVERSAL' ? chars(req(t,'ORIGINAL_RRN'),'ORIGINAL_RRN',12,true) : '';
      const origUtc = mode === 'REVERSAL' ? utcTimestamp(req(t,'ORIGINAL_TRANSMISSION_UTC'),'ORIGINAL_TRANSMISSION_UTC') : '';
      if (mode === 'REVERSAL' && (stan !== origStan || rrn !== origRrn)) throw new Error('In the supplied MiGS reversal examples, STAN and RRN match the original; supply those values in STAN and RRN');
      if (mode === 'REVERSAL' && own(t,'ORIGINAL_AMOUNT') && minor(t.ORIGINAL_AMOUNT,'ORIGINAL_AMOUNT') !== amt) throw new Error('Partial reversal requires a confirmed mapping; AMOUNT differs from ORIGINAL_AMOUNT');
      if (mode === 'REVERSAL' && own(t,'ORIGINAL_CARD_NUMBER') && String(t.ORIGINAL_CARD_NUMBER).trim() !== pan) throw new Error('Reversal PAN does not match original PAN');
      const approved = digits(val(t,'RESPONSE_CODE','00'),'RESPONSE_CODE',2);
      const auth = chars(req(t,'AUTH_CODE'),'AUTH_CODE',6,true);

      let main = record('6220');
      main = put(main,5,4,mti);
      main = left(main,9,20,pan,'CARD_NUMBER');
      main = put(main,29,6,(mode === 'REFUND' ? '20' : '00') + digits(val(t,'FROM_ACCOUNT','00'),'FROM_ACCOUNT',2) + digits(val(t,'TO_ACCOUNT','00'),'TO_ACCOUNT',2));
      main = put(main,35,12,amt);
      main = put(main,47,12,own(t,'SETTLEMENT_AMOUNT')?minor(t.SETTLEMENT_AMOUNT,'SETTLEMENT_AMOUNT'):'000000000000');
      main = put(main,59,12,own(t,'BILLING_AMOUNT')?minor(t.BILLING_AMOUNT,'BILLING_AMOUNT'):amt);
      main = put(main,71,10,mmdd(transmissionUTC.slice(0,10))+transmissionUTC.slice(11,13)+transmissionUTC.slice(14,16)+transmissionUTC.slice(17,19));
      main = put(main,81,6,stan);
      main = put(main,87,4,mmdd(txnDate));
      main = put(main,91,6,txnTime);
      if (own(t,'EXPIRY_YYMM')) main = put(main,97,4,digits(t.EXPIRY_YYMM,'EXPIRY_YYMM',4));
      main = put(main,101,4,mmdd(settlementDate));
      main = put(main,105,4,digits(req(t,'MCC'),'MCC',4));
      main = put(main,109,3,digits(req(t,'POS_ENTRY_MODE'),'POS_ENTRY_MODE',3));
      main = put(main,112,2,digits(val(t,'POS_CONDITION_CODE','59'),'POS_CONDITION_CODE',2));
      main = left(main,114,12,rrn,'RRN');
      main = left(main,126,6,auth,'AUTH_CODE');
      main = left(main,132,2,approved,'RESPONSE_CODE');
      main = left(main,134,8,tid,'TID');
      main = left(main,142,15,mid,'MID');
      main = put(main,157,3,digits(val(t,'ECI','000'),'ECI',3));
      main = put(main,163,3,currency);
      main = put(main,166,3,digits(val(t,'SETTLEMENT_CURRENCY_CODE',currency),'SETTLEMENT_CURRENCY_CODE',3));
      main = put(main,169,3,digits(val(t,'BILLING_CURRENCY_CODE',currency),'BILLING_CURRENCY_CODE',3));
      main = put(main,176,1,digits(val(t,'CARDHOLDER_PRESENCE','5'),'CARDHOLDER_PRESENCE',1));
      main = put(main,177,1,digits(val(t,'POS_TRANSACTION_STATUS','0'),'POS_TRANSACTION_STATUS',1));
      main = put(main,178,1,digits(val(t,'CAT_LEVEL','6'),'CAT_LEVEL',1));
      if (own(t,'NETWORK_REFERENCE')) main = left(main,179,9,t.NETWORK_REFERENCE,'NETWORK_REFERENCE');
      main = put(main,188,6,origStan);
      if (origUtc) main = put(main,194,4,mmdd(origUtc.slice(0,10)));
      if (own(t,'ORDER_REFERENCE')) main = left(main,198,34,t.ORDER_REFERENCE,'ORDER_REFERENCE');
      if (own(t,'POS_DATA_CODE')) main = left(main,247,10,t.POS_DATA_CODE,'POS_DATA_CODE');
      lines.push(main);

      let detail = record('6221');
      detail = left(detail,5,22,val(t,'MERCHANT_NAME',''),'MERCHANT_NAME');
      detail = left(detail,72,13,val(t,'MERCHANT_CITY',''),'MERCHANT_CITY');
      detail = put(detail,88,3,digits(val(t,'MERCHANT_COUNTRY_CODE','000'),'MERCHANT_COUNTRY_CODE',3));
      if (own(t,'MERCHANT_ZIP')) detail = left(detail,91,10,t.MERCHANT_ZIP,'MERCHANT_ZIP');
      if (own(t,'FINANCIAL_NETWORK_CODE')) detail = left(detail,101,3,t.FINANCIAL_NETWORK_CODE,'FINANCIAL_NETWORK_CODE');
      if (own(t,'TCC')) detail = left(detail,104,1,t.TCC,'TCC');
      lines.push(detail);

      if (scheme === 'VISA') {
        let visa = record('6223');
        visa = put(visa,12,15,digits(val(t,'VISA_TRANSACTION_ID','000000000000000'),'VISA_TRANSACTION_ID',15));
        visa = left(visa,27,4,val(t,'VISA_VALIDATION_CODE','0000'),'VISA_VALIDATION_CODE');
        if (own(t,'ORIGINAL_VISA_TRANSACTION_ID')) visa = left(visa,92,19,t.ORIGINAL_VISA_TRANSACTION_ID,'ORIGINAL_VISA_TRANSACTION_ID');
        lines.push(visa);
      } else {
        let mc = record('6222');
        if (own(t,'BANKNET_NETWORK_CODE')) mc = left(mc,5,3,t.BANKNET_NETWORK_CODE,'BANKNET_NETWORK_CODE');
        if (own(t,'BANKNET_REFERENCE')) mc = left(mc,8,6,t.BANKNET_REFERENCE,'BANKNET_REFERENCE');
        if (own(t,'BANKNET_DATE_MMDD')) mc = put(mc,14,4,digits(t.BANKNET_DATE_MMDD,'BANKNET_DATE_MMDD',4));
        if (own(t,'ORIGINAL_MC_TRACE_ID')) mc = left(mc,74,15,t.ORIGINAL_MC_TRACE_ID,'ORIGINAL_MC_TRACE_ID');
        lines.push(mc);
      }

      const includeMigs = ['MIGS_MSO_ID','MIGS_MERCHANT_ID','MIGS_TRANSACTION_NUMBER','MIGS_ORDER_ID','MIGS_CARD_TOKEN','MIGS_MERCHANT_TRANSACTION_REFERENCE','MIGS_PURCHASE_ID'].some(k=>own(t,k)||own(data,k));
      if (includeMigs) {
        let migs = record('6228');
        const field = k => val(t,k,val(data,k));
        migs = left(migs,5,40,req(t,'MIGS_MSO_ID',val(data,'MIGS_MSO_ID')),'MIGS_MSO_ID');
        migs = left(migs,45,16,field('MIGS_MERCHANT_ID')||mid,'MIGS_MERCHANT_ID');
        migs = left(migs,61,40,req(t,'MIGS_TRANSACTION_NUMBER',val(data,'MIGS_TRANSACTION_NUMBER')),'MIGS_TRANSACTION_NUMBER');
        migs = put(migs,101,21,digits(req(t,'MIGS_ORDER_ID',val(data,'MIGS_ORDER_ID')),'MIGS_ORDER_ID',1,21).padEnd(21,' '));
        if (field('MIGS_CARD_TOKEN')) migs = left(migs,122,34,field('MIGS_CARD_TOKEN'),'MIGS_CARD_TOKEN');
        if (field('MIGS_MERCHANT_TRANSACTION_REFERENCE')) migs = left(migs,156,40,field('MIGS_MERCHANT_TRANSACTION_REFERENCE'),'MIGS_MERCHANT_TRANSACTION_REFERENCE');
        if (field('MIGS_PURCHASE_ID')) migs = left(migs,196,39,field('MIGS_PURCHASE_ID'),'MIGS_PURCHASE_ID');
        lines.push(migs);
      }
      if (own(t,'GATEWAY_ORDER_ID')) {
        let gateway = record('6290');
        gateway = left(gateway,5,40,t.GATEWAY_ORDER_ID,'GATEWAY_ORDER_ID');
        if (own(t,'GATEWAY_ORDER_INFO')) gateway = left(gateway,45,40,t.GATEWAY_ORDER_INFO,'GATEWAY_ORDER_INFO');
        gateway = put(gateway,85,12,own(t,'AUTH_INITIAL_AMOUNT')?minor(t.AUTH_INITIAL_AMOUNT,'AUTH_INITIAL_AMOUNT'):'000000000000');
        gateway = put(gateway,97,12,own(t,'AUTH_TOTAL_AMOUNT')?minor(t.AUTH_TOTAL_AMOUNT,'AUTH_TOTAL_AMOUNT'):'000000000000');
        gateway = put(gateway,109,4,mmdd(txnDate));
        gateway = put(gateway,113,6,txnTime);
        gateway = put(gateway,119,8,yyyymmdd(txnDate));
        lines.push(gateway);
      }

      // Cross-check a reversal against its preceding original in this file.
      if (mode === 'REVERSAL') {
        const original = txns.slice(0,idx).find(x => canonicalType(x.TRANSACTION_TYPE) === 'PURCHASE' &&
          String(x.CARD_NUMBER) === pan && String(x.STAN).padStart(6,'0') === origStan && String(x.RRN) === origRrn);
        if (original && (minor(original.AMOUNT,'Original purchase AMOUNT') !== amt ||
            utcTimestamp(original.TRANSMISSION_UTC,'Original purchase TRANSMISSION_UTC') !== origUtc))
          throw new Error('Reversal amount/UTC transmission reference differs from the preceding original purchase');
      }
    }

    // -------------------------------------------------------------------
    // 8. TRAILER + STRUCTURAL VALIDATION
    // -------------------------------------------------------------------
    let trailer = record('6240');
    trailer = left(trailer,5,32,label,'FILE_LABEL');
    trailer = right(trailer,37,6,acquirer,'ACQUIRER_ICA');
    trailer = put(trailer,43,6,yymmdd(settlementDate));
    trailer = put(trailer,49,8,String(txns.length).padStart(8,'0'));
    lines.push(trailer);
    if (lines.some(x=>x.length!==256) || lines.filter(x=>x.startsWith('6220')).length!==txns.length) throw new Error('Internal record validation failed');

    // -------------------------------------------------------------------
    // 9. OUTPUT PATH CONSTRUCTOR (same rule as the Visa keywords: a path
    //    that does not end in .txt is treated as a folder and gets a
    //    timestamped file name; path.join supplies any missing separator)
    // -------------------------------------------------------------------
    const outputPathTrimmed = outputPathRaw.trim();
    const target = /\.txt$/i.test(outputPathTrimmed)
      ? outputPathTrimmed
      : path.join(outputPathTrimmed, `MIGS_DCF_${currentDate}.txt`);
    const folder = path.dirname(target);
    try {
      if (folder && !fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    } catch (e) {
      return fail(`Unable to create output directory "${folder}": ${e.message}`);
    }

    // -------------------------------------------------------------------
    // 10. WRITE + VERIFY
    // -------------------------------------------------------------------
    const contents = Buffer.from(lines.join(eol) + (eol || ''), 'ascii');
    createdPath = target;
    try {
      fs.writeFileSync(target, contents);
    } catch (e) {
      return fail(`Unable to write file to "${target}": ${e.message}`);
    }
    if (!fs.existsSync(target)) throw new Error(`File was not found at "${target}" after write`);
    if (!fs.statSync(target).size) throw new Error(`File at "${target}" is empty after write`);
    if (!fs.readFileSync(target).equals(contents)) throw new Error('Read-back verification failed: written file content does not match generated content');

    const message = `Success. Generated ${txns.length} MIGS DCF transaction(s), ${lines.length} records, at ${target}`;
    console.log('success:', true);
    console.log('mode:', 'MIGS_DCF');
    console.log('filePath:', target);
    console.log('businessDate:', businessDate);
    console.log('transactionCount:', txns.length);
    console.log('transactionTypes:', txns.map(x => canonicalType(x.TRANSACTION_TYPE)).join(','));
    console.log('totalRecordCount:', lines.length);

    global.retvalue = target;       // full output path for the next step
    global.retmessage = message;
    return message;

  } catch (e) {
    if (createdPath) { try { fs.unlinkSync(createdPath); } catch (_) {} }
    return fail(e && e.message ? e.message : String(e));
  }
})
