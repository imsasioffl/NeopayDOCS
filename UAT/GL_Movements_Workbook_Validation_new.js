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

            if (!clean(cells[3])) {
                throw new Error(
                    "Application row " + (rowIndex + 1) +
                    " contains a blank Description."
                );
            }
        }

        // Take descriptions directly from all application rows.
        const applicationDescriptions = new Set(
            applicationRows.map(row =>
                clean(row.PRODUCT_DESCRIPTION).toLowerCase()
            )
        );

        const displayedDescriptions = [
            ...new Set(applicationRows.map(row => row.PRODUCT_DESCRIPTION))
        ];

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
         * C  = DESCRIPTION (taken automatically from application column 4)
         * E  = RECTYPE
         * G  = FROMVALUE
         * H  = TOVALUE
         * M  = FROMCODE
         * O  = TOCODE
         */
        const expectedHeaders = {
            2: "DESCRIPTION",
            4: "RECTYPE",
            6: "FROMVALUE",
            7: "TOVALUE",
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

        const expectedRows = [];

        for (let rowIndex = 1; rowIndex < workbookRows.length; rowIndex++) {
            const row = workbookRows[rowIndex];

            if (!row || row.every(value => clean(value) === "")) {
                continue;
            }

            // Excel filter: RECTYPE (column E) + any displayed DESCRIPTION (column C).
            if (
                !same(row[4], data.RECTYPE) ||
                !applicationDescriptions.has(clean(row[2]).toLowerCase())
            ) {
                continue;
            }

            const record = {
                PRODUCT_DESCRIPTION: clean(row[2]),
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
            throw new Error(
                "No workbook record matched RECTYPE='" + clean(data.RECTYPE) +
                "' and application DESCRIPTION value(s)='" +
                displayedDescriptions.join(" | ") + "'."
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

        expectedRows.forEach(row => {
            const key = recordKey(row);
            const matches = unmatchedApplicationRows.get(key);

            if (matches && matches.length) {
                matches.shift();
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
                DESCRIPTIONS_FROM_APPLICATION: displayedDescriptions
            },
            workbookCount: expectedRows.length,
            applicationCount: applicationRows.length,
            missingInApplication,
            unexpectedInApplication
        }));

        return (passed ? "Success. " : "Failure. ") +
            "GL Movement validation completed. Workbook records: " +
            expectedRows.length + " | Application rows: " +
            applicationRows.length + " | Missing: " +
            missingInApplication.length + " | Unexpected: " +
            unexpectedInApplication.length + ".";

    } catch (error) {
        global.retvalue = false;
        return "Failure. " + error.message;
    }
});


// Example testdata:
// {
//   "FILE_PATH": "C:\\Temp\\GL_Mapping.xlsx",
//   "SHEET_NAME": "Sheet1",
//   "RECTYPE": "UAE VISA DEBIT PURCHASE"
// }

// xpathval:
// //table[@id="ctl00_mainContent_dgGLMovements"]/tbody/tr[
//   not(contains(@class,'grid-header'))
//   and not(contains(@class,'grid-pager'))
//   and count(td)=10
// ]
