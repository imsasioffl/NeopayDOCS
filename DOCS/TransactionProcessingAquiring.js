(async function (page, reqElement, xpathval, testdata, timeoutsec) {
try {

    /* =====================================================================
     * TRANSACTION INPUT FILE GENERATOR
     * ---------------------------------------------------------------------
     * Sources supported : POS 5.3 (TSYS PRIME EDC file), CC Avenue,
     *                      Cybersource, DCF, Etisalat
     * Transactions       : SALE, REFUND, ATM / CASH WITHDRAWAL (POS 5.3 only)
     *
     * Field positions below were derived and verified two ways:
     *   1. specdoc.docx  -> "Electronic Data Capture (POS 5.3) File" spec
     *      (FH / BH / TX / BT / FT record tables), and
     *      DCF_m_mpgs_256_4_4_3.pdf -> "Mastercard Gateway Draft Capture
     *      File Specification" (6200 / 6220 / 6240 record tables).
     *   2. Every position was cross-checked byte-by-byte against the
     *      successful reference files supplied (TYSEXTRACT_*, MIGSINPUT_*,
     *      ETISINPUT_*, CYBS*). Where spec and reference agreed, the spec
     *      position is used. No disagreement was found for the fields
     *      implemented here.
     *
     * ASSUMPTION (Cybersource): the "3300…" extract used by Cybersource is
     * a proprietary Mashreq/TSYS clearing extract, not a document that was
     * supplied in parseable form (only raw successful files were given).
     * Only the Amount, Acquirer/Merchant ID and Transaction Date could be
     * reliably & generically anchored across samples. All other ~150
     * positions in that block are therefore preserved verbatim from the
     * matching successful reference template rather than being invented,
     * per the "do not modify successful reference-file formatting
     * unnecessarily" rule. No successful Cybersource REFUND sample existed
     * in the supplied reference files, so REFUND is generated on a
     * best-effort basis (SALE template + Transaction-Type/Amount patch)
     * and should be validated against a real successful Cybersource
     * refund extract before production use.
     * ===================================================================== */

    // --------------------------------------------------------------
    // Generic helpers
    // --------------------------------------------------------------
    const CRLF = '\r\n';

    const padL = (val, len, ch = '0') => String(val == null ? '' : val).slice(0, len).padStart(len, ch);
    const padR = (val, len, ch = ' ') => String(val == null ? '' : val).slice(0, len).padEnd(len, ch);

    function getField(obj, keys, fallback) {
        for (const k of keys) {
            if (obj && obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
                return obj[k];
            }
        }
        return fallback;
    }

    // Converts a major-unit amount (e.g. 10.5) into a zero padded minor-unit
    // string (e.g. "000000001050" for len 12). All sources in the reference
    // files use 2 implied decimals.
    function amountToMinor(amount, len) {
        const num = Number(amount);
        if (amount === undefined || amount === null || String(amount).trim() === '' || isNaN(num) || num < 0) {
            throw new Error(`Invalid amount supplied: "${amount}"`);
        }
        return padL(Math.round(num * 100), len);
    }

    // Normalises a business date supplied as 'YYYY-MM-DD', 'DD/MM/YYYY',
    // 'YYYYMMDD' or a Date object.
    function parseBizDate(input) {
        let d;
        if (input instanceof Date) {
            d = input;
        } else {
            const s = String(input || '').trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
                d = new Date(s + 'T00:00:00');
            } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
                const [dd, mm, yyyy] = s.split('/');
                d = new Date(`${yyyy}-${mm}-${dd}T00:00:00`);
            } else if (/^\d{8}$/.test(s)) {
                d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00`);
            } else {
                throw new Error(`Unrecognised Business Date format: "${input}". Use YYYY-MM-DD, DD/MM/YYYY or YYYYMMDD.`);
            }
        }
        if (isNaN(d.getTime())) throw new Error(`Invalid Business Date: "${input}"`);
        const yyyy = String(d.getFullYear());
        const yy = yyyy.slice(2);
        const mm = padL(d.getMonth() + 1, 2);
        const dd = padL(d.getDate(), 2);
        return { yyyy, yy, mm, dd, YYYYMMDD: `${yyyy}${mm}${dd}`, YYMMDD: `${yy}${mm}${dd}`, MMDD: `${mm}${dd}` };
    }

    function nowHHMMSS(offsetSeconds = 0) {
        const d = new Date(Date.now() + offsetSeconds * 1000);
        return padL(d.getHours(), 2) + padL(d.getMinutes(), 2) + padL(d.getSeconds(), 2);
    }

    function randDigits(len) {
        let out = '';
        for (let i = 0; i < len; i++) out += Math.floor(Math.random() * 10);
        return out;
    }

    // Overlay `value` onto `line` at 1-based inclusive [start,end], preserving
    // everything outside that range exactly as in the template.
    function patch(line, start, end, value, justify = 'left', padChar = ' ') {
        const len = end - start + 1;
        const seg = justify === 'right' ? padL(value, len, padChar) : padR(value, len, padChar);
        return line.slice(0, start - 1) + seg + line.slice(end);
    }

    // --------------------------------------------------------------
    // Input validation
    // --------------------------------------------------------------
    // testdata may arrive already parsed (an object) or as a raw JSON
    // string, depending on the calling engine - accept either without
    // altering any of the logic below, which continues to work off the
    // parsed `data` object exactly as it previously worked off `testdata`.
    let data;
    if (testdata && typeof testdata === 'object') {
        data = testdata;
    } else if (typeof testdata === 'string' && testdata.trim() !== '') {
        try {
            data = JSON.parse(testdata);
        } catch (parseErr) {
            throw new Error(`testdata is required and must be valid JSON: ${parseErr.message}`);
        }
        if (!data || typeof data !== 'object') {
            throw new Error('testdata is required.');
        }
    } else {
        throw new Error('testdata is required.');
    }

    const SOURCE = String(getField(data, ['SOURCE', 'Source', 'source'], '')).trim().toUpperCase();
    let TRANSACTION = String(getField(data, ['TRANSACTION', 'Transaction', 'transaction'], '')).trim().toUpperCase();
    // Normalise common variants of the ATM transaction name to the internal 'ATM' key.
    if (/^ATM([\s/]*CASH[\s-]*WITHDRAWAL)?$/.test(TRANSACTION) || /^CASH[\s-]*WITHDRAWAL$/.test(TRANSACTION)) {
        TRANSACTION = 'ATM';
    }
    const NO_OF_RECORDS = parseInt(getField(data, ['NO_OF_RECORDS', 'NoOfRecords', 'no_of_records'], ''), 10);

    if (!SOURCE) throw new Error('Mandatory input missing: SOURCE.');
    if (!TRANSACTION) throw new Error('Mandatory input missing: TRANSACTION.');
    if (!Number.isInteger(NO_OF_RECORDS) || NO_OF_RECORDS < 1) {
        throw new Error('Mandatory input missing/invalid: NO_OF_RECORDS must be a positive integer.');
    }

    const DEFAULT_MC_PAN = '5185732890000015';   // MasterCard test PAN (from reference files)
    const DEFAULT_VISA_PAN = '4761731000000027';  // Visa test PAN (from reference files)

    // =====================================================================
    // SECTION A - POS 5.3 / CC AVENUE  (shared TSYS PRIME EDC file engine)
    // =====================================================================

    // Verified templates lifted verbatim from successful reference files.
    // Only the positions listed in DYNAMIC_TX_FIELDS below are patched.
    const POS53_TEMPLATES = {
        SALE: {
            src: 'POSISRC',
            tx: 'TXVO014085658928783096   000031022606261140070000000000000000003600000000000000332720000043113510128601000098040011000000000000431135501100000000000000000000000000000    784                                                                  784D00000000007 00000 00000000000000000000000        000000000   0   0               0 0 0         0       0         0                                   0                               00000000000000000000                              0                                                               000                                                                                                                                                  000000000010000000000000000000000        000000000000000000000000000000000000000000000000           454899     00000454899                   61113-29504                             00000000000POSISRC       50310                    000000000000000000000000                                          00000000                                                  0000029504                                        784                                N001000304319   10128601                        0    MBCSNK001000304319                       R                      10',
            is: 'ISVI070100626074007I12006114007I130040626I150040626I19003784I22003011I2500201I3900200I43040LEGAL8360      AE                     AEI520010I60012040011000000'
        },
        REFUND: {
            src: 'POSISRC',
            tx: 'TXVO094290730042154958   000230112606261049080000000000000000003800000000000000044371000043111910128601000094041011000000000000431119505100000000000000000000000000000    784                                                                  784D00000000007 00000 20000020260626E0F8C878422809833A1AA6C8C02153900CD811056CAD7D8F80112008004800003A0B8020         0 10011203A0B802                    0                               A175E71B038200003030000000003800784000000000000   0                                                               000                                                                                                                                               201000000000018000000000000000000000        000000000000000000000000000000000000000000000000           454899     00000454899                   61061-29487                             00000000000POSISRC       50311                    000000000000000000000000                                          00000000                                                  0000029487                                        784                                N001000304319   10128601                        0    MBCSNK001000304319                       R                      10',
            is: 'ISVI070100626064908I12006104908I130040626I150040626I19003784I22003051I2500200I3900200I43040LEGAL8360      AE                     AEI520011I60012041011000000'
        },
        ATM: {
            src: 'ATMSRC',
            tx: 'TXVO04490070603          0002300925112612303300000000000000005026000000000000001521252628509211SDU9920 004271241009000000002628509211805100000000000030533030633538400BMF6784E                                                                 784D00000000366 00000 0100000125112660402078400000000A7DC8418000718000FA9EB8B0DA217F90112800004800003A080000         0 10011203A08000                    0                               00000000000000000000000000500000784000000000000   0                                                               000                                                                                                                                               201000000000004C00000002600000000000        000000000000000000000000000000000000000000000000           454899     06111111118         7463602183-3067928212                             00000000000ATMSRC        60111                    000000000000000000000000                                          00000000305330306335384                                   3067928212                                        784                                N10009920       SDU9920                         0    VSASNK10009920                           R                      10',
            is: 'ISVI070101126083033I12006123033I130041126I150041123I19003784I22003051I2500200I3900200I430407849920-GRAND MILLENIUMDUBAI          AEI44001XI520011I60012241009000000'
        }
    };

    const CCAVE_TEMPLATES = {
        SALE: {
            src: 'CCAVESRC',
            tx: 'TXMO015185732890000015   000027122606251441270000000000000000000100000000000000      000043103221099556162655035100000600000000431032181X00000000000000000000000000000    784                     5                                            784D00000000001 00000 00000000000000000000000        000000000   0   0               0 0 0         0       0         0                                   0                               00000000000000000000                           0022kBI6XafdIKS4cFo8vreWvTVh6c2L                                   000                                                                                                                                                  000000000003000000000000000000000        000000000000000000000000000000000000000000000000           003729     00000454899               2448788-1195748                             00000000000CCAVESRC      56910                    000000000000000000000000                                          00000000                                                  0001195748                                        784                                N000008209603   21099556                        0    MCCSNK000008209603                       R                      10',
            is: 'ISMI070100625144127I12006144127I130040625I150040315I19003784I220040120I2500201I3900200I43040mashuaeecom            Dubai          AEI44001UI4804966450101202369892c7de-01aa-4fd7-b9d5-c9a253fdcb57I520010I6102610351000006000000000000000'
        },
        REFUND: {
            src: 'CCAVESRC',
            tx: 'TXMO095185732890000015   000027122606301553160000000000000000007100000000000000      000043147021099556162704035100000600000000431470181X00000000000000000000000000000    784                     7                                            784D00000000001 00000 20000000000000000000000        000000000   0   0               0 0 0         0       0         0                                   0                               00000000000000000000                              0                                                               000                                                                                                                                                  000000000018000000000000000000000        000000000000000000000000000000000000000000000000           003729     00000454899               2451121-1196732                             00000000000CCAVESRC      56910                    000000000000000000000000                                          00000000                                                  0001196732                                        784                                N000008209603   21099556                        0    MCCSNK000008209603                       R                      10',
            is: 'ISMI070100702112126I12006112126I130040702I150040702I19003784I220040120I2500201I3900200I43040mashuaeecom            Dubai          AEI48012T4207210    I520010I6102610351000006000000000000000I63012MCC0000OH000'
        }
    };

    // Field positions verified against specdoc.docx "Record Layout: Transaction
    // Detail (TX)" table (1-based, inclusive).
    const TX_POS = {
        TXN_IDENTIFIER: [4, 4],          // 'O' = original
        TXN_CODE: [5, 6],                // '01' sale, '04' ATM cash, '09' credit/refund
        CARD_NUMBER: [7, 25],
        TXN_DATE: [34, 39],              // YYMMDD
        TXN_TIME: [40, 45],              // HHMMSS
        TXN_AMOUNT: [56, 67],
        TERMINAL_ID: [96, 103],
        STAN: [104, 109],
        MCC: [894, 897],
        ORIGINAL_ACQ_LOG_SERNO: [1063, 1072]   // used to carry "Original Txn" for REFUND
    };

    function buildPOS53TxIsPair(templatePair, fields) {
        let tx = templatePair.tx;
        tx = patch(tx, ...TX_POS.CARD_NUMBER, padR(fields.cardNumber, 19), 'left');
        tx = patch(tx, ...TX_POS.TXN_DATE, fields.bd.YYMMDD, 'left');
        tx = patch(tx, ...TX_POS.TXN_TIME, fields.txnTime, 'left');
        tx = patch(tx, ...TX_POS.TXN_AMOUNT, amountToMinor(fields.amount, 12), 'right');
        // Terminal ID is mandatory for SALE/ATM but optional for REFUND; when
        // not supplied, leave the template's original terminal ID untouched
        // rather than blanking it out.
        if (fields.terminalId) tx = patch(tx, ...TX_POS.TERMINAL_ID, padR(fields.terminalId, 8), 'left');
        tx = patch(tx, ...TX_POS.STAN, fields.stan, 'right');
        if (fields.mcc) tx = patch(tx, ...TX_POS.MCC, padL(fields.mcc, 4), 'right');
        if (fields.originalTxn) {
            tx = patch(tx, ...TX_POS.ORIGINAL_ACQ_LOG_SERNO, padL(fields.originalTxn, 10), 'right');
        }

        // IS record: business date/time are re-stamped; every other ISO tag
        // (currency, POS entry mode, response code, card acceptor name/city/
        // country, etc.) is preserved verbatim from the successful template.
        // Only the ISO tag date/time values (I12 = local time, I13/I15 = local
        // date) are re-stamped; every other tag (currency, POS entry mode,
        // response code, card acceptor name/city/country, etc.) is preserved
        // verbatim from the successful template.
        const is = templatePair.is
            .replace(/I12006\d{6}/, `I12006${fields.txnTime}`)
            .replace(/I13004\d{4}/, `I13004${fields.bd.MMDD}`)
            .replace(/I15004\d{4}/, `I15004${fields.bd.MMDD}`);

        return { tx, is };
    }

    function buildPOS53File(transaction, testdata, opts) {
        const templates = opts.templates;
        const tpl = templates[transaction];
        if (!tpl) {
            throw new Error(`Unsupported TRANSACTION "${transaction}" for SOURCE "${opts.sourceLabel}". Supported: ${Object.keys(templates).join(', ')}.`);
        }

        // ---- validate mandatory inputs per transaction type ----
        const merchantId = getField(testdata, ['MerchantId', 'Merchant ID', 'MerchantID', 'merchantId']);
        const terminalId = getField(testdata, ['TerminalId', 'Terminal ID', 'TerminalID', 'terminalId']);
        const businessDateRaw = getField(testdata, ['BusinessDate', 'Business Date', 'businessDate']);

        if (!merchantId) throw new Error('Mandatory input missing: Merchant ID.');
        if (!businessDateRaw) throw new Error('Mandatory input missing: Business Date.');
        const bd = parseBizDate(businessDateRaw);

        let amount, originalTxn;
        if (transaction === 'REFUND') {
            originalTxn = getField(testdata, ['OriginalTxn', 'Original Txn', 'originalTxn']);
            amount = getField(testdata, ['RefundAmount', 'Refund Amount', 'refundAmount']);
            if (!originalTxn) throw new Error('Mandatory input missing: Original Txn (REFUND).');
            if (!amount) throw new Error('Mandatory input missing: Refund Amount (REFUND).');
        } else {
            amount = getField(testdata, ['Amount', 'amount']);
            if (!terminalId) throw new Error('Mandatory input missing: Terminal ID.');
            if (!amount) throw new Error('Mandatory input missing: Amount.');
        }

        const cardNumber = getField(testdata, ['CardNumber', 'Card Number', 'cardNumber'], DEFAULT_MC_PAN);
        const mcc = getField(testdata, ['MCC', 'MerchantCategory', 'mcc']);
        const merchantName = getField(testdata, ['MerchantName', 'Merchant Name', 'merchantName'], '');
        const merchantCity = getField(testdata, ['MerchantCity', 'Merchant City', 'merchantCity'], '');
        const merchantCountry = getField(testdata, ['MerchantCountry', 'Merchant Country', 'merchantCountry'], '');

        // ---- FH record (specdoc.docx table 8) ----
        const stamp = bd.YYYYMMDD + nowHHMMSS();
        const fh = 'FH' + padR('ONLINE ELECTR. DC', 17) + padR(stamp, 15) + padL(stamp.slice(-6), 6) + bd.YYYYMMDD;

        // ---- BH record (specdoc.docx table 9) ----
        const bh = 'BH'
            + padL('0001', 4)
            + bd.YYMMDD
            + padL('784', 3)          // AED
            + '2'                     // 2 decimals
            + padR(merchantId, 15)
            + padR(merchantName, 15)
            + padR(merchantCity, 13)
            + padR('', 6)             // filler
            + padR(merchantCountry, 3)
            + padR('', 5)             // commission %
            + padR('', 9)             // commission amount
            + padR(mcc || '5691', 4)
            + padL('', 6, ' ')        // batch reference number
            + padR('', 25);           // extended merchant name

        // ---- TX + IS records, one pair per NO_OF_RECORDS ----
        const txLines = [];
        const isLines = [];
        let debitCount = 0, creditCount = 0, netDebit = 0, netCredit = 0;
        const stanBase = parseInt(randDigits(4), 10);

        for (let i = 0; i < NO_OF_RECORDS; i++) {
            const txnTime = nowHHMMSS(i);
            const stan = padL(stanBase + i, 6);
            const pair = buildPOS53TxIsPair(tpl, {
                cardNumber, bd, txnTime, amount, terminalId, stan, mcc, originalTxn
            });
            txLines.push(pair.tx);
            isLines.push(pair.is);

            const minor = Math.round(Number(amount) * 100);
            if (transaction === 'REFUND') { creditCount++; netCredit += minor; }
            else { debitCount++; netDebit += minor; }
        }

        // ---- BT record (specdoc.docx: Batch Trailer for Merchant) ----
        // Final 6-digit field is "Non-Monetary Transactions Count" per spec
        // (PSP-019 validates it on load). Empirically (verified against
        // successful TYSEXTRACT_* reference files) it equals the total
        // number of detail records in the batch - i.e. TX record count
        // plus any addenda records (CF/AEINVO/AEEPPI/etc.), excluding the
        // IS response line. This generator never emits addenda records, so
        // it is simply the batch's TX record count (NO_OF_RECORDS).
        const bt = 'BT' + padL(debitCount, 4) + padL(creditCount, 4) + padL(netDebit, 14) + padL(netCredit, 14) + padL(NO_OF_RECORDS, 6);

        // ---- FT record (specdoc.docx: File Trailer) ----
        const ft = 'FT' + padL(1, 4) + padL(NO_OF_RECORDS, 6) + padL(netDebit, 16) + padL(netCredit, 16) + padL(1, 6) + padL(NO_OF_RECORDS, 9);

        const lines = [fh, bh];
        for (let i = 0; i < NO_OF_RECORDS; i++) {
            lines.push(txLines[i], isLines[i]);
        }
        lines.push(bt, ft);
        return lines.join(CRLF) + CRLF;
    }

    // =====================================================================
    // SECTION B - DCF / ETISALAT  (Mastercard Gateway Draft Capture File)
    // =====================================================================
    // Positions verified against DCF_m_mpgs_256_4_4_3.pdf ("6200 Header
    // record", "6220 Transaction Detail Record 1", "6240 Trailer record")
    // and cross-checked byte-for-byte against MIGSINPUT_*.txt / ETISINPUT_*.txt.
    const REC_LEN = 256;

    const DCF_6220_POS = {
        MTI: [5, 8],
        PAN: [9, 28],
        PROC_CODE: [29, 34],       // TxnTypeCode(29-30) + FromAcct(31-32) + ToAcct(33-34)
        AMT_TXN: [35, 46],
        AMT_SETTLE: [47, 58],
        AMT_BILLING: [59, 70],
        TRANSMISSION_DT: [71, 80], // MMDDhhmmss
        STAN: [81, 86],
        DATE_LOCAL: [87, 90],      // MMDD
        TIME_LOCAL: [91, 96],      // hhmmss
        MERCHANT_TYPE: [105, 108],
        TERMINAL_ID: [134, 141],
        CARD_ACCEPTOR_ID: [142, 156]  // Merchant ID
    };

    function buildDcfFamilyFile(transaction, testdata, opts) {
        // opts.fileLabel: 'MIGS Draft Capture File' | 'ETISALAT Draft Capture'
        if (!['SALE', 'REFUND'].includes(transaction)) {
            throw new Error(`Unsupported TRANSACTION "${transaction}" for SOURCE "${opts.sourceLabel}". Supported: SALE, REFUND.`);
        }

        const merchantId = getField(testdata, ['MerchantId', 'Merchant ID', 'MerchantID', 'merchantId']);
        const businessDateRaw = getField(testdata, ['BusinessDate', 'Business Date', 'businessDate']);
        if (!merchantId) throw new Error('Mandatory input missing: Merchant ID.');
        if (!businessDateRaw) throw new Error('Mandatory input missing: Business Date.');
        const bd = parseBizDate(businessDateRaw);

        let amount, originalTxn;
        if (transaction === 'REFUND') {
            originalTxn = getField(testdata, ['OriginalTxn', 'Original Txn', 'originalTxn']);
            amount = getField(testdata, ['RefundAmount', 'Refund Amount', 'refundAmount']);
            if (!originalTxn) throw new Error('Mandatory input missing: Original Txn (REFUND).');
            if (!amount) throw new Error('Mandatory input missing: Refund Amount (REFUND).');
        } else {
            amount = getField(testdata, ['Amount', 'amount']);
            if (!amount) throw new Error('Mandatory input missing: Amount.');
        }

        const terminalId = getField(testdata, ['TerminalId', 'Terminal ID', 'TerminalID', 'terminalId'], '12345');
        const cardNumber = getField(testdata, ['CardNumber', 'Card Number', 'cardNumber'], DEFAULT_VISA_PAN);
        const merchantName = getField(testdata, ['MerchantName', 'Merchant Name', 'merchantName'], '');
        const merchantType = getField(testdata, ['MCC', 'MerchantCategory', 'mcc'], '6012');
        const acquirerIca = getField(testdata, ['AcquirerICA', 'acquirerIca'], '003729');

        // ---- 6200 header ----
        let header = padR('', REC_LEN, ' ');
        header = patch(header, 1, 4, '6200', 'left');
        header = patch(header, 5, 36, opts.fileLabel, 'left');
        header = patch(header, 37, 42, acquirerIca, 'right');
        header = patch(header, 43, 48, bd.YYMMDD, 'left');
        header = patch(header, 49, 51, String(REC_LEN), 'right');

        // ---- 6220 detail + 6221 merchant-name record, per NO_OF_RECORDS ----
        // NOTE: EMV/chip and card-acceptor sub-records (6222/6223/6225/6228/
        // 6271/6290 seen in the reference files) are omitted here as they
        // are situational (chip / passenger / fee data) and outside the
        // input schema (Merchant ID, Terminal ID, Amount, Business Date).
        // Add them the same way (fixed 256-byte records, patch()) if a given
        // scenario requires them.
        const detailLines = [];
        const proc = transaction === 'REFUND' ? '200000' : '000000'; // 20=refund/00=purchase + 00+00 accounts
        let netFinancial = 0;
        const stanBase = parseInt(randDigits(4), 10);

        for (let i = 0; i < NO_OF_RECORDS; i++) {
            const stan = padL(stanBase + i, 6);
            const time = nowHHMMSS(i);

            let det = padR('', REC_LEN, ' ');
            det = patch(det, 1, 4, '6220', 'left');
            det = patch(det, ...DCF_6220_POS.MTI, '0120', 'left');
            det = patch(det, ...DCF_6220_POS.PAN, padR(cardNumber, 20), 'left');
            det = patch(det, ...DCF_6220_POS.PROC_CODE, proc, 'left');
            det = patch(det, ...DCF_6220_POS.AMT_TXN, amountToMinor(amount, 12), 'right');
            det = patch(det, ...DCF_6220_POS.AMT_SETTLE, transaction === 'REFUND' ? amountToMinor(amount, 12) : padL(0, 12), 'right');
            det = patch(det, ...DCF_6220_POS.AMT_BILLING, amountToMinor(amount, 12), 'right');
            det = patch(det, ...DCF_6220_POS.TRANSMISSION_DT, bd.MMDD + time, 'left');
            det = patch(det, ...DCF_6220_POS.STAN, stan, 'right');
            det = patch(det, ...DCF_6220_POS.DATE_LOCAL, bd.MMDD, 'left');
            det = patch(det, ...DCF_6220_POS.TIME_LOCAL, time, 'left');
            det = patch(det, ...DCF_6220_POS.MERCHANT_TYPE, padL(merchantType, 4), 'right');
            det = patch(det, ...DCF_6220_POS.TERMINAL_ID, padR(terminalId, 8), 'left');
            det = patch(det, ...DCF_6220_POS.CARD_ACCEPTOR_ID, padR(merchantId, 15), 'left');
            if (transaction === 'REFUND' && originalTxn) {
                // Original Txn reference is not a dedicated field in the 6220
                // layout for card-not-present refunds; STAN is the closest
                // correlated field and is used here to carry it. Confirm
                // against the acquirer's refund-matching rule if this must
                // instead reference record 6290 (auth code) in your flow.
                det = patch(det, ...DCF_6220_POS.STAN, padL(originalTxn, 6), 'right');
            }

            let nameRec = padR('', REC_LEN, ' ');
            nameRec = patch(nameRec, 1, 4, '6221', 'left');
            if (merchantName) nameRec = patch(nameRec, 5, 26, merchantName, 'left');

            detailLines.push(det, nameRec);
            netFinancial += 1;
        }

        // ---- 6240 trailer ----
        let trailer = padR('', REC_LEN, ' ');
        trailer = patch(trailer, 1, 4, '6240', 'left');
        trailer = patch(trailer, 5, 36, opts.fileLabel, 'left');
        trailer = patch(trailer, 37, 42, acquirerIca, 'right');
        trailer = patch(trailer, 43, 48, bd.YYMMDD, 'left');
        trailer = patch(trailer, 49, 56, netFinancial, 'right');

        return [header, ...detailLines, trailer].join(CRLF) + CRLF;
    }

    // =====================================================================
    // SECTION C - CYBERSOURCE  (proprietary clearing extract)
    // =====================================================================
    // See file-level comment at the top: only Amount, Acquirer/Merchant ID
    // and Transaction Date are generically parameterised; every other byte
    // is preserved from the matching successful reference template.
    const CYBS_TEMPLATE_SALE = [
        '3300454899481222CP013010385400000013053234388699625323120672976690107148270262   30111119111902000000000100784000000000100000000000100784            0102454899    0    ',
        '3301    89828401000008186751   123456781 UV17635542867056248104806   JN08000000    00NV   R       MN147635542867056248104806         0  121100000000005500000004083974  ',
        '3302VDP                                                         RTS                                                         481042201                                   ',
        '3303   201S.DivisionSt.                        test                                    AnnArbor                                          MI                  AE         ',
        '3304Mashreq Test Merchant    po box 502211                                               UAE             0000          AE 97142937740   http://wwwabc5999               ',
        '33061119121126                                                                                                                                                          '
    ];

    function buildCybersourceFile(transaction, testdata) {
        if (!['SALE', 'REFUND'].includes(transaction)) {
            throw new Error(`Unsupported TRANSACTION "${transaction}" for SOURCE "Cybersource". Supported: SALE, REFUND.`);
        }
        if (transaction === 'REFUND') {
            // See file header ASSUMPTION note - no verified successful
            // Cybersource REFUND reference file was available.
        }

        const merchantId = getField(testdata, ['MerchantId', 'Merchant ID', 'MerchantID', 'merchantId'], '454899');
        const businessDateRaw = getField(testdata, ['BusinessDate', 'Business Date', 'businessDate']);
        if (!businessDateRaw) throw new Error('Mandatory input missing: Business Date.');
        const bd = parseBizDate(businessDateRaw);

        let amount, originalTxn;
        if (transaction === 'REFUND') {
            originalTxn = getField(testdata, ['OriginalTxn', 'Original Txn', 'originalTxn']);
            amount = getField(testdata, ['RefundAmount', 'Refund Amount', 'refundAmount']);
            if (!originalTxn) throw new Error('Mandatory input missing: Original Txn (REFUND).');
            if (!amount) throw new Error('Mandatory input missing: Refund Amount (REFUND).');
        } else {
            amount = getField(testdata, ['Amount', 'amount']);
            if (!amount) throw new Error('Mandatory input missing: Amount.');
        }

        const amtMinor = amountToMinor(amount, 12);
        // Template's embedded MMDD token, discovered at runtime from the
        // trailer sub-record (3306, position 5-8) rather than hardcoded.
        const templateMMDD = CYBS_TEMPLATE_SALE[5].slice(4, 8);

        const allLines = [];
        for (let i = 0; i < NO_OF_RECORDS; i++) {
            const group = CYBS_TEMPLATE_SALE.map((line) => {
                let l = line;
                l = l.replace(/(\d{12})784/g, `${amtMinor}784`);      // amount anchors
                l = patch(l, 5, 10, padL(merchantId, 6), 'right');     // acquirer/merchant id
                l = l.split(templateMMDD).join(bd.MMDD);               // date token, all occurrences
                if (transaction === 'REFUND') {
                    // Best-effort marker only - see ASSUMPTION note above.
                    l = l.replace('CP01', 'CP09');
                }
                return l;
            });
            allLines.push(...group);
        }
        return allLines.join(CRLF) + CRLF;
    }

    // =====================================================================
    // Dispatcher
    // =====================================================================
    let fileContent;

    switch (SOURCE) {
        case 'POS 5.3':
        case 'POS5.3':
            fileContent = buildPOS53File(TRANSACTION, data, { templates: POS53_TEMPLATES, sourceLabel: 'POS 5.3' });
            break;

        case 'CC AVENUE':
        case 'CCAVENUE':
            fileContent = buildPOS53File(TRANSACTION, data, { templates: CCAVE_TEMPLATES, sourceLabel: 'CC Avenue' });
            break;

        case 'CYBERSOURCE':
            fileContent = buildCybersourceFile(TRANSACTION, data);
            break;

        case 'DCF':
            fileContent = buildDcfFamilyFile(TRANSACTION, data, { fileLabel: 'MIGS Draft Capture File', sourceLabel: 'DCF' });
            break;

        case 'ETISALAT':
            fileContent = buildDcfFamilyFile(TRANSACTION, data, { fileLabel: 'ETISALAT Draft Capture', sourceLabel: 'Etisalat' });
            break;

        default:
            throw new Error(`Unsupported SOURCE "${data.SOURCE}". Supported sources: POS 5.3, CC Avenue, Cybersource, DCF, Etisalat.`);
    }

    // --------------------------------------------------------------
    // Hand the generated content back into the framework.
    // ASSUMPTION: the exact mechanism by which Terra-Agent keywords write
    // the generated input file (target folder / upload via `page` /
    // downstream SFTP drop) was not specified for this keyword, so the
    // content is exposed on data for the calling step to persist, and
    // (when running in a Node-based executor) also written to disk under
    // ./generated-files/. Adjust the write path/upload step to match your
    // existing BaseScript file-drop keyword if this differs.
    // --------------------------------------------------------------
    const date = new Date();
    
    let day = date.getDate();
    let month = date.getMonth() + 1;
    let year = date.getFullYear();
    
    // This arrangement can be altered based on how we want the date's format to appear.
    let currentDate = `${year}${day}${month}${year}`;
    console.log(currentDate); // "20221762022"
    
    // ==============================================
    data.generatedFileContent = fileContent;
    data.generatedFileName = `${SOURCE.replace(/\s+/g, '')}_${TRANSACTION}_${currentDate}.txt`;

    try {
        const fs = require('fs');
        const path = require('path');
        const outDir = path.join(process.cwd(), 'generated-files');
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, data.generatedFileName), fileContent);
    } catch (fsErr) {
        // Non-fatal: file-system write is best-effort in case this runs in
        // a sandboxed/browser context without Node's fs module available.
    }

    return 'Success.';

} catch (e) {
    return 'Failed.'+ e.message;
}
});
