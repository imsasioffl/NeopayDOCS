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

        // Resolve the raw text content of the settlement file from whatever
        // execution context objects are available (page / reqElement / xpathval).
        // No file name is hardcoded; multiple common automation-framework
        // shapes are attempted before giving up.
        async function resolveSettlementFileContent() {
            let fsModule = null;
            try {
                fsModule = require("fs");
            } catch (e) {
                fsModule = null;
            }

            const candidates = [reqElement, xpathval, page];

            for (const candidate of candidates) {
                if (candidate === undefined || candidate === null) continue;

                // Case 1: already a raw string (either a file path or the file's content)
                if (typeof candidate === "string") {
                    const looksLikePath = /\.(txt|csv|log)$/i.test(candidate.trim()) ||
                        /[\\/]/.test(candidate.trim());
                    if (looksLikePath && fsModule) {
                        try {
                            if (fsModule.existsSync(candidate)) {
                                return fsModule.readFileSync(candidate, "utf8");
                            }
                        } catch (e) {
                            // fall through to treat as raw content
                        }
                    }
                    // Treat the string itself as file content if it looks like
                    // it already contains settlement rows.
                    if (candidate.length > 0) {
                        return candidate;
                    }
                    continue;
                }

                // Case 2: object exposing a direct text/content property
                if (typeof candidate === "object") {
                    if (typeof candidate.content === "string" && candidate.content.length > 0) {
                        return candidate.content;
                    }
                    if (typeof candidate.text === "string" && candidate.text.length > 0) {
                        return candidate.text;
                    }

                    // Playwright-style Locator/ElementHandle: textContent() / innerText()
                    if (typeof candidate.textContent === "function") {
                        try {
                            const txt = await candidate.textContent();
                            if (txt) return txt;
                        } catch (e) { /* ignore, try next */ }
                    }
                    if (typeof candidate.innerText === "function") {
                        try {
                            const txt = await candidate.innerText();
                            if (txt) return txt;
                        } catch (e) { /* ignore, try next */ }
                    }

                    // Playwright-style Download object: path() / createReadStream()
                    if (typeof candidate.path === "function") {
                        try {
                            const filePath = await candidate.path();
                            if (filePath && fsModule && fsModule.existsSync(filePath)) {
                                return fsModule.readFileSync(filePath, "utf8");
                            }
                        } catch (e) { /* ignore, try next */ }
                    }
                    if (typeof candidate.createReadStream === "function") {
                        try {
                            const stream = await candidate.createReadStream();
                            if (stream) {
                                const chunks = [];
                                for await (const chunk of stream) chunks.push(chunk);
                                return Buffer.concat(chunks).toString("utf8");
                            }
                        } catch (e) { /* ignore, try next */ }
                    }

                    // Response-like object: text()
                    if (typeof candidate.text === "function") {
                        try {
                            const txt = await candidate.text();
                            if (txt) return txt;
                        } catch (e) { /* ignore, try next */ }
                    }
                }
            }

            throw new Error("Unable to resolve settlement file content from the provided execution context (reqElement/xpathval/page).");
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

        let fileContent;
        try {
            fileContent = await resolveSettlementFileContent();
        } catch (e) {
            return "Failed : Settlement file is not available/readable - " + e.message;
        }

        if (!fileContent || !String(fileContent).trim()) {
            return "Failed : Settlement file content is empty";
        }

        const settlementRows = parseSettlementRows(fileContent);
        if (settlementRows.length === 0) {
            return "Failed : No valid transaction rows could be parsed from the settlement file";
        }

        // ---------- Parse testdata ----------

        const rawTransactions = String(testdata).split("::").map(t => t.trim()).filter(t => t.length > 0);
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

        return "Success. \n" + lines.join("\n") + "\n\n" + summary + "\nOverall Status: " + overallStatus;

    } catch (err) {
        return "Failure . " + err.message;
    }

});
