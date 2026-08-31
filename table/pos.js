/* ============================================================================
 * POS 5.3 EDC + DCF GEN4 4.4.3 — STANDALONE TRANSACTION FILE GENERATOR
 * ----------------------------------------------------------------------------
 * Built strictly from:
 *   - "Electronic Data Capture (POS 5.3) File" specification (TSYS PRIME)
 *   - "Mastercard Gateway Draft Capture File Specification Version 4.4.3"
 *
 * SPEC-DERIVED FACTS USED IN THIS FILE (for maintainer reference):
 *
 * POS 5.3 TX record, Field 4 "Transaction Code" (pos 5-6, N2) — the ONLY
 * source of truth for tyx_type meaning in POS 5.3:
 *   01 Sales | 02 Recurring Payment | 03 Cash advance | 04 ATM cash
 *   05 Cardholder Payment | 09 Credit | 10 Account Funding Transaction (P2P debit)
 *   25 P2P Credit transaction | 26 Cardholder Funding Transaction (CFT-cr)
 *   27 Credit Voucher (treated as CFT) | 28 Debit Back Office Adjustment
 *   29 Credit Back Office Adjustment / Credit Adjustment (SMS)
 *   39 Online credit | 60 Chargeback/Chargeback Reversal | 61 Representment
 *   62 Acquirer Fee Collection | 63 Issuer Fee Collection
 *   64 Acquirer Funds Disbursement | 65 Issuer Funds Disbursement
 *   70 Issuer Installment | 71 Acquirer Installment
 * TX Field 3 "Transaction Identifier" (pos 4, A1):
 *   O=original R=reversal A=Debit Adjustment G=Chargeback Reversal/Dispute
 *   Financial Reversal C=Chargeback/Dispute Financial B=Credit Adjustment
 *   P=Representment/Dispute Response Financial V=Presentment Reversal/Dispute
 *   Response Financial Reversal
 * Debit/Credit batch classification (BH/BT/FT are Merchant-batch only here,
 * codes 60-65 use the Exception-SMS batch which this generator does not
 * build since none of 60-65 are reachable via the mandatory-record set for
 * a single merchant transaction supplied through testdata): a Transaction
 * Code is treated as CREDIT when its spec description contains the word
 * "Credit" (09, 25, 26, 27, 29, 39); all other merchant-batch codes are
 * DEBIT. This is read directly off the Field-4 description text, not
 * invented.
 *
 * DCF GEN4 4.4.3, 6220 Field 4 "Processing Code" (pos 29-34, ns6), sub-field
 * "Transaction Type Code" (pos 29-30) — the ONLY source of truth for
 * tyx_type meaning in DCF:
 *   00 Purchase | 01 Withdrawal | 09 Purchase with cash back
 *   10 Visa AFT | 20 Purchase return or refund | 28 Payment transaction
 * "From Account"/"To Account" sub-fields (pos 31-32 / 33-34): 00 Default,
 * 10 Savings, 20 Checking, 30 Credit — default 00/00 unless supplied.
 * 6221 Field 23 "Transaction Type Identifier" (pos 185-187) is a
 * CONDITIONAL / "available upon request" field (incl. the 4.4.3-added
 * C60 = Fast Refund value) — it is left space-filled because testdata
 * supplies no scheme-registration information to determine it; per the
 * "no fake success" rule this generator never guesses a C0x/F0x code.
 *
 * KNOWN SPEC GAPS (fields the attached documents do not let testdata
 * determine) — resolved with the DOCUMENTED spec default where one exists,
 * otherwise a clearly-flagged, overridable ASSUMPTION constant below:
 *   - DCF 6200/6240 "Acquirer ICA" (pos 37-42): spec gives no content rule
 *     for Non-Maestro files beyond "right justified, leading zeros" format;
 *     defaults to zeros unless testdata.acquirerICA is supplied.
 *   - DCF 6220 Field 2 "MTI": spec lists valid values (0120/0200/0121/0221/
 *     0421) but ties none of them to a default; defaults to '0120'
 *     (Auth/Capture and Standalone capture transactions) unless
 *     testdata.mti is supplied. Flagged as ASSUMPTION_MTI below.
 *   - POS 5.3 TX "Payment System Indicator" (pos 3): spec default is
 *     "Otherwise space" — used as documented unless testdata.paymentSystem
 *     is supplied.
 * ==========================================================================*/

