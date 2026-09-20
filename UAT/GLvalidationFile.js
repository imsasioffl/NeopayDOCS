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

        if (!data || !data.FILE_PATH || !data.RECTYPE || !data.ENTRYTYPE) {
            throw new Error("FILE_PATH, RECTYPE and ENTRYTYPE are required.");
        }

        if (!fs.existsSync(data.FILE_PATH)) {
            throw new Error("Excel file not found: " + data.FILE_PATH);
        }

        const timeoutMs = Number(timeoutsec || 30) * 1000;

        if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
            throw new Error("timeoutsec must be a positive number.");
        }

        // Pass the filtered data-row XPath in TerrA's xpathval.
        const rowXPath = clean(xpathval).replace(/^xpath[:=]/, "") ||
            "//table[@id='ctl00_mainContent_dgGLMovements']/tbody/tr[" +
            "not(contains(@class,'grid-header')) and " +
            "not(contains(@class,'grid-pager')) and count(td)=10]";

        const tableSelector = "#ctl00_mainContent_dgGLMovements";

        // --- DYNAMIC FRAME DETECTION ---
        // Search the main document and all nested frames for the actual table.
        let targetFrame = null;
        const deadline = Date.now() + timeoutMs;

        while (Date.now() < deadline) {
            const candidates = [];

            for (const frame of page.frames()) {
                try {
                    const table = frame.locator(tableSelector);

                    if (
                        await table.count() === 1 &&
                        await table.isVisible()
                    ) {
                        candidates.push(frame);
                    }
                } catch (error) {
                    // Frames can detach while PRIME navigates.
                }
            }

            if (candidates.length > 1) {
                throw new Error(
                    "Multiple visible GL tables found. Cannot select one safely."
                );
            }

            if (candidates.length === 1) {
                targetFrame = candidates[0];
                break;
            }

            await new Promise(resolve => setTimeout(resolve, 200));
        }

        if (!targetFrame) {
            throw new Error("GL Movements table not found in any frame.");
        }

        const table = targetFrame.locator(tableSelector);

        // Stop rather than compare Excel against an incomplete page.
        const activePager = await table.locator("tr.grid-pager")
            .evaluateAll(pagers => pagers.some(pager =>
                Array.from(pager.querySelectorAll(
                    "a, button, input, [onclick]"
                )).some(element =>
                    !element.disabled &&
                    !element.closest(
                        '[disabled], [aria-disabled="true"]'
                    ) &&
                    element.getClientRects().length > 0
                )
            ));

        if (activePager) {
            throw new Error(
                "Active pagination detected. All GL pages must be collected " +
                "before validation."
            );
        }

        const expectedPrimeHeaders = [
            "GLKey", "PreStGeneral", "PostStGeneral", "Description",
            "From Account", "To Account", "Amount", "Currency",
            "From Key", "To Key"
        ];

        const actualHeaders = await table
            .locator("tr.grid-header")
            .first()
            .locator("td")
            .allTextContents();

        if (
            actualHeaders.length !== expectedPrimeHeaders.length ||
            actualHeaders.some((value, index) =>
                clean(value) !== expectedPrimeHeaders[index]
            )
        ) {
            throw new Error("Unexpected PRIME GL table column layout.");
        }

        // --- READ PRIME DATA ROWS ---
        const extracted = await targetFrame
            .locator("xpath=" + rowXPath)
            .evaluateAll(elements => elements.map(row => ({
                tableId: row.closest("table")
                    ? row.closest("table").id : "",
                cells: Array.from(row.children)
                    .filter(cell => cell.tagName === "TD")
                    .map(cell => cell.textContent || ""),
                excluded:
                    row.classList.contains("grid-header") ||
                    row.classList.contains("grid-pager")
            })));

        if (!extracted.length) {
            throw new Error("No PRIME GL data rows found.");
        }

        // Ensure xpathval has not accidentally selected header/pager/other rows.
        if (extracted.some(row =>
            row.tableId !== "ctl00_mainContent_dgGLMovements" ||
            row.excluded ||
            row.cells.length !== 10
        )) {
            throw new Error(
                "xpathval must select only the 10-cell GL data rows."
            );
        }

        const tableDataCount = await table.locator(
            "xpath=./tbody/tr[" +
            "not(contains(@class,'grid-header')) and " +
            "not(contains(@class,'grid-pager')) and count(td)=10]"
        ).count();

        if (extracted.length !== tableDataCount) {
            throw new Error(
                "xpathval does not select every GL data row on this page."
            );
        }

        const actualRows = extracted.map((row, index) => ({
            DESCRIPTION: clean(row.cells[3]),
            FROMVALUE: clean(row.cells[1]),
            TOVALUE: clean(row.cells[2]),
            FROMCODE: clean(row.cells[4]),
            TOCODE: clean(row.cells[5]),
            PRIME_ROW: index + 1
        }));

        /*
         * Keep input small:
         * Derive the product description only when PRIME has one unique value.
         * Pass PRODUCT explicitly if you also want to validate the product
         * independently of the displayed application.
         */
        const descriptions = [
            ...new Set(actualRows.map(row => row.DESCRIPTION))
        ];

        let product = clean(data.PRODUCT);

        if (!product) {
            if (descriptions.length !== 1 || !descriptions[0]) {
                throw new Error(
                    "Cannot infer one product description. Supply PRODUCT."
                );
            }

            product = descriptions[0];
        }

        // --- READ EXCEL ---
        const workbook = XLSX.readFile(data.FILE_PATH);
        const sheetName = data.SHEET_NAME || "Sheet1";
        const sheet = workbook.Sheets[sheetName];

        if (!sheet) {
            throw new Error("Excel sheet not found: " + sheetName);
        }

        const headers = [
            "INSTITUTION_ID", "PRODUCT_SHORTCODE", "DESCRIPTION",
            "USEDFOR", "RECTYPE", "CONDITION", "FROMVALUE",
            "TOVALUE", "ENTRYTYPE", "ENTRYTYPEQUALIFIER",
            "DESCRIPTION", "FROMDESC", "FROMCODE", "TODESC", "TOCODE"
        ];

        headers.forEach((header, column) => {
            const address = XLSX.utils.encode_cell({ r: 0, c: column });

            if (clean(sheet[address] && sheet[address].v) !== header) {
                throw new Error(
                    "Unexpected Excel header at " + address +
                    ". Expected " + header
                );
            }
        });

        const excelRows = XLSX.utils.sheet_to_json(sheet, {
            header: 1,
            raw: true,
            defval: "",
            blankrows: true
        });

        /*
         * DESCRIPTION_C = product description.
         * DESCRIPTION_K = account-state/rule description.
         * Missing ACCOUNT_STATE defaults to blank, not "Active Account".
         */
        const accountState = clean(data.ACCOUNT_STATE);
        const hasCondition = Object.prototype.hasOwnProperty.call(
            data, "CONDITION"
        );

        const expectedRows = [];

        for (let index = 1; index < excelRows.length; index++) {
            const row = excelRows[index];

            if (!row || row.every(value => clean(value) === "")) continue;

            if (
                clean(row[2]) !== product ||
                clean(row[3]) !== "L" ||
                clean(row[4]) !== clean(data.RECTYPE) ||
                clean(row[8]) !== clean(data.ENTRYTYPE) ||
                clean(row[10]) !== accountState
            ) {
                continue;
            }

            // Optional exact condition-text filter. Does not execute SQL.
            if (hasCondition && clean(row[5]) !== clean(data.CONDITION)) {
                continue;
            }

            // Optional scenario status filters.
            if (
                data.FROMVALUE !== undefined &&
                clean(row[6]) !== clean(data.FROMVALUE)
            ) continue;

            if (
                data.TOVALUE !== undefined &&
                clean(row[7]) !== clean(data.TOVALUE)
            ) continue;

            if (
                typeof row[12] === "number" ||
                typeof row[14] === "number"
            ) {
                throw new Error(
                    "Excel row " + (index + 1) +
                    ": account codes must be stored as text."
                );
            }

            const record = {
                DESCRIPTION: clean(row[2]),
                FROMVALUE: clean(row[6]),
                TOVALUE: clean(row[7]),
                FROMCODE: clean(row[12]),
                TOCODE: clean(row[14]),
                CONDITION: clean(row[5]),
                EXCEL_ROW: index + 1
            };

            for (const field of [
                "DESCRIPTION", "FROMVALUE", "TOVALUE",
                "FROMCODE", "TOCODE"
            ]) {
                if (!record[field]) {
                    throw new Error(
                        "Excel row " + record.EXCEL_ROW +
                        ": empty required field " + field
                    );
                }
            }

            expectedRows.push(record);
        }

        if (!expectedRows.length) {
            throw new Error("No Excel records matched the scenario filters.");
        }

        // Different conditions may represent alternative posting rules.
        const conditions = [
            ...new Set(expectedRows.map(row => row.CONDITION))
        ];

        if (!hasCondition && conditions.length > 1) {
            throw new Error(
                "Filtered Excel rows contain multiple CONDITION values. " +
                "Supply CONDITION to select the applicable rule."
            );
        }

        // --- ONE-TO-ONE COMPARISON ---
        const fields = [
            "DESCRIPTION", "FROMVALUE", "TOVALUE",
            "FROMCODE", "TOCODE"
        ];

        const keyOf = row => JSON.stringify(
            fields.map(field => row[field])
        );

        const available = new Map();

        actualRows.forEach(row => {
            const key = keyOf(row);

            if (!available.has(key)) available.set(key, []);
            available.get(key).push(row);
        });

        const missing = [];

        expectedRows.forEach(row => {
            const queue = available.get(keyOf(row));

            if (queue && queue.length) {
                queue.pop();
            } else {
                missing.push(row);
            }
        });

        const unexpected = [];

        available.forEach(queue => unexpected.push(...queue));

        const passed =
            expectedRows.length === actualRows.length &&
            missing.length === 0 &&
            unexpected.length === 0;

        console.log("GL verification: " + JSON.stringify({
            passed,
            product,
            productInferredFromPrime: !clean(data.PRODUCT),
            rectype: clean(data.RECTYPE),
            entryType: clean(data.ENTRYTYPE),
            accountState,
            excelCount: expectedRows.length,
            primeCount: actualRows.length,
            missing,
            unexpected
        }));

        global.retvalue = passed;

        return (passed ? "Success. " : "Failure. ") +
            "GL verification. Excel: " + expectedRows.length +
            " | PRIME: " + actualRows.length +
            " | Missing: " + missing.length +
            " | Unexpected: " + unexpected.length + ".";

    } catch (error) {
        global.retvalue = false;
        return "Failure. " + error.message;
    }
});



// ===

// {
//   "FILE_PATH": "C:\\Temp\\copy.xlsx",
//   "RECTYPE": "UAE VISA DEBIT PURCHASE",
//   "ENTRYTYPE": "Billing Amount",
//   "ACCOUNT_STATE": ""
// }
