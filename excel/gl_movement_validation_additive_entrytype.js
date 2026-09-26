(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    global.retvalue = false;

    try {
        const XLSX = require("xlsx");
        const fs = require("fs");

        const data = typeof testdata === "string"
            ? JSON.parse(testdata)
            : testdata;

        const clean = value => String(value == null ? "" : value)
            .replace(/\u00a0/g, " ")
            .replace(/\s+/g, " ")
            .trim();

        const same = (left, right) =>
            clean(left).toLowerCase() === clean(right).toLowerCase();

        if (!data || !clean(data.FILE_PATH)) {
            throw new Error("FILE_PATH is required.");
        }

        if (!clean(data.RECTYPE)) {
            throw new Error("RECTYPE is required.");
        }

        if (!clean(data.DESCRIPTION)) {
            throw new Error(
                "DESCRIPTION is required. Pass the value retrieved from the application."
            );
        }

        if (!fs.existsSync(data.FILE_PATH)) {
            throw new Error("Workbook not found: " + data.FILE_PATH);
        }

        const timeoutMs = Number(timeoutsec || 30) * 1000;

        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            throw new Error("timeoutsec must be a positive number.");
        }

        const defaultRowXPath =
            "//table[@id='ctl00_mainContent_dgGLMovements']/tbody/tr[" +
            "not(contains(@class,'grid-header')) and " +
            "not(contains(@class,'grid-pager')) and count(td)=10]";

        const suppliedXPath = clean(xpathval).replace(/^xpath\s*[:=]\s*/i, "");
        const rowXPath = suppliedXPath || defaultRowXPath;
        const tableSelector = "#ctl00_mainContent_dgGLMovements";

        // Locate the table safely even when PRIME places it inside nested frames.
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
                } catch (ignored) {
                    // A frame can detach while the application is navigating.
                }
            }

            if (!targetFrame) {
                await new Promise(resolve => setTimeout(resolve, 200));
            }
        }

        if (!targetFrame) {
            throw new Error("GL Movements table was not found in any frame.");
        }

        const rowLocator = targetFrame.locator("xpath=" + rowXPath);
        const applicationRowCount = await rowLocator.count();

        if (applicationRowCount === 0) {
            throw new Error("No GL Movement data rows were found in the application.");
        }

        // Iterate through every application table row selected by the supplied XPath.
        const applicationRows = [];

        for (let rowIndex = 0; rowIndex < applicationRowCount; rowIndex++) {
            const cells = await rowLocator.nth(rowIndex).locator("td").allTextContents();

            if (cells.length !== 10) {
                throw new Error(
                    "Application row " + (rowIndex + 1) +
                    " has " + cells.length + " columns; expected 10."
                );
            }

            applicationRows.push({
                PRODUCT_DESCRIPTION: clean(cells[3]),
                FROMVALUE: clean(cells[1]),
                TOVALUE: clean(cells[2]),
                FROMCODE: clean(cells[4]),
                TOCODE: clean(cells[5]),
                APPLICATION_ROW: rowIndex + 1
            });
        }

        // Read the workbook and filter only by RECTYPE and DESCRIPTION.
        const workbook = XLSX.readFile(data.FILE_PATH);
        const sheetName = clean(data.SHEET_NAME) || workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];

        if (!sheet) {
            throw new Error("Worksheet not found: " + sheetName);
        }

        const workbookRows = XLSX.utils.sheet_to_json(sheet, {
            header: 1,
            raw: false,
            defval: "",
            blankrows: false
        });

        if (workbookRows.length < 2) {
            throw new Error("The worksheet does not contain any data records.");
        }

        /*
         * Expected workbook layout:
         * C  = DESCRIPTION (filter value retrieved from the application)
         * E  = RECTYPE
         * G  = FROMVALUE
         * H  = TOVALUE
         * M  = FROMCODE
         * O  = TOCODE
         * K  = DESCRIPTION (2nd description column - optional extra filter, see DESCRIPTION_2)
         */
        const expectedHeaders = {
            2: "DESCRIPTION",
            4: "RECTYPE",
            6: "FROMVALUE",
            7: "TOVALUE",
            10: "DESCRIPTION",
            12: "FROMCODE",
            14: "TOCODE"
        };

        Object.keys(expectedHeaders).forEach(columnIndex => {
            const actualHeader = clean(workbookRows[0][Number(columnIndex)]);
            const expectedHeader = expectedHeaders[columnIndex];

            if (actualHeader.toUpperCase() !== expectedHeader) {
                throw new Error(
                    "Unexpected workbook header in column " +
                    XLSX.utils.encode_col(Number(columnIndex)) +
                    ". Expected " + expectedHeader +
                    " but found " + (actualHeader || "blank") + "."
                );
            }
        });

        /*
         * ENTRYTYPE filter:
         * These two values are ALWAYS included:
         *   - Billing Amount
         *   - Billing Amount Net of Embedded Fee
         *
         * ENTRYTYPE in testdata is optional and ADDITIVE.
         * Example:
         *   "ENTRYTYPE": "Embedded fee"
         *
         * Then the allowed ENTRYTYPE values become:
         *   - Billing Amount
         *   - Billing Amount Net of Embedded Fee
         *   - Embedded fee
         */
        const defaultEntryTypes = [
            "Billing Amount",
            "Billing Amount Net of Embedded Fee"
        ];

        const hasAdditionalEntryType = Object.prototype.hasOwnProperty.call(
            data, "ENTRYTYPE"
        ) && clean(data.ENTRYTYPE) !== "";

        const allowedEntryTypes = [...defaultEntryTypes];

        if (hasAdditionalEntryType) {
            const additionalEntryType = clean(data.ENTRYTYPE);

            if (!allowedEntryTypes.some(value => same(value, additionalEntryType))) {
                allowedEntryTypes.push(additionalEntryType);
            }
        }

        const entryTypeColumnIndex = workbookRows[0].findIndex(
            header => clean(header).toUpperCase() === "ENTRYTYPE"
        );

        if (entryTypeColumnIndex === -1) {
            throw new Error("ENTRYTYPE column was not found in the workbook header.");
        }

        const isAllowedEntryType = value =>
            allowedEntryTypes.some(entryType => same(value, entryType));

        // Optional extra filter: the workbook has a second column (K) also
        // headed "DESCRIPTION". Pass DESCRIPTION_2 in testdata to narrow on
        // it as well (e.g. to disambiguate Dun-8/Dun-9 style stage rows).
        // When the key is omitted entirely, filtering behaves exactly as
        // before (no filter on column K). When the key IS supplied - even
        // as a blank/whitespace value (" " or "") - it filters for rows
        // where column K is blank, which represents an ACTIVE card product
        // (i.e. not yet moved to a Dun-8/Dun-9 style charge-off/write-off
        // stage).
        const hasDescription2Filter = Object.prototype.hasOwnProperty.call(
            data, "DESCRIPTION_2"
        );

        const expectedRows = [];

        for (let rowIndex = 1; rowIndex < workbookRows.length; rowIndex++) {
            const row = workbookRows[rowIndex];

            if (!row || row.every(value => clean(value) === "")) {
                continue;
            }

            // Mandatory Excel filters: RECTYPE (column E) + DESCRIPTION (column C).
            if (
                !same(row[4], data.RECTYPE) ||
                !same(row[2], data.DESCRIPTION)
            ) {
                continue;
            }

            // ENTRYTYPE filter is always applied using the two defaults,
            // plus the optional extra ENTRYTYPE supplied in testdata.
            if (!isAllowedEntryType(row[entryTypeColumnIndex])) {
                continue;
            }

            // Optional Excel filter: DESCRIPTION_2 (column K), only applied
            // when the caller supplied a value.
            if (hasDescription2Filter && !same(row[10], data.DESCRIPTION_2)) {
                continue;
            }

            const record = {
                PRODUCT_DESCRIPTION: clean(row[2]),
                ENTRYTYPE: entryTypeColumnIndex >= 0 ? clean(row[entryTypeColumnIndex]) : "",
                FROMVALUE: clean(row[6]),
                TOVALUE: clean(row[7]),
                FROMCODE: clean(row[12]),
                TOCODE: clean(row[14]),
                WORKBOOK_ROW: rowIndex + 1
            };

            const emptyFields = [
                "PRODUCT_DESCRIPTION", "FROMVALUE", "TOVALUE",
                "FROMCODE", "TOCODE"
            ].filter(field => !record[field]);

            if (emptyFields.length) {
                throw new Error(
                    "Workbook row " + record.WORKBOOK_ROW +
                    " contains blank validation field(s): " +
                    emptyFields.join(", ") + "."
                );
            }

            expectedRows.push(record);
        }

        if (expectedRows.length === 0) {
            const description2Label = hasDescription2Filter
                ? (clean(data.DESCRIPTION_2)
                    ? "' and DESCRIPTION_2='" + clean(data.DESCRIPTION_2) + "'"
                    : "' and DESCRIPTION_2=<blank> (active product)")
                : "'";

            throw new Error(
                "No workbook record matched RECTYPE='" + clean(data.RECTYPE) +
                "' and DESCRIPTION='" + clean(data.DESCRIPTION) +
                description2Label +
                " with ENTRYTYPE in [" + allowedEntryTypes.join(", ") + "]."
            );
        }

        // Compare the filtered workbook records against application rows one-to-one.
        const validationFields = [
            "PRODUCT_DESCRIPTION", "FROMVALUE", "TOVALUE",
            "FROMCODE", "TOCODE"
        ];

        const recordKey = record => JSON.stringify(
            validationFields.map(field => clean(record[field]).toLowerCase())
        );

        const unmatchedApplicationRows = new Map();

        applicationRows.forEach(row => {
            const key = recordKey(row);

            if (!unmatchedApplicationRows.has(key)) {
                unmatchedApplicationRows.set(key, []);
            }

            unmatchedApplicationRows.get(key).push(row);
        });

        const missingInApplication = [];
        const matchedRecords = [];

        expectedRows.forEach(row => {
            const key = recordKey(row);
            const matches = unmatchedApplicationRows.get(key);

            if (matches && matches.length) {
                const applicationRow = matches.shift();

                matchedRecords.push({
                    PRODUCT_DESCRIPTION: row.PRODUCT_DESCRIPTION,
                    ENTRYTYPE: row.ENTRYTYPE,
                    FROMVALUE: row.FROMVALUE,
                    TOVALUE: row.TOVALUE,
                    FROMCODE: row.FROMCODE,
                    TOCODE: row.TOCODE,
                    WORKBOOK_ROW: row.WORKBOOK_ROW,
                    APPLICATION_ROW: applicationRow.APPLICATION_ROW
                });
            } else {
                missingInApplication.push(row);
            }
        });

        const unexpectedInApplication = [];

        unmatchedApplicationRows.forEach(rows => {
            unexpectedInApplication.push(...rows);
        });

        const passed =
            expectedRows.length === applicationRows.length &&
            missingInApplication.length === 0 &&
            unexpectedInApplication.length === 0;

        global.retvalue = passed;

        console.log("GL Movement workbook validation: " + JSON.stringify({
            passed,
            filters: {
                RECTYPE: clean(data.RECTYPE),
                DESCRIPTION: clean(data.DESCRIPTION),
                DESCRIPTION_2: hasDescription2Filter
                    ? (clean(data.DESCRIPTION_2) || "<blank/active>")
                    : undefined,
                ENTRYTYPE_ALLOWED: allowedEntryTypes,
                ENTRYTYPE_ADDITIONAL: hasAdditionalEntryType
                    ? clean(data.ENTRYTYPE)
                    : undefined
            },
            workbookCount: expectedRows.length,
            applicationCount: applicationRows.length,
            matchedRecords,
            missingInApplication,
            unexpectedInApplication
        }));

        // Build a human-readable, multi-line value summary so the returned
        // message itself proves WHAT matched/didn't match (from/to values
        // and codes), not just how many records matched.
        const formatRecord = record =>
            "[" + record.PRODUCT_DESCRIPTION + "\n" +
            (record.ENTRYTYPE ? "| ENTRYTYPE=" + record.ENTRYTYPE + "\n" : "") +
            "| FROMVALUE=" + record.FROMVALUE + " -> TOVALUE=" + record.TOVALUE + "\n" +
            "| FROMCODE=" + record.FROMCODE + " -> TOCODE=" + record.TOCODE + "\n" +
            "| " +
            (record.WORKBOOK_ROW ? "WorkbookRow=" + record.WORKBOOK_ROW : "") +
            (record.WORKBOOK_ROW && record.APPLICATION_ROW ? " | " : "") +
            (record.APPLICATION_ROW ? "AppRow=" + record.APPLICATION_ROW : "") +
            "]";

        const formatSection = records =>
            records.length
                ? "\n\n" + records.map(formatRecord).join("; \n\n") + "\n"
                : " None";

        const matchedText = formatSection(matchedRecords);
        const missingText = formatSection(missingInApplication);
        const unexpectedText = formatSection(unexpectedInApplication);

        return (passed ? "Success. " : "Failure. ") +
            "GL Movement validation completed. Workbook records: " +
            expectedRows.length + " | Application rows: " +
            applicationRows.length + " | Matched: " +
            matchedRecords.length + " | Missing: " +
            missingInApplication.length + " | Unexpected: " +
            unexpectedInApplication.length + ".\n\n" +
            "Matched (workbook value <-> application row confirmed equal):" +
            matchedText + "\n" +
            "Missing In Application (expected by workbook, not found on screen):" +
            missingText + "\n" +
            "Unexpected In Application (shown on screen, not expected by workbook):" +
            unexpectedText;

    } catch (error) {
        global.retvalue = false;
        return "Failure. " + error.message;
    }
});


