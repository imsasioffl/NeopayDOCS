(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    global.retvalue = false;

    try {
        const XLSX = require("xlsx");
        const fs = require("fs");

        const data = typeof testdata === "string" ? JSON.parse(testdata) : testdata;

        const clean = value => String(value == null ? "" : value)
            .replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
        const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
        const has = key => Object.prototype.hasOwnProperty.call(data, key);

        if (!data || !clean(data.FILE_PATH)) throw new Error("FILE_PATH is required.");
        if (!clean(data.RECTYPE)) throw new Error("RECTYPE is required.");
        if (!fs.existsSync(data.FILE_PATH)) throw new Error("Workbook not found: " + data.FILE_PATH);

        const timeoutMs = Number(timeoutsec || 30) * 1000;
        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            throw new Error("timeoutsec must be a positive number.");
        }

        // ---------- Application grid (unchanged from the issuing keyword) ----------
        // Verified against the acquiring GL Movements grid HTML: selects only the
        // data rows (excludes the "grid-header" and "grid-pager" rows, 10 <td> each).
        const defaultRowXPath =
            "//table[@id='ctl00_mainContent_dgGLMovements']/tbody/tr[" +
            "not(contains(@class,'grid-header')) and " +
            "not(contains(@class,'grid-pager')) and count(td)=10]";
        const suppliedXPath = clean(xpathval).replace(/^xpath\s*[:=]\s*/i, "");
        const rowXPath = suppliedXPath || defaultRowXPath;
        const tableSelector = "#ctl00_mainContent_dgGLMovements";

        let targetFrame = null;
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline && !targetFrame) {
            for (const frame of page.frames()) {
                try {
                    const table = frame.locator(tableSelector);
                    if (await table.count() === 1 && await table.isVisible()) {
                        targetFrame = frame;
                        break;
                    }
                } catch (ignored) { /* frame detached during navigation */ }
            }
            if (!targetFrame) await new Promise(r => setTimeout(r, 200));
        }
        if (!targetFrame) throw new Error("GL Movements table was not found in any frame.");

        const rowLocator = targetFrame.locator("xpath=" + rowXPath);
        const applicationRowCount = await rowLocator.count();
        if (applicationRowCount === 0) {
            throw new Error("No GL Movement data rows were found in the application.");
        }

        const applicationRows = [];
        for (let i = 0; i < applicationRowCount; i++) {
            const cells = await rowLocator.nth(i).locator("td").allTextContents();
            if (cells.length !== 10) {
                throw new Error("Application row " + (i + 1) + " has " + cells.length +
                    " columns; expected 10.");
            }
            applicationRows.push({
                PRODUCT_DESCRIPTION: clean(cells[3]),
                FROMVALUE: clean(cells[1]),
                TOVALUE: clean(cells[2]),
                FROMCODE: clean(cells[4]),
                TOCODE: clean(cells[5]),
                APPLICATION_ROW: i + 1
            });
        }

        // ---------- Workbook (book + sheet chosen by testdata) ----------
        // Parsed sheets are cached per file/sheet/mtime because the acquiring
        // sheet has ~150k rows and re-parsing it on every call is slow.
        const mtime = fs.statSync(data.FILE_PATH).mtimeMs;
        global.__glSheetCache = global.__glSheetCache || {};
        const cacheKey = data.FILE_PATH + "|" + clean(data.SHEET_NAME).toLowerCase() + "|" + mtime;

        let parsed = global.__glSheetCache[cacheKey];
        if (!parsed) {
            const workbook = XLSX.readFile(data.FILE_PATH);
            const wanted = clean(data.SHEET_NAME);
            // Sheet name is matched case-insensitively ("global" == "Global").
            const sheetName = wanted
                ? workbook.SheetNames.find(n => same(n, wanted))
                : workbook.SheetNames[0];
            if (!sheetName) {
                throw new Error("Worksheet not found: " + wanted +
                    ". Available: " + workbook.SheetNames.join(", "));
            }
            const sheet = workbook.Sheets[sheetName];
            const firstRow = XLSX.utils.decode_range(sheet["!ref"]).s.r; // 0-based
            const rows = XLSX.utils.sheet_to_json(sheet, {
                header: 1, raw: false, defval: "", blankrows: true
            });
            parsed = { sheetName, firstRow, rows };
            global.__glSheetCache = { [cacheKey]: parsed }; // keep only the latest
        }
        const { sheetName, firstRow, rows: workbookRows } = parsed;

        // Header row = first row that contains anything (the acquiring sheet has
        // a blank first row).
        const headerIdx = workbookRows.findIndex(r => r.some(v => clean(v) !== ""));
        if (headerIdx === -1 || headerIdx === workbookRows.length - 1) {
            throw new Error("The worksheet does not contain any data records.");
        }
        const headerRow = workbookRows[headerIdx].map(h => clean(h).toUpperCase());

        // Columns are located BY HEADER NAME, so the same keyword works for the
        // issuing sheet and the acquiring sheet whatever their column letters are.
        const col = name => headerRow.indexOf(name);
        const need = ["RECTYPE", "FROMVALUE", "TOVALUE", "ENTRYTYPE", "FROMCODE", "TOCODE"];
        const missingHeaders = need.filter(n => col(n) === -1);
        if (missingHeaders.length) {
            throw new Error("Workbook header(s) not found on sheet '" + sheetName + "': " +
                missingHeaders.join(", ") + ". Found: " +
                headerRow.filter(Boolean).join(", "));
        }

        // Product-description column differs per sheet: NAME (acquiring) or
        // DESCRIPTION (issuing). First one found is used for display/compare.
        const descCol = ["NAME", "DESCRIPTION"].map(col).find(i => i !== -1);
        // Secondary column: COLLECTOR (acquiring) / second DESCRIPTION (issuing, col K).
        let secondCol = col("COLLECTOR");
        if (secondCol === -1) {
            secondCol = headerRow.findIndex((h, i) => h === "DESCRIPTION" && i !== descCol);
        }

        // ---------- Optional filters ----------
        // RECTYPE is mandatory. FROMVALUE / TOVALUE / NAME(DESCRIPTION) are applied
        // only when supplied. COLLECTOR(DESCRIPTION_2): key omitted = no filter;
        // key supplied blank = rows where the column is blank (active product).
        const filterFrom = clean(data.FROMVALUE);
        const filterTo = clean(data.TOVALUE);
        const filterName = clean(data.NAME || data.DESCRIPTION);
        const hasSecondFilter = has("COLLECTOR") || has("DESCRIPTION_2");
        const secondFilterValue = has("COLLECTOR") ? data.COLLECTOR : data.DESCRIPTION_2;
        // Issuing sheet (DESCRIPTION header): DESCRIPTION stays mandatory, as in the
        // original keyword, so a forgotten value cannot silently widen the match.
        if (descCol !== undefined && headerRow[descCol] === "DESCRIPTION" && !filterName) {
            throw new Error("DESCRIPTION is required for this sheet. Pass the value retrieved from the application.");
        }
        if (hasSecondFilter && secondCol === -1) {
            throw new Error("COLLECTOR / DESCRIPTION_2 filter supplied but the sheet has no such column.");
        }

        // ENTRYTYPE: the two defaults are always accepted. testdata.ENTRYTYPE ADDS more:
        //   "Commission Net of Vat"                       -> one extra value
        //   ["Commission Net of Vat", "Vat On Commission"] -> several extra values
        //   "*"                                            -> accept every ENTRYTYPE
        const allowedEntryTypes = ["Billing Amount", "Billing Amount Net of Embedded Fee"];
        const extraEntryTypes = (Array.isArray(data.ENTRYTYPE) ? data.ENTRYTYPE : [data.ENTRYTYPE])
            .map(clean).filter(Boolean);
        const allEntryTypes = extraEntryTypes.includes("*");
        extraEntryTypes.forEach(v => {
            if (v !== "*" && !allowedEntryTypes.some(e => same(e, v))) allowedEntryTypes.push(v);
        });
        const hasAdditionalEntryType = extraEntryTypes.length > 0;
        const isAllowedEntryType = v =>
            allEntryTypes || allowedEntryTypes.some(e => same(v, e));

        const expectedRows = [];
        for (let i = headerIdx + 1; i < workbookRows.length; i++) {
            const row = workbookRows[i];
            if (!row || row.every(v => clean(v) === "")) continue;

            if (!same(row[col("RECTYPE")], data.RECTYPE)) continue;
            if (filterFrom && !same(row[col("FROMVALUE")], filterFrom)) continue;
            if (filterTo && !same(row[col("TOVALUE")], filterTo)) continue;
            if (filterName && descCol !== undefined && !same(row[descCol], filterName)) continue;
            if (!isAllowedEntryType(row[col("ENTRYTYPE")])) continue;
            if (hasSecondFilter && !same(row[secondCol], secondFilterValue)) continue;

            const record = {
                PRODUCT_DESCRIPTION: descCol !== undefined ? clean(row[descCol]) : "",
                ENTRYTYPE: clean(row[col("ENTRYTYPE")]),
                FROMVALUE: clean(row[col("FROMVALUE")]),
                TOVALUE: clean(row[col("TOVALUE")]),
                FROMCODE: clean(row[col("FROMCODE")]),
                TOCODE: clean(row[col("TOCODE")]),
                WORKBOOK_ROW: firstRow + i + 1 // real Excel row number
            };

            // PRODUCT_DESCRIPTION may legitimately be blank (NAME is empty for some
            // acquiring rows), so only the value/code fields must be populated.
            const emptyFields = ["FROMVALUE", "TOVALUE", "FROMCODE", "TOCODE"]
                .filter(f => !record[f]);
            if (emptyFields.length) {
                throw new Error("Workbook row " + record.WORKBOOK_ROW +
                    " contains blank validation field(s): " + emptyFields.join(", ") + ".");
            }
            expectedRows.push(record);
        }

        if (expectedRows.length === 0) {
            throw new Error("No workbook record matched RECTYPE='" + clean(data.RECTYPE) + "'" +
                (filterFrom ? ", FROMVALUE='" + filterFrom + "'" : "") +
                (filterTo ? ", TOVALUE='" + filterTo + "'" : "") +
                (filterName ? ", NAME='" + filterName + "'" : "") +
                " with ENTRYTYPE in [" + (allEntryTypes ? "*" : allowedEntryTypes.join(", ")) + "] on sheet '" +
                sheetName + "'.");
        }

        // ---------- One-to-one comparison ----------
        // Issuing sheet (DESCRIPTION header): screen description is compared with the
        // workbook. Acquiring sheet (NAME header): the screen "Description" (e.g.
        // "AED Main Account") is not in the workbook, so it is skipped unless you pass
        // APP_DESCRIPTION, which every screen row must then equal. Override either
        // way with COMPARE_DESCRIPTION true/false.
        const compareDescription = has("COMPARE_DESCRIPTION")
            ? String(data.COMPARE_DESCRIPTION).toLowerCase() === "true"
            : headerRow[descCol] === "DESCRIPTION";
        const validationFields = (compareDescription ? ["PRODUCT_DESCRIPTION"] : [])
            .concat(["FROMVALUE", "TOVALUE", "FROMCODE", "TOCODE"]);

        const expectedAppDescription = clean(data.APP_DESCRIPTION);
        const wrongDescription = expectedAppDescription
            ? applicationRows.filter(r => !same(r.PRODUCT_DESCRIPTION, expectedAppDescription))
            : [];
        if (wrongDescription.length) {
            throw new Error("Application Description mismatch. Expected '" + expectedAppDescription +
                "' but found: " + wrongDescription.map(r =>
                    "row " + r.APPLICATION_ROW + "='" + r.PRODUCT_DESCRIPTION + "'").join(", "));
        }
        const recordKey = r => JSON.stringify(validationFields.map(f => clean(r[f]).toLowerCase()));

        const unmatchedApplicationRows = new Map();
        applicationRows.forEach(r => {
            const k = recordKey(r);
            if (!unmatchedApplicationRows.has(k)) unmatchedApplicationRows.set(k, []);
            unmatchedApplicationRows.get(k).push(r);
        });

        const missingInApplication = [];
        const matchedRecords = [];
        expectedRows.forEach(r => {
            const list = unmatchedApplicationRows.get(recordKey(r));
            if (list && list.length) {
                const appRow = list.shift();
                matchedRecords.push({ ...r, PRODUCT_DESCRIPTION: appRow.PRODUCT_DESCRIPTION || r.PRODUCT_DESCRIPTION, APPLICATION_ROW: appRow.APPLICATION_ROW });
            } else {
                missingInApplication.push(r);
            }
        });
        const unexpectedInApplication = [];
        unmatchedApplicationRows.forEach(list => unexpectedInApplication.push(...list));

        const passed =
            expectedRows.length === applicationRows.length &&
            missingInApplication.length === 0 &&
            unexpectedInApplication.length === 0;
        global.retvalue = passed;

        console.log("GL Movement workbook validation: " + JSON.stringify({
            passed, sheet: sheetName,
            filters: {
                RECTYPE: clean(data.RECTYPE),
                FROMVALUE: filterFrom || undefined,
                TOVALUE: filterTo || undefined,
                NAME: filterName || undefined,
                COLLECTOR: hasSecondFilter ? (clean(secondFilterValue) || "<blank/active>") : undefined,
                ENTRYTYPE_ALLOWED: allEntryTypes ? ["*"] : allowedEntryTypes
            },
            workbookCount: expectedRows.length,
            applicationCount: applicationRows.length,
            matchedRecords, missingInApplication, unexpectedInApplication
        }));

        const formatRecord = r =>
            "[" + r.PRODUCT_DESCRIPTION + "\n" +
            (r.ENTRYTYPE ? "| ENTRYTYPE=" + r.ENTRYTYPE + "\n" : "") +
            "| FROMVALUE=" + r.FROMVALUE + " -> TOVALUE=" + r.TOVALUE + "\n" +
            "| FROMCODE=" + r.FROMCODE + " -> TOCODE=" + r.TOCODE + "\n" +
            "| " + (r.WORKBOOK_ROW ? "WorkbookRow=" + r.WORKBOOK_ROW : "") +
            (r.WORKBOOK_ROW && r.APPLICATION_ROW ? " | " : "") +
            (r.APPLICATION_ROW ? "AppRow=" + r.APPLICATION_ROW : "") + "]";
        const formatSection = list =>
            list.length ? "\n\n" + list.map(formatRecord).join("; \n\n") + "\n" : " None";

        return (passed ? "Success. " : "Failure. ") +
            "GL Movement validation completed (sheet: " + sheetName + "). Workbook records: " +
            expectedRows.length + " | Application rows: " + applicationRows.length +
            " | Matched: " + matchedRecords.length +
            " | Missing: " + missingInApplication.length +
            " | Unexpected: " + unexpectedInApplication.length + ".\n\n" +
            "Matched (workbook value <-> application row confirmed equal):" +
            formatSection(matchedRecords) + "\n" +
            "Missing In Application (expected by workbook, not found on screen):" +
            formatSection(missingInApplication) + "\n" +
            "Unexpected In Application (shown on screen, not expected by workbook):" +
            formatSection(unexpectedInApplication);

    } catch (error) {
        global.retvalue = false;
        return "Failure. " + error.message;
    }
});

