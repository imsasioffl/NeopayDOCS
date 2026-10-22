/*
 * TerrA / Playwright Keyword
 * Validate GL Movement application rows against GL dump CSV using AUTH number.
 *
 * xpathval: XPath returning all GL data rows in the application table
 *           (also used to locate the correct frame).
 *
 * testdata:
 * {
 *   "GL_PATH": "C:\\GLDump\\",
 *   "AUTH_NUMBER": "913055",
 *   "NEXT_PAGE_XPATH": "",
 *   "IGNORE_SIGN": true,        // optional, default true
 *   "ALLOW_TRUNCATE": true,     // optional, default true
 *   "MERGE_FILES": true,        // optional, default true: merge AUTH hits from all dump files
 *   "SCOPE_BY_SERNO": true,     // optional, default true: keep only file rows whose serno
 *                               //   the application GLKey ends with
 *   "GLKEY": ""                 // optional, overrides the GLKey read from the first app row
 * }
 *
 * Application columns: td[1] = GLKey, td[5] = From, td[6] = To, td[7] = Amount
 * Matching key: From + To + Amount
 *
 * AMOUNT MATCHING (application vs GL file)
 *   EXACT     : same value                              21.07    vs 21.07
 *   SIGN      : same value ignoring sign (refund)       21.07    vs -21.07
 *   ROUNDED   : file actual amount rounded (half-up) to the decimals shown in the
 *               application equals the application amount
 *                                                        21.07    vs 21.0673
 *                                                        2,107    vs 2106.73
 *   TRUNCATED : same, but application cut the decimals (ALLOW_TRUNCATE)
 *                                                        21.06    vs 21.0673
 *   Sign is ignored in every rule when IGNORE_SIGN is true.
 *
 * Outputs: global.retvalue (true/false), global.retmessage, global.gldetails (JSON)
 */

