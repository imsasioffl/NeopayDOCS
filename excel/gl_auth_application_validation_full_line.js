
 
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        const fs = require("fs");
        const path = require("path");

        // ---------------------------------------------------------
        // 1. INPUT
        // ---------------------------------------------------------
        const data = typeof testdata === "string"
            ? JSON.parse(testdata)
            : testdata;

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("testdata must be a JSON object.");
        }

        const GL_PATH = String(data.GL_PATH || data.FILE_PATH || "").trim();
        const AUTH_NUMBER = String(data.AUTH_NUMBER || "").trim();
        const NEXT_PAGE_XPATH = String(data.NEXT_PAGE_XPATH || "").trim();

        if (!GL_PATH) {
            throw new Error("GL_PATH is mandatory.");
        }

        if (!AUTH_NUMBER) {
            throw new Error("AUTH_NUMBER is mandatory.");
        }

        if (!xpathval || !String(xpathval).trim()) {
            throw new Error("xpathval must contain the application GL row XPath.");
        }

        // xpathval is the ONLY locator used for the GL application rows.
        // Accept either raw XPath (//table/...) or Playwright form (xpath=//table/...).
        const RAW_ROW_XPATH = String(xpathval)
            .trim()
            .replace(/^xpath=/i, "")
            .trim();

        if (!RAW_ROW_XPATH) {
            throw new Error("xpathval resolved to an empty XPath.");
        }

        const ROW_SELECTOR = `xpath=${RAW_ROW_XPATH}`;

        // Application columns from the supplied GL Movements screen.
        const FROM_COL = 5;
        const TO_COL = 6;
        const AMOUNT_COL = 7;

        // ---------------------------------------------------------
        // 2. HELPERS
        // ---------------------------------------------------------
        const clean = (value) =>
            String(value ?? "")
                .replace(/\u00A0/g, " ")
                .trim();

        const normalizeAccount = (value) =>
            clean(value).replace(/\s+/g, "");

        const normalizeAmount = (value) => {
            let text = clean(value)
                .replace(/AED/gi, "")
                .replace(/,/g, "")
                .trim();

            if (text.startsWith(".")) {
                text = "0" + text;
            } else if (text.startsWith("-.")) {
                text = "-0" + text.substring(1);
            }

            const num = Number(text);
            return Number.isFinite(num) ? num : null;
        };

        const sameAmount = (a, b) => {
            const first = normalizeAmount(a);
            const second = normalizeAmount(b);

            if (first === null || second === null) {
                return false;
            }

            // Exact accounting value comparison with small floating-point tolerance.
            return Math.abs(first - second) < 0.000001;
        };

        const normalizeAuth = (value) => {
            const v = clean(value);
            return v.endsWith(".0") ? v.slice(0, -2) : v;
        };

        // ---------------------------------------------------------
        // 3. CSV PARSER
        // ---------------------------------------------------------
        // Parses CSV and preserves the complete original source record
        // in __rawLine. The source record is never reconstructed.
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
                    if (ch === "\r" && next === "\n") {
                        i++;
                    }
                    pushRecord(i + 1);
                } else {
                    field += ch;
                }
            }

            if (field !== "" || row.length > 0) {
                pushRecord(content.length);
            }

            if (records.length === 0) {
                return [];
            }

            const headers = records[0].values.map(h => clean(h));

            return records.slice(1).map(record => {
                const obj = {};

                headers.forEach((header, index) => {
                    obj[header] =
                        record.values[index] !== undefined
                            ? clean(record.values[index])
                            : "";
                });

                obj.__rawLine = record.rawLine;
                return obj;
            });
        }

        // ---------------------------------------------------------
        // 4. GET FILES TO SEARCH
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
                .sort()
                .map(name => path.join(GL_PATH, name));

            if (filesToSearch.length === 0) {
                throw new Error("No CSV files found under GL_PATH: " + GL_PATH);
            }
        } else {
            throw new Error("GL_PATH must be a CSV file or directory.");
        }

        console.log(`Searching AUTH ${AUTH_NUMBER} in ${filesToSearch.length} file(s).`);

        // ---------------------------------------------------------
        // 5. SEARCH FILES ONE BY ONE FOR AUTH
        // ---------------------------------------------------------
        let sourceFile = "";
        let expectedRawRows = [];

        for (const filePath of filesToSearch) {
            console.log(`Searching file: ${filePath}`);

            const content = fs.readFileSync(filePath, "utf8");
            const rows = parseCSV(content);

            if (rows.length === 0) {
                continue;
            }

            const requiredHeaders = [
                "I038_AUTH_ID",
                "GlFromAccount",
                "GlToAccount",
                "Amount"
            ];

            const headers = Object.keys(rows[0]);
            const missing = requiredHeaders.filter(h => !headers.includes(h));

            if (missing.length > 0) {
                console.log(
                    `Skipping ${filePath}; missing column(s): ${missing.join(", ")}`
                );
                continue;
            }

            const authRows = rows.filter(row =>
                normalizeAuth(row["I038_AUTH_ID"]) === normalizeAuth(AUTH_NUMBER)
            );

            if (authRows.length > 0) {
                sourceFile = filePath;
                expectedRawRows = authRows;
                break;
            }
        }

        if (expectedRawRows.length === 0) {
            throw new Error(
                `AUTH ${AUTH_NUMBER} was not found in any CSV under ${GL_PATH}.`
            );
        }

        // ---------------------------------------------------------
        // 6. BUILD EXPECTED GL POSTINGS
        // ---------------------------------------------------------
        const expectedRows = expectedRawRows.map((row, index) => ({
            sourceIndex: index + 1,
            entryType: clean(row["entrytype"]),
            from: normalizeAccount(row["GlFromAccount"]),
            to: normalizeAccount(row["GlToAccount"]),
            amount: normalizeAmount(row["Amount"]),
            rawLine: row.__rawLine || "",
            matched: false
        }));

        console.log("");
        console.log("==============================================");
        console.log(`AUTH FOUND: ${AUTH_NUMBER}`);
        console.log(`SOURCE FILE: ${sourceFile}`);
        console.log(`EXPECTED POSTINGS: ${expectedRows.length}`);
        console.log("==============================================");

        expectedRows.forEach((r, i) => {
            console.log(
                `Expected ${i + 1}: ${r.entryType || "GL Entry"} | ` +
                `${r.from} -> ${r.to} | ${r.amount}`
            );
        });

        // ---------------------------------------------------------
        // 6.5 LOCATE THE CORRECT FRAME USING xpathval
        // ---------------------------------------------------------
        const timeoutMs = Number(timeoutsec || 30) * 1000;

        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            throw new Error("timeoutsec must be a positive number.");
        }

        // No hard-coded table locator here. The row XPath received in xpathval
        // is used to identify which page/frame contains the GL rows.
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
                    // A frame can detach while the application is navigating.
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
        // 7. READ APPLICATION ROWS PAGE BY PAGE
        // ---------------------------------------------------------
        const results = [];
        let appRowSequence = 0;
        let pageNumber = 1;
        let continuePaging = true;
        const MAX_PAGES = 100;

        while (continuePaging) {
            if (pageNumber > MAX_PAGES) {
                throw new Error(
                    `Stopped after ${MAX_PAGES} pages to prevent an infinite pagination loop.`
                );
            }

            const rowLocator = targetFrame.locator(ROW_SELECTOR);
            const rowCount = await rowLocator.count();

            if (rowCount === 0 && pageNumber === 1) {
                throw new Error(
                    "No GL data rows were found in the application using xpathval."
                );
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

                    console.log(
                        `FAIL App Row ${appRowSequence}: insufficient columns (${cellCount}).`
                    );
                    continue;
                }

                const actualFrom = normalizeAccount(
                    await cells.nth(FROM_COL - 1).innerText()
                );

                const actualTo = normalizeAccount(
                    await cells.nth(TO_COL - 1).innerText()
                );

                const actualAmountText = clean(
                    await cells.nth(AMOUNT_COL - 1).innerText()
                );

                const actualAmount = normalizeAmount(actualAmountText);

                console.log(
                    `App Row ${appRowSequence}: ` +
                    `${actualFrom} -> ${actualTo} | ${actualAmountText}`
                );

                // First try exact FROM + TO + AMOUNT match.
                let expectedMatch = expectedRows.find(expected =>
                    !expected.matched &&
                    expected.from === actualFrom &&
                    expected.to === actualTo &&
                    sameAmount(expected.amount, actualAmount)
                );

                if (expectedMatch) {
                    expectedMatch.matched = true;

                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "PASS",
                        entryType: expectedMatch.entryType,
                        from: actualFrom,
                        to: actualTo,
                        amount: actualAmount,
                        matchedFileLine: expectedMatch.rawLine
                    });

                    console.log(
                        `PASS App Row ${appRowSequence} -> ${expectedMatch.entryType || "GL Entry"}`
                    );
                    console.log("Matched File Line:");
                    console.log(expectedMatch.rawLine);

                    continue;
                }

                // Produce a useful reason if account pair exists but amount differs.
                const accountPairMatch = expectedRows.find(expected =>
                    !expected.matched &&
                    expected.from === actualFrom &&
                    expected.to === actualTo
                );

                if (accountPairMatch) {
                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "FAIL",
                        reason: "Amount mismatch",
                        actual: {
                            from: actualFrom,
                            to: actualTo,
                            amount: actualAmount
                        },
                        expected: {
                            entryType: accountPairMatch.entryType,
                            from: accountPairMatch.from,
                            to: accountPairMatch.to,
                            amount: accountPairMatch.amount,
                            matchedFileLine: accountPairMatch.rawLine
                        }
                    });

                    console.log(
                        `FAIL App Row ${appRowSequence}: amount mismatch. ` +
                        `Expected ${accountPairMatch.amount}, Actual ${actualAmount}`
                    );
                } else {
                    results.push({
                        applicationRow: appRowSequence,
                        page: pageNumber,
                        status: "FAIL",
                        reason: "No expected GL posting found for this From/To/Amount combination.",
                        actual: {
                            from: actualFrom,
                            to: actualTo,
                            amount: actualAmount
                        }
                    });

                    console.log(
                        `FAIL App Row ${appRowSequence}: no expected GL posting found.`
                    );
                }
            }

            // Stop if every expected row has already been matched.
            if (expectedRows.every(row => row.matched)) {
                continuePaging = false;
                break;
            }

            // Pagination is optional because the exact DOM/XPath of the ">" control
            // cannot be derived safely from a screenshot alone.
            if (!NEXT_PAGE_XPATH) {
                continuePaging = false;
                break;
            }

            const nextButton = targetFrame.locator(`xpath=${NEXT_PAGE_XPATH}`).first();
            const nextCount = await nextButton.count();

            if (nextCount === 0) {
                continuePaging = false;
                break;
            }

            const disabled = await nextButton.evaluate(el => {
                const attrDisabled = el.hasAttribute("disabled");
                const ariaDisabled = String(el.getAttribute("aria-disabled") || "")
                    .toLowerCase() === "true";
                const classDisabled = String(el.className || "")
                    .toLowerCase()
                    .includes("disabled");

                return attrDisabled || ariaDisabled || classDisabled;
            }).catch(() => false);

            if (disabled) {
                continuePaging = false;
                break;
            }

            // Capture first row before click to detect page change.
            const oldFirstRowText =
                rowCount > 0
                    ? clean(await rowLocator.nth(0).innerText())
                    : "";

            await nextButton.click();

            // Wait for the table to change. If it does not, stop rather than loop forever.
            const changed = await targetFrame.waitForFunction(
                ({ rowXPath, oldText }) => {
                    const result = document.evaluate(
                        rowXPath,
                        document,
                        null,
                        XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
                        null
                    );

                    if (result.snapshotLength === 0) {
                        return false;
                    }

                    const first = result.snapshotItem(0);
                    const current = (first.innerText || first.textContent || "").trim();

                    return current !== oldText;
                },
                {
                    rowXPath: RAW_ROW_XPATH,
                    oldText: oldFirstRowText
                },
                {
                    timeout: Math.max(
                        1000,
                        Number(timeoutsec || 10) * 1000
                    )
                }
            ).then(() => true).catch(() => false);

            if (!changed) {
                console.log(
                    "Pagination stopped because clicking Next did not change the GL rows."
                );
                continuePaging = false;
                break;
            }

            pageNumber++;
        }

        // ---------------------------------------------------------
        // 8. FIND EXPECTED ROWS MISSING IN APPLICATION
        // ---------------------------------------------------------
        const missingExpected = expectedRows.filter(row => !row.matched);

        for (const expected of missingExpected) {
            results.push({
                status: "FAIL",
                reason: "Expected GL posting was not found in the application.",
                entryType: expected.entryType,
                expected: {
                    from: expected.from,
                    to: expected.to,
                    amount: expected.amount,
                    matchedFileLine: expected.rawLine
                }
            });

            console.log(
                `MISSING: ${expected.entryType || "GL Entry"} | ` +
                `${expected.from} -> ${expected.to} | ${expected.amount}`
            );
        }

        const failedRows = results.filter(r => r.status === "FAIL");
        const passedRows = results.filter(r => r.status === "PASS");

        const overallPass =
            failedRows.length === 0 &&
            missingExpected.length === 0 &&
            expectedRows.length === passedRows.length;

        // ---------------------------------------------------------
        // Shared result helper. TerrA implementations may expose either
        // Global or Node's global object, so populate whichever is available.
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
        const summary = overallPass
            ? `Success. AUTH ${AUTH_NUMBER}: ${passedRows.length}/${expectedRows.length} GL postings validated successfully. Complete matched file lines are available in gldetails.`
            : `Failure. AUTH ${AUTH_NUMBER}: ${passedRows.length}/${expectedRows.length} expected GL postings matched; ${failedRows.length} validation issue(s) found. Complete source file lines are included in gldetails where available.`;

        console.log("");
        console.log("==============================================");
        console.log(summary);
        console.log("==============================================");

        setSharedResult(overallPass, summary, {
            authNumber: AUTH_NUMBER,
            sourceFile,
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


// ===

/*
 * TerrA / Playwright Keyword
 * Validate GL Movement application rows against GL dump CSV using AUTH number.
 *
 * INPUTS
 * ------
 * xpathval:
 *   XPath that returns all GL data rows in the application table.
 *   This same xpathval is also used to locate the correct nested frame.
 *   No GL table locator is hard-coded in this keyword.
 *
 * testdata:
 * {
 *   "GL_PATH": "C:\\GLDump\\",
 *   "AUTH_NUMBER": "654551",
 *   "NEXT_PAGE_XPATH": ""
 * }
 *
 * GL_PATH may be:
 *   1) a single CSV file, or
 *   2) a directory containing CSV files.
 *
 * Application table layout is fixed as:
 *   td[5] = From Account
 *   td[6] = To Account
 *   td[7] = Amount
 *
 * Matching key:
 *   From Account + To Account + Amount
 *
 * Final:
 *   global.retvalue  = true / false
 *   global.retmessage = detailed result
 *   global.gldetails  = JSON detail
 */
