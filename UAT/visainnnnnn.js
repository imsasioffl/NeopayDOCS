/* ============================================================
 * VISA IN (BASE II) FIXED-WIDTH TRANSACTION FILE GENERATOR
 * Standalone anonymous keyword executor
 *
 * MODE 1 - ORIGINAL TRANSACTION FILE GENERATION.
 *          Every detail record is exactly 168 characters. The selected
 *          The component sequence (0145, 0157, 01457 or 01345) is selected
 *          automatically from the existing transaction fields. An explicit
 *          RECORD_PROFILE remains supported only as a backward-compatible
 *          diagnostic override; normal testdata does not need it.
 * MODE 2 - REVERSAL FILE GENERATION (new): reads an already-posted VISA
 *          file, copies every record byte-for-byte, and rewrites ONLY
 *          positions 1-2 (transaction type) of every transaction component.
 *          Header (TCR90) and both trailers (TCR91/TCR92) are copied
 *          unchanged. Nothing is regenerated - no generateArn(),
 *          normalizeAccNumber(), resolveMcc(), toMinorUnits(), no new
 *          dates, no new auth codes, no new amounts.
 *
 * Mode is selected from the shape of `testdata`:
 *   data.SOURCE_FILE_PATH present  -> REVERSAL MODE (takes priority)
 *   data.TRANSACTIONS non-empty    -> ORIGINAL MODE
 * Apple Pay-only batches automatically use the dedicated applepay.js
 * header/trailer and TCR0/TCR1/TCR4/TCR5 generation layout.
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

    // --- 2.3 group transaction components dynamically ---
    // A transaction starts with sequence 0 at position 4 and includes every
    // following non-zero component until the next sequence 0. This preserves
    // both 0/1/4/5 and 0/1/5/7 layouts during source-file reversal.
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
      while (idx < detailLines.length && detailLines[idx].charAt(3) !== '0') {
        groupLines.push(detailLines[idx]);
        idx++;
      }
      if (groupLines.length < 2) {
        return fail(`TCR0 at record ${idx + 1} has no following component record`);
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
  // logic below.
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

    // TCR4 Supplemental Financial Data defaults. Input overrides use the
    // matching TCR4_<FIELD> key, for example TCR4_NETWORK_ID_CODE.
    TCR4_DEFAULTS: {
      AGENT_UNIQUE_ID: '',
      FILLER_1: '',
      BUS_FORMAT_CODE: 'SD',
      NETWORK_ID_CODE: '0000',
      DB_CONTROL_INFO: '',
      ADJUST_PROCESSING_IND: '',
      MESSAGE_REASON_CODE: '',
      SURCHARGE_AMOUNT: '00000000',
      SURCHARGE_CR_DB_IND: '',
      FILLER_2: '',
      ADDITIONAL_TXN_FEE_1: '00000000',
      ADDITIONAL_TXN_FEE_2: '00000000',
      TOTAL_DISCOUNT_AMOUNT: '',
      FILLER_3: '',
      SURCHARGE_CARDHOLDER_CURRENCY: '00000000',
      MONEY_TRANSFER_FX_FEE: '00000000',
      PAYMENT_ACCOUNT_REFERENCE: '',
      TOKEN_REQUESTOR_ID: '00000000000',
      FILLER_4: ''
    },

    // TCR5 Payment Service Data defaults. Amount, currency and transaction
    // identifier are derived later unless explicitly overridden.
    TCR5_DEFAULTS: {
      AUTHORIZATION_RESPONSE_CODE: '',
      VALIDATION_CODE: '',
      EXCLUDED_TXN_ID_REASON: '',
      RESERVED_1: '',
      RESERVED_2: '',
      MULTIPLE_CLEARING_SEQ_NUMBER: '00',
      MULTIPLE_CLEARING_SEQ_COUNT: '00',
      MARKET_SPECIFIC_AUTH_DATA_IND: '',
      TOTAL_AUTHORIZED_AMOUNT: '000000000000',
      INFORMATION_INDICATOR: '',
      MERCHANT_TELEPHONE: '',
      ADDITIONAL_DATA_INDICATOR: '',
      MERCHANT_VOLUME_INDICATOR: '',
      ECOM_GOODS_INDICATOR: '',
      MERCHANT_VERIFICATION_VALUE: '',
      INTERCHANGE_FEE_AMOUNT: '000000000000000',
      INTERCHANGE_FEE_SIGN: 'D',
      SRC_TO_BASE_EXCHANGE_RATE: '00000000',
      BASE_TO_DEST_EXCHANGE_RATE: '00000000',
      OPTIONAL_ISSUER_ISA_AMOUNT: '000000000000',
      PRODUCT_ID: 'N1',
      PROGRAM_ID: '',
      DCC_INDICATOR: '',
      ACCOUNT_TYPE_ID: '',
      SPEND_QUALIFIED_INDICATOR: '',
      PAN_TOKEN: '0000000000000000',
      RESERVED_3: '',
      CVV2_RESULT_CODE: ''
    },

    // TCR7 Chip Card Transaction Data defaults used by cash 07/27. These
    // values follow the supplied accepted sample; every field remains
    // overridable through TCR7_<FIELD> inputs.
    TCR7_DEFAULTS: {
      TRANSACTION_TYPE: '01',
      CARD_SEQUENCE_NUMBER: '000',
      TERMINAL_CAPABILITY_PROFILE: '604020',
      TERMINAL_COUNTRY_CODE: '784',
      TERMINAL_SERIAL_NUMBER: '',
      UNPREDICTABLE_NUMBER: '7085A3F5',
      APPLICATION_TRANSACTION_COUNTER: '0216',
      APPLICATION_INTERCHANGE_PROFILE: '3900',
      CRYPTOGRAM: '646DCAB64E211E26',
      ISSUER_APPLICATION_DATA_BYTE_2: '01',
      ISSUER_APPLICATION_DATA_BYTE_3: '12',
      TERMINAL_VERIFICATION_RESULTS: '8080048000',
      ISSUER_APPLICATION_DATA_BYTES_4_7: '03A0B800',
      ISSUER_APPLICATION_DATA_BYTE_8: '00',
      ISSUER_APPLICATION_DATA_BYTES_9_16: '0000000000000000',
      ISSUER_APPLICATION_DATA_BYTE_1: '06',
      ISSUER_APPLICATION_DATA_BYTE_17: '00',
      ISSUER_APPLICATION_DATA_BYTES_18_32: '000000000000000000000000000000',
      FORM_FACTOR_INDICATOR: '',
      ISSUER_SCRIPT_1_RESULTS: ''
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
    VALID_POS_ENTRY_MODES: ['01', '05', '07', '10'],
    VALID_CURRENCIES: ['036', '840', '554', '356', '756', '152', '800', '404', '784'],

    // Record profiles are deliberately separate. NNSS remains the default;
    // ISS_07_CASH reproduces the four-record ISS cash layout supplied in the
    // accepted ISS sample without changing any existing NNSS output.
    VALID_RECORD_PROFILES: [
      'NNSS',
      'NNSS_STANDARD', 'NNSS_ECOM', 'NNSS_APPLE_PAY', 'NNSS_CASH',
      'ISS_CREDIT_STANDARD', 'ISS_CREDIT_ECOM', 'ISS_CREDIT_TRAVEL',
      'ISS_CREDIT_APPLE_PAY', 'ISS_CREDIT_CASH',
      'ISS_DEBIT_STANDARD', 'ISS_DEBIT_ECOM', 'ISS_DEBIT_CHIP',
      'ISS_DEBIT_AIRLINE', 'ISS_DEBIT_CASH'
    ]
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
      YYMMDD: String(year % 100).padStart(2, '0') + String(month).padStart(2, '0') + String(day).padStart(2, '0'),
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
      'POS': '05',
      '07': '07',
      '10': '10'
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

  // Select an ISS layout from the same compact mapping already used by NNSS.
  // The known card ranges come from the accepted ISS samples supplied for
  // this generator. Unknown ranges deliberately stay on the legacy NNSS
  // builder so completed NNSS datasets remain byte-compatible.
  function inferRecordProfile(transaction, rootData) {
    const t = transaction || {};
    const cardNo = String(firstSupplied(t, ['CARD_NO', 'CARD_NUMBER']) || '').replace(/\D/g, '');
    const txnType = String(firstSupplied(t, ['TRANSACTION_TYPE', 'TXN_TYPE']) || '');
    const originalType = ({ '25': '05', '26': '06', '27': '07' })[txnType] || txnType;
    const entryMode = resolvePosEntryMode(t, rootData || {});
    const mcc = String(firstSupplied(t, ['MCC']) || '').trim();
    const merchantName = String(firstSupplied(t, ['MERCHANT_NAME', 'NAME']) || '').trim().toUpperCase();

    const isIssCredit = cardNo.startsWith('460031') || cardNo.startsWith('419864247179');
    const isIssDebit = cardNo.startsWith('408565892304');

    if (isIssCredit) {
      if (originalType === '07' || mcc === '6011') return 'ISS_CREDIT_CASH';
      if (merchantName.includes('APPLE')) return 'ISS_CREDIT_APPLE_PAY';
      if (merchantName.includes('AGODA') || merchantName.includes('TRAVEL') || mcc === '4722') return 'ISS_CREDIT_TRAVEL';
      if (entryMode === '01') return 'ISS_CREDIT_ECOM';
      return 'ISS_CREDIT_STANDARD';
    }

    if (isIssDebit) {
      if (originalType === '07' || mcc === '6011') return 'ISS_DEBIT_CASH';
      if (merchantName.includes('ETIHAD') || merchantName.includes('AIRLINE') || mcc === '3034') return 'ISS_DEBIT_AIRLINE';
      if (entryMode === '07') return 'ISS_DEBIT_CHIP';
      if (entryMode === '01') return 'ISS_DEBIT_ECOM';
      return 'ISS_DEBIT_STANDARD';
    }

    // NNSS Apple Pay uses the same dedicated Apple Pay file layout. Restrict
    // this recognition to the explicit phrase "APPLE PAY" so an ordinary
    // merchant such as APPLE.COM/BILL remains a standard transaction.
    if (merchantName.includes('APPLE PAY')) return 'NNSS_APPLE_PAY';

    return 'NNSS';
  }

  function resolveRecordProfile(transaction, rootData) {
    const raw = firstSupplied(transaction || {}, ['RECORD_PROFILE', 'PROFILE']) !== undefined
      ? firstSupplied(transaction || {}, ['RECORD_PROFILE', 'PROFILE'])
      : firstSupplied(rootData || {}, ['RECORD_PROFILE', 'PROFILE']);
    if (raw === undefined) return inferRecordProfile(transaction, rootData);

    const normalized = String(raw)
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    const aliases = {
      'NNSS': 'NNSS',
      'ISS': 'ISS_CREDIT_CASH',
      'ISS_CASH': 'ISS_CREDIT_CASH',
      'ISS_07': 'ISS_CREDIT_CASH',
      'ISS_07_CASH': 'ISS_CREDIT_CASH'
    };
    return aliases[normalized] || normalized;
  }

  function prefixedOverrides(source, prefix, defaults) {
    const out = {};
    Object.keys(defaults).forEach((key) => {
      const inputKey = prefix + key;
      out[inputKey] = source[inputKey] !== undefined && source[inputKey] !== null
        ? String(source[inputKey])
        : defaults[key];
    });
    return out;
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

  const TCR4_FIELDS = [
    { name: 'TXN_CODE', start: 1, length: 2, type: 'numeric', resolve: c => c.TRANSACTION_TYPE },
    { name: 'TC_QUALIFIER', start: 3, length: 1, type: 'numeric', resolve: c => c.TC_QUALIFIER },
    { name: 'SEQ_NUMBER', start: 4, length: 1, type: 'numeric', resolve: () => '4' },
    { name: 'AGENT_UNIQUE_ID', start: 5, length: 5, type: 'alpha', resolve: c => c.TCR4_AGENT_UNIQUE_ID },
    { name: 'FILLER_1', start: 10, length: 5, type: 'alpha', resolve: c => c.TCR4_FILLER_1 },
    { name: 'BUS_FORMAT_CODE', start: 15, length: 2, type: 'alpha', resolve: c => c.TCR4_BUS_FORMAT_CODE },
    { name: 'NETWORK_ID_CODE', start: 17, length: 4, type: 'numeric', resolve: c => c.TCR4_NETWORK_ID_CODE },
    { name: 'DB_CONTROL_INFO', start: 21, length: 25, type: 'alpha', resolve: c => c.TCR4_DB_CONTROL_INFO },
    { name: 'ADJUST_PROCESSING_IND', start: 46, length: 1, type: 'alpha', resolve: c => c.TCR4_ADJUST_PROCESSING_IND },
    { name: 'MESSAGE_REASON_CODE', start: 47, length: 4, type: 'alpha', resolve: c => c.TCR4_MESSAGE_REASON_CODE },
    { name: 'SURCHARGE_AMOUNT', start: 51, length: 8, type: 'numeric', resolve: c => c.TCR4_SURCHARGE_AMOUNT },
    { name: 'SURCHARGE_CR_DB_IND', start: 59, length: 2, type: 'alpha', resolve: c => c.TCR4_SURCHARGE_CR_DB_IND },
    { name: 'FILLER_2', start: 61, length: 16, type: 'alpha', resolve: c => c.TCR4_FILLER_2 },
    { name: 'ADDITIONAL_TXN_FEE_1', start: 77, length: 8, type: 'numeric', resolve: c => c.TCR4_ADDITIONAL_TXN_FEE_1 },
    { name: 'ADDITIONAL_TXN_FEE_2', start: 85, length: 8, type: 'numeric', resolve: c => c.TCR4_ADDITIONAL_TXN_FEE_2 },
    { name: 'TOTAL_DISCOUNT_AMOUNT', start: 93, length: 8, type: 'alpha', resolve: c => c.TCR4_TOTAL_DISCOUNT_AMOUNT },
    { name: 'FILLER_3', start: 101, length: 3, type: 'alpha', resolve: c => c.TCR4_FILLER_3 },
    { name: 'SURCHARGE_CARDHOLDER_CURRENCY', start: 104, length: 8, type: 'numeric', resolve: c => c.TCR4_SURCHARGE_CARDHOLDER_CURRENCY },
    { name: 'MONEY_TRANSFER_FX_FEE', start: 112, length: 8, type: 'numeric', resolve: c => c.TCR4_MONEY_TRANSFER_FX_FEE },
    { name: 'PAYMENT_ACCOUNT_REFERENCE', start: 120, length: 29, type: 'alpha', resolve: c => c.TCR4_PAYMENT_ACCOUNT_REFERENCE },
    { name: 'TOKEN_REQUESTOR_ID', start: 149, length: 11, type: 'numeric', resolve: c => c.TCR4_TOKEN_REQUESTOR_ID },
    { name: 'FILLER_4', start: 160, length: 9, type: 'alpha', resolve: c => c.TCR4_FILLER_4 }
  ];

  const TCR5_FIELDS = [
    { name: 'TXN_CODE', start: 1, length: 2, type: 'numeric', resolve: c => c.TRANSACTION_TYPE },
    { name: 'TC_QUALIFIER', start: 3, length: 1, type: 'numeric', resolve: c => c.TC_QUALIFIER },
    { name: 'SEQ_NUMBER', start: 4, length: 1, type: 'numeric', resolve: () => '5' },
    { name: 'TRANSACTION_IDENTIFIER', start: 5, length: 15, type: 'numeric', resolve: c => c.TCR5_TRANSACTION_IDENTIFIER },
    { name: 'AUTHORIZED_AMOUNT', start: 20, length: 12, type: 'numeric', resolve: c => c.TCR5_AUTHORIZED_AMOUNT },
    { name: 'AUTHORIZATION_CURRENCY_CODE', start: 32, length: 3, type: 'numeric', resolve: c => c.TCR5_AUTHORIZATION_CURRENCY_CODE },
    { name: 'AUTHORIZATION_RESPONSE_CODE', start: 35, length: 2, type: 'alpha', resolve: c => c.TCR5_AUTHORIZATION_RESPONSE_CODE },
    { name: 'VALIDATION_CODE', start: 37, length: 4, type: 'alpha', resolve: c => c.TCR5_VALIDATION_CODE },
    { name: 'EXCLUDED_TXN_ID_REASON', start: 41, length: 1, type: 'alpha', resolve: c => c.TCR5_EXCLUDED_TXN_ID_REASON },
    { name: 'RESERVED_1', start: 42, length: 1, type: 'alpha', resolve: c => c.TCR5_RESERVED_1 },
    { name: 'RESERVED_2', start: 43, length: 2, type: 'alpha', resolve: c => c.TCR5_RESERVED_2 },
    { name: 'MULTIPLE_CLEARING_SEQ_NUMBER', start: 45, length: 2, type: 'numeric', resolve: c => c.TCR5_MULTIPLE_CLEARING_SEQ_NUMBER },
    { name: 'MULTIPLE_CLEARING_SEQ_COUNT', start: 47, length: 2, type: 'numeric', resolve: c => c.TCR5_MULTIPLE_CLEARING_SEQ_COUNT },
    { name: 'MARKET_SPECIFIC_AUTH_DATA_IND', start: 49, length: 1, type: 'alpha', resolve: c => c.TCR5_MARKET_SPECIFIC_AUTH_DATA_IND },
    { name: 'TOTAL_AUTHORIZED_AMOUNT', start: 50, length: 12, type: 'numeric', resolve: c => c.TCR5_TOTAL_AUTHORIZED_AMOUNT },
    { name: 'INFORMATION_INDICATOR', start: 62, length: 1, type: 'alpha', resolve: c => c.TCR5_INFORMATION_INDICATOR },
    { name: 'MERCHANT_TELEPHONE', start: 63, length: 14, type: 'alpha', resolve: c => c.TCR5_MERCHANT_TELEPHONE },
    { name: 'ADDITIONAL_DATA_INDICATOR', start: 77, length: 1, type: 'alpha', resolve: c => c.TCR5_ADDITIONAL_DATA_INDICATOR },
    { name: 'MERCHANT_VOLUME_INDICATOR', start: 78, length: 2, type: 'alpha', resolve: c => c.TCR5_MERCHANT_VOLUME_INDICATOR },
    { name: 'ECOM_GOODS_INDICATOR', start: 80, length: 2, type: 'alpha', resolve: c => c.TCR5_ECOM_GOODS_INDICATOR },
    { name: 'MERCHANT_VERIFICATION_VALUE', start: 82, length: 10, type: 'alpha', resolve: c => c.TCR5_MERCHANT_VERIFICATION_VALUE },
    { name: 'INTERCHANGE_FEE_AMOUNT', start: 92, length: 15, type: 'numeric', resolve: c => c.TCR5_INTERCHANGE_FEE_AMOUNT },
    { name: 'INTERCHANGE_FEE_SIGN', start: 107, length: 1, type: 'alpha', resolve: c => c.TCR5_INTERCHANGE_FEE_SIGN },
    { name: 'SRC_TO_BASE_EXCHANGE_RATE', start: 108, length: 8, type: 'numeric', resolve: c => c.TCR5_SRC_TO_BASE_EXCHANGE_RATE },
    { name: 'BASE_TO_DEST_EXCHANGE_RATE', start: 116, length: 8, type: 'numeric', resolve: c => c.TCR5_BASE_TO_DEST_EXCHANGE_RATE },
    { name: 'OPTIONAL_ISSUER_ISA_AMOUNT', start: 124, length: 12, type: 'numeric', resolve: c => c.TCR5_OPTIONAL_ISSUER_ISA_AMOUNT },
    { name: 'PRODUCT_ID', start: 136, length: 2, type: 'alpha', resolve: c => c.TCR5_PRODUCT_ID },
    { name: 'PROGRAM_ID', start: 138, length: 6, type: 'alpha', resolve: c => c.TCR5_PROGRAM_ID },
    { name: 'DCC_INDICATOR', start: 144, length: 1, type: 'alpha', resolve: c => c.TCR5_DCC_INDICATOR },
    { name: 'ACCOUNT_TYPE_ID', start: 145, length: 4, type: 'alpha', resolve: c => c.TCR5_ACCOUNT_TYPE_ID },
    { name: 'SPEND_QUALIFIED_INDICATOR', start: 149, length: 1, type: 'alpha', resolve: c => c.TCR5_SPEND_QUALIFIED_INDICATOR },
    { name: 'PAN_TOKEN', start: 150, length: 16, type: 'numeric', resolve: c => c.TCR5_PAN_TOKEN },
    { name: 'RESERVED_3', start: 166, length: 2, type: 'alpha', resolve: c => c.TCR5_RESERVED_3 },
    { name: 'CVV2_RESULT_CODE', start: 168, length: 1, type: 'alpha', resolve: c => c.TCR5_CVV2_RESULT_CODE }
  ];

  const TCR7_FIELDS = [
    { name: 'TXN_CODE', start: 1, length: 2, type: 'numeric', resolve: c => c.TRANSACTION_TYPE },
    { name: 'TC_QUALIFIER', start: 3, length: 1, type: 'numeric', resolve: c => c.TC_QUALIFIER },
    { name: 'SEQ_NUMBER', start: 4, length: 1, type: 'numeric', resolve: () => '7' },
    { name: 'TRANSACTION_TYPE', start: 5, length: 2, type: 'alpha', resolve: c => c.TCR7_TRANSACTION_TYPE },
    { name: 'CARD_SEQUENCE_NUMBER', start: 7, length: 3, type: 'numeric', resolve: c => c.TCR7_CARD_SEQUENCE_NUMBER },
    { name: 'TERMINAL_TRANSACTION_DATE', start: 10, length: 6, type: 'numeric', resolve: c => c.TCR7_TERMINAL_TRANSACTION_DATE },
    { name: 'TERMINAL_CAPABILITY_PROFILE', start: 16, length: 6, type: 'alpha', resolve: c => c.TCR7_TERMINAL_CAPABILITY_PROFILE },
    { name: 'TERMINAL_COUNTRY_CODE', start: 22, length: 3, type: 'numeric', resolve: c => c.TCR7_TERMINAL_COUNTRY_CODE },
    { name: 'TERMINAL_SERIAL_NUMBER', start: 25, length: 8, type: 'alpha', resolve: c => c.TCR7_TERMINAL_SERIAL_NUMBER },
    { name: 'UNPREDICTABLE_NUMBER', start: 33, length: 8, type: 'alpha', resolve: c => c.TCR7_UNPREDICTABLE_NUMBER },
    { name: 'APPLICATION_TRANSACTION_COUNTER', start: 41, length: 4, type: 'alpha', resolve: c => c.TCR7_APPLICATION_TRANSACTION_COUNTER },
    { name: 'APPLICATION_INTERCHANGE_PROFILE', start: 45, length: 4, type: 'alpha', resolve: c => c.TCR7_APPLICATION_INTERCHANGE_PROFILE },
    { name: 'CRYPTOGRAM', start: 49, length: 16, type: 'alpha', resolve: c => c.TCR7_CRYPTOGRAM },
    { name: 'ISSUER_APPLICATION_DATA_BYTE_2', start: 65, length: 2, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTE_2 },
    { name: 'ISSUER_APPLICATION_DATA_BYTE_3', start: 67, length: 2, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTE_3 },
    { name: 'TERMINAL_VERIFICATION_RESULTS', start: 69, length: 10, type: 'alpha', resolve: c => c.TCR7_TERMINAL_VERIFICATION_RESULTS },
    { name: 'ISSUER_APPLICATION_DATA_BYTES_4_7', start: 79, length: 8, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTES_4_7 },
    { name: 'CRYPTOGRAM_AMOUNT', start: 87, length: 12, type: 'numeric', resolve: c => c.TCR7_CRYPTOGRAM_AMOUNT },
    { name: 'ISSUER_APPLICATION_DATA_BYTE_8', start: 99, length: 2, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTE_8 },
    { name: 'ISSUER_APPLICATION_DATA_BYTES_9_16', start: 101, length: 16, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTES_9_16 },
    { name: 'ISSUER_APPLICATION_DATA_BYTE_1', start: 117, length: 2, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTE_1 },
    { name: 'ISSUER_APPLICATION_DATA_BYTE_17', start: 119, length: 2, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTE_17 },
    { name: 'ISSUER_APPLICATION_DATA_BYTES_18_32', start: 121, length: 30, type: 'alpha', resolve: c => c.TCR7_ISSUER_APPLICATION_DATA_BYTES_18_32 },
    { name: 'FORM_FACTOR_INDICATOR', start: 151, length: 8, type: 'alpha', resolve: c => c.TCR7_FORM_FACTOR_INDICATOR },
    { name: 'ISSUER_SCRIPT_1_RESULTS', start: 159, length: 10, type: 'alpha', resolve: c => c.TCR7_ISSUER_SCRIPT_1_RESULTS }
  ];

  // Verify every byte position is covered exactly once for every generated
  // component. This catches overlaps, gaps and index mistakes immediately.
  function validateFieldLayout(recordType, fields, recordLength) {
    const occupied = new Array(recordLength).fill(null);
    const layoutErrors = [];
    fields.forEach((f) => {
      if (!Number.isInteger(f.start) || !Number.isInteger(f.length) || f.start < 1 || f.length < 1 || (f.start + f.length - 1) > recordLength) {
        layoutErrors.push(`${recordType}.${f.name} has invalid range ${f.start}-${f.start + f.length - 1}`);
        return;
      }
      for (let p = f.start; p < f.start + f.length; p++) {
        if (occupied[p - 1]) layoutErrors.push(`${recordType} position ${p} overlaps ${occupied[p - 1]} and ${f.name}`);
        occupied[p - 1] = f.name;
      }
    });
    const gaps = occupied.map((v, i) => v ? null : i + 1).filter(v => v !== null);
    if (gaps.length) layoutErrors.push(`${recordType} has uncovered positions: ${gaps.join(',')}`);
    return layoutErrors;
  }

  const fieldLayoutErrors = [
    ...validateFieldLayout('TCR0', TCR0_FIELDS, CONFIG.RECORD_LENGTH),
    ...validateFieldLayout('TCR1', TCR1_FIELDS, CONFIG.RECORD_LENGTH),
    ...validateFieldLayout('TCR4', TCR4_FIELDS, CONFIG.RECORD_LENGTH),
    ...validateFieldLayout('TCR5', TCR5_FIELDS, CONFIG.RECORD_LENGTH),
    ...validateFieldLayout('TCR7', TCR7_FIELDS, CONFIG.RECORD_LENGTH)
  ];
  if (fieldLayoutErrors.length) return fail(fieldLayoutErrors);

  // Exact ISS cash baselines taken from the accepted ISS 07 sample. Only
  // fields supplied by testdata (plus business-date-derived fields) are
  // patched. This avoids forcing NNSS defaults into ISS TCR1/TCR5/TCR7.
  const ISS_07_CASH_TEMPLATES = {
    TCR0: '07004198642471796071000Z  74166406249000141377419000000000908000000190384784000000051000840MAR HIA  DEPARTURE A   D DOHA         QA 601100000   9 1000E9125925 2 056246H',
    TCR1: '0701   A0949    000000                                                     8C1SYVISA           00010136000000000000  6249 0    5 1                           000000000  ',
    TCR5: '070546435040490560000000005000063400        0000 000000000000                              000000011938360D0000000006272213000000000000N             0000000000000000 D ',
    TCR7: '070701000241215604020634        194DF4080128390036689DBAAF7A9CB90112800004000003A0A8000000000500000000000000000000000600000000000000000000000000000000                  '
  };

  // Accepted-sample profiles. Each profile carries the complete component
  // sequence actually observed in the supplied UAT files. Dynamic fields are
  // patched by buildSampleProfileRecords(); untouched fields retain their
  // accepted sample bytes instead of being replaced by unrelated defaults.
  const SAMPLE_RECORD_PROFILES = {
    NNSS_STANDARD: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004085658921007865000Z  74126436245621575810281000000000902000000021793784000000021793784Amazon Grocery           Dubai        AE 541100009     1008D0597560   1062450',
      '0501 10         000000                                                          464400000012421124210010000000000007 624510    V 0                           000000000  ',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000                             40010051602         ',
      '0505586215500623396000000026793784          0000 000000000000                    200559AE12000000002813265C0000000000000000000000000000N             4415843314501994 C '
    ]},
    NNSS_ECOM: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004290730080570701000Z  24119916245158277942342100753920902000000005250784000000005250784nocajmansewerage web     Ajman        AE 490000000     1008D0679819 4 0162450',
      '0501 10         000000                                                          000000000515695        0000000000005 624510  0 V 000                         000000000 C',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000V001001462202164069321209882840060192744         ',
      '0505355330277039510000000005250784          0000 000000000000                              000000000262500C0000000000000000000000000000N             4547937355647244 CM'
    ]},
    NNSS_APPLE_PAY: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004085658921007865000Z  74093596245188010920410001599010902000000000500784000000000500784DU Apple Pay             DUBAI        AE 481450266     1008N0458131 4 0162450',
      '0501 11         000000                                                          817604000      817604  0000000000005 624510  0UV10  7640584400266588703866   000000000  ',
      '0504          SD0002                              00000000                  000000000000000000000000   0000000000000000                             40010030273         ',
      '0505385329296404370000000000500784          0000 000000000500                    5902360000000000000045000C0000000000000000000000000000N             4547937354800588 C '
    ]},
    NNSS_CASH: { allowedTypes: ['07', '27'], records: [
      '07004290730080570701000Z  74389296245000138315297000000000902000000050000784000000050000784AL HOSN BRANCH           ABU DHABI UAEAE 601100000     1008N0995625 2 0562452',
      '0701            000000                                                          ADCB           5630    000000000000  6245 0    5 0                           000000000  ',
      '0705346215500762234000000050000784          0000 000000000000                              000000000750000D0000000000000000000000000000N             0000000000000000 C ',
      '070701000260803604020784        7085A3F502163900646DCAB64E211E260112808004800003A0B8000000000500000000000000000000000600000000000000000000000000000000                  '
    ]},
    ISS_CREDIT_STANDARD: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004600312461276953000Z  24414956249049891465216000000000908000000049304784000000012900840TOPSTEP                  123-4567890  US 829960604IL   1000N0049221 4 105331B',
      '0501 10A1193    000000                                                     984SY998300041244   100734840000000000002 624910   U 10  11405207499              000000000 R',
      '0504          SD0002                              00000000DB                0000000000000000           0000000000000000                             40020129729         ',
      '0505345330396729232000000012900840          0000 000000012900                01            000000008766965C0000000006272213000000000000N             4059512968002911 C '
    ]},
    ISS_CREDIT_ECOM: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004600312461976404000   74871156249151570968324100728050908000000004231784000000004231784ALIEXPRESS.COM           Luxembourg   LU 531000000     1000D0135449 4 0153160',
      '0501            000000                                                     969S 000000000522575        0000000000007 6249 0  0 V 000                         000000000  ',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000V001001302413948008918125776300000000000         ',
      '050530530572530663800000004332878400        0000 000000000000                              000000000000000D0000000000000000000000000000N             0000000000000000 CM'
    ]},
    ISS_CREDIT_TRAVEL: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004600312461276953000Z  24021216249155586432175100728050908000000219658784000000219658784AGODA.COM SOTETSU FR     INTERNET     GB 472200000     1000N0508829 4 1053250',
      '0501 10         000000                                                     967S 000000000516964        0000000000007 624910  0 V 000                         000000000 C',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000V001001302514044758533817858440060118979         ',
      '0505465320598166983000000319658784          0000 000000000000                              000000047948700C0000000000000000000000000000N             4390823322856670 C '
    ]},
    ISS_CREDIT_APPLE_PAY: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004600312461276953000Z  74093596249188010906906001599010908000000319658784000000319658784DU Apple Pay      FR     INTERNET     GB 481450266     1008N0425011 4 0153300',
      '0501 10         000000                                                     967S 000000000516964        0000000000007 624910  0 V 000                         000000000 C',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000V001001302514044758533817858440060118979         ',
      '0505465320598166983000000319658784          0000 000000000000                              000000047948700C0000000000000000000000000000N             4390823322856670 C '
    ]},
    ISS_CREDIT_CASH: { allowedTypes: ['07', '27'], records: Object.values(ISS_07_CASH_TEMPLATES) },
    ISS_DEBIT_STANDARD: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004085658923046036000Z  74601006248534540060631000000000905000000006997784000000006997784APPLE.COM/BILL           CORK         IE 581800000     1000N0067800 4 1062480',
      '0501 11         000000                                                     967S 311013057881           0000000000007 524310  0U 10  MQFG5J2Y5BA0             000000000 C',
      '0504          SD0000                              00000000                  000000000000000000000000   0000000000000000                             40010030273         ',
      '0505585242093885595000000006997784          0000 000000006997N999-99999999                 000000001049550C0000000000000000000000000000N             4547937354509189 C '
    ]},
    ISS_DEBIT_ECOM: { allowedTypes: ['05', '06', '25', '26'], records: [
      '05004085658923046036000Z  24692166248103013295252100843860905000000001907784000000000499840AWX*JOY INTERACTIVE      https://is.gdUS 581780918CO   1000N0802330 4 016248B',
      '0501 11A1121    000000                                                     984SY481231000465322        0000000000005 523010  0 V10  WTNG6PMlG1X4atDUvglYA5   000000000  ',
      '0504          SD0002                              00000000                                             0000000000000000                             40010030273         ',
      '0505385230176722329000000000499840          0000 000000000000                              000000000339105C0000000006272213000000000000N             4547937354509189 C '
    ]},
    ISS_DEBIT_CHIP: { allowedTypes: ['05', '25'], records: [
      '05004085658923046036000Z  74332746248521178227284000000000905000000016981784000000385350356THE BIG CHILL            NOIDA        IN 581200000     1000D0109298 1 076248B',
      '0501   A1108    000000                                                     947SYBZW991         63043491000000000000  5211 0    V 0                           000000000  ',
      '0504          SD0000                              00000000                  0000000000000000           0000000000000000                             00000000000         ',
      '0505585211577188569000000385350356          0000 000000000000                              000000003019570C0711530006272213000000000000N             0000000000000000 C ',
      '050700000250730000000356        63BF3412008E0020ABA11EAE9921A7C70112000000000003A00000000000000000                                                    40700700          '
    ]},
    ISS_DEBIT_AIRLINE: { allowedTypes: ['05', '25'], records: [
      '05004085658923046036000Z  74244696248546115233235000000000905000000141000784000000141000784ETIHADAIR   9CL9MT       PAYPAL COM   FR 303492300     1000N0553030 4 1062480',
      '0501 10         000000                                                     967S B6P3FWF4EGWWG  123456780000000000007 532810  0U 10  532515573185             000000000  ',
      '0503          WTAI        MUHAMMAD MR WAQAS   000000AUHEYEOLHEEYEOAUHEYEXLHEEYEXAUH                                 0X     X                 EY  284  285  284  285     ',
      '0504          SD0000                              00000000                  000000000000000000000000   0000000000000000                             40010036958         ',
      '0505465325557630163000000141000784          0000 000000141000N416-69692290       5500060000000000021150000C0000000000000000000000000000N             4547937354429867 C '
    ]},
    ISS_DEBIT_CASH: { allowedTypes: ['07', '27'], records: [
      '07004085658923046036000Z  74166406248000141777419000000000905000000190384784000000050000840MAR HIA  DEPARTURE A   D DOHA         QA 601100000   9 1000E9125925 2 056248H',
      '0701   A0949    000000                                                     8C1SYVISA           00010136000000000000  4350 0    5 1                           000000000  ',
      '070546435040490560000000005000063400        0000 000000000000                              000000011938360D0000000006272213000000000000N             0000000000000000 D ',
      '070701000241215604020634        194DF4080128390036689DBAAF7A9CB90112800004000003A0A8000000000500000000000000000000000600000000000000000000000000000000                  '
    ]}
  };

  Object.entries(ISS_07_CASH_TEMPLATES).forEach(([recordType, record]) => {
    if (record.length !== CONFIG.RECORD_LENGTH) {
      fieldLayoutErrors.push(`${recordType} ISS_07_CASH template length ${record.length} != ${CONFIG.RECORD_LENGTH}`);
    }
  });
  Object.entries(SAMPLE_RECORD_PROFILES).forEach(([profileName, profile]) => {
    profile.records.forEach((record, index) => {
      if (record.length !== CONFIG.RECORD_LENGTH) {
        fieldLayoutErrors.push(`${profileName} record ${index + 1} length ${record.length} != ${CONFIG.RECORD_LENGTH}`);
      }
      if (!/^[0-9]{2}[0-9][0-9]/.test(record.slice(0, 4))) {
        fieldLayoutErrors.push(`${profileName} record ${index + 1} has invalid transaction prefix`);
      }
    });
    const sequence = profile.records.map(record => record.charAt(3)).join('');
    if (!['0145', '0157', '01457', '01345'].includes(sequence)) {
      fieldLayoutErrors.push(`${profileName} has unsupported component sequence ${sequence}`);
    }
  });
  if (fieldLayoutErrors.length) return fail(fieldLayoutErrors);

  function patchTemplateField(record, start, length, rawValue, type, label) {
    let value = rawValue === undefined || rawValue === null ? '' : String(rawValue);
    if (type === 'numeric') {
      if (!/^\d*$/.test(value)) throw new Error(`${label} expects numeric value, got "${value}"`);
      if (value.length > length) throw new Error(`${label} exceeds length ${length}`);
      value = value.padStart(length, '0');
    } else {
      if (value.length > length) throw new Error(`${label} exceeds length ${length}`);
      value = value.padEnd(length, ' ');
    }
    return record.slice(0, start - 1) + value + record.slice(start - 1 + length);
  }

  function applyExplicitPrefixedOverrides(record, fields, transaction, prefix, recordType, excludedNames) {
    let output = record;
    const excluded = new Set(excludedNames || []);
    fields.forEach((field) => {
      if (field.name === 'TXN_CODE' || field.name === 'TC_QUALIFIER' || field.name === 'SEQ_NUMBER' || excluded.has(field.name)) return;
      const inputKey = prefix + field.name;
      if (transaction[inputKey] !== undefined && transaction[inputKey] !== null) {
        output = patchTemplateField(output, field.start, field.length, transaction[inputKey], field.type, `${recordType}.${inputKey}`);
      }
    });
    return output;
  }

  function normalizeTerminalDate(value, dateEngine) {
    if (value === undefined || value === null || String(value).trim() === '') return dateEngine.YYMMDD;
    const raw = String(value).trim();
    if (/^\d{6}$/.test(raw)) return raw;
    const parsed = buildDateEngine(raw);
    if (parsed) return parsed.YYMMDD;
    throw new Error('TERMINAL_TRANSACTION_DATE must be YYMMDD or YYYY-MM-DD');
  }

  function buildIss07CashRecords(args) {
    const { transaction: t, txnType, dateEngine, sourceSequence, desAmountMinorStr,
      srcAmountMinorStr, desCurrency, srcCurrency, cardNo, merchantName,
      merchantCountry, authCode, rootData, buildErrors } = args;

    const authAmountInput = firstSupplied(t, ['AUTHORIZATION_AMOUNT', 'TRANSACTION_AMOUNT']);
    const authCurrencyInput = firstSupplied(t, ['AUTHORIZATION_CURRENCY_CODE', 'TRANSACTION_CURRENCY_CODE']);
    const authAmountMinor = authAmountInput !== undefined
      ? toMinorUnits(authAmountInput, 12, 'AUTHORIZATION_AMOUNT', buildErrors)
      : srcAmountMinorStr;
    const authCurrency = authCurrencyInput !== undefined ? String(authCurrencyInput) : String(srcCurrency);
    const terminalDate = normalizeTerminalDate(firstSupplied(t, ['TERMINAL_TRANSACTION_DATE', 'TCR7_TERMINAL_TRANSACTION_DATE']), dateEngine);

    let tcr0 = ISS_07_CASH_TEMPLATES.TCR0;
    tcr0 = patchTemplateField(tcr0, 1, 2, txnType, 'numeric', 'TCR0.TRANSACTION_TYPE');
    tcr0 = patchTemplateField(tcr0, 5, 19, normalizeAccNumber(cardNo), 'numeric', 'TCR0.CARD_NUMBER');
    tcr0 = patchTemplateField(tcr0, 27, 23,
      generateArn('7', '416640', dateEngine.YDDD, sourceSequence, t.RRN), 'numeric', 'TCR0.ARN');
    tcr0 = patchTemplateField(tcr0, 50, 8, t.MEMBER_ID !== undefined ? t.MEMBER_ID : '00000000', 'numeric', 'TCR0.MEMBER_ID');
    tcr0 = patchTemplateField(tcr0, 58, 4,
      firstSupplied(t, ['PURCHASE_DATE', 'MMDD']) || dateEngine.MMDD,
      'numeric', 'TCR0.PURCHASE_DATE');
    tcr0 = patchTemplateField(tcr0, 62, 12, desAmountMinorStr, 'numeric', 'TCR0.DEST_AMOUNT');
    tcr0 = patchTemplateField(tcr0, 74, 3, desCurrency, 'numeric', 'TCR0.DEST_CURRENCY');
    tcr0 = patchTemplateField(tcr0, 77, 12, srcAmountMinorStr, 'numeric', 'TCR0.SOURCE_AMOUNT');
    tcr0 = patchTemplateField(tcr0, 89, 3, srcCurrency, 'numeric', 'TCR0.SOURCE_CURRENCY');
    tcr0 = patchTemplateField(tcr0, 92, 25, merchantName !== undefined ? merchantName : 'MAR HIA  DEPARTURE A   D', 'alpha', 'TCR0.MERCHANT_NAME');
    tcr0 = patchTemplateField(tcr0, 117, 13, t.MERCHANT_CITY !== undefined ? t.MERCHANT_CITY : 'DOHA', 'alpha', 'TCR0.MERCHANT_CITY');
    tcr0 = patchTemplateField(tcr0, 130, 3, merchantCountry !== undefined ? merchantCountry : 'QA', 'alpha', 'TCR0.MERCHANT_COUNTRY');
    tcr0 = patchTemplateField(tcr0, 133, 4, t.MCC !== undefined ? t.MCC : '6011', 'numeric', 'TCR0.MCC');
    tcr0 = patchTemplateField(tcr0, 137, 5, t.MERCHANT_ZIP !== undefined ? t.MERCHANT_ZIP : '00000', 'alpha', 'TCR0.MERCHANT_ZIP');
    tcr0 = patchTemplateField(tcr0, 152, 6, authCode !== undefined ? authCode : '912592', 'numeric', 'TCR0.AUTH_CODE');
    tcr0 = patchTemplateField(tcr0, 162, 2, resolvePosEntryMode(t, rootData), 'numeric', 'TCR0.POS_ENTRY_MODE');
    tcr0 = patchTemplateField(tcr0, 164, 4,
      firstSupplied(t, ['JULIAN_DATE', 'TCR0_JULIAN_DATE']) || dateEngine.YDDD,
      'numeric', 'TCR0.JULIAN_DATE');

    let tcr1 = ISS_07_CASH_TEMPLATES.TCR1;
    tcr1 = patchTemplateField(tcr1, 1, 2, txnType, 'numeric', 'TCR1.TRANSACTION_TYPE');
    tcr1 = patchTemplateField(tcr1, 118, 4, dateEngine.YDDD, 'numeric', 'TCR1.CURR_CONVERSION_DATE');
    tcr1 = applyExplicitPrefixedOverrides(tcr1, TCR1_FIELDS, t, 'TCR1_', 'TCR1');

    let tcr5 = ISS_07_CASH_TEMPLATES.TCR5;
    tcr5 = patchTemplateField(tcr5, 1, 2, txnType, 'numeric', 'TCR5.TRANSACTION_TYPE');
    tcr5 = patchTemplateField(tcr5, 5, 15,
      firstSupplied(t, ['TRANSACTION_IDENTIFIER', 'TCR5_TRANSACTION_IDENTIFIER']) || generateTransactionIdentifier(dateEngine.YYDDD, sourceSequence),
      'numeric', 'TCR5.TRANSACTION_IDENTIFIER');
    tcr5 = patchTemplateField(tcr5, 20, 12, authAmountMinor, 'numeric', 'TCR5.AUTHORIZED_AMOUNT');
    tcr5 = patchTemplateField(tcr5, 32, 3, authCurrency, 'numeric', 'TCR5.AUTHORIZATION_CURRENCY_CODE');
    tcr5 = applyExplicitPrefixedOverrides(tcr5, TCR5_FIELDS, t, 'TCR5_', 'TCR5');

    let tcr7 = ISS_07_CASH_TEMPLATES.TCR7;
    tcr7 = patchTemplateField(tcr7, 1, 2, txnType, 'numeric', 'TCR7.TRANSACTION_TYPE_CODE');
    tcr7 = patchTemplateField(tcr7, 10, 6, terminalDate, 'numeric', 'TCR7.TERMINAL_TRANSACTION_DATE');
    tcr7 = patchTemplateField(tcr7, 22, 3,
      t.TCR7_TERMINAL_COUNTRY_CODE !== undefined ? t.TCR7_TERMINAL_COUNTRY_CODE : authCurrency,
      'numeric', 'TCR7.TERMINAL_COUNTRY_CODE');
    tcr7 = patchTemplateField(tcr7, 87, 12, authAmountMinor, 'numeric', 'TCR7.CRYPTOGRAM_AMOUNT');
    tcr7 = applyExplicitPrefixedOverrides(tcr7, TCR7_FIELDS, t, 'TCR7_', 'TCR7', ['TERMINAL_TRANSACTION_DATE']);

    return [tcr0, tcr1, tcr5, tcr7];
  }

  function buildSampleProfileRecords(profileName, args) {
    const profile = SAMPLE_RECORD_PROFILES[profileName];
    if (!profile) throw new Error(`Unknown sample record profile ${profileName}`);

    const { transaction: t, txnType, dateEngine, sourceSequence, desAmountMinorStr,
      srcAmountMinorStr, desCurrency, srcCurrency, cardNo, merchantName,
      merchantCountry, authCode, rootData, buildErrors } = args;

    if (!profile.allowedTypes.includes(txnType)) {
      throw new Error(`${profileName} does not support transaction type ${txnType}; allowed: ${profile.allowedTypes.join(', ')}`);
    }

    const records = profile.records.map((template) => {
      const seq = template.charAt(3);
      const rawOverride = t[`TCR${seq}_RECORD`];
      let record = rawOverride !== undefined && rawOverride !== null ? String(rawOverride) : template;
      if (record.length !== CONFIG.RECORD_LENGTH) {
        throw new Error(`${profileName}.TCR${seq}_RECORD must be exactly ${CONFIG.RECORD_LENGTH} characters`);
      }
      record = patchTemplateField(record, 1, 2, txnType, 'numeric', `${profileName}.TCR${seq}.TRANSACTION_TYPE`);
      return record;
    });

    const indexBySequence = {};
    records.forEach((record, index) => { indexBySequence[record.charAt(3)] = index; });

    // TCR0 common transaction values.
    let tcr0 = records[indexBySequence['0']];
    const templateArn = tcr0.slice(26, 49);
    const explicitArn = firstSupplied(t, ['ARN', 'ACQUIRER_REFERENCE_NUMBER']);
    let arn;
    if (explicitArn !== undefined) {
      arn = String(explicitArn);
      if (!/^\d{23}$/.test(arn)) throw new Error(`${profileName}.ARN must contain exactly 23 digits`);
    } else {
      const arnPrefixDigit = String(firstSupplied(t, ['ARN_PREFIX_DIGIT']) || templateArn.slice(0, 1));
      const arnAcquirerBin = String(firstSupplied(t, ['ARN_ACQUIRER_BIN']) || templateArn.slice(1, 7));
      const arnJulianDate = String(firstSupplied(t, ['ARN_JULIAN_DATE']) || dateEngine.YDDD);
      arn = generateArn(arnPrefixDigit, arnAcquirerBin, arnJulianDate, sourceSequence, t.RRN);
    }

    tcr0 = patchTemplateField(tcr0, 5, 19, normalizeAccNumber(cardNo), 'numeric', `${profileName}.CARD_NUMBER`);
    tcr0 = patchTemplateField(tcr0, 27, 23, arn, 'numeric', `${profileName}.ARN`);
    tcr0 = patchTemplateField(tcr0, 58, 4, firstSupplied(t, ['PURCHASE_DATE', 'MMDD']) || dateEngine.MMDD, 'numeric', `${profileName}.PURCHASE_DATE`);
    tcr0 = patchTemplateField(tcr0, 62, 12, desAmountMinorStr, 'numeric', `${profileName}.DES_AMOUNT`);
    tcr0 = patchTemplateField(tcr0, 74, 3, desCurrency, 'numeric', `${profileName}.DES_CURRENCY`);
    tcr0 = patchTemplateField(tcr0, 77, 12, srcAmountMinorStr, 'numeric', `${profileName}.SRC_AMOUNT`);
    tcr0 = patchTemplateField(tcr0, 89, 3, srcCurrency, 'numeric', `${profileName}.SRC_CURRENCY`);
    if (merchantName !== undefined) tcr0 = patchTemplateField(tcr0, 92, 25, merchantName, 'alpha', `${profileName}.MERCHANT_NAME`);
    if (t.MERCHANT_CITY !== undefined) tcr0 = patchTemplateField(tcr0, 117, 13, t.MERCHANT_CITY, 'alpha', `${profileName}.MERCHANT_CITY`);
    if (merchantCountry !== undefined) tcr0 = patchTemplateField(tcr0, 130, 3, merchantCountry, 'alpha', `${profileName}.MERCHANT_COUNTRY`);
    if (t.MCC !== undefined) tcr0 = patchTemplateField(tcr0, 133, 4, t.MCC, 'numeric', `${profileName}.MCC`);
    if (t.MERCHANT_ZIP !== undefined) tcr0 = patchTemplateField(tcr0, 137, 5, t.MERCHANT_ZIP, 'alpha', `${profileName}.MERCHANT_ZIP`);
    if (authCode !== undefined) tcr0 = patchTemplateField(tcr0, 152, 6, authCode, 'numeric', `${profileName}.AUTH_CODE`);
    tcr0 = patchTemplateField(tcr0, 162, 2, resolvePosEntryMode(t, rootData), 'numeric', `${profileName}.POS_ENTRY_MODE`);
    tcr0 = patchTemplateField(tcr0, 164, 4, firstSupplied(t, ['JULIAN_DATE', 'TCR0_JULIAN_DATE']) || dateEngine.YDDD, 'numeric', `${profileName}.JULIAN_DATE`);
    records[indexBySequence['0']] = tcr0;

    if (indexBySequence['1'] !== undefined) {
      records[indexBySequence['1']] = applyExplicitPrefixedOverrides(records[indexBySequence['1']], TCR1_FIELDS, t, 'TCR1_', 'TCR1');
    }
    if (indexBySequence['4'] !== undefined) {
      records[indexBySequence['4']] = applyExplicitPrefixedOverrides(records[indexBySequence['4']], TCR4_FIELDS, t, 'TCR4_', 'TCR4');
    }

    const authAmountInput = firstSupplied(t, ['AUTHORIZATION_AMOUNT', 'TRANSACTION_AMOUNT']);
    const authCurrencyInput = firstSupplied(t, ['AUTHORIZATION_CURRENCY_CODE', 'TRANSACTION_CURRENCY_CODE']);
    const authAmountMinor = authAmountInput !== undefined
      ? toMinorUnits(authAmountInput, 12, `${profileName}.AUTHORIZATION_AMOUNT`, buildErrors)
      : srcAmountMinorStr;
    const authCurrency = authCurrencyInput !== undefined ? String(authCurrencyInput) : String(srcCurrency);

    if (indexBySequence['5'] !== undefined) {
      let tcr5 = records[indexBySequence['5']];
      tcr5 = patchTemplateField(tcr5, 5, 15,
        firstSupplied(t, ['TRANSACTION_IDENTIFIER', 'TCR5_TRANSACTION_IDENTIFIER']) || generateTransactionIdentifier(dateEngine.YYDDD, sourceSequence),
        'numeric', `${profileName}.TRANSACTION_IDENTIFIER`);
      tcr5 = patchTemplateField(tcr5, 20, 12, authAmountMinor, 'numeric', `${profileName}.AUTHORIZED_AMOUNT`);
      tcr5 = patchTemplateField(tcr5, 32, 3, authCurrency, 'numeric', `${profileName}.AUTHORIZATION_CURRENCY_CODE`);
      tcr5 = applyExplicitPrefixedOverrides(tcr5, TCR5_FIELDS, t, 'TCR5_', 'TCR5');
      records[indexBySequence['5']] = tcr5;
    }

    if (indexBySequence['7'] !== undefined) {
      let tcr7 = records[indexBySequence['7']];
      const terminalDate = normalizeTerminalDate(firstSupplied(t, ['TERMINAL_TRANSACTION_DATE', 'TCR7_TERMINAL_TRANSACTION_DATE']), dateEngine);
      tcr7 = patchTemplateField(tcr7, 10, 6, terminalDate, 'numeric', `${profileName}.TERMINAL_TRANSACTION_DATE`);
      if (firstSupplied(t, ['TERMINAL_COUNTRY_CODE', 'TCR7_TERMINAL_COUNTRY_CODE']) !== undefined) {
        tcr7 = patchTemplateField(tcr7, 22, 3,
          firstSupplied(t, ['TERMINAL_COUNTRY_CODE', 'TCR7_TERMINAL_COUNTRY_CODE']),
          'numeric', `${profileName}.TERMINAL_COUNTRY_CODE`);
      }
      tcr7 = patchTemplateField(tcr7, 87, 12,
        firstSupplied(t, ['CRYPTOGRAM_AMOUNT_MINOR', 'TCR7_CRYPTOGRAM_AMOUNT']) || authAmountMinor,
        'numeric', `${profileName}.CRYPTOGRAM_AMOUNT`);
      tcr7 = applyExplicitPrefixedOverrides(tcr7, TCR7_FIELDS, t, 'TCR7_', 'TCR7', ['TERMINAL_TRANSACTION_DATE']);
      records[indexBySequence['7']] = tcr7;
    }

    return records;
  }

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

  function generateTransactionIdentifier(yyddd, sequenceCounter) {
    return String(yyddd) + String(sequenceCounter).padStart(10, '0').slice(-10);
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
  // APPLE PAY ORIGINAL FILE GENERATION
  //
  // This is the working layout supplied in applepay.js. Apple Pay has its
  // own file-level constants and trailer positions, so it is intentionally
  // generated as an Apple Pay-only batch. Existing compact testdata aliases
  // (CARD_NUMBER, NAME, COUNTRY, AUTH, ENTRY_MODE, RRN, AMOUNT, etc.) remain
  // supported; callers do not need a new testdata structure.
  // =======================================================================
  function buildApplePayOriginalFile(rootData, outputPath, effectiveBusinessDate) {
    const L = CONFIG.RECORD_LENGTH;
    const BIN = CONFIG.INSTITUTION.ACQUIRER_BIN;
    const businessDateEngine = buildDateEngine(effectiveBusinessDate);
    if (!businessDateEngine) throw new Error('BUSINESS_DATE must be valid YYYY-MM-DD when supplied');

    const numeric = (value, length, label, padLeft = true) => {
      let textValue = String(value === undefined || value === null ? '' : value);
      if (!/^\d+$/.test(textValue)) throw new Error(`${label} must contain digits only`);
      if (textValue.length > length) throw new Error(`${label} exceeds length ${length}`);
      return padLeft ? textValue.padStart(length, '0') : textValue.padEnd(length, ' ');
    };
    const alpha = (value, length, label) => {
      const textValue = String(value === undefined || value === null ? '' : value);
      if (/[^\x20-\x7E]/.test(textValue) || textValue.length > length) {
        throw new Error(`${label} is invalid or exceeds length ${length}`);
      }
      return textValue.padEnd(length, ' ');
    };
    const amount = (value, length, label) => {
      const amountErrors = [];
      const result = toMinorUnits(value, length, label, amountErrors);
      if (amountErrors.length) throw new Error(amountErrors.join(' | '));
      return result;
    };
    const blank = () => new Array(L).fill(' ');
    const put = (buffer, position, length, value) => {
      const textValue = String(value);
      if (textValue.length !== length) throw new Error(`Position ${position} requires ${length} characters`);
      for (let i = 0; i < length; i++) buffer[position - 1 + i] = textValue[i];
    };
    const field = (buffer, position, length, value, type, label) => {
      put(buffer, position, length, type === 'N' ? numeric(value, length, label) : alpha(value, length, label));
    };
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

    const header = blank();
    field(header, 1, 2, '90', 'N', 'Header code');
    field(header, 3, 6, BIN, 'N', 'Header BIN');
    field(header, 9, 5, businessDateEngine.YYDDD, 'N', 'Header processing date');
    put(header, 14, 65, '     2426800413     0000      000000000000000000784BOMAN      001');

    const records = [];
    let destinationTotal = 0n;
    let sourceTotal = 0n;

    rootData.TRANSACTIONS.forEach((transaction, index) => {
      const tag = `TRANSACTIONS[${index}]`;
      const transactionCode = String(firstSupplied(transaction, ['TRANSACTION_TYPE', 'TXN_TYPE']) || '');
      const cardNumber = firstSupplied(transaction, ['CARD_NO', 'CARD_NUMBER']);
      const destinationAmount = firstSupplied(transaction, ['DES_AMOUNT', 'AMOUNT']);
      const sourceAmount = firstSupplied(transaction, ['SRC_AMOUNT', 'AMOUNT']);
      const destinationCurrency = firstSupplied(transaction, ['DES_CURRENCY', 'CURRENCY_CODE']);
      const sourceCurrency = firstSupplied(transaction, ['SRC_CURRENCY', 'CURRENCY_CODE']);
      const merchantName = firstSupplied(transaction, ['MERCHANT_NAME', 'NAME']) || 'DU Apple Pay';
      const merchantCountry = firstSupplied(transaction, ['MERCHANT_COUNTRY', 'COUNTRY']) || 'AE';
      const entryMode = resolvePosEntryMode(transaction, rootData);
      const transactionDateRaw = firstSupplied(transaction, ['TRANSACTION_DATE']) || effectiveBusinessDate;
      const transactionDate = buildDateEngine(transactionDateRaw);
      if (!transactionDate) throw new Error(`${tag}.TRANSACTION_DATE must be valid YYYY-MM-DD when supplied`);

      const destinationMinor = amount(destinationAmount, 12, `${tag}.DES_AMOUNT`);
      const sourceMinor = amount(sourceAmount, 12, `${tag}.SRC_AMOUNT`);
      const normalizedDestinationCurrency = numeric(destinationCurrency, 3, `${tag}.DES_CURRENCY`);
      const normalizedSourceCurrency = numeric(sourceCurrency, 3, `${tag}.SRC_CURRENCY`);
      const normalizedCard = normalizeAccNumber(cardNumber);
      const seedIndex = Number.isInteger(transaction.__REVERSAL_SOURCE_INDEX) ? transaction.__REVERSAL_SOURCE_INDEX : index;
      const seedTransactionCode = transaction.__REVERSAL_SOURCE_TYPE || transactionCode;
      const baseSeed = [effectiveBusinessDate, seedIndex, seedTransactionCode, normalizedCard].join('|');
      // Deterministic fallback keeps a compact reversal byte-identical to its
      // source transaction outside positions 1-2. Explicit AUTH/AUTH_CODE is
      // still used unchanged when supplied.
      const authorizationCode = firstSupplied(transaction, ['AUTH_CODE', 'AUTH']) || hashDigits(`${baseSeed}|AUTH`, 6);
      const seed = [baseSeed, authorizationCode].join('|');

      const explicitReference = firstSupplied(transaction, ['REFERENCE_NUMBER', 'ARN', 'ACQUIRER_REFERENCE_NUMBER']);
      let referenceNumber;
      if (explicitReference !== undefined) {
        referenceNumber = numeric(explicitReference, 23, `${tag}.REFERENCE_NUMBER`);
      } else if (firstSupplied(transaction, ['RRN']) !== undefined) {
        referenceNumber = generateArn('7', BIN, businessDateEngine.YDDD, index + 1, transaction.RRN);
      } else {
        referenceNumber = hashDigits(seed, 23);
      }

      const transactionIdentifier = numeric(
        firstSupplied(transaction, ['TRANSACTION_IDENTIFIER', 'TCR5_TRANSACTION_IDENTIFIER']) || hashDigits(`${seed}|TID`, 15),
        15,
        `${tag}.TRANSACTION_IDENTIFIER`
      );
      const tokenRequestorId = numeric(
        firstSupplied(transaction, ['TOKEN_REQUESTOR_ID', 'TCR4_TOKEN_REQUESTOR_ID']) || '40010030273',
        11,
        `${tag}.TOKEN_REQUESTOR_ID`
      );
      const panToken = numeric(
        firstSupplied(transaction, ['PAN_TOKEN', 'TOKEN_PAN', 'TCR5_PAN_TOKEN']) || '4547937354800588',
        16,
        `${tag}.PAN_TOKEN`
      );

      const tcr0 = blank();
      field(tcr0, 1, 2, transactionCode, 'N', 'TCR0 transaction code');
      field(tcr0, 3, 1, transaction.TC_QUALIFIER || '0', 'N', 'TCR0 qualifier');
      field(tcr0, 4, 1, '0', 'N', 'TCR0 sequence');
      field(tcr0, 5, 19, normalizedCard, 'N', 'TCR0 card number');
      put(tcr0, 24, 1, 'Z');
      field(tcr0, 27, 23, referenceNumber, 'N', 'TCR0 reference number');
      field(tcr0, 50, 8, transaction.MEMBER_ID || '00159901', 'N', 'TCR0 member ID');
      field(tcr0, 58, 4, firstSupplied(transaction, ['PURCHASE_DATE', 'MMDD']) || transactionDate.MMDD, 'N', 'TCR0 purchase date');
      field(tcr0, 62, 12, destinationMinor, 'N', 'TCR0 destination amount');
      field(tcr0, 74, 3, normalizedDestinationCurrency, 'N', 'TCR0 destination currency');
      field(tcr0, 77, 12, sourceMinor, 'N', 'TCR0 source amount');
      field(tcr0, 89, 3, normalizedSourceCurrency, 'N', 'TCR0 source currency');
      field(tcr0, 92, 25, merchantName, 'A', 'TCR0 merchant name');
      field(tcr0, 117, 13, transaction.MERCHANT_CITY || 'DUBAI', 'A', 'TCR0 merchant city');
      field(tcr0, 130, 3, merchantCountry, 'A', 'TCR0 merchant country');
      field(tcr0, 133, 4, transaction.MCC || '4814', 'N', 'TCR0 MCC');
      field(tcr0, 137, 5, transaction.MERCHANT_POSTAL_CODE || transaction.MERCHANT_ZIP || '50266', 'N', 'TCR0 postal code');
      field(tcr0, 147, 1, transaction.USAGE_CODE || '1', 'N', 'TCR0 usage code');
      field(tcr0, 148, 2, transaction.CHARGEBACK_REASON || '00', 'N', 'TCR0 chargeback reason');
      field(tcr0, 150, 1, transaction.SETTLE_FLAG || '8', 'N', 'TCR0 settle flag');
      put(tcr0, 151, 1, transaction.PAYMENT_SERVICE_INDICATOR || 'N');
      field(tcr0, 152, 6, authorizationCode, 'N', 'TCR0 authorization code');
      field(tcr0, 158, 1, transaction.POS_TERMINAL || '1', 'N', 'TCR0 POS terminal');
      field(tcr0, 160, 1, transaction.CARD_ID || '4', 'N', 'TCR0 card ID');
      field(tcr0, 162, 2, entryMode, 'N', 'TCR0 entry mode');
      field(tcr0, 164, 4, firstSupplied(transaction, ['CENTRAL_DATE', 'JULIAN_DATE']) || transactionDate.YDDD, 'N', 'TCR0 central date');
      put(tcr0, 168, 1, transaction.REIMBURSEMENT_ATTRIBUTE || ((transactionCode === '07' || transactionCode === '27') ? 'H' : '0'));

      const tcr1 = blank();
      field(tcr1, 1, 2, transactionCode, 'N', 'TCR1 transaction code');
      field(tcr1, 3, 1, transaction.TC_QUALIFIER || '0', 'N', 'TCR1 qualifier');
      field(tcr1, 4, 1, '1', 'N', 'TCR1 sequence');
      field(tcr1, 6, 2, transaction.TOKEN_ASSURANCE_METHOD || '11', 'N', 'TCR1 token assurance');
      field(tcr1, 17, 6, '000000', 'N', 'TCR1 chargeback reference');
      field(tcr1, 81, 15, transaction.CARD_ACCEPTOR_ID || '817604000', 'A', 'TCR1 card acceptor ID');
      field(tcr1, 96, 8, transaction.TERMINAL_ID || '817604', 'A', 'TCR1 terminal ID');
      field(tcr1, 104, 12, '0', 'N', 'TCR1 reimbursement fee');
      put(tcr1, 116, 1, transaction.MAIL_PHONE_INDICATOR || '5');
      field(tcr1, 118, 4, transaction.CONVERSION_DATE || transactionDate.YDDD, 'N', 'TCR1 conversion date');
      put(tcr1, 122, 2, transaction.ADDITIONAL_TOKEN_RESPONSE || '10');
      put(tcr1, 126, 1, transaction.SERVICE_DEVELOPMENT_FIELD || '0');
      put(tcr1, 127, 1, transaction.AVS_RESPONSE_CODE || 'U');
      put(tcr1, 128, 1, transaction.AUTHORIZATION_SOURCE || 'V');
      put(tcr1, 129, 1, transaction.PURCHASE_ID_FORMAT || '1');
      put(tcr1, 130, 1, transaction.ACCOUNT_SELECTION || '0');
      field(tcr1, 133, 25, transaction.PURCHASE_IDENTIFIER || hashDigits(`${seed}|PID`, 22), 'A', 'TCR1 purchase identifier');
      field(tcr1, 158, 9, '0', 'N', 'TCR1 cashback amount');

      const tcr4 = blank();
      field(tcr4, 1, 2, transactionCode, 'N', 'TCR4 transaction code');
      field(tcr4, 3, 1, transaction.TC_QUALIFIER || '0', 'N', 'TCR4 qualifier');
      field(tcr4, 4, 1, '4', 'N', 'TCR4 sequence');
      put(tcr4, 15, 2, 'SD');
      field(tcr4, 17, 4, '0002', 'N', 'TCR4 network ID');
      field(tcr4, 51, 8, '0', 'N', 'TCR4 surcharge');
      field(tcr4, 77, 8, '0', 'N', 'TCR4 additional fee 1');
      field(tcr4, 85, 8, '0', 'N', 'TCR4 additional fee 2');
      field(tcr4, 93, 8, '0', 'N', 'TCR4 discount');
      field(tcr4, 104, 8, '0', 'N', 'TCR4 surcharge currency');
      field(tcr4, 112, 8, '0', 'N', 'TCR4 FX fee');
      field(tcr4, 149, 11, tokenRequestorId, 'N', 'TCR4 token requestor ID');

      const authorizedAmount = firstSupplied(transaction, ['AUTHORIZED_AMOUNT', 'AUTHORIZATION_AMOUNT', 'TRANSACTION_AMOUNT']) || '5.00';
      const totalAuthorizedAmount = firstSupplied(transaction, ['TOTAL_AUTHORIZED_AMOUNT']) || authorizedAmount;
      const authorizationCurrency = firstSupplied(transaction, ['AUTHORIZATION_CURRENCY', 'AUTHORIZATION_CURRENCY_CODE', 'TRANSACTION_CURRENCY_CODE']) || normalizedDestinationCurrency;

      const tcr5 = blank();
      field(tcr5, 1, 2, transactionCode, 'N', 'TCR5 transaction code');
      field(tcr5, 3, 1, transaction.TC_QUALIFIER || '0', 'N', 'TCR5 qualifier');
      field(tcr5, 4, 1, '5', 'N', 'TCR5 sequence');
      field(tcr5, 5, 15, transactionIdentifier, 'N', 'TCR5 transaction identifier');
      field(tcr5, 20, 12, amount(authorizedAmount, 12, `${tag}.AUTHORIZED_AMOUNT`), 'N', 'TCR5 authorized amount');
      field(tcr5, 32, 3, authorizationCurrency, 'N', 'TCR5 authorization currency');
      field(tcr5, 45, 2, '00', 'N', 'TCR5 multiple clearing sequence');
      field(tcr5, 47, 2, '00', 'N', 'TCR5 multiple clearing count');
      field(tcr5, 50, 12, amount(totalAuthorizedAmount, 12, `${tag}.TOTAL_AUTHORIZED_AMOUNT`), 'N', 'TCR5 total authorized amount');
      field(tcr5, 82, 10, transaction.MERCHANT_VERIFICATION_VALUE || '5902360000', 'N', 'TCR5 merchant verification value');
      field(tcr5, 92, 15, transaction.INTERCHANGE_FEE_AMOUNT || '45000', 'N', 'TCR5 interchange fee');
      put(tcr5, 107, 1, transaction.INTERCHANGE_FEE_SIGN || 'C');
      field(tcr5, 108, 8, '0', 'N', 'TCR5 source/base exchange rate');
      field(tcr5, 116, 8, '0', 'N', 'TCR5 base/destination exchange rate');
      field(tcr5, 124, 12, '0', 'N', 'TCR5 optional issuer ISA amount');
      put(tcr5, 136, 2, transaction.PRODUCT_ID || 'N ');
      field(tcr5, 150, 16, panToken, 'N', 'TCR5 PAN token');
      put(tcr5, 167, 1, transaction.RESERVED_INDICATOR || 'C');

      [tcr0, tcr1, tcr4, tcr5].forEach((buffer) => records.push(buffer.join('')));
      destinationTotal += BigInt(destinationMinor);
      sourceTotal += BigInt(sourceMinor);
    });

    const buildTrailer = (recordCode) => {
      const buffer = blank();
      field(buffer, 1, 2, recordCode, 'N', 'Trailer code');
      field(buffer, 3, 1, '0', 'N', 'Trailer qualifier');
      field(buffer, 4, 1, '0', 'N', 'Trailer sequence');
      field(buffer, 5, 6, BIN, 'N', 'Trailer BIN');
      field(buffer, 11, 5, businessDateEngine.YYDDD, 'N', 'Trailer date');
      field(buffer, 16, 15, destinationTotal.toString(), 'N', 'Trailer destination total');
      field(buffer, 31, 12, rootData.TRANSACTIONS.length, 'N', 'Trailer monetary count');
      field(buffer, 43, 6, rootData.BATCH_NUMBER || '000001', 'N', 'Trailer batch number');
      field(buffer, 49, 12, records.length + 2, 'N', 'Trailer TCR count');
      field(buffer, 61, 6, '0', 'N', 'Trailer reserved 1');
      field(buffer, 75, 9, rootData.TRANSACTIONS.length + 2, 'N', 'Trailer transaction count');
      field(buffer, 84, 18, '0', 'N', 'Trailer reserved 2');
      field(buffer, 102, 15, sourceTotal.toString(), 'N', 'Trailer source total');
      field(buffer, 117, 45, '0', 'N', 'Trailer reserved 3');
      return buffer.join('');
    };

    const allLines = [header.join(''), ...records, buildTrailer('91'), buildTrailer('92')];
    allLines.forEach((record, index) => {
      if (record.length !== L) throw new Error(`Apple Pay line ${index + 1} length ${record.length}; expected ${L}`);
    });
    if (allLines.length !== 1 + rootData.TRANSACTIONS.length * 4 + 2) {
      throw new Error('Apple Pay record-count validation failed');
    }

    const fileContent = allLines.join('\r\n') + '\r\n';
    const directory = path.dirname(outputPath);
    if (directory && !fs.existsSync(directory)) fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(outputPath, fileContent, { encoding: 'ascii' });
    if (fs.readFileSync(outputPath, 'ascii') !== fileContent) throw new Error('Apple Pay read-back verification failed');

    console.log('success:', true);
    console.log('mode:', 'ORIGINAL_APPLE_PAY');
    console.log('filePath:', outputPath);
    console.log('businessDate:', effectiveBusinessDate);
    console.log('transactionCount:', rootData.TRANSACTIONS.length);
    console.log('recordProfiles:', rootData.TRANSACTIONS.map((transaction) => resolveRecordProfile(transaction, rootData)).join(','));
    console.log('detailRecordCounts:', rootData.TRANSACTIONS.map(() => 4).join(','));
    console.log('totalLineCount:', allLines.length);

    global.retvalue = outputPath;
    return 'Success. Apple Pay file generated successfully. ' + outputPath;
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
      const recordProfile = resolveRecordProfile(t, data);

      if (!CONFIG.VALID_TXN_TYPES.includes(String(transactionType))) {
        errs.push(`${tag}.TRANSACTION_TYPE "${transactionType}" is invalid (expected one of ${CONFIG.VALID_TXN_TYPES.join(', ')})`);
      }
      if (!CONFIG.VALID_RECORD_PROFILES.includes(recordProfile)) {
        errs.push(`${tag}.RECORD_PROFILE "${recordProfile}" is invalid (expected one of ${CONFIG.VALID_RECORD_PROFILES.join(', ')})`);
      }
      if (SAMPLE_RECORD_PROFILES[recordProfile] &&
          !SAMPLE_RECORD_PROFILES[recordProfile].allowedTypes.includes(String(transactionType))) {
        errs.push(`${tag}.RECORD_PROFILE ${recordProfile} does not support transaction type ${transactionType}`);
      }
      const posEntryMode = resolvePosEntryMode(t, data);
      if (!CONFIG.VALID_POS_ENTRY_MODES.includes(posEntryMode)) {
        errs.push(`${tag}.ENTRY_MODE is missing or invalid (supported codes: 01, 05, 07, 10; aliases: ECOM, POS)`);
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

    // Apple Pay uses the dedicated file-level layout supplied in applepay.js.
    // Mixing it with other products would make the single header/trailer pair
    // ambiguous, so fail explicitly instead of silently writing an invalid
    // hybrid file.
    const resolvedProfiles = data.TRANSACTIONS.map((transaction) => resolveRecordProfile(transaction, data));
    const applePayCount = resolvedProfiles.filter((profile) => profile === 'NNSS_APPLE_PAY' || profile === 'ISS_CREDIT_APPLE_PAY').length;
    if (applePayCount > 0 && applePayCount !== data.TRANSACTIONS.length) {
      return fail('Apple Pay and non-Apple Pay transactions cannot be mixed in one file because their header/trailer layouts differ');
    }
    if (applePayCount === data.TRANSACTIONS.length) {
      return buildApplePayOriginalFile(data, outputPath, effectiveBusinessDate);
    }

    // ---------------------------------------------------------------------
    // BUILD TRANSACTION RECORDS - exactly four components per transaction.
    // ---------------------------------------------------------------------
    const detailLines = [];
    const generatedGroups = [];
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

      const sourceSequence = Number.isInteger(t.__REVERSAL_SOURCE_INDEX)
        ? t.__REVERSAL_SOURCE_INDEX + 1
        : idx + 1;
      const recordProfile = resolveRecordProfile(t, data);

      if (SAMPLE_RECORD_PROFILES[recordProfile]) {
        try {
          const profileRecords = buildSampleProfileRecords(recordProfile, {
            transaction: t,
            txnType,
            dateEngine,
            sourceSequence,
            desAmountMinorStr,
            srcAmountMinorStr,
            desCurrency,
            srcCurrency,
            cardNo,
            merchantName,
            merchantCountry,
            authCode,
            rootData: data,
            buildErrors
          });
          detailLines.push(...profileRecords);
          generatedGroups.push({ profile: recordProfile, records: profileRecords });
        } catch (e) {
          buildErrors.push(e.message);
        }
        return;
      }

      const tcr4Values = prefixedOverrides(t, 'TCR4_', CONFIG.TCR4_DEFAULTS);
      const tcr5Values = prefixedOverrides(t, 'TCR5_', CONFIG.TCR5_DEFAULTS);
      const tcr7Values = prefixedOverrides(t, 'TCR7_', CONFIG.TCR7_DEFAULTS);

      const ctx = Object.assign(
        {},
        CONFIG.TCR0_DEFAULTS,
        CONFIG.TCR1_DEFAULTS,
        tcr4Values,
        tcr5Values,
        tcr7Values,
        {
        TRANSACTION_TYPE: txnType,
        SEQ_NUMBER_TCR0: t.TC_SEQ_NUMBER_TCR0 !== undefined ? t.TC_SEQ_NUMBER_TCR0 : CONFIG.TCR0_DEFAULTS.SEQ_NUMBER,
        SEQ_NUMBER_TCR1: CONFIG.TCR1_DEFAULTS.SEQ_NUMBER,
        TC_QUALIFIER: t.TC_QUALIFIER !== undefined ? String(t.TC_QUALIFIER) : CONFIG.TCR0_DEFAULTS.TC_QUALIFIER,
        ACC_NUMBER: normalizeAccNumber(cardNo),
        ARN: generateArn(
          '7',
          CONFIG.INSTITUTION.ACQUIRER_BIN,
          dateEngine.YDDD,
          sourceSequence,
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
        T1_RESERVED: CONFIG.TCR1_DEFAULTS.RESERVED,
        TCR5_TRANSACTION_IDENTIFIER: t.TCR5_TRANSACTION_IDENTIFIER !== undefined
          ? String(t.TCR5_TRANSACTION_IDENTIFIER)
          : generateTransactionIdentifier(dateEngine.YYDDD, sourceSequence),
        TCR5_AUTHORIZED_AMOUNT: t.TCR5_AUTHORIZED_AMOUNT !== undefined
          ? String(t.TCR5_AUTHORIZED_AMOUNT)
          : srcAmountMinorStr,
        TCR5_AUTHORIZATION_CURRENCY_CODE: t.TCR5_AUTHORIZATION_CURRENCY_CODE !== undefined
          ? String(t.TCR5_AUTHORIZATION_CURRENCY_CODE)
          : String(srcCurrency),
        TCR7_TERMINAL_TRANSACTION_DATE: t.TCR7_TERMINAL_TRANSACTION_DATE !== undefined
          ? String(t.TCR7_TERMINAL_TRANSACTION_DATE)
          : dateEngine.YYMMDD,
        TCR7_CRYPTOGRAM_AMOUNT: t.TCR7_CRYPTOGRAM_AMOUNT !== undefined
          ? String(t.TCR7_CRYPTOGRAM_AMOUNT)
          : srcAmountMinorStr
      });

      try {
        const tcr0 = buildFixedWidthRecord('TCR0', TCR0_FIELDS, ctx, CONFIG.RECORD_LENGTH);
        const tcr1 = buildFixedWidthRecord('TCR1', TCR1_FIELDS, ctx, CONFIG.RECORD_LENGTH);
        const tcr5 = buildFixedWidthRecord('TCR5', TCR5_FIELDS, ctx, CONFIG.RECORD_LENGTH);

        if (txnType === '07' || txnType === '27') {
          const tcr7 = buildFixedWidthRecord('TCR7', TCR7_FIELDS, ctx, CONFIG.RECORD_LENGTH);
          detailLines.push(tcr0, tcr1, tcr5, tcr7);
          generatedGroups.push({ profile: 'NNSS', records: [tcr0, tcr1, tcr5, tcr7] });
        } else {
          const tcr4 = buildFixedWidthRecord('TCR4', TCR4_FIELDS, ctx, CONFIG.RECORD_LENGTH);
          detailLines.push(tcr0, tcr1, tcr4, tcr5);
          generatedGroups.push({ profile: 'NNSS', records: [tcr0, tcr1, tcr4, tcr5] });
        }
      } catch (e) {
        buildErrors.push(e.message);
      }
    });

    if (buildErrors.length) return fail(buildErrors);

    // ---------------------------------------------------------------------
    // TOTALS (used by both trailer records). Logical transaction totals do
    // not count individual components; physical recordCount is profile-driven.
    // ---------------------------------------------------------------------
    const txnCount = data.TRANSACTIONS.length;
    const recordCount = detailLines.length;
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
    generatedGroups.forEach((generatedGroup, groupIndex) => {
      const group = generatedGroup.records;
      const txnType = group[0] ? group[0].slice(0, 2) : '';
      const actualSequence = group.map(line => line.charAt(3)).join('');
      const expectedSequence = generatedGroup.profile === 'NNSS'
        ? ((txnType === '07' || txnType === '27') ? '0157' : '0145')
        : SAMPLE_RECORD_PROFILES[generatedGroup.profile].records.map(line => line.charAt(3)).join('');
      if (actualSequence !== expectedSequence) {
        structuralErrors.push(`Transaction ${groupIndex + 1} component sequence "${actualSequence}" does not match expected "${expectedSequence}" for ${generatedGroup.profile}`);
      }
      if (!group.every(line => line.slice(0, 2) === txnType)) {
        structuralErrors.push(`Transaction ${groupIndex + 1} contains mismatched transaction codes`);
      }
    });
    if (generatedGroups.length !== txnCount) {
      structuralErrors.push(`Generated transaction group count ${generatedGroups.length} does not match input count ${txnCount}`);
    }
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
    console.log('recordProfiles:', generatedGroups.map(group => group.profile).join(','));
    console.log('detailRecordCounts:', generatedGroups.map(group => group.records.length).join(','));
    console.log('totalLineCount:', allLines.length);
    
    global.retvalue = outputPath;

    return 'Success. File generated successfully. ' + outputPath;

  } catch (e) {
    return fail([e && e.message ? e.message : String(e)]);
  }
})