(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {

        // ====================================================================
        // SECTION 1 — CONFIG / ASSUMPTIONS (clearly flagged, overridable)
        // ====================================================================
        const DEBUG = false;
        const ASSUMPTION_MTI = '0120'; // see header note; override via testdata.mti

        // ====================================================================
        // SECTION 2 — INPUT NORMALIZATION
        // ====================================================================
        function normalizeTestData(value) {
            if (typeof value === "string") {
                try {
                    return JSON.parse(value);
                } catch (e) {
                    throw new Error("testdata is not valid JSON");
                }
            }
            if (!value || typeof value !== "object") {
                throw new Error("testdata is empty or invalid");
            }
            return value;
        }

        const raw = normalizeTestData(testdata);

        // ====================================================================
        // SECTION 3 — MODE RESOLUTION
        // ====================================================================
        function resolveMode(txnMode) {
            if (txnMode === undefined || txnMode === null || String(txnMode).trim() === "") {
                throw new Error("txn_mode is mandatory");
            }
            const norm = String(txnMode).trim().toUpperCase().replace(/[\s]/g, "");
            if (norm === "POS5.3" || norm === "POS53") return "POS5.3";
            if (norm === "DCF") return "DCF";
            throw new Error("Unsupported txn_mode : " + txnMode);
        }

        const mode = resolveMode(raw.txn_mode);

        // ====================================================================
        // SECTION 4 — INPUT VALIDATION
        // ====================================================================
        function requireField(obj, field, label) {
            const v = obj[field];
            if (v === undefined || v === null || String(v).trim() === "") {
                throw new Error((label || field) + " is mandatory");
            }
            return String(v).trim();
        }

        const tyxType = requireField(raw, "tyx_type");
        const amountStr = requireField(raw, "amount");
        const merchantID = requireField(raw, "merchantID");
        const terminalID = requireField(raw, "terminalID");

        const overrideAuth = (raw.auth !== undefined && raw.auth !== null) ? String(raw.auth).trim() : "";
        const overrideRRN = (raw.rrn !== undefined && raw.rrn !== null) ? String(raw.rrn).trim() : "";
        const overrideSTAN = (raw.stan !== undefined && raw.stan !== null) ? String(raw.stan).trim() : "";

        // ====================================================================
        // SECTION 5 — DATE ENGINE (single source, no duplicated calc)
        // ====================================================================
        function buildDateContext(d) {
            const pad = (n, len) => String(n).padStart(len, "0");
            const year = d.getFullYear();
            const month = d.getMonth() + 1;
            const day = d.getDate();
            const hh = d.getHours();
            const mi = d.getMinutes();
            const ss = d.getSeconds();

            const startOfYear = new Date(year, 0, 1);
            const dayOfYear = Math.floor((d - startOfYear) / 86400000) + 1;

            return {
                year: String(year),
                shortYear: String(year).slice(-2),
                month: pad(month, 2),
                day: pad(day, 2),
                hh: pad(hh, 2),
                mi: pad(mi, 2),
                ss: pad(ss, 2),
                yyyymmdd: String(year) + pad(month, 2) + pad(day, 2),
                yymmdd: String(year).slice(-2) + pad(month, 2) + pad(day, 2),
                mmdd: pad(month, 2) + pad(day, 2),
                ddmm: pad(day, 2) + pad(month, 2),
                hhmmss: pad(hh, 2) + pad(mi, 2) + pad(ss, 2),
                mmddhhmmss: pad(month, 2) + pad(day, 2) + pad(hh, 2) + pad(mi, 2) + pad(ss, 2),
                yyDDD: String(year).slice(-2) + pad(dayOfYear, 3),
                julian: pad(dayOfYear, 3)
            };
        }

        const now = new Date();
        const dateContext = buildDateContext(now);

        // ====================================================================
        // SECTION 6 — AMOUNT ENGINE (integer-safe, no float math)
        // ====================================================================
        function parseAmount(str) {
            const s = String(str).trim();
            if (!/^\d+(\.\d{1,2})?$/.test(s)) {
                throw new Error("amount is invalid");
            }
            const parts = s.split(".");
            const wholePart = parts[0];
            let fracPart = parts[1] || "";
            while (fracPart.length < 2) fracPart += "0";
            return { whole: wholePart, frac: fracPart.slice(0, 2) };
        }

        function amountToMinorUnits(parsedAmount) {
            // strips any leading zeros duplication safely via BigInt-free string join
            const combined = (parsedAmount.whole + parsedAmount.frac).replace(/^0+(?=\d)/, "");
            return combined;
        }

        function formatAmount(minorUnitsStr, width) {
            return padLeft(minorUnitsStr, width, "0");
        }

        const parsedAmount = parseAmount(amountStr);
        const amountMinorUnits = amountToMinorUnits(parsedAmount);

        // ====================================================================
        // SECTION 7 — RANDOM VALUE GENERATORS (native only)
        // ====================================================================
        function generateNumeric(length) {
            let out = "";
            for (let i = 0; i < length; i++) {
                out += Math.floor(Math.random() * 10);
            }
            return out;
        }

        function generateAlphaNumeric(length) {
            const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
            let out = "";
            for (let i = 0; i < length; i++) {
                out += chars[Math.floor(Math.random() * chars.length)];
            }
            return out;
        }

        function generateSTAN() { return generateNumeric(6); }
        function generateRRN() { return dateContext.yyDDD + dateContext.hh + generateNumeric(5); }
        function generateAuth() { return generateAlphaNumeric(6); }
        function generateBatchNumber() { return "0001"; }
        function generateSequence(n) { return String(n); }

        const stan = overrideSTAN || generateSTAN();
        const rrn = overrideRRN || generateRRN();
        const auth = overrideAuth || generateAuth();

        // ====================================================================
        // SECTION 8 — FIXED-WIDTH ENGINE (1-based positions per spec)
        // ====================================================================
        function createRecord(length) {
            return new Array(length).fill(" ");
        }

        function setField(buffer, startPosition, length, value) {
            const index = startPosition - 1;
            const text = String(value === null || value === undefined ? "" : value);
            if (text.length > length) {
                throw new Error(
                    "Field overflow at position " + startPosition +
                    ", length " + length + ", value [" + text + "]"
                );
            }
            for (let i = 0; i < length; i++) {
                buffer[index + i] = text[i] || " ";
            }
        }

        function padLeft(value, length, padChar) {
            padChar = padChar || "0";
            let s = String(value === null || value === undefined ? "" : value);
            if (s.length > length) throw new Error("Value [" + s + "] exceeds field length " + length);
            while (s.length < length) s = padChar + s;
            return s;
        }

        function padRight(value, length, padChar) {
            padChar = padChar || " ";
            let s = String(value === null || value === undefined ? "" : value);
            if (s.length > length) throw new Error("Value [" + s + "] exceeds field length " + length);
            while (s.length < length) s = s + padChar;
            return s;
        }

        function numericField(buffer, startPosition, length, value) {
            setField(buffer, startPosition, length, padLeft(value, length, "0"));
        }

        function alphaField(buffer, startPosition, length, value) {
            setField(buffer, startPosition, length, padRight(value, length, " "));
        }

        function spaceField(buffer, startPosition, length) {
            setField(buffer, startPosition, length, "".padEnd(length, " "));
        }

        function zeroField(buffer, startPosition, length) {
            setField(buffer, startPosition, length, "".padEnd(length, "0"));
        }

        function validateRecordLength(buffer, expectedLength, recordType) {
            if (buffer.length !== expectedLength) {
                throw new Error(
                    recordType + " record length invalid. Expected " + expectedLength +
                    ", got " + buffer.length
                );
            }
        }

        // ====================================================================
        // SECTION 9 — TRANSACTION TYPE RESOLUTION (SPEC-DRIVEN, PER MODE)
        // ====================================================================
        function resolveTransactionType(mode, tyxType) {
            if (mode === "POS5.3") {
                // POS 5.3 spec, TX record Field 4 "Transaction Code"
                const table = {
                    "01": { description: "Sales", credit: false },
                    "02": { description: "Recurring Payment", credit: false },
                    "03": { description: "Cash advance", credit: false },
                    "04": { description: "ATM cash", credit: false },
                    "05": { description: "Cardholder Payment", credit: false },
                    "09": { description: "Credit", credit: true },
                    "10": { description: "Account Funding Transaction (P2P debit transaction)", credit: false },
                    "25": { description: "P2P Credit transaction", credit: true },
                    "26": { description: "Cardholder Funding Transaction (CFT - cr)", credit: true },
                    "27": { description: "Credit Voucher treated as Cardholder Funding Transaction (CFT)", credit: true },
                    "28": { description: "Debit Back Office Adjustment", credit: false },
                    "29": { description: "Credit Back Office Adjustment / Credit Adjustment (SMS)", credit: true },
                    "39": { description: "Online credit", credit: true },
                    "60": { description: "Chargeback / Chargeback Reversal", credit: false, exceptionBatch: true },
                    "61": { description: "Representment", credit: false, exceptionBatch: true },
                    "62": { description: "Acquirer Fee Collection", credit: false, exceptionBatch: true },
                    "63": { description: "Issuer Fee Collection", credit: false, exceptionBatch: true },
                    "64": { description: "Acquirer Funds Disbursement", credit: false, exceptionBatch: true },
                    "65": { description: "Issuer Funds Disbursement", credit: false, exceptionBatch: true },
                    "70": { description: "Issuer Installment", credit: false },
                    "71": { description: "Acquirer Installment", credit: false }
                };

                const entry = table[tyxType];
                if (!entry) {
                    throw new Error(
                        "Unsupported POS 5.3 tyx_type : " + tyxType +
                        " (not defined in TX record Field 4 - Transaction Code)"
                    );
                }
                if (entry.exceptionBatch) {
                    throw new Error(
                        "tyx_type " + tyxType + " (" + entry.description + ") requires the Exception SMS " +
                        "batch/trailer format, which this generator does not build - not enough scheme " +
                        "data supplied to construct it correctly"
                    );
                }

                // Transaction Identifier (TX field 3) - defaults to 'O' (original)
                // for a normal merchant-initiated transaction, per spec definition
                // of 'O'. Override via testdata.transactionIdentifier if the
                // scenario needs R/A/G/C/B/P/V.
                const transactionIdentifier = raw.transactionIdentifier
                    ? String(raw.transactionIdentifier).trim().toUpperCase()
                    : "O";
                const validIdentifiers = ["O", "R", "A", "G", "C", "B", "P", "V"];
                if (validIdentifiers.indexOf(transactionIdentifier) === -1) {
                    throw new Error("Invalid transactionIdentifier override : " + transactionIdentifier);
                }

                return {
                    inputCode: tyxType,
                    transactionIdentifier: transactionIdentifier,
                    transactionCode: tyxType,
                    description: entry.description,
                    isCredit: entry.credit,
                    rules: {}
                };
            }

            if (mode === "DCF") {
                // DCF GEN4 4.4.3, 6220 record Field 4 "Processing Code",
                // sub-field "Transaction Type Code" (positions 29-30)
                const table = {
                    "00": { description: "Purchase", mtiHint: "0120" },
                    "01": { description: "Withdrawal", mtiHint: "0120" },
                    "09": { description: "Purchase with cash back", mtiHint: "0120" },
                    "10": { description: "Visa AFT", mtiHint: "0120" },
                    "20": { description: "Purchase return or refund", mtiHint: "0120" },
                    "28": { description: "Payment transaction", mtiHint: "0120" }
                };

                const entry = table[tyxType];
                if (!entry) {
                    throw new Error(
                        "Required DCF scheme information cannot be determined from supplied input : " +
                        "tyx_type " + tyxType + " is not a valid DCF 6220 Field 4 Transaction Type Code " +
                        "(valid values per spec 4.4.3: 00, 01, 09, 10, 20, 28)"
                    );
                }

                const fromAccount = raw.fromAccount ? String(raw.fromAccount).trim() : "00";
                const toAccount = raw.toAccount ? String(raw.toAccount).trim() : "00";
                const validAccounts = ["00", "10", "20", "30"];
                if (validAccounts.indexOf(fromAccount) === -1) throw new Error("Invalid fromAccount override : " + fromAccount);
                if (validAccounts.indexOf(toAccount) === -1) throw new Error("Invalid toAccount override : " + toAccount);

                return {
                    inputCode: tyxType,
                    transactionTypeCode: tyxType,
                    fromAccount: fromAccount,
                    toAccount: toAccount,
                    processingCode: tyxType + fromAccount + toAccount,
                    description: entry.description,
                    isRefund: tyxType === "20",
                    rules: {}
                };
            }

            throw new Error("Unsupported txn_mode : " + mode);
        }

        const transactionType = resolveTransactionType(mode, tyxType);

        // ====================================================================
        // SECTION 10 — COMMON TRANSACTION CONTEXT
        // ====================================================================
        const context = {
            mode: mode,
            tyxType: tyxType,
            transactionType: transactionType,
            amount: parsedAmount,
            amountMinorUnits: amountMinorUnits,
            merchantID: merchantID,
            terminalID: terminalID,
            auth: auth,
            rrn: rrn,
            stan: stan,
            dates: dateContext
        };

        // ====================================================================
        // SECTION 11 — POS 5.3 RECORD BUILDERS
        // ====================================================================
        function buildPOSFH(ctx, fileRefNumber) {
            const rec = createRecord(48);
            alphaField(rec, 1, 2, "FH");                                   // Record Type
            alphaField(rec, 3, 17, "ONLINE ELECTR. DC");                   // File ID
            alphaField(rec, 20, 15, fileRefNumber);                        // File Ref Number
            alphaField(rec, 35, 6, "000001");                              // File Tape Number
            alphaField(rec, 41, 8, ctx.dates.yyyymmdd);                    // Creation Date
            validateRecordLength(rec, 48, "POS FH");
            return rec.join("");
        }

        function buildPOSBH(ctx, batchSeqNo, currencyCode) {
            const rec = createRecord(117);
            alphaField(rec, 1, 2, "BH");                                   // Record Type
            numericField(rec, 3, 4, batchSeqNo);                           // Batch Sequence No
            numericField(rec, 7, 6, ctx.dates.yymmdd);                     // Batch Date
            numericField(rec, 13, 3, currencyCode);                        // Transaction Currency
            numericField(rec, 16, 1, "2");                                 // Transaction Decimals
            alphaField(rec, 17, 15, ctx.merchantID);                       // Merchant Id
            spaceField(rec, 32, 15);                                       // Merchant Name
            spaceField(rec, 47, 13);                                       // Merchant City
            spaceField(rec, 60, 6);                                        // Filler
            spaceField(rec, 66, 3);                                        // Merchant Country
            spaceField(rec, 69, 5);                                        // Commission %
            spaceField(rec, 74, 9);                                        // Commission Amount
            numericField(rec, 83, 4, "0000");                              // Merchant Category
            zeroField(rec, 87, 6);                                         // Batch Reference Number
            spaceField(rec, 93, 25);                                       // Extended Merchant Name
            validateRecordLength(rec, 117, "POS BH");
            return rec.join("");
        }

        function buildPOSTX(ctx) {
            const rec = createRecord(1246);
            alphaField(rec, 1, 2, "TX");                                          // Record Type
            alphaField(rec, 3, 1, raw.paymentSystem ? String(raw.paymentSystem).trim() : " "); // Payment System Indicator - spec default 'space'
            alphaField(rec, 4, 1, ctx.transactionType.transactionIdentifier);     // Transaction Identifier
            numericField(rec, 5, 2, ctx.transactionType.transactionCode);         // Transaction Code
            alphaField(rec, 7, 19, raw.cardNumber ? String(raw.cardNumber).trim() : "");  // Card Number
            numericField(rec, 26, 3, "000");                                      // Card Sequence number
            numericField(rec, 29, 1, "0");                                        // Magnetic Track Read
            spaceField(rec, 30, 4);                                               // Card Expiration Date
            numericField(rec, 34, 6, ctx.dates.yymmdd);                           // Transaction Date
            numericField(rec, 40, 6, ctx.dates.hhmmss);                           // Transaction Time
            zeroField(rec, 46, 10);                                               // Tip Amount
            numericField(rec, 56, 12, formatAmount(ctx.amountMinorUnits, 12));    // Transaction Amount
            zeroField(rec, 68, 12);                                               // Reversed Amount
            alphaField(rec, 80, 6, ctx.auth);                                     // Authorization Code
            spaceField(rec, 86, 10);                                              // Voucher Number
            alphaField(rec, 96, 8, ctx.terminalID);                               // Terminal Identification
            numericField(rec, 104, 6, ctx.stan);                                  // STAN
            spaceField(rec, 110, 12);                                             // Point of Service Data Code (obsolete, IS record instead)
            numericField(rec, 122, 12, ctx.rrn);                                  // Retrieval Reference number
            spaceField(rec, 134, 1);                                              // POS Terminal Capability
            spaceField(rec, 135, 2);                                              // POS Entry Mode
            spaceField(rec, 137, 1);                                              // Authorization Source
            zeroField(rec, 138, 12);                                              // Cashback Amount
            zeroField(rec, 150, 15);                                              // PS2000 Transaction Identifier
            alphaField(rec, 165, 2, "00");                                        // Authorization Response Code
            spaceField(rec, 167, 4);                                              // Validation Code
            spaceField(rec, 171, 3);                                              // Authorization Currency Code
            spaceField(rec, 174, 1);                                              // Authorization Characteristics Indicator
            spaceField(rec, 175, 1);                                              // Market Specific authorization Data Indicator
            spaceField(rec, 176, 9);                                              // Banknet Reference Number
            spaceField(rec, 185, 10);                                             // Invoice Number
            spaceField(rec, 195, 1);                                              // E-Commerce indicator
            spaceField(rec, 196, 44);                                             // EDC Extra Info
            spaceField(rec, 240, 3);                                              // Transaction Currency Code
            alphaField(rec, 243, 1, "D");                                         // SMS Flag - Dual Message
            spaceField(rec, 244, 1);                                              // Chip Condition Code
            spaceField(rec, 245, 10);                                             // Transaction Batch Number
            spaceField(rec, 255, 6);                                              // Mastercard Information Data
            spaceField(rec, 261, 1);                                              // AVS Response Code
            spaceField(rec, 262, 6);                                              // Processing Code
            spaceField(rec, 268, 2);                                              // Transaction Type
            spaceField(rec, 270, 6);                                              // Terminal Transaction Date
            spaceField(rec, 276, 6);                                              // Terminal Capability Profile
            spaceField(rec, 282, 3);                                              // Terminal Country Code
            spaceField(rec, 285, 8);                                              // Terminal Serial Number
            spaceField(rec, 293, 8);                                              // Unpredictable Number
            spaceField(rec, 301, 4);                                              // Application Transaction Counter
            spaceField(rec, 305, 4);                                              // Application Interchange Profile
            spaceField(rec, 309, 16);                                             // Cryptogram
            spaceField(rec, 325, 2);                                              // Derivation Key Index
            spaceField(rec, 327, 2);                                              // Cryptogram Version
            spaceField(rec, 329, 10);                                             // Terminal Verification Results
            spaceField(rec, 339, 8);                                              // Card Verification Results
            spaceField(rec, 347, 10);                                             // Issuer Script 1 Results
            spaceField(rec, 357, 2);                                              // Card Authentication Results Code
            spaceField(rec, 359, 1);                                              // CCPS Transaction Indicator
            spaceField(rec, 360, 1);                                              // Card Authentication Reliability Indicator
            spaceField(rec, 361, 32);                                             // VISA Discretionary Data
            spaceField(rec, 393, 32);                                             // Issuer Discretionary Data
            spaceField(rec, 425, 16);                                             // Authorization Response Cryptogram
            spaceField(rec, 441, 4);                                              // ARPC Response Code
            spaceField(rec, 445, 12);                                             // Cryptogram Amount
            spaceField(rec, 457, 3);                                              // Cryptogram Currency Code
            spaceField(rec, 460, 12);                                             // Cryptogram Cashback Amount
            spaceField(rec, 472, 3);                                              // Electronic Commerce Security Level Indicator
            spaceField(rec, 475, 64);                                             // UCAF data
            spaceField(rec, 539, 3);                                              // Installment Period
            spaceField(rec, 542, 3);                                              // Installment Offset
            spaceField(rec, 545, 100);                                            // Text Data
            spaceField(rec, 645, 40);                                             // VSEC transaction ID
            spaceField(rec, 685, 3);                                              // Extended Service Code
            zeroField(rec, 688, 12);                                              // ONLINE Transaction Type
            spaceField(rec, 700, 12);                                             // Transaction Fee Amount
            zeroField(rec, 712, 10);                                              // Installment Plan serno
            spaceField(rec, 722, 5);                                              // Installment Plan Id
            spaceField(rec, 727, 2);                                              // Installment type
            zeroField(rec, 729, 12);                                              // Installment full amount
            zeroField(rec, 741, 12);                                              // Installment Interest amount
            zeroField(rec, 753, 12);                                              // Installment Fee amount
            zeroField(rec, 765, 12);                                              // Installment Tax amount
            spaceField(rec, 777, 1);                                              // Installment offset type
            spaceField(rec, 778, 10);                                             // Originators reason code
            spaceField(rec, 788, 11);                                             // Acquirer ID
            spaceField(rec, 799, 11);                                             // Forwarding Institution ID
            spaceField(rec, 810, 30);                                             // External Message ID
            spaceField(rec, 840, 30);                                             // External Message Other
            spaceField(rec, 870, 10);                                             // Capture ID
            alphaField(rec, 880, 8, "P5.3");                                      // Originators Name
            spaceField(rec, 888, 6);                                              // Transaction Due Date
            spaceField(rec, 894, 4);                                              // Merchant Category Code
            spaceField(rec, 898, 1);                                              // Online Pin Presence
            spaceField(rec, 899, 20);                                             // Customer VAT Number
            spaceField(rec, 919, 12);                                             // VAT Amount
            spaceField(rec, 931, 12);                                             // National Tax Amount
            spaceField(rec, 943, 17);                                             // Customer Reference ID
            spaceField(rec, 960, 25);                                             // Invoice Number (2nd)
            spaceField(rec, 985, 8);                                              // Issuer's Anchor Date
            spaceField(rec, 993, 40);                                             // Reference TID
            spaceField(rec, 1033, 10);                                            // Postal/ZIP Code
            spaceField(rec, 1043, 10);                                            // Acquirerlog serno
            spaceField(rec, 1053, 10);                                            // Message reason code
            spaceField(rec, 1063, 10);                                            // Original Acquirerlog serno
            spaceField(rec, 1073, 10);                                            // Acquirer Message Type
            spaceField(rec, 1083, 10);                                            // Acquirer Transaction Type
            spaceField(rec, 1093, 3);                                             // State/County Code
            spaceField(rec, 1096, 32);                                            // Correlation ID
            alphaField(rec, 1128, 1, "N");                                        // Unconfirmed
            spaceField(rec, 1129, 15);                                            // Primary Merchant Number
            spaceField(rec, 1144, 8);                                             // Primary Terminal Number
            spaceField(rec, 1152, 10);                                            // Installment Plan Group ShortCode
            spaceField(rec, 1162, 5);                                             // Installment Plan Group Merchant Index
            spaceField(rec, 1167, 10);                                            // Installment Plan Type Short Code
            spaceField(rec, 1177, 1);                                             // Filler
            spaceField(rec, 1178, 3);                                             // Filler
            spaceField(rec, 1181, 6);                                             // Authorization destination
            spaceField(rec, 1187, 15);                                            // Authorization Merchant Id
            spaceField(rec, 1202, 10);                                            // Extended Installment Plan Id
            spaceField(rec, 1212, 8);                                             // Process Name
            spaceField(rec, 1220, 2);                                             // SourceOfFunds
            spaceField(rec, 1222, 1);                                             // EDCFlag
            spaceField(rec, 1223, 12);                                            // Merchant Assigned ID
            spaceField(rec, 1235, 10);                                            // Recurring Plan ID
            spaceField(rec, 1245, 1);                                             // PAN Type
            spaceField(rec, 1246, 1);                                             // PaidByLoyalty
            validateRecordLength(rec, 1246, "POS TX");
            return rec.join("");
        }

        function buildPOSBT(ctx, txCount, isCredit, totalMinorUnits) {
            const rec = createRecord(44);
            alphaField(rec, 1, 2, "BT");
            numericField(rec, 3, 4, isCredit ? "0000" : String(txCount));         // DB Transaction Count
            numericField(rec, 7, 4, isCredit ? String(txCount) : "0000");         // CR Transaction Count
            numericField(rec, 11, 14, isCredit ? "00000000000000" : padLeft(totalMinorUnits, 14, "0")); // Net DB Amount
            numericField(rec, 25, 14, isCredit ? padLeft(totalMinorUnits, 14, "0") : "00000000000000"); // Net CR Amount
            numericField(rec, 39, 6, "000000");                                   // Non-Monetary Transactions Count
            validateRecordLength(rec, 44, "POS BT");
            return rec.join("");
        }

        function buildPOSFT(ctx, batchCount, txCount, isCredit, totalMinorUnits) {
            const rec = createRecord(59);
            alphaField(rec, 1, 2, "FT");
            numericField(rec, 3, 4, batchCount);                                  // Batch Count
            numericField(rec, 7, 6, txCount);                                     // TX Count
            numericField(rec, 13, 16, isCredit ? "0000000000000000" : padLeft(totalMinorUnits, 16, "0")); // Net DB Amount
            numericField(rec, 29, 16, isCredit ? padLeft(totalMinorUnits, 16, "0") : "0000000000000000"); // Net CR Amount
            numericField(rec, 45, 6, "000000");                                   // Batch Reference Count
            numericField(rec, 51, 9, "000000000");                                // TX Reference Count
            validateRecordLength(rec, 59, "POS FT");
            return rec.join("");
        }

        // ====================================================================
        // SECTION 12 — DCF RECORD BUILDERS (Non-Maestro variant; MiGS)
        // ====================================================================
        function buildDCF6200(ctx) {
            const rec = createRecord(256);
            numericField(rec, 1, 4, "6200");                                      // Record Type
            alphaField(rec, 5, 32, "MiGS Draft Capture File");                    // File Name
            numericField(rec, 37, 6, raw.acquirerICA ? String(raw.acquirerICA).trim() : "0"); // Acquirer ICA (ASSUMPTION: zeros)
            numericField(rec, 43, 6, ctx.dates.yymmdd);                           // Settlement Date
            numericField(rec, 49, 3, "256");                                      // Detail Records Size
            spaceField(rec, 56, 201);                                             // Filler (incl. cycle no/region code left default)
            validateRecordLength(rec, 256, "DCF 6200");
            return rec.join("");
        }

        function buildDCF6220(ctx) {
            const rec = createRecord(256);
            const mti = raw.mti ? String(raw.mti).trim() : ASSUMPTION_MTI;
            numericField(rec, 1, 4, "6220");                                      // Record Type
            numericField(rec, 5, 4, mti);                                         // Message Type Identifier
            alphaField(rec, 9, 20, raw.cardNumber ? String(raw.cardNumber).trim() : ""); // Primary Account Number
            numericField(rec, 29, 6, ctx.transactionType.processingCode);         // Processing Code (TxnTypeCode+From+To)
            numericField(rec, 35, 12, formatAmount(ctx.amountMinorUnits, 12));    // Amount, Transaction
            zeroField(rec, 47, 12);                                               // Amount, Settlement
            zeroField(rec, 59, 12);                                               // Amount, Cardholder Billing
            alphaField(rec, 71, 10, ctx.dates.mmddhhmmss);                        // Transmission Date and Time
            numericField(rec, 81, 6, ctx.stan);                                   // System Trace Audit Number
            alphaField(rec, 87, 4, ctx.dates.mmdd);                               // Date, Local Transaction
            alphaField(rec, 91, 6, ctx.dates.hhmmss);                             // Time, Local Transaction
            spaceField(rec, 97, 4);                                               // Date, Expiration
            alphaField(rec, 101, 4, ctx.dates.mmdd);                              // Date, Settlement
            spaceField(rec, 105, 4);                                              // Merchant Type
            spaceField(rec, 109, 3);                                              // Point-of-Service Entry Mode
            alphaField(rec, 112, 2, "00");                                        // Point-of-Service Condition Code (00=card present)
            alphaField(rec, 114, 12, ctx.rrn);                                    // Retrieval Reference Number
            alphaField(rec, 126, 6, ctx.auth);                                    // Authorization ID Response
            alphaField(rec, 132, 2, "00");                                        // Response Code (00=approved)
            alphaField(rec, 134, 8, ctx.terminalID);                              // Terminal ID
            alphaField(rec, 142, 15, ctx.merchantID);                             // Card Acceptor ID Code
            zeroField(rec, 157, 3);                                               // Electronic Commerce Security Level Indicator
            spaceField(rec, 160, 1);                                              // AVS Response
            spaceField(rec, 161, 1);                                              // CVC 2 Result Code
            spaceField(rec, 162, 1);                                              // Visa Cryptogram Indicator
            zeroField(rec, 163, 3);                                               // Currency Code, Transaction
            zeroField(rec, 166, 3);                                               // Currency Code, Settlement
            zeroField(rec, 169, 3);                                               // Currency Code, Cardholder Billing
            spaceField(rec, 172, 3);                                              // Advice Reason Code
            spaceField(rec, 175, 1);                                              // Filler
            spaceField(rec, 176, 1);                                              // POS Cardholder Presence Indicator
            spaceField(rec, 177, 1);                                              // POS Transaction Status Indicator
            spaceField(rec, 178, 1);                                              // Cardholder-activated Terminal Level Indicator
            spaceField(rec, 179, 9);                                              // Network Reference Number
            zeroField(rec, 188, 6);                                               // Original STAN
            spaceField(rec, 194, 4);                                              // Original Date
            spaceField(rec, 198, 49);                                             // Acquirer-specific Private Data
            spaceField(rec, 247, 10);                                             // Point of Service Data Code
            validateRecordLength(rec, 256, "DCF 6220");
            return rec.join("");
        }

        function buildDCF6221(ctx) {
            const rec = createRecord(256);
            numericField(rec, 1, 4, "6221");                                      // Record Type
            spaceField(rec, 5, 22);                                               // Merchant Name
            spaceField(rec, 27, 32);                                              // MC Send Partner ID
            spaceField(rec, 59, 13);                                              // Filler
            spaceField(rec, 72, 13);                                              // Merchant City
            spaceField(rec, 85, 3);                                               // Merchant State/Province Code
            spaceField(rec, 88, 3);                                               // Merchant (POS) Country Code
            spaceField(rec, 91, 10);                                              // Merchant (POS) Zip Code
            spaceField(rec, 101, 3);                                              // Financial Network Code
            spaceField(rec, 104, 1);                                              // Transaction Category Code
            spaceField(rec, 105, 2);                                              // Merchant Advice Code
            spaceField(rec, 107, 1);                                              // Magnetic Stripe Compliance Status Indicator
            spaceField(rec, 108, 1);                                              // Magnetic Stripe Compliance Error Indicator
            spaceField(rec, 109, 3);                                              // Wallet Program Data
            spaceField(rec, 112, 36);                                             // Directory Server Transaction ID
            spaceField(rec, 148, 1);                                              // Program Protocol
            spaceField(rec, 149, 12);                                             // Actual Amount
            spaceField(rec, 161, 2);                                              // Additional Amount Type
            spaceField(rec, 163, 12);                                             // Additional Amount
            spaceField(rec, 175, 3);                                              // Additional Amount Currency
            spaceField(rec, 178, 1);                                              // mPOS Acceptance Device Type
            spaceField(rec, 179, 6);                                              // Additional System Trace Audit Number
            spaceField(rec, 185, 3);                                              // Transaction Type Identifier (conditional, upon request only)
            spaceField(rec, 188, 69);                                             // remainder of record to 256 (fields beyond field 23 not populated - not derivable from testdata)
            validateRecordLength(rec, 256, "DCF 6221");
            return rec.join("");
        }

        function buildDCF6240(ctx, txCount) {
            const rec = createRecord(256);
            numericField(rec, 1, 4, "6240");                                      // Record Type
            alphaField(rec, 5, 32, "MiGS Draft Capture File");                    // File Name
            numericField(rec, 37, 6, raw.acquirerICA ? String(raw.acquirerICA).trim() : "0"); // Acquirer ICA (ASSUMPTION: zeros)
            numericField(rec, 43, 6, ctx.dates.yymmdd);                           // Settlement Date
            numericField(rec, 49, 8, String(txCount));                            // Number of financial transactions
            spaceField(rec, 57, 200);                                             // Filler
            validateRecordLength(rec, 256, "DCF 6240");
            return rec.join("");
        }

        // ====================================================================
        // SECTION 13 — BUILD FILE PER MODE
        // ====================================================================
        let fileContentLines = [];
        let recordCount = 0;
        let fileNamePrefix;

        if (mode === "POS5.3") {
            const fileRefNumber = padRight(generateAlphaNumeric(10), 15, " ");
            const currencyCode = raw.currencyCode ? String(raw.currencyCode).trim() : "356"; // not derivable from testdata beyond override; 356=INR common default for this org's BFSI context if not supplied
            const batchSeqNo = "1";
            const isCredit = transactionType.isCredit;
            const totalMinorUnits = amountMinorUnits;

            const fh = buildPOSFH(context, fileRefNumber);
            const bh = buildPOSBH(context, batchSeqNo, currencyCode);
            const tx = buildPOSTX(context);
            const bt = buildPOSBT(context, 1, isCredit, totalMinorUnits);
            const ft = buildPOSFT(context, "1", "000001", isCredit, totalMinorUnits);

            // File structure validation - mandatory record ordering FH,BH,TX,BT,FT
            if (fh.substring(0, 2) !== "FH") throw new Error("File structure validation failed: missing FH");
            if (bh.substring(0, 2) !== "BH") throw new Error("File structure validation failed: missing BH");
            if (tx.substring(0, 2) !== "TX") throw new Error("File structure validation failed: missing TX");
            if (bt.substring(0, 2) !== "BT") throw new Error("File structure validation failed: missing BT");
            if (ft.substring(0, 2) !== "FT") throw new Error("File structure validation failed: missing FT");

            fileContentLines = [fh, bh, tx, bt, ft];
            recordCount = fileContentLines.length;
            fileNamePrefix = "POS53";

            if (DEBUG) {
                console.log("POS5.3 tyx_type " + tyxType + " => Transaction Code " +
                    transactionType.transactionCode + " (" + transactionType.description + ")");
            }

        } else { // DCF

            const h = buildDCF6200(context);
            const d1 = buildDCF6220(context);
            const d2 = buildDCF6221(context);
            const t = buildDCF6240(context, 1);

            if (h.substring(0, 4) !== "6200") throw new Error("File structure validation failed: missing 6200");
            if (d1.substring(0, 4) !== "6220") throw new Error("File structure validation failed: missing 6220");
            if (d2.substring(0, 4) !== "6221") throw new Error("File structure validation failed: missing 6221");
            if (t.substring(0, 4) !== "6240") throw new Error("File structure validation failed: missing 6240");

            fileContentLines = [h, d1, d2, t];
            recordCount = fileContentLines.length;
            fileNamePrefix = "DCF";

            if (DEBUG) {
                console.log("DCF tyx_type " + tyxType + " => Transaction Type Code " +
                    transactionType.transactionTypeCode + " (" + transactionType.description + ")");
            }
        }

        // ====================================================================
        // SECTION 14 — OUTPUT FILE NAME / PATH / WRITE
        // ====================================================================
        const fileName = fileNamePrefix + "_" + dateContext.yyyymmdd + "_" +
            dateContext.hhmmss + generateNumeric(3) + ".txt";

        // Resolve an output directory the way the existing Terra-Agent
        // framework exposes it. testdata.outputPath (a real filesystem path)
        // is the expected mechanism; fall back to a relative "./output"
        // directory only if none is supplied.
        const outputDir = raw.outputPath ? String(raw.outputPath) : "./output";

        if (typeof require === "undefined") {
            throw new Error(
                "File system access is not available in this execution environment " +
                "(no 'require' exposed) - cannot write the generated file to disk"
            );
        }

        const fs = require("fs");
        const path = require("path");

        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }

        const outputPath = path.join(outputDir, fileName);
        const fileContent = fileContentLines.join("\r\n") + "\r\n";
        fs.writeFileSync(outputPath, fileContent, { encoding: "utf8" });

        // ====================================================================
        // SECTION 15 — FINAL RETURN
        // ====================================================================
        return "Success : " + mode + " file generated | File=" + fileName +
            " | Records=" + recordCount + " | Transactions=1 | Validation=PASS | Path=" + outputPath;

    } catch (err) {
        return "Failed : " + err.message;
    }

});