// Example testdata - RECTYPE + DESCRIPTION are mandatory. DESCRIPTION_2 and ENTRYTYPE are optional.
// DESCRIPTION_2 is optional (column K, the workbook's second "DESCRIPTION"
// column). Omit the key for old behavior (no filter on K). Include the key
// with a real value (e.g. "Dun-8 (Charge-off)") to match a charge-off/
// write-off stage row. Include the key as blank (" " or "") to match rows
// where K is empty in the workbook, i.e. the ACTIVE card product:
//
// Charge-off stage example:
// {
//   "FILE_PATH": "C:\\Temp\\GL_Mapping.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE",
//   "DESCRIPTION_2": "Dun-8 (Charge-off)"
// }
//
// Active card product example (DESCRIPTION_2 blank):
// {
//   "FILE_PATH": "C:\\Temp\\GL_Mapping.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE",
//   "DESCRIPTION_2": " "
// }

// xpathval:
// //table[@id="ctl00_mainContent_dgGLMovements"]/tbody/tr[
//   not(contains(@class,'grid-header'))
//   and not(contains(@class,'grid-pager'))
//   and count(td)=10
// ]

// ------------------------------------------------------------
// TESTDATA TEMPLATE
//
// Mandatory:
//   FILE_PATH
//   RECTYPE
//   DESCRIPTION
//
// Optional:
//   SHEET_NAME
//   DESCRIPTION_2
//   ENTRYTYPE   -> ADDS one more accepted ENTRYTYPE value.
//
// ENTRYTYPE defaults always used:
//   1. Billing Amount
//   2. Billing Amount Net of Embedded Fee
//
// Example 1 - no extra ENTRYTYPE:
// {
//   "FILE_PATH": "C:\\Temp\\GLworkbook.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE"
// }
//
// Effective ENTRYTYPE filter:
//   Billing Amount
//   Billing Amount Net of Embedded Fee
//
// Example 2 - add "Embedded fee":
// {
//   "FILE_PATH": "C:\\Temp\\GLworkbook.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE",
//   "ENTRYTYPE": "Embedded fee"
// }
//
// Effective ENTRYTYPE filter:
//   Billing Amount
//   Billing Amount Net of Embedded Fee
//   Embedded fee
//
// Example 3 - add ENTRYTYPE + DESCRIPTION_2:
// {
//   "FILE_PATH": "C:\\Temp\\GLworkbook.xlsx",
//   "SHEET_NAME": "Global",
//   "DESCRIPTION": "UAE Credit Visa Platinum - Elite",
//   "RECTYPE": "VISA OFFUS PURCHASE",
//   "DESCRIPTION_2": " ",
//   "ENTRYTYPE": "Embedded fee"
// }
