(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {

        // ---------- Helpers ----------

        function normalizeSpaces(str) {
            return String(str || "").replace(/\s+/g, " ").trim();
        }

        function formatAmount(amtStr) {
            const n = parseFloat(amtStr);
            if (isNaN(n)) return null;
            return n.toFixed(2);
        }

        // testdata is expected in the form:
        //   <settlementFilePath>:<transaction1>::<transaction2>::...
        // Split on the FIRST ":" only, so the transaction data (which uses
        // "::" internally) is left untouched. Everything before that first
        // ":" is treated as the settlement file path to read from disk.
        function splitFilePathAndTestData(rawTestdata) {
            const str = String(rawTestdata || "");
            const firstColonIndex = str.indexOf(":");
            if (firstColonIndex === -1) {
                throw new Error("testdata must be in the format '<filePath>:<transactionData>'");
            }
            const filePath = str.substring(0, firstColonIndex).trim();
            const actualTestData = str.substring(firstColonIndex + 1).trim();
            if (!filePath) {
                throw new Error("testdata is missing the settlement file path before ':'");
            }
            if (!actualTestData) {
                throw new Error("testdata is missing transaction data after the file path");
            }
            return { filePath, actualTestData };
        }

        // Read the settlement file directly from the given path.
        async function resolveSettlementFileContent(filePath) {
            let fsModule = null;
            try {
                fsModule = require("fs");
            } catch (e) {
                throw new Error("File system module ('fs') is not available in this execution environment");
            }

            if (!fsModule.existsSync(filePath)) {
                throw new Error("Settlement file not found at path: " + filePath);
            }

            try {
                const content = fsModule.readFileSync(filePath, "utf8");
                if (!content || !content.trim()) {
                    throw new Error("Settlement file at path is empty: " + filePath);
                }
                return content;
            } catch (e) {
                throw new Error("Unable to read settlement file at path '" + filePath + "' - " + e.message);
            }
        }

        // Parse the settlement report text into structured transaction rows.
        // Uses a flexible whitespace-tolerant regex instead of fixed column
        // positions, and naturally skips headers/totals/separators/blank
        // lines because they do not match the row pattern.
        function parseSettlementRows(fileContent) {
            const lines = String(fileContent).split(/\r?\n/);

            // Groups:
            // 1 MerchantID, 2 TerminalID, 3 Batch, 4 Seq, 5 Date, 6 Time,
            // 7 TYPE, 8 CardNumber, 9 AuthCode, 10 CardType(+CaptureMode),
            // 11 CommRate, 12 TransactionAmount, 13 Currency
            const rowRegex = /^\s*(\d{6,})\s+(\d{4,})\s+(\S+)\s+(\S+)\s+(\d{2}\/\d{2})\s+(\d{2}:\d{2})\s+([A-Z]+)\s+(\S+)\s+(\S+)\s+(.+?)\s+(\d+\.\d{2})\s+(-?\d+\.\d{2})\s+([A-Z]{3})\b/;

            const rows = [];
            for (const rawLine of lines) {
                const line = rawLine.replace(/\u0000/g, "");
                if (!line || !line.trim()) continue; // blank line
                const match = line.match(rowRegex);
                if (!match) continue; // header / total / separator / non-transaction line

                rows.push({
                    merchantId: match[1],
                    terminalId: match[2],
                    type: match[7].toUpperCase(),
                    authcode: match[9],
                    cardType: normalizeSpaces(match[10]),
                    amount: formatAmount(match[12]),
                    rawLine: normalizeSpaces(line)
                });
            }
            return rows;
        }

        // ---------- Validate prerequisites ----------

        if (testdata === undefined || testdata === null || String(testdata).trim() === "") {
            return "Failed : testdata is empty or not provided";
        }

        let filePath, actualTestData;
        try {
            const parsedInput = splitFilePathAndTestData(testdata);
            filePath = parsedInput.filePath;
            actualTestData = parsedInput.actualTestData;
        } catch (e) {
            return "Failed : " + e.message;
        }

        let fileContent;
        try {
            fileContent = await resolveSettlementFileContent(filePath);
        } catch (e) {
            return "Failed : Settlement file is not available/readable - " + e.message;
        }

        const settlementRows = parseSettlementRows(fileContent);
        if (settlementRows.length === 0) {
            return "Failed : No valid transaction rows could be parsed from the settlement file";
        }

        // ---------- Parse testdata (transaction portion only) ----------

        const rawTransactions = String(actualTestData).split("::").map(t => t.trim()).filter(t => t.length > 0);
        if (rawTransactions.length === 0) {
            return "Failed : testdata did not contain any valid transaction records";
        }

        const expectedTransactions = [];
        for (let i = 0; i < rawTransactions.length; i++) {
            const parts = rawTransactions[i].split("|").map(p => p.trim());
            if (parts.length !== 6) {
                return "Failed : Transaction " + (i + 1) + " does not contain exactly 6 fields (MerchantID|TerminalID|TYPE|Authcode|CardType|Amount): \"" + rawTransactions[i] + "\"";
            }

            const [merchantId, terminalId, type, authcode, cardType, amount] = parts;

            if (!authcode) {
                return "Failed : Transaction " + (i + 1) + " has an empty Authcode";
            }

            const formattedAmount = formatAmount(amount);
            if (formattedAmount === null) {
                return "Failed : Transaction " + (i + 1) + " has an invalid Amount value: \"" + amount + "\"";
            }

            expectedTransactions.push({
                index: i + 1,
                merchantId: merchantId,
                terminalId: terminalId,
                type: type.toUpperCase(),
                authcode: authcode,
                cardType: normalizeSpaces(cardType),
                amount: formattedAmount
            });
        }

        // ---------- Validation logic ----------

        const FIELD_CHECKS = [
            { key: "merchantId", label: "MerchantID" },
            { key: "terminalId", label: "TerminalID" },
            { key: "type", label: "TYPE" },
            { key: "cardType", label: "CardType" },
            { key: "amount", label: "Amount" }
        ];

        function fieldsMatch(row, exp, key) {
            if (key === "cardType") {
                return row.cardType.toUpperCase() === exp.cardType.toUpperCase();
            }
            return String(row[key]) === String(exp[key]);
        }

        function validateTransaction(exp) {
            const rowsWithAuthcode = settlementRows.filter(r => r.authcode === exp.authcode);

            if (rowsWithAuthcode.length === 0) {
                return {
                    status: "NOT FOUND",
                    detail: "NOT FOUND - Authcode: " + exp.authcode + " | Transaction not available in settlement file"
                };
            }

            const fullMatches = rowsWithAuthcode.filter(r =>
                FIELD_CHECKS.every(f => fieldsMatch(r, exp, f.key))
            );

            if (fullMatches.length === 1) {
                const r = fullMatches[0];
                return {
                    status: "PASS",
                    detail: "PASS - Authcode: " + exp.authcode +
                        " | MerchantID: " + r.merchantId +
                        " | TerminalID: " + r.terminalId +
                        " | TYPE: " + r.type +
                        " | CardType: " + r.cardType +
                        " | Amount: " + r.amount
                };
            }

            if (fullMatches.length > 1) {
                return {
                    status: "DUPLICATE",
                    detail: "DUPLICATE - Authcode: " + exp.authcode +
                        " | " + fullMatches.length + " complete matching rows found in settlement file"
                };
            }

            // No full match: pick the best candidate row (most matching fields)
            // among those sharing the Authcode, to produce a meaningful diff.
            let bestRow = rowsWithAuthcode[0];
            let bestScore = -1;
            for (const r of rowsWithAuthcode) {
                const score = FIELD_CHECKS.reduce((acc, f) => acc + (fieldsMatch(r, exp, f.key) ? 1 : 0), 0);
                if (score > bestScore) {
                    bestScore = score;
                    bestRow = r;
                }
            }

            const mismatches = [];
            for (const f of FIELD_CHECKS) {
                if (!fieldsMatch(bestRow, exp, f.key)) {
                    mismatches.push(f.label + " expected: " + exp[f.key] + ", actual: " + bestRow[f.key]);
                }
            }

            return {
                status: "FAIL",
                detail: "FAIL - Authcode: " + exp.authcode + " | " + mismatches.join(" | ")
            };
        }

        // ---------- Run validation for all transactions ----------

        const results = expectedTransactions.map(validateTransaction);

        if (results.length === 1) {
            return results[0].detail;
        }

        const lines = results.map((r, idx) => "Transaction " + (idx + 1) + ": " + r.detail);

        let passed = 0, failed = 0, notFound = 0, duplicate = 0;
        for (const r of results) {
            if (r.status === "PASS") passed++;
            else if (r.status === "FAIL") failed++;
            else if (r.status === "NOT FOUND") notFound++;
            else if (r.status === "DUPLICATE") duplicate++;
        }

        const overallStatus = (failed > 0 || notFound > 0 || duplicate > 0) ? "FAIL" : "PASS";

        const summary = "Total: " + results.length +
            " | Passed: " + passed +
            " | Failed: " + failed +
            " | Not Found: " + notFound +
            " | Duplicate: " + duplicate;

        return lines.join("\n") + "\n\n" + summary + "\nOverall Status: " + overallStatus;

    } catch (err) {
        return "Failed : " + err.message;
    }

});
