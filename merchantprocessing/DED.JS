/*
 * TerrA / Playwright Keyword
 * Validate DED MERPOS posted amount in application using Merchant ID and optional Posting Date.
 *
 * SOURCE FILE FORMAT (pipe-delimited):
 *   field[7]  -> Merchant ID + Merchant Name
 *   field[27] -> Debit/Credit indicator
 *   field[32] -> Posting Date (example: 24SEP2026)
 *   field[34] -> Posted Amount (example: 0000000000000024605.50 or -0000000000000024605.50)
 *
 * INPUTS
 * ------
 * xpathval: XPath that returns the application rows to inspect.
 *
 * testdata:
 * {
 *   "DED_PATH": "C:\\DED\\",
 *   "MERCHANT_ID": "001000352524",
 *   "POSTING_DATE": "30/09/2026",   // optional
 *   "NEXT_PAGE_XPATH": "",          // optional
 *   "ALLOW_TRUNCATE": true          // optional, default true (see below)
 * }
 *
 * MATCHING RULES (application amount vs DED amount)
 * -------------------------------------------------
 *   1. EXACT      : same value                         24,605.50  vs  24605.50
 *   2. SIGN       : same value ignoring the sign       24,605.50  vs  -24605.50   (refund: negative in file, positive in UI)
 *   3. ROUNDED    : DED actual amount rounded (half-up) to the number of decimals shown in the
 *                   application equals the application amount.
 *                                                       24,606     vs  24605.50
 *                                                       24,605.5   vs  24605.46
 *   4. TRUNCATED  : same as ROUNDED but the application cut off the decimals instead of rounding
 *                   (only when ALLOW_TRUNCATE is not false)
 *                                                       24,605     vs  24605.99
 *   Sign is ignored in every rule, so rules 3 and 4 also work for refunds.
 *   Partial cell text is supported: "AED 24,605.50 CR" or "24,605.50 Dr" still match,
 *   because numeric tokens are extracted from the cell text when the whole cell is not numeric.
 *   Best match wins: EXACT > SIGN > ROUNDED > TRUNCATED.
 *
 * Final output:
 *   global.retvalue   = true or false
 *   global.retmessage = result message (matched DED + application details + match type)
 *   global.deddetails = JSON details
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

        const DED_PATH = String(data.DED_PATH || data.FILE_PATH || "").trim();
        const MERCHANT_ID = String(data.MERCHANT_ID || "").trim();
        const POSTING_DATE = String(
            data.POSTING_DATE || data.DATE || data.BUSINESS_DATE || ""
        ).trim();
        const NEXT_PAGE_XPATH = String(data.NEXT_PAGE_XPATH || "").trim();
        const ALLOW_TRUNCATE = !(
            data.ALLOW_TRUNCATE === false ||
            String(data.ALLOW_TRUNCATE).toLowerCase() === "false"
        );

        if (!DED_PATH) throw new Error("DED_PATH is mandatory.");
        if (!MERCHANT_ID) throw new Error("MERCHANT_ID is mandatory.");
        if (!xpathval || !String(xpathval).trim()) {
            throw new Error("xpathval must contain the application row XPath.");
        }

        const ROW_XPATH = String(xpathval).trim();

        // timeoutsec may be seconds (30) or milliseconds (30000).
        const rawTimeout = Number(timeoutsec || 30);
        const timeoutMs = Math.max(
            1000,
            rawTimeout >= 1000 ? rawTimeout : rawTimeout * 1000
        );

        // ---------------------------------------------------------
        // 2. NORMALIZATION HELPERS
        // ---------------------------------------------------------
        const clean = value =>
            String(value ?? "").replace(/\u00A0/g, " ").trim();

        const normalizePostingDate = value => {
            const text = clean(value).toUpperCase();
            if (!text) return "";

            const monthNames = [
                "", "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
                "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"
            ];

            // 30SEP2026 / 30 SEP 2026 / 30-SEP-2026
            let match = text.match(/^(\d{1,2})[\/\-. ]*([A-Z]{3,9})[\/\-. ]*(\d{4})$/);
            if (match) {
                const month = match[2].slice(0, 3);
                if (monthNames.includes(month)) {
                    return `${match[1].padStart(2, "0")}${month}${match[3]}`;
                }
            }

            // 2026-09-30 (yyyy-mm-dd)
            match = text.match(/^(\d{4})[\/\-. ]+(\d{1,2})[\/\-. ]+(\d{1,2})$/);
            if (match) {
                const m = Number(match[2]);
                if (m >= 1 && m <= 12) {
                    return `${match[3].padStart(2, "0")}${monthNames[m]}${match[1]}`;
                }
            }

            // 30/09/2026 (dd-mm-yyyy)
            match = text.match(/^(\d{1,2})[\/\-. ]+(\d{1,2})[\/\-. ]+(\d{4})$/);
            if (match) {
                const m = Number(match[2]);
                if (m >= 1 && m <= 12) {
                    return `${match[1].padStart(2, "0")}${monthNames[m]}${match[3]}`;
                }
            }

            return text.replace(/[\/\-. ]/g, "");
        };

        const requestedPostingDate = normalizePostingDate(POSTING_DATE);

        // Parse ONE numeric string. Returns null when it is not a number.
        // Result: { value (signed), abs, decimals, negative }
        const parseNumericText = value => {
            let text = clean(value);
            if (!text) return null;

            text = text
                .replace(/AED/gi, "")
                .replace(/,/g, "")
                .replace(/\s+/g, "")
                .trim();

            let negative = false;

            // Accounting negative: (123.45)
            if (/^\(.+\)$/.test(text)) {
                negative = true;
                text = text.slice(1, -1);
            }
            // Trailing sign: 123.45-  or 123.45+
            if (/[+-]$/.test(text)) {
                if (text.endsWith("-")) negative = true;
                text = text.slice(0, -1);
            }
            // Leading sign
            if (/^[+-]/.test(text)) {
                if (text.startsWith("-")) negative = true;
                text = text.slice(1);
            }

            if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;

            if (text.startsWith(".")) text = "0" + text;

            const abs = Number(text);
            if (!Number.isFinite(abs)) return null;

            const decimals = text.includes(".") ? text.split(".")[1].length : 0;

            return {
                value: negative ? -abs : abs,
                abs,
                decimals,
                negative
            };
        };

        // Parse a UI cell. Whole-cell numeric first; otherwise extract numeric
        // tokens from partial text such as "AED 24,605.50 CR" or "24,605.50 Dr".
        // Returns an array of parsed amounts (one per numeric token).
        const parseCellAmounts = value => {
            const text = clean(value);
            if (!text) return [];

            const whole = parseNumericText(text);
            if (whole) return [whole];

            const tokens = text.match(/\(?[+-]?\d[\d,]*(?:\.\d+)?\)?[+-]?|\(?[+-]?\.\d+\)?/g) || [];
            const out = [];
            for (const token of tokens) {
                const parsed = parseNumericText(token);
                if (parsed) out.push(parsed);
            }
            return out;
        };

        const normalizeAmount = value => {
            const parsed = parseNumericText(value);
            return parsed ? parsed.value : null;
        };

        const formatAmount = value => {
            const n = typeof value === "number" ? value : normalizeAmount(value);
            if (n === null || n === undefined) return clean(value);
            return n.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        };

        const EPS = 1e-6;

        const roundHalfUp = (num, decimals) => {
            const f = Math.pow(10, decimals);
            return Math.round((num + 1e-9) * f) / f;
        };

        const truncateTo = (num, decimals) => {
            const f = Math.pow(10, decimals);
            return Math.floor((num + 1e-9) * f) / f;
        };

        // Compare one application amount with one DED amount.
        // Returns { type, rank, note } or null when no match.
        const MATCH_RANK = { EXACT: 1, SIGN: 2, ROUNDED: 3, TRUNCATED: 4 };

        const compareAmounts = (app, ded) => {
            // 1. exact (same sign, same value)
            if (Math.abs(app.value - ded.value) < EPS) {
                return { type: "EXACT", rank: MATCH_RANK.EXACT, note: "exact match" };
            }

            // 2. sign-insensitive (refund negative in file, positive in application)
            if (Math.abs(app.abs - ded.abs) < EPS) {
                return {
                    type: "SIGN",
                    rank: MATCH_RANK.SIGN,
                    note: `matched ignoring sign (DED ${ded.negative ? "negative/refund" : "positive"}, ` +
                          `application ${app.negative ? "negative" : "positive"})`
                };
            }

            // 3. round-off: DED actual amount rounded to application precision
            const rounded = roundHalfUp(ded.abs, app.decimals);
            if (Math.abs(rounded - app.abs) < EPS) {
                return {
                    type: "ROUNDED",
                    rank: MATCH_RANK.ROUNDED,
                    note: `application amount is DED actual ${ded.abs} rounded to ${app.decimals} decimal(s)` +
                          (ded.negative ? "; sign ignored (refund)" : "")
                };
            }

            // 4. truncated (optional)
            if (ALLOW_TRUNCATE) {
                const cut = truncateTo(ded.abs, app.decimals);
                if (Math.abs(cut - app.abs) < EPS) {
                    return {
                        type: "TRUNCATED",
                        rank: MATCH_RANK.TRUNCATED,
                        note: `application amount is DED actual ${ded.abs} truncated to ${app.decimals} decimal(s)` +
                              (ded.negative ? "; sign ignored (refund)" : "")
                    };
                }
            }

            return null;
        };

        const extractMerchantId = merchantField => {
            const value = clean(merchantField);
            if (!value) return "";
            return value.split(/\s+/)[0] || "";
        };

        const extractMerchantName = merchantField => {
            const value = clean(merchantField);
            return value.split(/\s+/).slice(1).join(" ");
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
                    const fullPath = path.join(DED_PATH, name);
                    if (!fs.statSync(fullPath).isFile()) return false;
                    const ext = path.extname(name).toLowerCase();
                    return ext === ".txt" || ext === ".dat" ||
                           ext === ".ded" || ext === "";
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
            throw new Error("DED_PATH must point to a DED file or directory.");
        }

        // ---------------------------------------------------------
        // 4. READ ALL FILES AND COLLECT ALL MERCHANT MATCHES
        // ---------------------------------------------------------
        const merchantRecords = [];

        for (const filePath of filesToSearch) {
            console.log("Reading file: " + filePath);

            const content = fs.readFileSync(filePath, "utf8");
            const lines = content.split(/\r?\n/).filter(line => clean(line) !== "");

            for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
                const fields = lines[lineIndex].split("|");

                if (fields.length <= 34) continue;

                const fileMerchantId = extractMerchantId(fields[7]);
                if (fileMerchantId !== MERCHANT_ID) continue;

                const postingDate = clean(fields[32]);
                const normalizedPostingDate = normalizePostingDate(postingDate);

                if (requestedPostingDate && normalizedPostingDate !== requestedPostingDate) {
                    continue;
                }

                const rawAmount = clean(fields[34]);
                const parsedAmount = parseNumericText(rawAmount);
                const debitCredit = clean(fields[27]);

                if (parsedAmount === null) {
                    throw new Error(
                        `Merchant ${MERCHANT_ID} found in ${filePath} ` +
                        `line ${lineIndex + 1}, but amount '${rawAmount}' is invalid.`
                    );
                }

                merchantRecords.push({
                    sourceFile: filePath,
                    lineNumber: lineIndex + 1,
                    merchantId: fileMerchantId,
                    merchantName: extractMerchantName(fields[7]),
                    postingDate,
                    normalizedPostingDate,
                    rawAmount,
                    parsed: parsedAmount,
                    debitCredit
                });
            }
        }

        if (merchantRecords.length === 0) {
            const filterText = requestedPostingDate
                ? `Merchant ID ${MERCHANT_ID} and posting date ${requestedPostingDate}`
                : `Merchant ID ${MERCHANT_ID}`;

            throw new Error(`${filterText} was not found in any DED file under ${DED_PATH}.`);
        }

        // ---------------------------------------------------------
        // 5. DE-DUPLICATE EXACT C/D PAIRS WITHIN THE SAME FILE
        // ---------------------------------------------------------
        const uniqueMap = new Map();

        for (const record of merchantRecords) {
            const key =
                record.sourceFile + "|" +
                record.merchantId + "|" +
                record.normalizedPostingDate + "|" +
                record.parsed.value.toFixed(6);

            if (!uniqueMap.has(key)) {
                uniqueMap.set(key, {
                    sourceFile: record.sourceFile,
                    merchantId: record.merchantId,
                    merchantName: record.merchantName,
                    postingDate: record.postingDate,
                    normalizedPostingDate: record.normalizedPostingDate,
                    rawAmount: record.rawAmount,
                    parsed: record.parsed,
                    amount: record.parsed.value,
                    sourceLines: [record.lineNumber],
                    debitCreditValues: record.debitCredit ? [record.debitCredit] : []
                });
            } else {
                const existing = uniqueMap.get(key);
                existing.sourceLines.push(record.lineNumber);

                if (record.debitCredit && !existing.debitCreditValues.includes(record.debitCredit)) {
                    existing.debitCreditValues.push(record.debitCredit);
                }
            }
        }

        const expectedPostings = Array.from(uniqueMap.values());

        console.log("");
        console.log("==============================================");
        console.log("DED CANDIDATE POSTINGS");
        console.log("==============================================");
        console.log("Merchant ID : " + MERCHANT_ID);
        console.log("Posting Date Filter : " + (requestedPostingDate || "NOT PROVIDED - ALL DATES"));
        console.log("Candidate Count : " + expectedPostings.length);

        expectedPostings.forEach((p, index) => {
            console.log(
                `${index + 1}. ${path.basename(p.sourceFile)} | ` +
                `${p.postingDate} | ${p.rawAmount} (${formatAmount(p.amount)}) | ` +
                `line(s): ${p.sourceLines.join(", ")}`
            );
        });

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
                    // Frame can detach during navigation.
                }
            }

            if (!targetFrame) {
                await new Promise(resolve => setTimeout(resolve, 200));
            }
        }

        if (!targetFrame) {
            throw new Error("Application rows were not found in any frame using xpathval.");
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
                throw new Error("No application rows found using xpathval.");
            }

            console.log("");
            console.log(`Application Page ${pageNumber}: ${rowCount} row(s)`);

            for (let i = 0; i < rowCount; i++) {
                globalRowNumber++;

                const row = rows.nth(i);
                const cells = row.locator("td");
                const cellCount = await cells.count();

                const cellValues = [];
                for (let c = 0; c < cellCount; c++) {
                    cellValues.push(clean(await cells.nth(c).innerText()));
                }

                const merchantVisible = cellValues.some(
                    value => clean(value).includes(MERCHANT_ID)
                );

                // Find the BEST match in this row across all cells and all candidates.
                let best = null;

                for (let c = 0; c < cellValues.length; c++) {
                    const appAmounts = parseCellAmounts(cellValues[c]);

                    for (const app of appAmounts) {
                        for (const candidate of expectedPostings) {
                            const result = compareAmounts(app, candidate.parsed);
                            if (!result) continue;

                            if (!best || result.rank < best.result.rank) {
                                best = {
                                    result,
                                    cellIndex: c,
                                    cellText: cellValues[c],
                                    app,
                                    candidate
                                };
                            }
                        }
                    }
                }

                if (best) {
                    foundApplicationMatch = {
                        page: pageNumber,
                        row: globalRowNumber,
                        rowOnPage: i + 1,
                        amountCell: best.cellIndex + 1,
                        displayedAmount: best.cellText,
                        merchantVisible,
                        rowValues: cellValues,
                        matchType: best.result.type,
                        matchNote: best.result.note,
                        matchedDEDFile: best.candidate.sourceFile,
                        matchedDEDLineNumbers: best.candidate.sourceLines,
                        matchedDEDDate: best.candidate.postingDate,
                        matchedDEDAmount: best.candidate.amount,
                        matchedDEDRawAmount: best.candidate.rawAmount,
                        matchedDEDMerchantName: best.candidate.merchantName,
                        matchedDEDDebitCredit: best.candidate.debitCreditValues
                    };

                    console.log(
                        `PASS [${best.result.type}]: Application amount ${best.cellText} ` +
                        `vs DED ${best.candidate.rawAmount} from ` +
                        `${best.candidate.sourceFile}, date ${best.candidate.postingDate}. ` +
                        best.result.note
                    );

                    break;
                }
            }

            if (foundApplicationMatch) break;

            // Optional pagination.
            if (!NEXT_PAGE_XPATH) break;

            const nextButton = targetFrame.locator(`xpath=${NEXT_PAGE_XPATH}`).first();
            if (await nextButton.count() === 0) break;

            const disabled = await nextButton.evaluate(el => {
                return (
                    el.hasAttribute("disabled") ||
                    String(el.getAttribute("aria-disabled") || "").toLowerCase() === "true" ||
                    String(el.className || "").toLowerCase().includes("disabled")
                );
            }).catch(() => false);

            if (disabled) break;

            const currentRows = targetFrame.locator(`xpath=${ROW_XPATH}`);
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

                    if (result.snapshotLength === 0) return false;

                    const first = result.snapshotItem(0);
                    const current = (first.innerText || first.textContent || "").trim();

                    return current !== oldText;
                },
                { rowXPath: ROW_XPATH, oldText: oldFirstRowText },
                { timeout: timeoutMs }
            ).then(() => true).catch(() => false);

            if (!changed) {
                console.log("Pagination stopped because the application rows did not change.");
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
            allowTruncate: ALLOW_TRUNCATE,
            candidateCount: expectedPostings.length,
            applicationRowsScanned: globalRowNumber,
            applicationPagesScanned: pageNumber,
            candidates: expectedPostings.map(p => ({
                sourceFile: p.sourceFile,
                sourceLines: p.sourceLines,
                merchantName: p.merchantName,
                postedDate: p.postingDate,
                sourceAmountRaw: p.rawAmount,
                amount: p.amount,
                amountFormatted: formatAmount(p.amount),
                isRefundNegative: p.amount < 0,
                debitCreditValues: p.debitCreditValues
            })),
            applicationMatch: foundApplicationMatch
        };

        const candidateSummary = expectedPostings
            .map((p, i) =>
                `\n #${i + 1} ${path.basename(p.sourceFile)}, line(s) ${p.sourceLines.join("/")}, ` +
                `date ${p.postingDate}, amount ${p.rawAmount}` +
                (p.debitCreditValues.length ? `, D/C ${p.debitCreditValues.join("/")}` : "")
            )
            .join(" ; ");

        let message;

        if (success) {
            const m = foundApplicationMatch;

            const dedText =
                `file ${path.basename(m.matchedDEDFile)}, ` +
                `line(s) ${m.matchedDEDLineNumbers.join(", ")}, ` +
                `merchant ${MERCHANT_ID}` +
                (m.matchedDEDMerchantName ? ` (${m.matchedDEDMerchantName})` : "") +
                `, posting date ${m.matchedDEDDate}, ` +
                `amount ${formatAmount(m.matchedDEDAmount)} (raw ${m.matchedDEDRawAmount})` +
                (m.matchedDEDDebitCredit.length ? `, D/C ${m.matchedDEDDebitCredit.join("/")}` : "");

            const appText =
                `page ${m.page}, row ${m.row} (row ${m.rowOnPage} on page), ` +
                `column ${m.amountCell}, displayed amount ${m.displayedAmount}, ` +
                `merchant ID visible on row: ${m.merchantVisible ? "yes" : "no"}`;

            message =
                `Success. Merchant ${MERCHANT_ID} amount validated successfully ` +
                `[match type: ${m.matchType}] - ${m.matchNote}. ` +
                `Matched DED: ${dedText}. ` +
                `Application: ${appText}. ` +
                `DED candidates considered: ${expectedPostings.length}.`;
        } else {
            message =
                `Failure. \n Merchant ${MERCHANT_ID} application amount did not ` +
                `match any of the ${expectedPostings.length} DED candidate(s) \n` +
                `\n(checked exact, sign-insensitive, rounded` +
                `${ALLOW_TRUNCATE ? ", truncated" : ""}). ` +
                `\nApplication rows scanned: ${globalRowNumber} across ${pageNumber} page(s). ` +
                `\nCandidates: ${candidateSummary}`;
        }

        console.log("");
        console.log("==============================================");
        console.log(message);
        console.log("==============================================");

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
            global.deddetails = JSON.stringify({ error: error.message });
        }

        return message;
    }

});
