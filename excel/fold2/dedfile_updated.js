/*
 * TerrA / Playwright Keyword
 * Validate DED MERPOS posted amount in application using Merchant ID and optional Posting Date.
 *
 * SOURCE FILE FORMAT (pipe-delimited):
 *   field[7]  -> Merchant ID + Merchant Name
 *   field[32] -> Posting Date (example: 24SEP2026)
 *   field[34] -> Posted Amount (example: 0000000000000024605.50)
 *
 * INPUTS
 * ------
 * xpathval:
 *   XPath that returns the application rows to inspect.
 *   The keyword uses xpathval both for frame detection and row iteration.
 *
 * testdata:
 * {
 *   "DED_PATH": "C:\\DED\\",
 *   "MERCHANT_ID": "001000352524",
 *   "POSTING_DATE": "30/09/2026",   // optional
 *   "NEXT_PAGE_XPATH": ""
 * }
 *
 * DED_PATH may point to:
 *   1) one .txt/.dat file, or
 *   2) a directory containing DED files.
 *
 * File-side matching:
 *   - Merchant ID is mandatory.
 *   - Posting Date is optional.
 *   - If date is supplied, Merchant + Date are used across ALL files.
 *   - If date is omitted, every occurrence of the Merchant across ALL files/dates is collected.
 *   - Application amount passes if it exactly matches ANY collected DED amount.
 *
 * Application-side matching:
 *   - No hardcoded Amount column is required.
 *   - Each row's <td> cells are read one by one.
 *   - Numeric cell values are normalized.
 *   - File amount 0000000000000024605.50 matches UI amount 24,605.50.
 *
 * Final output:
 *   global.retvalue / global.retvalue = true or false
 *   global.retmessage / global.retmessage = result message
 *   global.deddetails / global.deddetails = JSON details
 *
 * Success example:
 *   Success. Merchant 001000352524 amount 24,605.50 validated successfully.
 *   Posted date: 24SEP2026.
 */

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

        const DED_PATH = String(
            data.DED_PATH ||
            data.FILE_PATH ||
            ""
        ).trim();

        const MERCHANT_ID = String(data.MERCHANT_ID || "").trim();
        const POSTING_DATE = String(
            data.POSTING_DATE ||
            data.DATE ||
            data.BUSINESS_DATE ||
            ""
        ).trim();
        const NEXT_PAGE_XPATH = String(data.NEXT_PAGE_XPATH || "").trim();

        if (!DED_PATH) {
            throw new Error("DED_PATH is mandatory.");
        }

        if (!MERCHANT_ID) {
            throw new Error("MERCHANT_ID is mandatory.");
        }

        if (!xpathval || !String(xpathval).trim()) {
            throw new Error(
                "xpathval must contain the application row XPath."
            );
        }

        const ROW_XPATH = String(xpathval).trim();
        const timeoutMs = Math.max(
            1000,
            Number(timeoutsec || 30) * 1000
        );

        // ---------------------------------------------------------
        // 2. NORMALIZATION HELPERS
        // ---------------------------------------------------------
        const clean = value =>
            String(value ?? "")
                .replace(/\u00A0/g, " ")
                .trim();

        // Normalize a supplied date to the DED posting-date format.
        // Examples:
        //   30/09/2026 -> 30SEP2026
        //   30-09-2026 -> 30SEP2026
        //   30 SEP 2026 -> 30SEP2026
        //   30SEP2026 -> 30SEP2026
        //   2026-09-30 -> 30SEP2026
        const normalizePostingDate = value => {
            const text = clean(value).toUpperCase();
            if (!text) {
                return "";
            }

            const monthMap = {
                JAN: "JAN", FEB: "FEB", MAR: "MAR", APR: "APR",
                MAY: "MAY", JUN: "JUN", JUL: "JUL", AUG: "AUG",
                SEP: "SEP", OCT: "OCT", NOV: "NOV", DEC: "DEC"
            };

            let match = text.match(/^(\\d{1,2})[\\/\\-. ]+([A-Z]{3,9})[\\/\\-. ]+(\\d{4})$/);
            if (match) {
                const day = match[1].padStart(2, "0");
                const monthKey = match[2].slice(0, 3);
                const month = monthMap[monthKey];
                if (month) {
                    return `${day}${month}${match[3]}`;
                }
            }

            match = text.match(/^(\\d{4})[\\/\\-. ]+(\\d{1,2})[\\/\\-. ]+(\\d{1,2})$/);
            if (match) {
                const year = match[1];
                const monthNumber = Number(match[2]);
                const day = String(match[3]).padStart(2, "0");
                const monthNames = [
                    "", "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
                    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"
                ];
                if (monthNumber >= 1 && monthNumber <= 12) {
                    return `${day}${monthNames[monthNumber]}${year}`;
                }
            }

            match = text.match(/^(\\d{1,2})[ ]*([A-Z]{3})[ ]*(\\d{4})$/);
            if (match && monthMap[match[2]]) {
                return `${match[1].padStart(2, "0")}${match[2]}${match[3]}`;
            }

            return text.replace(/[\\/\\-. ]/g, "");
        };

        const requestedPostingDate = normalizePostingDate(POSTING_DATE);

        const normalizeAmount = value => {
            let text = clean(value);

            if (!text) {
                return null;
            }

            // Remove common presentation formatting.
            text = text
                .replace(/AED/gi, "")
                .replace(/,/g, "")
                .replace(/\s+/g, "")
                .trim();

            // Optional accounting negative notation: (123.45)
            if (/^\(.+\)$/.test(text)) {
                text = "-" + text.slice(1, -1);
            }

            // Only accept a numeric cell after formatting is removed.
            if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) {
                return null;
            }

            if (text.startsWith(".")) {
                text = "0" + text;
            } else if (text.startsWith("-.")) {
                text = "-0" + text.substring(1);
            } else if (text.startsWith("+.")) {
                text = "+0" + text.substring(1);
            }

            const number = Number(text);
            return Number.isFinite(number) ? number : null;
        };

        const sameAmount = (left, right) => {
            const a = normalizeAmount(left);
            const b = normalizeAmount(right);

            if (a === null || b === null) {
                return false;
            }

            return Math.abs(a - b) < 0.000001;
        };

        const formatAmount = value => {
            const n = normalizeAmount(value);

            if (n === null) {
                return clean(value);
            }

            return n.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        };

        const extractMerchantId = merchantField => {
            const value = clean(merchantField);

            if (!value) {
                return "";
            }

            // Merchant ID is the first whitespace-separated token
            // in field[7], e.g.:
            // "001000352524   POS Merchant"
            return value.split(/\s+/)[0] || "";
        };

               // ---------------------------------------------------------
        // 3. BUILD FILE LIST
        // ---------------------------------------------------------
        if (!fs.existsSync(DED_PATH)) {
            throw new Error("DED_PATH does not exist: " + DED_PATH);
        }

        const stat = fs.statSync(DED_PATH);
        let filesToSearch = [];

        if (stat.isFile()) {
            filesToSearch = [DED_PATH];
        } else if (stat.isDirectory()) {
            filesToSearch = fs.readdirSync(DED_PATH)
                .filter(name => {
                    const ext = path.extname(name).toLowerCase();
                    return ext === ".txt" ||
                           ext === ".dat" ||
                           ext === ".ded" ||
                           ext === "";               // no-extension files included
                })
                .sort()
                .map(name => path.join(DED_PATH, name));

            if (filesToSearch.length === 0) {
                throw new Error(
                    "No .txt, .dat, .ded, or extensionless files found under DED_PATH: " +
                    DED_PATH
                );
            }
        } else {
            throw new Error(
                "DED_PATH must point to a DED file or directory."
            );
        }
        // ---------------------------------------------------------
        // 4. READ ALL FILES AND COLLECT ALL MERCHANT MATCHES
        // ---------------------------------------------------------
        // Date is optional:
        //   - Merchant + Date supplied: collect every record matching both.
        //   - Merchant only: collect every merchant record across every file/date.
        let merchantRecords = [];

        for (const filePath of filesToSearch) {
            console.log("Reading file: " + filePath);

            const content = fs.readFileSync(filePath, "utf8");

            const lines = content
                .split(/\r?\n/)
                .filter(line => clean(line) !== "");

            for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
                const fields = lines[lineIndex].split("|");

                // Need field 34 at minimum.
                if (fields.length <= 34) {
                    continue;
                }

                const fileMerchantId = extractMerchantId(fields[7]);

                if (fileMerchantId !== MERCHANT_ID) {
                    continue;
                }

                const postingDate = clean(fields[32]);
                const normalizedPostingDate = normalizePostingDate(postingDate);

                // If a date was supplied, it is an additional filter.
                // If omitted, every date is accepted.
                if (
                    requestedPostingDate &&
                    normalizedPostingDate !== requestedPostingDate
                ) {
                    continue;
                }

                const rawAmount = clean(fields[34]);
                const normalizedAmount = normalizeAmount(rawAmount);
                const debitCredit = clean(fields[27]);

                if (normalizedAmount === null) {
                    throw new Error(
                        `Merchant ${MERCHANT_ID} found in ${filePath} ` +
                        `line ${lineIndex + 1}, but amount '${rawAmount}' is invalid.`
                    );
                }

                merchantRecords.push({
                    sourceFile: filePath,
                    lineNumber: lineIndex + 1,
                    merchantId: fileMerchantId,
                    merchantField: clean(fields[7]),
                    postingDate,
                    normalizedPostingDate,
                    rawAmount,
                    amount: normalizedAmount,
                    debitCredit
                });
            }
        }

        if (merchantRecords.length === 0) {
            const filterText = requestedPostingDate
                ? `Merchant ID ${MERCHANT_ID} and posting date ${requestedPostingDate}`
                : `Merchant ID ${MERCHANT_ID}`;

            throw new Error(
                `${filterText} was not found in any DED file under ${DED_PATH}.`
            );
        }

        // ---------------------------------------------------------
        // 5. DE-DUPLICATE EXACT C/D PAIRS WITHOUT LOSING FILES
        // ---------------------------------------------------------
        // Keep one logical posting when the same merchant/date/amount occurs
        // as both C and D in the same source file. Records from different
        // files remain separate candidates.
        const uniqueMap = new Map();

        for (const record of merchantRecords) {
            const key =
                record.sourceFile + "|" +
                record.merchantId + "|" +
                record.normalizedPostingDate + "|" +
                record.amount.toFixed(6);

            if (!uniqueMap.has(key)) {
                uniqueMap.set(key, {
                    sourceFile: record.sourceFile,
                    merchantId: record.merchantId,
                    postingDate: record.postingDate,
                    normalizedPostingDate: record.normalizedPostingDate,
                    rawAmount: record.rawAmount,
                    amount: record.amount,
                    sourceLines: [record.lineNumber],
                    debitCreditValues: record.debitCredit
                        ? [record.debitCredit]
                        : []
                });
            } else {
                const existing = uniqueMap.get(key);
                existing.sourceLines.push(record.lineNumber);

                if (
                    record.debitCredit &&
                    !existing.debitCreditValues.includes(record.debitCredit)
                ) {
                    existing.debitCreditValues.push(record.debitCredit);
                }
            }
        }

        const uniquePostings = Array.from(uniqueMap.values());

        console.log("");
        console.log("==============================================");
        console.log("DED CANDIDATE POSTINGS");
        console.log("==============================================");
        console.log("Merchant ID : " + MERCHANT_ID);
        console.log(
            "Posting Date Filter : " +
            (requestedPostingDate || "NOT PROVIDED - ALL DATES")
        );
        console.log("Candidate Count : " + uniquePostings.length);

        uniquePostings.forEach((p, index) => {
            console.log(
                `${index + 1}. ${path.basename(p.sourceFile)} | ` +
                `${p.postingDate} | ${formatAmount(p.amount)} | ` +
                `line(s): ${p.sourceLines.join(", ")}`
            );
        });

        // Do NOT select a single expected posting here.
        // Every unique posting is a valid amount candidate.
        const expectedPostings = uniquePostings;
        // ---------------------------------------------------------
        // 6. DETECT FRAME USING xpathval ONLY
        // ---------------------------------------------------------
        let targetFrame = null;
        const deadline = Date.now() + timeoutMs;

        while (Date.now() < deadline && !targetFrame) {
            for (const frame of page.frames()) {
                try {
                    const rows = frame.locator(`xpath=${ROW_XPATH}`);

                    if (await rows.count() > 0) {
                        targetFrame = frame;
                        break;
                    }
                } catch (ignored) {
                    // Frame can detach while PRIME/application is navigating.
                }
            }

            if (!targetFrame) {
                await new Promise(resolve => setTimeout(resolve, 200));
            }
        }

        if (!targetFrame) {
            throw new Error(
                "Application rows were not found in any frame using xpathval."
            );
        }

        // ---------------------------------------------------------
        // 7. SCAN APPLICATION ROWS PAGE BY PAGE
        // ---------------------------------------------------------
        let foundApplicationMatch = null;
        let pageNumber = 1;
        let globalRowNumber = 0;
        const MAX_PAGES = 100;

        while (!foundApplicationMatch) {
            if (pageNumber > MAX_PAGES) {
                throw new Error(
                    `Stopped after ${MAX_PAGES} pages to prevent an infinite pagination loop.`
                );
            }

            const rows = targetFrame.locator(`xpath=${ROW_XPATH}`);
            const rowCount = await rows.count();

            if (rowCount === 0 && pageNumber === 1) {
                throw new Error(
                    "No application rows found using xpathval."
                );
            }

            console.log("");
            console.log(
                `Application Page ${pageNumber}: ${rowCount} row(s)`
            );

            for (let i = 0; i < rowCount; i++) {
                globalRowNumber++;

                const row = rows.nth(i);
                const cells = row.locator("td");
                const cellCount = await cells.count();

                const cellValues = [];

                for (let c = 0; c < cellCount; c++) {
                    cellValues.push(
                        clean(await cells.nth(c).innerText())
                    );
                }

                // If merchant ID itself is visible on the application row,
                // remember that as additional confidence, but do not require it.
                const merchantVisible = cellValues.some(
                    value => clean(value) === MERCHANT_ID ||
                             clean(value).includes(MERCHANT_ID)
                );

                // Search each cell numerically. A row passes if its amount
                // matches ANY DED candidate collected from ALL applicable files.
                let matchedCellIndex = -1;
                let matchedCellText = "";
                let matchedCandidate = null;

                for (let c = 0; c < cellValues.length; c++) {
                    const cellAmount = normalizeAmount(cellValues[c]);

                    if (cellAmount === null) {
                        continue;
                    }

                    matchedCandidate = expectedPostings.find(candidate =>
                        sameAmount(cellAmount, candidate.amount)
                    );

                    if (matchedCandidate) {
                        matchedCellIndex = c;
                        matchedCellText = cellValues[c];
                        break;
                    }
                }

                if (matchedCellIndex >= 0) {
                    foundApplicationMatch = {
                        page: pageNumber,
                        row: globalRowNumber,
                        rowOnPage: i + 1,
                        amountCell: matchedCellIndex + 1,
                        displayedAmount: matchedCellText,
                        merchantVisible,
                        rowValues: cellValues,
                        matchedDEDFile: matchedCandidate.sourceFile,
                        matchedDEDLineNumbers: matchedCandidate.sourceLines,
                        matchedDEDDate: matchedCandidate.postingDate,
                        matchedDEDAmount: matchedCandidate.amount
                    };

                    console.log(
                        `PASS: Amount ${matchedCellText} matched DED amount ` +
                        `${formatAmount(matchedCandidate.amount)} from ` +
                        `${matchedCandidate.sourceFile}, date ${matchedCandidate.postingDate}.`
                    );

                    break;
                }
            }

            if (foundApplicationMatch) {
                break;
            }

            // Optional pagination.
            if (!NEXT_PAGE_XPATH) {
                break;
            }

            const nextButton =
                targetFrame.locator(`xpath=${NEXT_PAGE_XPATH}`).first();

            if (await nextButton.count() === 0) {
                break;
            }

            const disabled = await nextButton.evaluate(el => {
                return (
                    el.hasAttribute("disabled") ||
                    String(el.getAttribute("aria-disabled") || "")
                        .toLowerCase() === "true" ||
                    String(el.className || "")
                        .toLowerCase()
                        .includes("disabled")
                );
            }).catch(() => false);

            if (disabled) {
                break;
            }

            const currentRows =
                targetFrame.locator(`xpath=${ROW_XPATH}`);

            const oldFirstRowText =
                (await currentRows.count()) > 0
                    ? clean(await currentRows.nth(0).innerText())
                    : "";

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

                    if (result.snapshotLength === 0) {
                        return false;
                    }

                    const first = result.snapshotItem(0);
                    const current =
                        (first.innerText || first.textContent || "").trim();

                    return current !== oldText;
                },
                {
                    rowXPath: ROW_XPATH,
                    oldText: oldFirstRowText
                },
                {
                    timeout: timeoutMs
                }
            ).then(() => true).catch(() => false);

            if (!changed) {
                console.log(
                    "Pagination stopped because the application rows did not change."
                );
                break;
            }

            pageNumber++;
        }

        // ---------------------------------------------------------
        // 8. FINAL RESULT
        // ---------------------------------------------------------
        const success = !!foundApplicationMatch;

        const resultDetails = {
            merchantId: MERCHANT_ID,
            postingDateFilter: requestedPostingDate || null,
            candidateCount: expectedPostings.length,
            candidates: expectedPostings.map(p => ({
                sourceFile: p.sourceFile,
                sourceLines: p.sourceLines,
                postedDate: p.postingDate,
                sourceAmountRaw: p.rawAmount,
                amount: p.amount,
                amountFormatted: formatAmount(p.amount),
                debitCreditValues: p.debitCreditValues
            })),
            applicationMatch: foundApplicationMatch
        };

        const candidateSummary = expectedPostings
            .map(p =>
                `${path.basename(p.sourceFile)}:${p.postingDate}:${formatAmount(p.amount)}`
            )
            .join(" | ");

        const message = success
            ? (
                `Success. Merchant ${MERCHANT_ID} application amount ` +
                `${foundApplicationMatch.displayedAmount} matched one of ` +
                `${expectedPostings.length} DED candidate(s). ` +
                `Matched file: ${foundApplicationMatch.matchedDEDFile}; ` +
                `date: ${foundApplicationMatch.matchedDEDDate}.`
            )
            : (
                `Failure. Merchant ${MERCHANT_ID} application amount did not ` +
                `match any of the ${expectedPostings.length} DED candidate(s). ` +
                `Candidates: ${candidateSummary}`
            );

        console.log("");
        console.log("==============================================");
        console.log(message);
        console.log("==============================================");

        if (typeof global !== "undefined") {
            global.retvalue = success;
            global.retmessage = message;
            global.deddetails = JSON.stringify(resultDetails);
        }

        if (typeof global !== "undefined") {
            global.retvalue = success;
            global.retmessage = message;
            global.deddetails = JSON.stringify(resultDetails);
        }

        return message;

    } catch (error) {
        const message = `Failure. ${error.message}`;

        console.error(message);

        if (typeof global !== "undefined") {
            global.retvalue = false;
            global.retmessage = message;
            global.deddetails = JSON.stringify({
                error: error.message
            });
        }

        if (typeof global !== "undefined") {
            global.retvalue = false;
            global.retmessage = message;
            global.deddetails = JSON.stringify({
                error: error.message
            });
        }

        return message;
    }

});