// ------------------------------------------------------------------
// TESTDATA - ACQUIRING (acq_gl_movements.xlsx, sheet "global")
//
// Mandatory: FILE_PATH, RECTYPE
// Optional : SHEET_NAME, FROMVALUE, TOVALUE, NAME, COLLECTOR, ENTRYTYPE
//
// {
//   "FILE_PATH": "C:\\Temp\\acq_gl_movements.xlsx",
//   "SHEET_NAME": "global",
//   "RECTYPE": "ISS VISA INTL CASH TXN",
//   "FROMVALUE": "ACPT",
//   "TOVALUE": "POST"
// }
//
// Your POS Pres1 ONUS VISA CRD NET screen (3 rows) - all three ENTRYTYPEs:
// {
//   "FILE_PATH": "C:\\Temp\\acq_gl_movements.xlsx",
//   "SHEET_NAME": "global",
//   "RECTYPE": "POS Pres1 ONUS VISA CRD NET",
//   "FROMVALUE": "ACPT",
//   "TOVALUE": "POST",
//   "ENTRYTYPE": ["Commission Net of Vat", "Vat On Commission"],   // or "*"
//   "APP_DESCRIPTION": "AED Main Account"                          // optional
// }
//
// TESTDATA - ISSUING (same as before, still works)
// {
//   "FILE_PATH": "C:\\Temp\\GL_Mapping.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE",
//   "DESCRIPTION_2": " "
// }

// ------------------------------------------------------------------
// xpathval (optional - the same XPath is the built-in default, so this
// field can be left blank):
// //table[@id='ctl00_mainContent_dgGLMovements']/tbody/tr[not(contains(@class,'grid-header')) and not(contains(@class,'grid-pager')) and count(td)=10]