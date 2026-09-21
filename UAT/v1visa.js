/* ============================================================
 * VISA IN (BASE II) FIXED-WIDTH TRANSACTION FILE GENERATOR
 * Standalone anonymous keyword executor
 *
 * MODE 1 - ORIGINAL TRANSACTION FILE GENERATION (existing logic, unchanged,
 *          plus the new Single Transaction Rule: 1 input transaction ->
 *          2 detail records, the second an exact duplicate).
 * MODE 2 - REVERSAL FILE GENERATION (new): reads an already-posted VISA
 *          file, copies every record byte-for-byte, and rewrites ONLY
 *          positions 1-2 (transaction type) of every TCR0/TCR1 pair.
 *          Header (TCR90) and both trailers (TCR91/TCR92) are copied
 *          unchanged. Nothing is regenerated - no generateArn(),
 *          normalizeAccNumber(), resolveMcc(), toMinorUnits(), no new
 *          dates, no new auth codes, no new amounts.
 *
 * Mode is selected from the shape of `testdata`:
 *   data.SOURCE_FILE_PATH present  -> REVERSAL MODE (takes priority)
 *   data.TRANSACTIONS non-empty    -> ORIGINAL MODE
 * ============================================================
 */


(async function (page, reqElement, xpathval, testdata, timeoutsec) {

  // ---------------------------------------------------------------------
  // 0. Built-in Node modules. No third-party packages, no requires of
  //    external files - only core "fs"/"path" are needed to physically
  //    write the .txt file, which is the mandatory objective.
  // ---------------------------------------------------------------------
  // Reset before every run so a leftover value from a previous invocation
  // (in a long-lived engine context) can never be mistaken for this run's
  // result if something below fails before it gets set again.
  global.retvalue = undefined;

  let fs, path;
  try {
    fs = require('fs');
    path = require('path');
  } catch (e) {
    return 'Failed. Core Node "fs"/"path" modules are not available in this execution context: ' + e.message;
  }

  // JSON parsing is handled in its own try/catch, separate from the module
  // load above, so a malformed/absent testdata payload is reported for what
  // it actually is instead of being misreported as missing "fs"/"path".
  let data;
  try {
    // data = (testdata && typeof testdata === 'object') ? testdata : JSON.parse(testdata);
        if (testdata && typeof testdata === 'object') {
          data = testdata;
        } else {
          let jsonText = String(testdata);
        
          try {
            data = JSON.parse(jsonText);
              } catch (firstError) {
                // Handle Windows paths containing single backslashes.
                // Convert single "\" to JSON-safe "\\" only when parsing fails.
                jsonText = jsonText.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
        
            try {
              data = JSON.parse(jsonText);
                } catch (secondError) {
                  return 'Failed. testdata is not valid JSON: ' + secondError.message;
                }
          }
        }
  } catch (e) {
    return 'Failed. testdata is not valid JSON: ' + e.message;
  }
  if (!data || typeof data !== 'object') {
    return 'Failed. testdata must parse to a JSON object.';
  }

  const errors = [];
  // Engine expects a plain string return (it calls returnStatus.includes(...)),
  // so failures are returned as "Failed. <joined details>" instead of an object.
  const fail = (details) => {
    const list = Array.isArray(details) ? details : [details];
    return 'Failed. ' + list.join(' | ');
  };

  const RECORD_LENGTH = 168;

  // =======================================================================
  // MODE 2 - REVERSAL FILE GENERATION
  //
  // Strictly: READ existing file -> IDENTIFY TCR0/TCR1 pairs -> COPY every
  // byte -> REPLACE ONLY positions 1-2 with the supplied reversal type ->
  // PRESERVE header/trailers exactly -> VALIDATE byte-by-byte -> WRITE.
  // The source file is opened read-only and never modified.
  // =======================================================================
  function buildReversalFile(data) {
    // --- 2.1 / TRANSACTION_TYPE validation ---
    const inputErrs = [];
    if (!data.SOURCE_FILE_PATH || typeof data.SOURCE_FILE_PATH !== 'string' || !data.SOURCE_FILE_PATH.trim()) {
      inputErrs.push('SOURCE_FILE_PATH is missing or empty');
    }
    if (!data.OUTPUT_PATH || typeof data.OUTPUT_PATH !== 'string' || !data.OUTPUT_PATH.trim()) {
      inputErrs.push('OUTPUT_PATH is missing or empty');
    }
    if (!/^\d{2}$/.test(String(data.TRANSACTION_TYPE !== undefined ? data.TRANSACTION_TYPE : ''))) {
      inputErrs.push(`TRANSACTION_TYPE "${data.TRANSACTION_TYPE}" must be exactly two numeric characters (e.g. "25", "26", "27")`);
    }
    if (inputErrs.length) return fail(inputErrs);

    const sourcePath = String(data.SOURCE_FILE_PATH).trim();

    const date = new Date();

    let day = date.getDate();
    let month = date.getMonth() + 1;
    let year = date.getFullYear();

    // Extract 4-digit timestamp (HHMM format) instead of a sequence number
    let hours = String(date.getHours()).padStart(2, '0');
    let minutes = String(date.getMinutes()).padStart(2, '0');
    let seconds = String(date.getSeconds()).padStart(2, '0');
    let timeStamp = `${hours}${minutes}${seconds}`;

    // Formats as DMMYYYY_HHMM (e.g., 2182026_1628 for Aug 21, 2026, 4:28 PM)
    let currentDate = `${day}${month}${year}_${timeStamp}`;
    console.log(currentDate); // e.g., "2182026_162804"

    // ---------------------------------------------------------------------
    let outputPath = String(data.OUTPUT_PATH).trim();
    if (!/\.txt$/i.test(outputPath)) outputPath += `TXN_REVERSAL_${currentDate}.txt`;

    const reversalType = String(data.TRANSACTION_TYPE);

    // --- 2.1 read source file (never write to it) ---
    if (!fs.existsSync(sourcePath)) {
      return fail(`SOURCE_FILE_PATH does not exist: ${sourcePath}`);
    }
    let rawContent;
    try {
      rawContent = fs.readFileSync(sourcePath, 'utf8');
    } catch (e) {
      return fail(`Unable to read SOURCE_FILE_PATH "${sourcePath}": ${e.message}`);
    }
    if (!rawContent || rawContent.length === 0) {
      return fail(`SOURCE_FILE_PATH is empty: ${sourcePath}`);
    }

    // --- split into records (168 chars each, excluding line-ending chars) ---
    const lines = rawContent.split(/\r\n|\n/).filter((l) => l.length > 0);

    if (lines.length < 5) {
      // minimum valid file: header + 1 TCR0 + 1 TCR1 + TCR91 + TCR92
      return fail(`Source file does not contain a valid header, at least one TCR0/TCR1 pair, and two trailers (found ${lines.length} non-blank record(s)).`);
    }

    // --- 2.1 every record must be exactly 168 characters ---
    const lengthErrs = [];
    lines.forEach((l, i) => {
      if (l.length !== RECORD_LENGTH) {
        lengthErrs.push(`Source record ${i + 1} has length ${l.length}, expected ${RECORD_LENGTH}`);
      }
    });
    if (lengthErrs.length) return fail(lengthErrs);

    // --- 2.2 identify header / trailers / detail block structurally ---
    const header = lines[0];
    const trailer92 = lines[lines.length - 1];
    const trailer91 = lines[lines.length - 2];
    const detailLines = lines.slice(1, lines.length - 2);

    if (header.slice(0, 2) !== '90') {
      return fail(`First record is not a valid TCR90 header (expected prefix "90", got "${header.slice(0, 2)}")`);
    }
    if (trailer91.slice(0, 2) !== '91') {
      return fail(`Second-to-last record is not a valid TCR91 trailer (expected prefix "91", got "${trailer91.slice(0, 2)}")`);
    }
    if (trailer92.slice(0, 2) !== '92') {
      return fail(`Last record is not a valid TCR92 trailer (expected prefix "92", got "${trailer92.slice(0, 2)}")`);
    }
    if (detailLines.length === 0) {
      return fail('Detail record block between header and trailers is empty.');
    }

    // --- 2.3 group up TCR0/TCR1 dynamically ---
    // A "group" is one TCR0 followed by one-or-more TCR1 lines. Normally
    // that's exactly 2 lines (TCR0, TCR1), but Mode 1's Single Transaction
    // Rule appends an extra exact-duplicate TCR1 as padding when the source
    // file was generated from a single input transaction, producing a
    // 3-line group (TCR0, TCR1, TCR1-dup). A strict "must be an even total"
    // check rejects that valid 3-line shape outright, so groups are now
    // discovered by scanning the position-4 discriminator instead of
    // assuming a fixed pair size.
    const groups = [];
    let idx = 0;
    while (idx < detailLines.length) {
      const tcr0 = detailLines[idx];
      const tcr0Seq = tcr0.charAt(3); // position 4
      if (tcr0Seq !== '0') {
        return fail(`Record ${idx + 2} was expected to be a TCR0 (position 4 = '0') but found '${tcr0Seq}'`);
      }
      const groupLines = [tcr0];
      idx++;
      while (idx < detailLines.length && detailLines[idx].charAt(3) === '1') {
        groupLines.push(detailLines[idx]);
        idx++;
      }
      if (groupLines.length < 2) {
        return fail(`TCR0 at record ${idx + 1} has no following TCR1 record`);
      }
      const txnType = tcr0.slice(0, 2);
      for (let j = 1; j < groupLines.length; j++) {
        if (groupLines[j].slice(0, 2) !== txnType) {
          return fail(`Transaction group starting at record ${idx - groupLines.length + 2} has mismatched transaction types ("${txnType}" vs "${groupLines[j].slice(0, 2)}")`);
        }
      }
      groups.push(groupLines);
    }

    // --- 2.5 / 2.6 build reversal records: replace ONLY positions 1-2 ---
    const reversalDetailLines = [];
    for (let g = 0; g < groups.length; g++) {
      const groupLines = groups[g];
      const reversalGroup = groupLines.map((line, j) => {
        const reversedLine = reversalType + line.slice(2);
        // --- 2.10 byte-level validation ---
        if (line.length !== RECORD_LENGTH || reversedLine.length !== RECORD_LENGTH) {
          return fail(`Record length mismatch in transaction group ${g + 1}, line ${j + 1}: original=${line.length}, reversal=${reversedLine.length}`);
        }
        if (line.slice(2) !== reversedLine.slice(2)) {
          return fail(`Record modified outside transaction type in transaction group ${g + 1}, line ${j + 1}`);
        }
        return reversedLine;
      });
      // map() can't short-circuit a fail() return, so surface any string
      // (fail() results) that slipped through in place of a record.
      const failedEntry = reversalGroup.find((r) => typeof r === 'string' && r.startsWith('Failed.'));
      if (failedEntry) return failedEntry;
      reversalDetailLines.push(...reversalGroup);
    }

    // --- 2.8 preserve transaction count exactly ---
    if (reversalDetailLines.length !== detailLines.length) {
      return fail('Reversal detail record count does not match source detail record count.');
    }

    // --- 2.7 / 2.9 preserve header, trailers, and record order exactly ---
    const allLines = [header, ...reversalDetailLines, trailer91, trailer92];

    // --- 2.11 final structural validation before write ---
    const finalErrs = [];
    allLines.forEach((l, i) => {
      if (l.length !== RECORD_LENGTH) finalErrs.push(`Output record ${i + 1} has length ${l.length}, expected ${RECORD_LENGTH}`);
    });
    if (allLines[0] !== header) finalErrs.push('Header was modified during assembly');
    if (allLines[allLines.length - 2] !== trailer91) finalErrs.push('TCR91 trailer was modified during assembly');
    if (allLines[allLines.length - 1] !== trailer92) finalErrs.push('TCR92 trailer was modified during assembly');
    if (allLines.length !== (1 + reversalDetailLines.length + 2)) finalErrs.push(`Unexpected total line count ${allLines.length}`);
    if (finalErrs.length) return fail(finalErrs);

    const fileContent = allLines.join('\r\n') + '\r\n';

    // --- 2.12 write output (source file is never opened for writing) ---
    const dir = path.dirname(outputPath);
    try {
      if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    } catch (e) {
      return fail(`Unable to create output directory "${dir}": ${e.message}`);
    }
    try {
      fs.writeFileSync(outputPath, fileContent, { encoding: 'utf8' });
    } catch (e) {
      return fail(`Unable to write file to "${outputPath}": ${e.message}`);
    }

    // --- verify + read-back validation ---
    if (!fs.existsSync(outputPath)) return fail(`File was not found at "${outputPath}" after write`);
    const stats = fs.statSync(outputPath);
    if (!stats.size) return fail(`File at "${outputPath}" is empty after write`);

    const readBack = fs.readFileSync(outputPath, 'utf8');
    if (readBack !== fileContent) return fail('Read-back verification failed: written file content does not match generated content');

    console.log('success:', true);
    console.log('mode:', 'REVERSAL');
    console.log('sourceFilePath:', sourcePath);
    console.log('filePath:', outputPath);
    console.log('reversalTransactionType:', reversalType);
    console.log('transactionCount:', groups.length);
    global.retvalue = outputPath;

    return 'Success. VISA reversal file generated successfully. ' + outputPath;
  }

  // =======================================================================
  // MODE SELECTION - reversal mode takes priority when SOURCE_FILE_PATH is
  // supplied; otherwise fall through to the existing original-generation
  // logic below (unchanged except for the new Single Transaction Rule).
  // =======================================================================
  if (data && typeof data === 'object' && data.SOURCE_FILE_PATH) {
    try {
      return buildReversalFile(data);
    } catch (e) {
      return fail(e && e.message ? e.message : String(e));
    }
  }

  if (!data || typeof data !== 'object' || !Array.isArray(data.TRANSACTIONS) || data.TRANSACTIONS.length === 0) {
    return fail('testdata must contain either SOURCE_FILE_PATH (reversal mode) or a non-empty TRANSACTIONS array (original generation mode)');
  }

  // =======================================================================
  // MODE 1 - ORIGINAL TRANSACTION FILE GENERATION (existing logic)
  // =======================================================================

  // =======================================================================
  // 1. CONFIG - every constant lives here. Nothing is hardcoded inside the
  //    record builders or the generic engine below.
  // =======================================================================
  const CONFIG = {
    RECORD_LENGTH: 168,

    // Institution / file-level constants recovered from the real sample.
    INSTITUTION: {
      ACQUIRER_BIN: '454899',   // 6 digits - header pos3-8, TCR91/92 pos5-10, ARN pos2-7
      FILE_ID: 'BOMAN',         // header literal block
      BATCH_NUMBER: '001',      // header trailing batch number
      CURRENCY_LITERAL: '786',  // constant literal preceding FILE_ID in header (unverified meaning, preserved as-is)
      HEADER_CONST_BLOCK: '0423' // constant 4-char block following the embedded Julian date in the header (unverified meaning, preserved as-is)
    },

    // TCR0 defaults, taken from the real sample file, used whenever a
    // transaction does not supply an override for that field.
    TCR0_DEFAULTS: {
      TC_QUALIFIER: '0',
      SEQ_NUMBER: '0',
      FLOOR_LIMIT_INDI: 'Z',
      CWB_CRB_INDI: ' ',
      LCS_INDI: 'N',
      MEMBER_ID: '00000000',
      MERCHANT_NAME: 'KURICH',
      MERCHANT_CITY: 'VEGAS',
      MERCHANT_COUNTRY: 'AE',
      MERCHANT_ZIP: '12287',
      STATE_PROVINCE: '',
      REQ_PAY_SERVICE_INDI: ' ',
      PYMT_FORMS: ' ',
      USAGE_CODE: '1',
      CHGBK_REASON: '00',
      SETTLE_FLAG: '0',
      PAY_SERV_INDI: 'N',
      POS_TERMINAL: '5',
      RESERVED: ' ',
      CARD_ID: '1',
      COLLECT_ONLY_FLAG: ' ',
      // Runtime input is mandatory because POS and E-commerce use different
      // values at positions 162-163. This value is only a structural fallback;
      // validateInput() rejects a transaction when no entry-mode input exists.
      POS_ENTRY_MODE: '',
      REIMBURSEMENT_ATTRIBUTE: '0'
    },

    // TCR1 defaults, taken from the real sample file.
    TCR1_DEFAULTS: {
      SEQ_NUMBER: '1',
      RESERVED: ' ',
      TOKEN_ASSURANCE_METHOD: '',
      RATE_TABLE_ID: '',
      FILLER_1: '',
      CHBK_REF: '000000',
      DOCUMENT_ID: ' ',
      MEMBER_TEXT: '',
      SPECIAL_CON1: ' ',
      SPECIAL_CON2: ' ',
      FPI: '',
      ISSUER_CHARGE: ' ',
      PERSIST_FX_APPLN_ID: ' ',
      CARD_ACCEPTOR: '171446',
      TERMINAL_ID: '80080006',
      NATL_REIMB_R: '000000000000',
      MAIL_PHONE_ID: ' ',
      SPECIAL_CHBK_IND: ' ',
      CURR_CONVERSION_DATE: '9344',
      ADDITIONAL_TOKEN_RESPONSE: '0',
      FILLER_2: '0',
      ACTIVE_TERM: ' ',
      PREPAID_CARD_INDICATOR: ' ',
      SVC_DEVIL_FLD: '0',
      AVS_RESP_CODE: ' ',
      AUTHO_SOURCE: ' ',
      PURCH_ID_FORMAT: '5',
      ACC_SELECTION: ' ',
      INSTIL_PAY_CNT: '',
      PURCH_ID: '0000008864',
      CASH_BACK_AMT: '000000000',
      CHIP_COND_CD: '0',
      POS_ENVIRONMENT: ' '
    },

    // Uniform authorization code applied to every record unless a
    // transaction explicitly overrides it via testdata.
    UNIFORM_AUTH_CODE: '895411',

    // MCC by TRANSACTION_TYPE. '07' is special-cased in resolveMcc() below
    // because it branches further on TRANSACTION_MODE (ATM vs Cash) - this
    // map's '07' entry is only the fallback used if TRANSACTION_MODE is
    // absent/unrecognized.
    MCC_BY_TXN_TYPE: {
      '05': '5999', // Sales Draft -> Purchase (verified against real sample)
      '06': '6050', // Credit Voucher -> Quasi Cash class (verified against real sample)
      '07': '6050', // Cash Disbursement, default/manual Cash mode (verified against real sample)
      '25': '5999', // Sales Draft Reversal (verified against real sample)
      '26': '6050', // Credit Voucher Reversal (verified against real sample)
      '27': '6050'  // Cash Disbursement Reversal (verified against real sample)
    },

    // TRANSACTION_MODE overrides for type '07' (verified against real sample:
    // ATM-mode line carried MCC 6011, default/Cash-mode line carried 6050).
    MCC_BY_TXN07_MODE: {
      'ATM': '6011',
      'CASH': '6050'
    },

    VALID_TXN_TYPES: ['05', '06', '07', '25', '26', '27'],
    VALID_POS_ENTRY_MODES: ['01', '05'],
    VALID_CURRENCIES: ['036', '840', '554', '356', '756', '152', '800', '404', '784']
  };

  // =======================================================================
  // 2. CENTRALIZED DATE ENGINE - every date in the file derives from the
  //    supplied BUSINESS_DATE. When it is omitted, the agent's current local
  //    date becomes the effective business date.
  // =======================================================================
  function getCurrentBusinessDate() {
    const now = new Date();
    return String(now.getFullYear()).padStart(4, '0') + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
  }

  function buildDateEngine(businessDateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(businessDateStr || '').trim());
    if (!m) return null;
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const day = parseInt(m[3], 10);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || (d.getUTCMonth() + 1) !== month || d.getUTCDate() !== day) {
      return null; // invalid calendar date (e.g. Feb 30)
    }
    const startOfYear = Date.UTC(year, 0, 1);
    const dayOfYear = Math.floor((Date.UTC(year, month - 1, day) - startOfYear) / 86400000) + 1;

    return {
      year, month, day, dayOfYear,
      MMDD: String(month).padStart(2, '0') + String(day).padStart(2, '0'),
      YDDD: String(year % 10) + String(dayOfYear).padStart(3, '0'),   // 4-char Julian (TCR0 pos164-167, ARN)
      YYDDD: String(year % 100).padStart(2, '0') + String(dayOfYear).padStart(3, '0') // 5-char Julian (header/trailer)
    };
  }

  // Accept direct file values (01/05) and readable aliases. A transaction-
  // level value overrides the top-level value so mixed POS/ECOM batches are
  // supported without forcing repeated input when every row uses one mode.
  function resolvePosEntryMode(transaction, rootData) {
    const raw = transaction.POS_ENTRY_MODE !== undefined ? transaction.POS_ENTRY_MODE
      : transaction.ENTRY_MODE !== undefined ? transaction.ENTRY_MODE
      : rootData.POS_ENTRY_MODE !== undefined ? rootData.POS_ENTRY_MODE
      : rootData.ENTRY_MODE;

    const normalized = String(raw === undefined || raw === null ? '' : raw)
      .trim()
      .toUpperCase()
      .replace(/[\s_-]+/g, '');

    const aliases = {
      '01': '01',
      'ECOM': '01',
      'ECOMMERCE': '01',
      '05': '05',
      'POS': '05'
    };
    return aliases[normalized] || '';
  }

  // Returns the first explicitly supplied value. This lets the compact input
  // names coexist with the original DES_/SRC_ field names without breaking
  // existing TerrA datasets.
  function firstSupplied(source, keys) {
    for (const key of keys) {
      if (source[key] !== undefined && source[key] !== null && String(source[key]).trim() !== '') {
        return source[key];
      }
    }
    return undefined;
  }

  // A compact reversal can follow its matching original transaction and
  // supply only the reversal transaction type, for example:
  //   [{ TRANSACTION_TYPE: '05', ... }, { TRANSACTION_TYPE: '25' }]
  // The reversal inherits every field from the original (including RRN,
  // amounts, currencies, card, merchant, MCC, auth and entry mode) and only
  // the transaction type is replaced. REVERSAL_OF may be used as a zero-
  // based transaction index when the source original is not immediately
  // before the reversal.
  function expandCompactReversals(transactions) {
    const reversalToOriginal = { '25': '05', '26': '06', '27': '07' };
    const expanded = [];
    const errs = [];

    function hasCoreData(t) {
      const hasCard = firstSupplied(t, ['CARD_NO', 'CARD_NUMBER']) !== undefined;
      const hasAmounts = firstSupplied(t, ['AMOUNT']) !== undefined ||
        (firstSupplied(t, ['DES_AMOUNT']) !== undefined && firstSupplied(t, ['SRC_AMOUNT']) !== undefined);
      const hasCurrencies = firstSupplied(t, ['CURRENCY_CODE']) !== undefined ||
        (firstSupplied(t, ['DES_CURRENCY']) !== undefined && firstSupplied(t, ['SRC_CURRENCY']) !== undefined);
      return hasCard && hasAmounts && hasCurrencies;
    }

    transactions.forEach((transaction, index) => {
      if (!transaction || typeof transaction !== 'object' || Array.isArray(transaction)) {
        expanded.push(transaction);
        return;
      }

      const reversalType = String(firstSupplied(transaction, ['TRANSACTION_TYPE', 'TXN_TYPE']) || '');
      const expectedOriginalType = reversalToOriginal[reversalType];
      const hasExplicitSource = transaction.REVERSAL_OF !== undefined &&
        transaction.REVERSAL_OF !== null && String(transaction.REVERSAL_OF).trim() !== '';

      // A complete reversal record remains supported as-is. Inheritance is
      // activated only for a compact/partial reversal or REVERSAL_OF input.
      if (!expectedOriginalType || (!hasExplicitSource && hasCoreData(transaction))) {
        expanded.push(Object.assign({}, transaction));
        return;
      }

      const sourceIndex = hasExplicitSource ? Number(transaction.REVERSAL_OF) : index - 1;
      if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= index) {
        errs.push(`TRANSACTIONS[${index}].REVERSAL_OF must reference an earlier zero-based transaction index`);
        expanded.push(Object.assign({}, transaction));
        return;
      }

      const source = expanded[sourceIndex];
      const sourceType = source && typeof source === 'object'
        ? String(firstSupplied(source, ['TRANSACTION_TYPE', 'TXN_TYPE']) || '')
        : '';
      if (sourceType !== expectedOriginalType) {
        errs.push(`TRANSACTIONS[${index}] type ${reversalType} must reverse a ${expectedOriginalType} transaction, but TRANSACTIONS[${sourceIndex}] is type "${sourceType || 'unknown'}"`);
        expanded.push(Object.assign({}, transaction));
        return;
      }

      const inherited = Object.assign({}, source, transaction, {
        TRANSACTION_TYPE: reversalType,
        __REVERSAL_SOURCE_INDEX: sourceIndex,
        __REVERSAL_SOURCE_TYPE: sourceType
      });
      delete inherited.TXN_TYPE;
      delete inherited.REVERSAL_OF;
      expanded.push(inherited);
    });

    return { transactions: expanded, errors: errs };
  }

  // =======================================================================
  // 3. GENERIC FIXED-WIDTH ENGINE
  // =======================================================================
  // fieldDefs: [{ name, start, length, type: 'numeric'|'alpha', resolve: ctx => value }]
  function buildFixedWidthRecord(recordType, fieldDefs, ctx, recordLength) {
    const buf = new Array(recordLength).fill(' ');
    const localErrors = [];

    fieldDefs.forEach((f) => {
      let raw;
      try {
        raw = f.resolve(ctx);
      } catch (e) {
        localErrors.push(`[${recordType}] field "${f.name}" resolver failed: ${e.message}`);
        return;
      }
      let s = (raw === undefined || raw === null) ? '' : String(raw);

      if (f.type === 'numeric') {
        if (!/^\d*$/.test(s)) {
          localErrors.push(`[${recordType}] field "${f.name}" expects numeric value, got "${s}"`);
          return;
        }
        if (s.length > f.length) {
          localErrors.push(`[${recordType}] field "${f.name}" overflow: value "${s}" (${s.length}) exceeds length ${f.length}`);
          return;
        }
        s = s.padStart(f.length, '0');
      } else {
        if (s.length > f.length) {
          localErrors.push(`[${recordType}] field "${f.name}" overflow: value "${s}" (${s.length}) exceeds length ${f.length}`);
          return;
        }
        s = s.padEnd(f.length, ' ');
      }

      for (let i = 0; i < f.length; i++) {
        buf[f.start - 1 + i] = s[i];
      }
    });

    if (localErrors.length) {
      const err = new Error(localErrors.join(' | '));
      err.isFieldError = true;
      throw err;
    }

    const record = buf.join('');
    if (record.length !== recordLength) {
      throw new Error(`[${recordType}] built record length ${record.length} != expected ${recordLength}`);
    }
    return record;
  }

  // =======================================================================
  // 4. FIELD DEFINITIONS (verified against VISAIN_LAYOUT_VALUES.xlsx and
  //    byte-level decoding of the real sample file)
  // =======================================================================
  const TCR0_FIELDS = [
    { name: 'TXN_CODE', start: 1, length: 2, type: 'numeric', resolve: c => c.TRANSACTION_TYPE },
    { name: 'TC_QUALIFIER', start: 3, length: 1, type: 'numeric', resolve: c => c.TC_QUALIFIER },
    { name: 'SEQ_NUMBER', start: 4, length: 1, type: 'numeric', resolve: c => c.SEQ_NUMBER_TCR0 },
    { name: 'ACC_NUMBER', start: 5, length: 19, type: 'numeric', resolve: c => c.ACC_NUMBER },
    { name: 'FLOOR_LIMIT_INDI', start: 24, length: 1, type: 'alpha', resolve: c => c.FLOOR_LIMIT_INDI },
    { name: 'CWB_CRB_INDI', start: 25, length: 1, type: 'alpha', resolve: c => c.CWB_CRB_INDI },
    { name: 'LCS_INDI', start: 26, length: 1, type: 'alpha', resolve: c => c.LCS_INDI },
    { name: 'REF_NUMBER', start: 27, length: 23, type: 'numeric', resolve: c => c.ARN },
    { name: 'MEMBER_ID', start: 50, length: 8, type: 'numeric', resolve: c => c.MEMBER_ID },
    { name: 'PURCHASE_DATE', start: 58, length: 4, type: 'numeric', resolve: c => c.MMDD },
    { name: 'DEST_AMOUNT', start: 62, length: 12, type: 'numeric', resolve: c => c.DES_AMOUNT_MINOR },
    { name: 'DEST_CURRENCY', start: 74, length: 3, type: 'numeric', resolve: c => c.DES_CURRENCY },
    { name: 'SOURCE_AMOUNT', start: 77, length: 12, type: 'numeric', resolve: c => c.SRC_AMOUNT_MINOR },
    { name: 'SOURCE_CURRENCY', start: 89, length: 3, type: 'numeric', resolve: c => c.SRC_CURRENCY },
    { name: 'MERCHANT_NAME', start: 92, length: 25, type: 'alpha', resolve: c => c.MERCHANT_NAME },
    { name: 'MERCHANT_CITY', start: 117, length: 13, type: 'alpha', resolve: c => c.MERCHANT_CITY },
    { name: 'MERCHANT_COUNTRY', start: 130, length: 3, type: 'alpha', resolve: c => c.MERCHANT_COUNTRY },
    { name: 'MCC', start: 133, length: 4, type: 'numeric', resolve: c => c.MCC },
    { name: 'MERCHANT_ZIP', start: 137, length: 5, type: 'alpha', resolve: c => c.MERCHANT_ZIP },
    { name: 'STATE_PROVINCE', start: 142, length: 3, type: 'alpha', resolve: c => c.STATE_PROVINCE },
    { name: 'REQ_PAY_SERVICE_INDI', start: 145, length: 1, type: 'alpha', resolve: c => c.REQ_PAY_SERVICE_INDI },
    { name: 'PYMT_FORMS', start: 146, length: 1, type: 'alpha', resolve: c => c.PYMT_FORMS },
    { name: 'USAGE_CODE', start: 147, length: 1, type: 'numeric', resolve: c => c.USAGE_CODE },
    { name: 'CHGBK_REASON', start: 148, length: 2, type: 'numeric', resolve: c => c.CHGBK_REASON },
    { name: 'SETTLE_FLAG', start: 150, length: 1, type: 'numeric', resolve: c => c.SETTLE_FLAG },
    { name: 'PAY_SERV_INDI', start: 151, length: 1, type: 'alpha', resolve: c => c.PAY_SERV_INDI },
    { name: 'AUTH_CODE', start: 152, length: 6, type: 'numeric', resolve: c => c.AUTH_CODE },
    { name: 'POS_TERMINAL', start: 158, length: 1, type: 'numeric', resolve: c => c.POS_TERMINAL },
    { name: 'RESERVED', start: 159, length: 1, type: 'alpha', resolve: c => c.RESERVED },
    { name: 'CARD_ID', start: 160, length: 1, type: 'numeric', resolve: c => c.CARD_ID },
    { name: 'COLLECT_ONLY_FLAG', start: 161, length: 1, type: 'alpha', resolve: c => c.COLLECT_ONLY_FLAG },
    { name: 'POS_ENTRY_MODE', start: 162, length: 2, type: 'numeric', resolve: c => c.POS_ENTRY_MODE },
    { name: 'JULIAN_DATE', start: 164, length: 4, type: 'numeric', resolve: c => c.YDDD },
    { name: 'REIMBURSEMENT_ATTRIBUTE', start: 168, length: 1, type: 'numeric', resolve: c => c.REIMBURSEMENT_ATTRIBUTE }
  ];

  const TCR1_FIELDS = [
    { name: 'TXN_CODE', start: 1, length: 2, type: 'numeric', resolve: c => c.TRANSACTION_TYPE },
    { name: 'TC_QUALIFIER', start: 3, length: 1, type: 'numeric', resolve: c => c.TC_QUALIFIER },
    { name: 'SEQ_NUMBER', start: 4, length: 1, type: 'numeric', resolve: c => c.SEQ_NUMBER_TCR1 },
    { name: 'RESERVED', start: 5, length: 1, type: 'alpha', resolve: c => c.T1_RESERVED },
    { name: 'TOKEN_ASSURANCE_METHOD', start: 6, length: 2, type: 'alpha', resolve: c => c.TOKEN_ASSURANCE_METHOD },
    { name: 'RATE_TABLE_ID', start: 8, length: 5, type: 'alpha', resolve: c => c.RATE_TABLE_ID },
    { name: 'FILLER_1', start: 13, length: 4, type: 'alpha', resolve: c => c.FILLER_1 },
    { name: 'CHBK_REF', start: 17, length: 6, type: 'numeric', resolve: c => c.CHBK_REF },
    { name: 'DOCUMENT_ID', start: 23, length: 1, type: 'alpha', resolve: c => c.DOCUMENT_ID },
    { name: 'MEMBER_TEXT', start: 24, length: 50, type: 'alpha', resolve: c => c.MEMBER_TEXT },
    { name: 'SPECIAL_CON1', start: 74, length: 1, type: 'alpha', resolve: c => c.SPECIAL_CON1 },
    { name: 'SPECIAL_CON2', start: 75, length: 1, type: 'alpha', resolve: c => c.SPECIAL_CON2 },
    { name: 'FPI', start: 76, length: 3, type: 'alpha', resolve: c => c.FPI },
    { name: 'ISSUER_CHARGE', start: 79, length: 1, type: 'alpha', resolve: c => c.ISSUER_CHARGE },
    { name: 'PERSIST_FX_APPLN_ID', start: 80, length: 1, type: 'alpha', resolve: c => c.PERSIST_FX_APPLN_ID },
    { name: 'CARD_ACCEPTOR', start: 81, length: 15, type: 'alpha', resolve: c => c.CARD_ACCEPTOR },
    { name: 'TERMINAL_ID', start: 96, length: 8, type: 'numeric', resolve: c => c.TERMINAL_ID },
    { name: 'NATL_REIMB_R', start: 104, length: 12, type: 'numeric', resolve: c => c.NATL_REIMB_R },
    { name: 'MAIL_PHONE_ID', start: 116, length: 1, type: 'alpha', resolve: c => c.MAIL_PHONE_ID },
    { name: 'SPECIAL_CHBK_IND', start: 117, length: 1, type: 'alpha', resolve: c => c.SPECIAL_CHBK_IND },
    { name: 'CURR_CONVERSION_DATE', start: 118, length: 4, type: 'numeric', resolve: c => c.CURR_CONVERSION_DATE },
    { name: 'ADDITIONAL_TOKEN_RESPONSE', start: 122, length: 1, type: 'numeric', resolve: c => c.ADDITIONAL_TOKEN_RESPONSE },
    { name: 'FILLER_2', start: 123, length: 1, type: 'numeric', resolve: c => c.FILLER_2 },
    { name: 'ACTIVE_TERM', start: 124, length: 1, type: 'alpha', resolve: c => c.ACTIVE_TERM },
    { name: 'PREPAID_CARD_INDICATOR', start: 125, length: 1, type: 'alpha', resolve: c => c.PREPAID_CARD_INDICATOR },
    { name: 'SVC_DEVIL_FLD', start: 126, length: 1, type: 'numeric', resolve: c => c.SVC_DEVIL_FLD },
    { name: 'AVS_RESP_CODE', start: 127, length: 1, type: 'alpha', resolve: c => c.AVS_RESP_CODE },
    { name: 'AUTHO_SOURCE', start: 128, length: 1, type: 'alpha', resolve: c => c.AUTHO_SOURCE },
    { name: 'PURCH_ID_FORMAT', start: 129, length: 1, type: 'numeric', resolve: c => c.PURCH_ID_FORMAT },
    { name: 'ACC_SELECTION', start: 130, length: 1, type: 'alpha', resolve: c => c.ACC_SELECTION },
    { name: 'INSTIL_PAY_CNT', start: 131, length: 2, type: 'alpha', resolve: c => c.INSTIL_PAY_CNT },
    { name: 'PURCH_ID', start: 133, length: 25, type: 'alpha', resolve: c => c.PURCH_ID },
    { name: 'CASH_BACK_AMT', start: 158, length: 9, type: 'numeric', resolve: c => c.CASH_BACK_AMT },
    { name: 'CHIP_COND_CD', start: 167, length: 1, type: 'numeric', resolve: c => c.CHIP_COND_CD },
    { name: 'POS_ENVIRONMENT', start: 168, length: 1, type: 'alpha', resolve: c => c.POS_ENVIRONMENT }
  ];

  // =======================================================================
  // 5. ARN GENERATOR (see ASSUMPTIONS #3 above)
  // =======================================================================
  function generateArn(freeDigit, acquirerBin, yddd, sequenceCounter, rrnOverride) {
    const prefix = String(freeDigit) + acquirerBin + yddd; // 11 digits

    // PRIME derives Ret Ref Number from the final 12 digits of the 23-digit
    // Acquirer Reference Number. When RRN is supplied in testdata, embed it
    // unchanged so the same value can be verified later in the application.
    if (rrnOverride !== undefined && rrnOverride !== null && String(rrnOverride).trim() !== '') {
      return prefix + String(rrnOverride).trim();
    }

    // Backward-compatible fallback: generate the final 12 digits from an
    // 11-digit transaction sequence followed by the existing check digit.
    const anyNumber = String(sequenceCounter).padStart(11, '0').slice(-11);
    const body = prefix + anyNumber; // 22 digits
    let sum = 0;
    for (const ch of body) sum += Number(ch);
    const checkDigit = sum % 10;
    return body + String(checkDigit);
  }

  // =======================================================================
  // 5b. MCC RESOLVER - handles the TRANSACTION_TYPE '07' ATM/Cash branch.
  //     Verified against real sample: 07+ATM -> 6011, 07+Cash/default -> 6050.
  // =======================================================================
  function resolveMcc(txnType, transactionMode, override) {
    if (override !== undefined && override !== null && String(override).trim() !== '') {
      return String(override);
    }
    if (txnType === '07') {
      const mode = String(transactionMode || 'CASH').trim().toUpperCase();
      return CONFIG.MCC_BY_TXN07_MODE[mode] || CONFIG.MCC_BY_TXN07_MODE.CASH;
    }
    return CONFIG.MCC_BY_TXN_TYPE[txnType] || '5999';
  }

  // =======================================================================
  // 6. AMOUNT HELPERS - amounts are supplied as "1000.00" style decimal
  //    strings and stored on file in minor units (no decimal point),
  //    matching the real sample (e.g. 1000.00 -> "000000100000").
  // =======================================================================
  function toMinorUnits(amountStr, fieldLength, fieldName, errs) {
    // 1. Remove commas and trim whitespace right away
    const s = String(amountStr).trim().replace(/,/g, '');

    // 2. Validate using your regex
    if (!/^\d+(\.\d{1,2})?$/.test(s)) {
      errs.push(`${fieldName}: "${amountStr}" is not a valid decimal amount`);
      return '0'.padStart(fieldLength, '0');
    }

    const [wholeRaw, fracRaw = ''] = s.split('.');
    const frac = (fracRaw + '00').slice(0, 2);
    const minor = String(BigInt(wholeRaw) * 100n + BigInt(frac || '0'));

    if (minor.length > fieldLength) {
      errs.push(`${fieldName}: "${amountStr}" is too large for a ${fieldLength}-digit field`);
      return '0'.padStart(fieldLength, '0');
    }

    return minor.padStart(fieldLength, '0');
  }

  // =======================================================================
  // 7. VALIDATION
  // =======================================================================
  function validateInput(data) {
    const errs = [];

    if (!data || typeof data !== 'object') {
      errs.push('testdata must be a JSON object');
      return errs;
    }
    if (data.BUSINESS_DATE !== undefined && data.BUSINESS_DATE !== null &&
        String(data.BUSINESS_DATE).trim() !== '' && !buildDateEngine(data.BUSINESS_DATE)) {
      errs.push('BUSINESS_DATE must be a valid calendar date in YYYY-MM-DD format when supplied');
    }
    if (!data.OUTPUT_PATH || typeof data.OUTPUT_PATH !== 'string' || !data.OUTPUT_PATH.trim()) {
      errs.push('OUTPUT_PATH is missing or empty');
    }
    if (!Array.isArray(data.TRANSACTIONS) || data.TRANSACTIONS.length === 0) {
      errs.push('TRANSACTIONS must be a non-empty array');
      return errs;
    }
    data.TRANSACTIONS.forEach((t, i) => {
      const tag = `TRANSACTIONS[${i}]`;
      if (!t || typeof t !== 'object') { errs.push(`${tag} must be an object`); return; }
      const transactionType = firstSupplied(t, ['TRANSACTION_TYPE', 'TXN_TYPE']);
      const cardNo = firstSupplied(t, ['CARD_NO', 'CARD_NUMBER']);
      const merchantName = firstSupplied(t, ['MERCHANT_NAME', 'NAME']);
      const merchantCountry = firstSupplied(t, ['MERCHANT_COUNTRY', 'COUNTRY']);
      const authCode = firstSupplied(t, ['AUTH_CODE', 'AUTH']);
      const mcc = firstSupplied(t, ['MCC']);

      if (!CONFIG.VALID_TXN_TYPES.includes(String(transactionType))) {
        errs.push(`${tag}.TRANSACTION_TYPE "${transactionType}" is invalid (expected one of ${CONFIG.VALID_TXN_TYPES.join(', ')})`);
      }
      const posEntryMode = resolvePosEntryMode(t, data);
      if (!CONFIG.VALID_POS_ENTRY_MODES.includes(posEntryMode)) {
        errs.push(`${tag}.ENTRY_MODE is missing or invalid (use "01"/"ECOM" for E-commerce or "05"/"POS" for POS)`);
      }
      if (t.RRN !== undefined && t.RRN !== null && String(t.RRN).trim() !== '' &&
          !/^\d{12}$/.test(String(t.RRN).trim())) {
        errs.push(`${tag}.RRN must contain exactly 12 numeric digits when supplied`);
      }
      if (!cardNo || !/^\d+$/.test(String(cardNo))) {
        errs.push(`${tag}.CARD_NO is missing or not numeric`);
      }
      const amountInputs = {
        DES_AMOUNT: firstSupplied(t, ['DES_AMOUNT', 'AMOUNT']),
        SRC_AMOUNT: firstSupplied(t, ['SRC_AMOUNT', 'AMOUNT'])
      };
      ['DES_AMOUNT', 'SRC_AMOUNT'].forEach((k) => {
        if (amountInputs[k] === undefined || !/^\d+(\.\d{1,2})?$/.test(String(amountInputs[k]).trim().replace(/,/g, ''))) {
          errs.push(`${tag}.${k} is missing or not a valid decimal amount (you may provide one AMOUNT for both)`);
        }
      });
      const currencyInputs = {
        DES_CURRENCY: firstSupplied(t, ['DES_CURRENCY', 'CURRENCY_CODE']),
        SRC_CURRENCY: firstSupplied(t, ['SRC_CURRENCY', 'CURRENCY_CODE'])
      };
      ['DES_CURRENCY', 'SRC_CURRENCY'].forEach((k) => {
        if (!currencyInputs[k] || !/^\d{3}$/.test(String(currencyInputs[k]))) {
          errs.push(`${tag}.${k} must be a 3-digit numeric currency code (you may provide one CURRENCY_CODE for both)`);
        }
      });
      if (merchantName !== undefined && String(merchantName).length > 25) {
        errs.push(`${tag}.MERCHANT_NAME/NAME exceeds 25 characters`);
      }
      if (merchantCountry !== undefined && !/^[A-Za-z]{2,3}$/.test(String(merchantCountry).trim())) {
        errs.push(`${tag}.MERCHANT_COUNTRY/COUNTRY must be a 2- or 3-letter country code such as "AE"`);
      }
      if (authCode !== undefined && !/^\d{6}$/.test(String(authCode).trim())) {
        errs.push(`${tag}.AUTH_CODE/AUTH must contain exactly 6 numeric digits`);
      }
      if (mcc !== undefined && !/^\d{4}$/.test(String(mcc).trim())) {
        errs.push(`${tag}.MCC must contain exactly 4 numeric digits`);
      }
    });
    return errs;
  }

  // =======================================================================
  // 8. NORMALIZE CARD NUMBER (ACC NUMBER = PAN, zero-padded/suffixed to 19)
  // =======================================================================
  function normalizeAccNumber(cardNo) {
    let digits = String(cardNo).replace(/\D/g, '');
    if (digits.length === 16) digits += '000'; // "card number followed by three zeros"
    if (digits.length > 19) digits = digits.slice(0, 19);
    if (digits.length < 19) digits = digits.padEnd(19, '0');
    return digits;
  }

  try {
    // ---------------------------------------------------------------------
    // VALIDATE
      // =====================================================================================================================
  //                                                                            8.1 NORMALIZE path and setup proper path 
  // =========================================================================================================================
    const date = new Date();

    let day = date.getDate();
    let month = date.getMonth() + 1;
    let year = date.getFullYear();

    // Extract 4-digit timestamp (HHMM format) instead of a sequence number
    let hours = String(date.getHours()).padStart(2, '0');
    let minutes = String(date.getMinutes()).padStart(2, '0');
    let seconds = String(date.getSeconds()).padStart(2, '0');
    let timeStamp = `${hours}${minutes}${seconds}`;

    // Formats as DMMYYYY_HHMM (e.g., 2182026_1628 for Aug 21, 2026, 4:28 PM)
    let currentDate = `${day}${month}${year}_${timeStamp}`;
    console.log(currentDate); // e.g., "2182026_162804"

// 	============================================================
    // ---------------------------------------------------------------------
    const reversalExpansion = expandCompactReversals(
      Array.isArray(data.TRANSACTIONS) ? data.TRANSACTIONS : []
    );
    if (reversalExpansion.errors.length) return fail(reversalExpansion.errors);
    if (Array.isArray(data.TRANSACTIONS)) {
      data = Object.assign({}, data, { TRANSACTIONS: reversalExpansion.transactions });
    }

    const inputErrors = validateInput(data);
    if (inputErrors.length) return fail(inputErrors);

    let outputPath = String(data.OUTPUT_PATH).trim();
    if (!/\.txt$/i.test(outputPath)) outputPath += `TXN_PROCESS_${currentDate}.txt`;

    const effectiveBusinessDate = (data.BUSINESS_DATE !== undefined && data.BUSINESS_DATE !== null && String(data.BUSINESS_DATE).trim() !== '')
      ? String(data.BUSINESS_DATE).trim()
      : getCurrentBusinessDate();
    const dateEngine = buildDateEngine(effectiveBusinessDate);

    // ---------------------------------------------------------------------
    // SINGLE TRANSACTION RULE
    // If exactly one transaction is supplied, one extra TCR1 record - an
    // exact duplicate of that transaction's own TCR1 - is appended after
    // the normal TCR0+TCR1 pair, as pure padding to avoid a Prime batch
    // error on single-transaction files. This is NOT a full second
    // TCR0+TCR1 transaction pair: total detail lines for a single input
    // transaction = 3 (TCR0, TCR1, TCR1-padding), confirmed against a real
    // accepted file. Multiple-transaction input is completely unaffected -
    // no padding line is ever added when TRANSACTIONS.length > 1.
    // ---------------------------------------------------------------------
    const isSingleTransactionRule = data.TRANSACTIONS.length === 1;

    // ---------------------------------------------------------------------
    // BUILD TRANSACTION RECORDS (+ single-transaction TCR1 padding)
    // ---------------------------------------------------------------------
    const detailLines = [];
    let sumDesAmountMinor = 0n;
    let sumSrcAmountMinor = 0n;
    const buildErrors = [];

    data.TRANSACTIONS.forEach((t, idx) => {
      const txnType = String(firstSupplied(t, ['TRANSACTION_TYPE', 'TXN_TYPE']));
      const cardNo = firstSupplied(t, ['CARD_NO', 'CARD_NUMBER']);
      const desAmount = firstSupplied(t, ['DES_AMOUNT', 'AMOUNT']);
      const srcAmount = firstSupplied(t, ['SRC_AMOUNT', 'AMOUNT']);
      const desCurrency = firstSupplied(t, ['DES_CURRENCY', 'CURRENCY_CODE']);
      const srcCurrency = firstSupplied(t, ['SRC_CURRENCY', 'CURRENCY_CODE']);
      const merchantName = firstSupplied(t, ['MERCHANT_NAME', 'NAME']);
      const merchantCountry = firstSupplied(t, ['MERCHANT_COUNTRY', 'COUNTRY']);
      const authCode = firstSupplied(t, ['AUTH_CODE', 'AUTH']);

      const desAmountMinorStr = toMinorUnits(desAmount, 12, `TRANSACTIONS[${idx}].DES_AMOUNT`, buildErrors);
      const srcAmountMinorStr = toMinorUnits(srcAmount, 12, `TRANSACTIONS[${idx}].SRC_AMOUNT`, buildErrors);
      sumDesAmountMinor += BigInt(desAmountMinorStr);
      sumSrcAmountMinor += BigInt(srcAmountMinorStr);

      const ctx = Object.assign({}, CONFIG.TCR0_DEFAULTS, CONFIG.TCR1_DEFAULTS, {
        TRANSACTION_TYPE: txnType,
        SEQ_NUMBER_TCR0: t.TC_SEQ_NUMBER_TCR0 !== undefined ? t.TC_SEQ_NUMBER_TCR0 : CONFIG.TCR0_DEFAULTS.SEQ_NUMBER,
        SEQ_NUMBER_TCR1: CONFIG.TCR1_DEFAULTS.SEQ_NUMBER,
        TC_QUALIFIER: t.TC_QUALIFIER !== undefined ? String(t.TC_QUALIFIER) : CONFIG.TCR0_DEFAULTS.TC_QUALIFIER,
        ACC_NUMBER: normalizeAccNumber(cardNo),
        ARN: generateArn(
          '7',
          CONFIG.INSTITUTION.ACQUIRER_BIN,
          dateEngine.YDDD,
          Number.isInteger(t.__REVERSAL_SOURCE_INDEX) ? t.__REVERSAL_SOURCE_INDEX + 1 : idx + 1,
          t.RRN
        ),
        MEMBER_ID: t.MEMBER_ID !== undefined ? String(t.MEMBER_ID) : CONFIG.TCR0_DEFAULTS.MEMBER_ID,
        MMDD: dateEngine.MMDD,
        DES_AMOUNT_MINOR: desAmountMinorStr,
        DES_CURRENCY: String(desCurrency),
        SRC_AMOUNT_MINOR: srcAmountMinorStr,
        SRC_CURRENCY: String(srcCurrency),
        MERCHANT_NAME: merchantName !== undefined ? merchantName : CONFIG.TCR0_DEFAULTS.MERCHANT_NAME,
        MERCHANT_CITY: t.MERCHANT_CITY !== undefined ? t.MERCHANT_CITY : CONFIG.TCR0_DEFAULTS.MERCHANT_CITY,
        MERCHANT_COUNTRY: merchantCountry !== undefined ? merchantCountry : CONFIG.TCR0_DEFAULTS.MERCHANT_COUNTRY,
        MCC: resolveMcc(t.__REVERSAL_SOURCE_TYPE || txnType, t.TRANSACTION_MODE, t.MCC),
        MERCHANT_ZIP: t.MERCHANT_ZIP !== undefined ? t.MERCHANT_ZIP : CONFIG.TCR0_DEFAULTS.MERCHANT_ZIP,
        AUTH_CODE: authCode !== undefined ? String(authCode) : CONFIG.UNIFORM_AUTH_CODE,
        POS_ENTRY_MODE: resolvePosEntryMode(t, data),
        YDDD: dateEngine.YDDD,
        T1_RESERVED: CONFIG.TCR1_DEFAULTS.RESERVED
      });

      try {
        const tcr0 = buildFixedWidthRecord('TCR0', TCR0_FIELDS, ctx, CONFIG.RECORD_LENGTH);
        const tcr1 = buildFixedWidthRecord('TCR1', TCR1_FIELDS, ctx, CONFIG.RECORD_LENGTH);
        detailLines.push(tcr0, tcr1);
        if (isSingleTransactionRule) {
          detailLines.push(tcr1); // exact duplicate of this TCR1, as padding only
        }
      } catch (e) {
        buildErrors.push(e.message);
      }
    });

    if (buildErrors.length) return fail(buildErrors);

    // ---------------------------------------------------------------------
    // TOTALS (used by both trailer records)
    //   - txnCount / sumTotalDes / sumTotalSrc always reflect REAL
    //     transactions only (data.TRANSACTIONS.length) - the padding TCR1
    //     never inflates these, per requirement: "if the transaction
    //     contains the amount it should be treated as 1".
    //   - recordCount reflects the ACTUAL physical detail lines written
    //     (detailLines.length: 3 for a single-transaction input, 2*N
    //     otherwise), since downstream trailer fields (batchSequence) must
    //     total record count on disk.
    // ---------------------------------------------------------------------
    const txnCount = data.TRANSACTIONS.length;             // NUMBER_OF_TRANSACTIONS (real transactions only, dummy excluded)
    const recordCount = detailLines.length;                // NUMBER_OF_RECORDS (all TCR0+TCR1 pairs, incl. dummy)
    const sumTotalDes = sumDesAmountMinor;                // trailer "Total Amount" tracks destination/settlement amount (real txns only)
    const sumTotalSrc = sumSrcAmountMinor;                // trailer "Total Amount" tracks Source amount (real txns only)


    if (txnCount > 99) buildErrors.push('NUMBER_OF_TRANSACTIONS exceeds the 2-digit trailer capacity (max 99)');
    if ((recordCount + 2) > 99) buildErrors.push('NUMBER_OF_RECORDS + 2 exceeds the 2-digit trailer capacity');
    if (sumTotalDes.toString().length > 12) buildErrors.push('Trailer total amount exceeds the 12-digit field capacity');
    if (sumTotalSrc.toString().length > 12) buildErrors.push('Trailer total amount exceeds the 12-digit field capacity');
    if (buildErrors.length) return fail(buildErrors);

    // ---------------------------------------------------------------------
    // HEADER (TCR90) - byte template with substitutions ONLY at the byte
    // ranges proven dynamic by diffing two real sample files.
    // ---------------------------------------------------------------------
    function buildHeader() {
      const buf = new Array(CONFIG.RECORD_LENGTH).fill(' ');
      const put = (start, val) => { for (let i = 0; i < val.length; i++) buf[start - 1 + i] = val[i]; };

      put(1, '90');
      put(3, CONFIG.INSTITUTION.ACQUIRER_BIN);        // pos3-8
      put(9, dateEngine.YYDDD);                        // pos9-13 (dynamic)
      // pos14-18 spaces (already default)
      put(19, '22');                                   // pos19-20 constant
      put(21, dateEngine.YDDD);                         // pos21-24 (dynamic)
      put(25, CONFIG.INSTITUTION.HEADER_CONST_BLOCK);   // pos25-28 constant
      // pos29-33 spaces
      put(34, '0000');                                  // pos34-37 constant
      // pos38-43 spaces
      put(44, '000000000000000000');                     // pos44-61 constant zero block (verified length 18)
      put(62, CONFIG.INSTITUTION.CURRENCY_LITERAL);      // pos62-64
      put(65, CONFIG.INSTITUTION.FILE_ID.padEnd(5, ' ')); // pos65-69
      // pos70-75 spaces
      put(76, CONFIG.INSTITUTION.BATCH_NUMBER);           // pos76-78
      // remaining positions default to spaces already

      return buf.join('');
    }

    // ---------------------------------------------------------------------
    // TRAILERS (TCR91 batch / TCR92 file) - byte template, dynamic at the
    // verified positions only: BIN, embedded Julian, total amount(s),
    // record count, and the two documented "+2" derived counters.
    // ---------------------------------------------------------------------
    function buildTrailer(trailerCode) {
      const buf = new Array(CONFIG.RECORD_LENGTH).fill('0');
      // start from an all-space canvas for the genuinely blank tail sections,
      // then explicitly place every verified field - avoids guessing filler.
      for (let i = 0; i < CONFIG.RECORD_LENGTH; i++) buf[i] = ' ';

      const put = (start, val) => { for (let i = 0; i < val.length; i++) buf[start - 1 + i] = val[i]; };
      const putNum = (start, len, val) => put(start, String(val).padStart(len, '0'));

      putNum(1, 2, trailerCode);                                  // 91 / 92
      putNum(3, 1, '0');                                           // Qualifier
      putNum(4, 1, '0');                                           // Sequence no
      putNum(5, 6, CONFIG.INSTITUTION.ACQUIRER_BIN);                // Dest Bin pos5-10
      putNum(11, 5, dateEngine.YYDDD);                              // embedded Julian pos11-15
      putNum(16, 1, '0');                                           // pos16 constant 0
      putNum(17, 2, '0');                                           // pos17-18 fillers
      putNum(19, 12, sumTotalDes.toString());                     // Total Amount pos19-30
      putNum(31, 10, '0');                                          // fillers pos31-40
      putNum(41, 2, txnCount);                                      // Record Count pos41-42 = NUMBER_OF_TRANSACTIONS
      putNum(43, 4, '0');                                           // fillers pos43-46
      putNum(47, 2, '1');                                           // No. of batches pos47-48 (single-batch file)
      putNum(49, 10, '0');                                          // fillers pos49-58
      putNum(59, 2, recordCount + 2);                               // Batch seq pos59-60 = NUMBER_OF_RECORDS + 2
      putNum(61, 6, '0');                                           // fillers pos61-66
      put(67, ' '.repeat(8));                                       // fillers pos67-74 (spaces, verified)
      putNum(75, 7, '0');                                           // fillers pos75-81
      putNum(82, 2, txnCount + 2);                                  // No. of monetary txns pos82-83 = NUMBER_OF_TRANSACTIONS + 2
      putNum(84, 20, '0');                                          // fillers pos84-103
      putNum(104, 13, sumTotalSrc.toString());                    // Total Amount (Source) pos104-116
      put(117, '0'.repeat(44));                                     // fillers pos117-160 (verified zero block)
      // pos161-168 spaces (verified, left as default)

      return buf.join('');
    }

    const headerLine = buildHeader();
    const trailer91 = buildTrailer('91');
    const trailer92 = buildTrailer('92');

    if (headerLine.length !== CONFIG.RECORD_LENGTH) return fail([`Header record length ${headerLine.length} != ${CONFIG.RECORD_LENGTH}`]);
    if (trailer91.length !== CONFIG.RECORD_LENGTH) return fail([`TCR91 record length ${trailer91.length} != ${CONFIG.RECORD_LENGTH}`]);
    if (trailer92.length !== CONFIG.RECORD_LENGTH) return fail([`TCR92 record length ${trailer92.length} != ${CONFIG.RECORD_LENGTH}`]);

    // ---------------------------------------------------------------------
    // ASSEMBLE FULL FILE (CRLF line endings, no trim on any record)
    // ---------------------------------------------------------------------
    const allLines = [headerLine, ...detailLines, trailer91, trailer92];
    const fileContent = allLines.join('\r\n') + '\r\n';

    // Final structural validation before write
    const structuralErrors = [];
    allLines.forEach((l, i) => {
      if (l.length !== CONFIG.RECORD_LENGTH) structuralErrors.push(`Line ${i + 1} has length ${l.length}, expected ${CONFIG.RECORD_LENGTH}`);
    });
    if (allLines.length !== (1 + detailLines.length + 2)) {
      structuralErrors.push(`Unexpected total line count ${allLines.length}`);
    }
    if (structuralErrors.length) return fail(structuralErrors);

    // ---------------------------------------------------------------------
    // WRITE FILE
    // ---------------------------------------------------------------------
    const dir = path.dirname(outputPath);
    try {
      if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    } catch (e) {
      return fail([`Unable to create output directory "${dir}": ${e.message}`]);
    }

    try {
      fs.writeFileSync(outputPath, fileContent, { encoding: 'utf8' });
    } catch (e) {
      return fail([`Unable to write file to "${outputPath}": ${e.message}`]);
    }

    // ---------------------------------------------------------------------
    // VERIFY
    // ---------------------------------------------------------------------
    if (!fs.existsSync(outputPath)) return fail([`File was not found at "${outputPath}" after write`]);
    const stats = fs.statSync(outputPath);
    if (!stats.size) return fail([`File at "${outputPath}" is empty after write`]);

    const readBack = fs.readFileSync(outputPath, 'utf8');
    if (readBack !== fileContent) return fail(['Read-back verification failed: written file content does not match generated content']);

    console.log('success:', true);
    console.log('mode:', 'ORIGINAL');
    console.log('filePath:', outputPath);
    console.log('businessDate:', effectiveBusinessDate);
    console.log('businessDateSource:', (data.BUSINESS_DATE !== undefined && data.BUSINESS_DATE !== null && String(data.BUSINESS_DATE).trim() !== '') ? 'INPUT' : 'CURRENT_DATE');
    console.log('transactionCount:', txnCount);
    console.log('dummyRecordAdded:', data.TRANSACTIONS.length === 1);
    
    global.retvalue = outputPath;

    return 'Success. File generated successfully. ' + outputPath;

  } catch (e) {
    return fail([e && e.message ? e.message : String(e)]);
  }
})