(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        const fs = require("fs");
        const path = require("path");

        // ---------------------------------------------------------
        // 1. INPUT
        // ---------------------------------------------------------
        const data = typeof testdata === "string" ? JSON.parse(testdata) : testdata;

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("testdata must be a JSON object.");
        }

        const asBool = (value, defaultValue) => {
            if (value === undefined || value === null || value === "") return defaultValue;
            return String(value).toLowerCase() === "true";
        };

        const GL_PATH = String(data.GL_PATH || data.FILE_PATH || "").trim();
        const AUTH_NUMBER = String(data.AUTH_NUMBER || "").trim();
        const NEXT_PAGE_XPATH = String(data.NEXT_PAGE_XPATH || "").trim();
        const IGNORE_SIGN = asBool(data.IGNORE_SIGN, true);
        const ALLOW_TRUNCATE = asBool(data.ALLOW_TRUNCATE, true);

        if (!GL_PATH) throw new Error("GL_PATH is mandatory.");
        if (!AUTH_NUMBER) throw new Error("AUTH_NUMBER is mandatory.");
        if (!xpathval || !String(xpathval).trim()) {
            throw new Error("xpathval must contain the application GL row XPath.");
        }

        const RAW_ROW_XPATH = String(xpathval).trim().replace(/^xpath=/i, "").trim();
        if (!RAW_ROW_XPATH) throw new Error("xpathval resolved to an empty XPath.");
        const ROW_SELECTOR = `xpath=${RAW_ROW_XPATH}`;

        // Application columns (1-based) on the GL Movements screen.
        const FROM_COL = 5;
        const TO_COL = 6;
        const AMOUNT_COL = 7;

        // ---------------------------------------------------------
        // 2. HELPERS
        // ---------------------------------------------------------
        const clean = (value) =>
            String(value ?? "").replace(/\u00A0/g, " ").trim();

        // Ignore whitespace, dashes and dots in account numbers.
        const normalizeAccount = (value) =>
            clean(value).replace(/[\s\-.]/g, "");

        // Parse an amount string.
        // Returns { value (signed), abs, decimals, negative } or null.
        const parseAmount = (value) => {
            let text = clean(value)
                .replace(/[A-Za-z]{3}/g, "")   // currency code e.g. AED
                .replace(/,/g, "")
                .replace(/\s+/g, "")
                .trim();

            if (!text) return null;

            const negative =
                /^\(.*\)$/.test(text) || /-/.test(text) || /DR$/i.test(text);

            text = text.replace(/[()\-+]|CR$|DR$/gi, "").trim();
            if (text.startsWith(".")) text = "0" + text;

            if (!/^\d+(?:\.\d+)?$/.test(text)) return null;

            const abs = Number(text);
            if (!Number.isFinite(abs)) return null;

            return {
                value: negative ? -abs : abs,
                abs,
                decimals: text.includes(".") ? text.split(".")[1].length : 0,
                negative
            };
        };

        const EPS = 0.000001;
        const RANK = { EXACT: 1, SIGN: 2, ROUNDED: 3, TRUNCATED: 4 };

        const roundHalfUp = (num, decimals) => {
            const f = Math.pow(10, decimals);
            return Math.round((num + 1e-9) * f) / f;
        };

        const truncateTo = (num, decimals) => {
            const f = Math.pow(10, decimals);
            return Math.floor((num + 1e-9) * f) / f;
        };

        // Compare GL file amount (expected) with the application amount (actual).
        // Returns { type, rank, note } or null.
        const compareAmounts = (expected, actual) => {
            if (!expected || !actual) return null;

            if (Math.abs(expected.value - actual.value) < EPS) {
                return { type: "EXACT", rank: RANK.EXACT, note: "exact match" };
            }

            if (IGNORE_SIGN && Math.abs(expected.abs - actual.abs) < EPS) {
                return {
                    type: "SIGN",
                    rank: RANK.SIGN,
                    note: `matched ignoring sign (file ${expected.negative ? "negative" : "positive"}, ` +
                          `application ${actual.negative ? "negative" : "positive"})`
                };
            }

            // Round-off: compare magnitudes when sign is ignored, otherwise same sign required.
            const signOk = IGNORE_SIGN || expected.negative === actual.negative;

            if (signOk) {
                const rounded = roundHalfUp(expected.abs, actual.decimals);
                if (Math.abs(rounded - actual.abs) < EPS) {
                    return {
                        type: "ROUNDED",
                        rank: RANK.ROUNDED,
                        note: `application amount is file actual ${expected.abs} rounded to ` +
                              `${actual.decimals} decimal(s)`
                    };
                }

                if (ALLOW_TRUNCATE) {
                    const cut = truncateTo(expected.abs, actual.decimals);
                    if (Math.abs(cut - actual.abs) < EPS) {
                        return {
                            type: "TRUNCATED",
                            rank: RANK.TRUNCATED,
                            note: `application amount is file actual ${expected.abs} truncated to ` +
                                  `${actual.decimals} decimal(s)`
                        };
                    }
                }
            }

            return null;
        };

        // Ignore ".0" (Excel numeric) and leading zeros.
        const normalizeAuth = (value) => {
            let v = clean(value);
            if (v.endsWith(".0")) v = v.slice(0, -2);
            return v.replace(/^0+(?=\d)/, "");
        };

        // Same account pair; swapped direction is accepted when sign is ignored (refund/reversal)
        const samePair = (expected, from, to) =>
            (expected.from === from && expected.to === to) ||
            (IGNORE_SIGN && expected.from === to && expected.to === from);

        const fmtAmt = (n) =>
            (n === null || n === undefined || Number.isNaN(n)) ? "N/A" : Number(n).toFixed(2);

        const fmtPosting = (p) =>
            `${p.entryType || "GL Entry"} | From: ${p.from} | To: ${p.to} | Amount: ${p.amountRaw || fmtAmt(p.amount)}`;

        // ---------------------------------------------------------
        // 3. CSV PARSER (keeps the original source line in __rawLine)
        // ---------------------------------------------------------
        function parseCSV(content) {
            content = String(content || "").replace(/^\uFEFF/, "");

            const records = [];
            let row = [];
            let field = "";
            let inQuotes = false;
            let recordStart = 0;

            const pushRecord = (rawEnd) => {
                row.push(field);
                if (row.some(v => clean(v) !== "")) {
                    records.push({
                        values: row,
                        rawLine: content.substring(recordStart, rawEnd)
                    });
                }
                row = [];
                field = "";
                recordStart = rawEnd;
            };

            for (let i = 0; i < content.length; i++) {
                const ch = content[i];
                const next = content[i + 1];

                if (ch === '"') {
                    if (inQuotes && next === '"') {
                        field += '"';
                        i++;
                    } else {
                        inQuotes = !inQuotes;
                    }
                } else if (ch === "," && !inQuotes) {
                    row.push(field);
                    field = "";
                } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
                    if (ch === "\r" && next === "\n") i++;
                    pushRecord(i + 1);
                } else {
                    field += ch;
                }
            }

            if (field !== "" || row.length > 0) pushRecord(content.length);
            if (records.length === 0) return [];

            const headers = records[0].values.map(h => clean(h));

            return records.slice(1).map(record => {
                const obj = {};
                headers.forEach((header, index) => {
                    obj[header] =
                        record.values[index] !== undefined ? clean(record.values[index]) : "";
                });
                obj.__rawLine = record.rawLine;
                return obj;
            });
        }

        // ---------------------------------------------------------
        // 4. GET FILES TO SEARCH (newest first)
        // ---------------------------------------------------------
        if (!fs.existsSync(GL_PATH)) {
            throw new Error("GL_PATH does not exist: " + GL_PATH);
        }

        const stats = fs.statSync(GL_PATH);
        let filesToSearch = [];

        if (stats.isFile()) {
            filesToSearch = [GL_PATH];
        } else if (stats.isDirectory()) {
            filesToSearch = fs.readdirSync(GL_PATH)
                .filter(name => name.toLowerCase().endsWith(".csv"))
                .map(name => ({
                    name,
                    mtime: fs.statSync(path.join(GL_PATH, name)).mtimeMs
                }))
                .sort((a, b) => b.mtime - a.mtime)
                .map(f => path.join(GL_PATH, f.name));

            if (filesToSearch.length === 0) {
                throw new Error("No CSV files found under GL_PATH: " + GL_PATH);
            }
        } else {
            throw new Error("GL_PATH must be a CSV file or directory.");
        }

        console.log(`Searching AUTH ${AUTH_NUMBER} in ${filesToSearch.length} file(s), newest first.`);

        // ---------------------------------------------------------
        // 5. SEARCH FILES FOR AUTH (merge hits from all files)
        // ---------------------------------------------------------
        let sourceFile = "";
        let expectedRawRows = [];
        const otherFilesWithHit = [];
        const contributingFiles = [];
        const seenKeys = new Set();
        const MERGE_FILES = asBool(data.MERGE_FILES, true);

        const requiredHeaders = ["I038_AUTH_ID", "GlFromAccount", "GlToAccount", "Amount"];

        for (const filePath of filesToSearch) {
            const rows = parseCSV(fs.readFileSync(filePath, "utf8"));
            if (rows.length === 0) continue;

            const headers = Object.keys(rows[0]);
            if (requiredHeaders.some(h => !headers.includes(h))) continue;

            const authRows = rows.filter(r =>
                normalizeAuth(r["I038_AUTH_ID"]) === normalizeAuth(AUTH_NUMBER));
            if (authRows.length === 0) continue;

            if (!sourceFile) {
                sourceFile = filePath;
            } else {
                otherFilesWithHit.push(filePath);
                if (!MERGE_FILES) continue;
            }
            contributingFiles.push(path.basename(filePath));

            for (const r of authRows) {
                // same posting repeated in a later extract is counted once
                // (serno is part of the key so different transactions never collapse)
                const key = [
                    clean(r["serno"]),
                    clean(r["entrytype"]),
                    normalizeAccount(r["GlFromAccount"]),
                    normalizeAccount(r["GlToAccount"]),
                    clean(r["Amount"])
                ].join("|");
                if (seenKeys.has(key) && filePath !== sourceFile) continue;
                seenKeys.add(key);
                r.__file = path.basename(filePath);
                expectedRawRows.push(r);
            }
        }

        if (expectedRawRows.length === 0) {
            throw new Error(`AUTH ${AUTH_NUMBER} was not found in any CSV under ${GL_PATH}.`);
        }

        if (otherFilesWithHit.length > 0) {
            console.log(
                `AUTH ${AUTH_NUMBER} also found in ${otherFilesWithHit.length} other file(s): ` +
                otherFilesWithHit.join(", ") + (MERGE_FILES ? " (merged)" : " (ignored)")
            );
        }

        // ---------------------------------------------------------
        // 6. BUILD EXPECTED GL POSTINGS
        // ---------------------------------------------------------
        let expectedRows = expectedRawRows.map((row, index) => {
            const amountRaw = clean(row["Amount"]);
            const amountInfo = parseAmount(amountRaw);
            return {
                sourceIndex: index + 1,
                serno: clean(row["serno"]),
                entryType: clean(row["entrytype"]),
                from: normalizeAccount(row["GlFromAccount"]),
                to: normalizeAccount(row["GlToAccount"]),
                amountRaw,
                amountInfo,
                amount: amountInfo ? amountInfo.value : null,
                rawLine: row.__rawLine || "",
                file: row.__file || "",
                matched: false
            };
        });

        console.log("");
        console.log("==============================================");
        console.log(`AUTH FOUND: ${AUTH_NUMBER}`);
        console.log(`SOURCE FILE(S): ${contributingFiles.join(", ")}`);
        console.log(`EXPECTED POSTINGS (all, before scoping): ${expectedRows.length}`);
        console.log("==============================================");
        expectedRows.forEach((r, i) =>
            console.log(`Expected ${i + 1}: [serno ${r.serno}] ${fmtPosting(r)}`));

        // ---------------------------------------------------------
        // 6.5 LOCATE THE FRAME USING xpathval
        // ---------------------------------------------------------
        const timeoutMs = Number(timeoutsec || 30) * 1000;
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            throw new Error("timeoutsec must be a positive number.");
        }

        let targetFrame = null;
        const deadline = Date.now() + timeoutMs;

        while (Date.now() < deadline && !targetFrame) {
            for (const frame of page.frames()) {
                try {
                    const rowsInFrame = frame.locator(ROW_SELECTOR);
                    const count = await rowsInFrame.count();
                    if (count > 0 && await rowsInFrame.first().isVisible()) {
                        targetFrame = frame;
                        break;
                    }
                } catch (ignored) {
                    // frame may detach during navigation
                }
            }
            if (!targetFrame) {
                await new Promise(resolve => setTimeout(resolve, 200));
            }
        }

        if (!targetFrame) {
            throw new Error(
                "Application GL rows were not found in any frame using the XPath supplied through xpathval."
            );
        }

        // ---------------------------------------------------------
        // 6.6 SCOPE EXPECTED ROWS TO THE GLKEY SHOWN IN THE APPLICATION
        // ---------------------------------------------------------
        const SCOPE_BY_SERNO = asBool(data.SCOPE_BY_SERNO, true);
        let scopeNote = "";

        if (SCOPE_BY_SERNO) {
            // td[1] of the first row is GLKey; GLKEY in testdata overrides it
            const glKey = clean(data.GLKEY) ||
                clean(await targetFrame.locator(ROW_SELECTOR).first().locator("td").first().innerText());
            const glDigits = glKey.replace(/\D/g, "");

            const inScope = expectedRows.filter(r => {
                const s = r.serno.replace(/\D/g, "");
                return s && glDigits.endsWith(s);
            });
            const outOfScope = expectedRows.filter(r => !inScope.includes(r));

            if (inScope.length > 0) {
                expectedRows = inScope;
                scopeNote = `Scoped to GLKey ${glKey} (serno ${[...new Set(inScope.map(r => r.serno))].join(",")}); ` +
                            `${outOfScope.length} posting(s) of other transaction(s) excluded. `;
                outOfScope.forEach(r =>
                    console.log(`OUT OF SCOPE (serno ${r.serno}): ${fmtPosting(r)}`));
            } else {
                scopeNote = `No file row has a serno matching GLKey ${glKey}; validated all AUTH postings. `;
            }
            console.log(scopeNote);
        }

        console.log(`EXPECTED POSTINGS (after scoping): ${expectedRows.length}`);

        // ---------------------------------------------------------
        // 7. READ APPLICATION ROWS PAGE BY PAGE
        // ---------------------------------------------------------
        const results = [];
        let appRowSequence = 0;
        let pageNumber = 1;
        let continuePaging = true;
        const MAX_PAGES = 100;

        while (continuePaging) {
            if (pageNumber > MAX_PAGES) {
                throw new Error(`Stopped after ${MAX_PAGES} pages to prevent an infinite pagination loop.`);
            }

            const rowLocator = targetFrame.locator(ROW_SELECTOR);
            const rowCount = await rowLocator.count();

            if (rowCount === 0 && pageNumber === 1) {
                throw new Error("No GL data rows were found in the application using xpathval.");
            }

            console.log("");
            console.log(`Application Page ${pageNumber}: ${rowCount} row(s)`);

            for (let i = 0; i < rowCount; i++) {
                appRowSequence++;

                const row = rowLocator.nth(i);
                const cells = row.locator("td");
                const cellCount = await cells.count();

                if (cellCount < AMOUNT_COL) {
                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "FAIL",
                        reason: `Expected at least ${AMOUNT_COL} columns but found ${cellCount}.`
                    });
                    console.log(`FAIL App Row ${appRowSequence}: insufficient columns (${cellCount}).`);
                    continue;
                }

                const actualFrom = normalizeAccount(await cells.nth(FROM_COL - 1).innerText());
                const actualTo = normalizeAccount(await cells.nth(TO_COL - 1).innerText());
                const actualAmountText = clean(await cells.nth(AMOUNT_COL - 1).innerText());
                const actualInfo = parseAmount(actualAmountText);
                const actualAmount = actualInfo ? actualInfo.value : null;

                console.log(
                    `App Row ${appRowSequence}: ${actualFrom} -> ${actualTo} | ${actualAmountText}`
                );

                // Best FROM + TO + AMOUNT match among unmatched expected rows.
                let best = null;
                for (const expected of expectedRows) {
                    if (expected.matched) continue;
                    if (!samePair(expected, actualFrom, actualTo)) continue;
                    const result = compareAmounts(expected.amountInfo, actualInfo);
                    if (result && (!best || result.rank < best.result.rank)) {
                        best = { expected, result };
                    }
                }

                if (best) {
                    const expectedMatch = best.expected;
                    expectedMatch.matched = true;

                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "PASS",
                        authNumber: AUTH_NUMBER,
                        entryType: expectedMatch.entryType,
                        from: actualFrom,
                        to: actualTo,
                        amount: actualAmount,
                        amountRaw: actualAmountText,
                        fileAmountRaw: expectedMatch.amountRaw,
                        matchType: best.result.type,
                        matchNote: best.result.note,
                        serno: expectedMatch.serno,
                        matchedFile: expectedMatch.file,
                        matchedFileLine: expectedMatch.rawLine
                    });

                    console.log(
                        `PASS [${best.result.type}] App Row ${appRowSequence} -> ` +
                        `${expectedMatch.entryType || "GL Entry"} | app ${actualAmountText} vs file ` +
                        `${expectedMatch.amountRaw} | ${best.result.note}`
                    );
                    console.log("Matched File Line:");
                    console.log(expectedMatch.rawLine);
                    continue;
                }

                // Same account pair but different amount?
                const accountPairMatch = expectedRows.find(expected =>
                    !expected.matched && samePair(expected, actualFrom, actualTo)
                );

                if (accountPairMatch) {
                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "FAIL",
                        reason: "Amount mismatch",
                        actual: { from: actualFrom, to: actualTo, amount: actualAmount, amountRaw: actualAmountText },
                        expected: {
                            entryType: accountPairMatch.entryType,
                            from: accountPairMatch.from,
                            to: accountPairMatch.to,
                            amount: accountPairMatch.amount,
                            amountRaw: accountPairMatch.amountRaw,
                            matchedFileLine: accountPairMatch.rawLine
                        }
                    });
                    console.log(
                        `FAIL App Row ${appRowSequence}: amount mismatch. ` +
                        `Expected ${accountPairMatch.amountRaw}, Actual ${actualAmountText}`
                    );
                } else {
                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "FAIL",
                        reason: "No expected GL posting found for this From/To/Amount combination.",
                        actual: { from: actualFrom, to: actualTo, amount: actualAmount, amountRaw: actualAmountText }
                    });
                    console.log(`FAIL App Row ${appRowSequence}: no expected GL posting found.`);
                    console.log("EXPECTED:", JSON.stringify(expectedRows.map(r => [r.from, r.to, r.amountRaw, r.matched])));
                    console.log("ACTUAL  :", JSON.stringify([actualFrom, actualTo, actualAmountText]));
                }
            }

            // Stop once every expected row is matched.
            if (expectedRows.every(r => r.matched)) {
                continuePaging = false;
                break;
            }

            // Pagination is optional.
            if (!NEXT_PAGE_XPATH) {
                continuePaging = false;
                break;
            }

            const nextButton = targetFrame.locator(`xpath=${NEXT_PAGE_XPATH}`).first();
            if ((await nextButton.count()) === 0) {
                continuePaging = false;
                break;
            }

            const disabled = await nextButton.evaluate(el => {
                const attrDisabled = el.hasAttribute("disabled");
                const ariaDisabled =
                    String(el.getAttribute("aria-disabled") || "").toLowerCase() === "true";
                const classDisabled = String(el.className || "").toLowerCase().includes("disabled");
                return attrDisabled || ariaDisabled || classDisabled;
            }).catch(() => false);

            if (disabled) {
                continuePaging = false;
                break;
            }

            const oldFirstRowText =
                rowCount > 0 ? clean(await rowLocator.nth(0).innerText()) : "";

            await nextButton.click();

            const changed = await targetFrame.waitForFunction(
                ({ rowXPath, oldText }) => {
                    const result = document.evaluate(
                        rowXPath,
                        document,
                        null,
                        XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
                        null
                    );
                    if (result.snapshotLength === 0) return false;
                    const first = result.snapshotItem(0);
                    const current = (first.innerText || first.textContent || "").trim();
                    return current !== oldText;
                },
                { rowXPath: RAW_ROW_XPATH, oldText: oldFirstRowText },
                { timeout: Math.max(1000, Number(timeoutsec || 10) * 1000) }
            ).then(() => true).catch(() => false);

            if (!changed) {
                console.log("Pagination stopped because clicking Next did not change the GL rows.");
                continuePaging = false;
                break;
            }

            pageNumber++;
        }

        // ---------------------------------------------------------
        // 8. EXPECTED ROWS MISSING IN APPLICATION
        // ---------------------------------------------------------
        const missingExpected = expectedRows.filter(r => !r.matched);

        for (const expected of missingExpected) {
            results.push({
                status: "FAIL",
                reason: "Expected GL posting was not found in the application.",
                entryType: expected.entryType,
                expected: {
                    from: expected.from,
                    to: expected.to,
                    amount: expected.amount,
                    amountRaw: expected.amountRaw,
                    matchedFileLine: expected.rawLine
                }
            });
            console.log(`MISSING: ${fmtPosting(expected)}`);
        }

        const failedRows = results.filter(r => r.status === "FAIL");
        const passedRows = results.filter(r => r.status === "PASS");

        const overallPass =
            failedRows.length === 0 &&
            missingExpected.length === 0 &&
            expectedRows.length === passedRows.length;

        // ---------------------------------------------------------
        // Shared result helper (Global and/or Node global)
        // ---------------------------------------------------------
        const setSharedResult = (retvalue, retmessage, details) => {
            if (typeof Global !== "undefined") {
                Global.retvalue = retvalue;
                Global.retmessage = retmessage;
                Global.gldetails = JSON.stringify(details);
            }
            if (typeof global !== "undefined") {
                global.retvalue = retvalue;
                global.retmessage = retmessage;
                global.gldetails = JSON.stringify(details);
            }
        };

        // ---------------------------------------------------------
        // 9. FINAL RESULT
        // ---------------------------------------------------------
        const sourceFilesText = contributingFiles.join(", ");

        const matchedText = passedRows.length > 0
            ? passedRows
                .map((r, i) =>
                    `#${i + 1} ${r.entryType || "GL Entry"} | From: ${r.from} | To: ${r.to} | ` +
                    `App amount: ${r.amountRaw} | File amount: ${r.fileAmountRaw} | ` +
                    `[${r.matchType}] (App page ${r.page}, row ${r.applicationRow})`
                )
                .join(" ; ")
            : "none";

        const failedText = failedRows
            .map(r => {
                if (r.reason === "Amount mismatch") {
                    return `App row ${r.applicationRow}: Amount mismatch ` +
                        `(${r.actual.from} -> ${r.actual.to}, app ${r.actual.amountRaw} ` +
                        `vs file ${r.expected.amountRaw})`;
                }
                if (r.actual) {
                    return `App row ${r.applicationRow}: ${r.reason} ` +
                        `(${r.actual.from} -> ${r.actual.to} | ${r.actual.amountRaw})`;
                }
                if (r.expected && r.applicationRow === undefined) {
                    return `Missing in app: ${r.entryType || "GL Entry"} | ` +
                        `From: ${r.expected.from} | To: ${r.expected.to} | Amount: ${r.expected.amountRaw}`;
                }
                return `App row ${r.applicationRow}: ${r.reason}`;
            })
            .join(" ; ");

        const summary = overallPass
            ? `Success. AUTH ${AUTH_NUMBER}: \n ${passedRows.length}/${expectedRows.length} GL postings validated successfully. ` +
              `Source file(s): ${sourceFilesText}. ${scopeNote}\n Matched: ${matchedText}`
            : `Failure. AUTH ${AUTH_NUMBER}: ${passedRows.length}/${expectedRows.length} expected GL postings matched; ` +
              `${failedRows.length} validation issue(s) found. Source file(s): ${sourceFilesText}. ${scopeNote}` +
              `\n Matched: ${matchedText}. \n Issues: ${failedText}`;

        console.log("");
        console.log("==============================================");
        console.log(summary);
        console.log("==============================================");

        setSharedResult(overallPass, summary, {
            authNumber: AUTH_NUMBER,
            sourceFile,
            sourceFiles: contributingFiles,
            otherFilesWithHit,
            scopeNote,
            ignoreSign: IGNORE_SIGN,
            allowTruncate: ALLOW_TRUNCATE,
            expectedCount: expectedRows.length,
            passedCount: passedRows.length,
            failedCount: failedRows.length,
            results
        });

        return summary;

    } catch (error) {
        const message = `Failure. ${error.message}`;
        console.error(message);

        if (typeof Global !== "undefined") {
            Global.retvalue = false;
            Global.retmessage = message;
            Global.gldetails = JSON.stringify({ error: error.message });
        }
        if (typeof global !== "undefined") {
            global.retvalue = false;
            global.retmessage = message;
            global.gldetails = JSON.stringify({ error: error.message });
        }

        return message;
    }

});
