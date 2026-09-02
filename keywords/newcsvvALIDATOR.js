(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {

        const fs = require("fs");

        // ============================================================
        // 1. INPUT PARSING
        // ============================================================

        let data;

        try {
            data = (typeof testdata === "string")
                ? JSON.parse(testdata)
                : testdata;
        } catch (err) {
            return "Failed : Invalid testdata JSON - " + err.message;
        }

        if (!data || typeof data !== "object") {
            return "Failed : Testdata is empty or invalid";
        }


        // ============================================================
        // 2. REQUIRED INPUTS
        // ============================================================

        const requiredInputs = [
            "FILE_PATH",
            "AUTH_CODE",
            "MERCHANT_ID",
            "TERMINAL_ID",
            "CARD_TYPE",
            "AMOUNT",
            "PAYMENT_TYPE"
        ];

        const missingInputs = [];

        for (const key of requiredInputs) {

            if (
                data[key] === undefined ||
                data[key] === null ||
                String(data[key]).trim() === ""
            ) {
                missingInputs.push(key);
            }
        }

        if (missingInputs.length > 0) {
            return "Failed : Mandatory input missing - " +
                missingInputs.join(", ");
        }


        // ============================================================
        // 3. INPUT VALUES
        // ============================================================

        const filePath = String(data.FILE_PATH).trim();

        const expected = {
            AUTH_CODE: String(data.AUTH_CODE).trim(),
            MERCHANT_ID: String(data.MERCHANT_ID).trim(),
            TERMINAL_ID: String(data.TERMINAL_ID).trim(),
            CARD_TYPE: String(data.CARD_TYPE).trim(),
            AMOUNT: String(data.AMOUNT).trim(),
            PAYMENT_TYPE: String(data.PAYMENT_TYPE).trim()
        };


        // ============================================================
        // 4. FILE VALIDATION
        // ============================================================

        if (!fs.existsSync(filePath)) {
            return "Failed : CSV file not found - " + filePath;
        }

        const stat = fs.statSync(filePath);

        if (!stat.isFile()) {
            return "Failed : Provided FILE_PATH is not a file - " + filePath;
        }

        let fileContent;

        try {
            fileContent = fs.readFileSync(filePath, "utf8");
        } catch (err) {
            return "Failed : Unable to read CSV file - " + err.message;
        }

        // Remove UTF-8 BOM if present
        fileContent = fileContent.replace(/^\uFEFF/, "");

        if (!fileContent.trim()) {
            return "Failed : CSV file is empty - " + filePath;
        }


        // ============================================================
        // 5. CSV PARSER
        //
        // Does NOT simply use split(",").
        // Supports:
        //   - quoted fields
        //   - commas inside quoted values
        //   - escaped quotes ""
        //   - CRLF / LF
        // ============================================================

        function parseCSV(content) {

            const rows = [];

            let row = [];
            let value = "";
            let insideQuotes = false;

            for (let i = 0; i < content.length; i++) {

                const char = content[i];

                if (char === '"') {

                    if (
                        insideQuotes &&
                        content[i + 1] === '"'
                    ) {
                        value += '"';
                        i++;
                    } else {
                        insideQuotes = !insideQuotes;
                    }

                } else if (
                    char === "," &&
                    !insideQuotes
                ) {

                    row.push(value.trim());
                    value = "";

                } else if (
                    (char === "\n" || char === "\r") &&
                    !insideQuotes
                ) {

                    if (
                        char === "\r" &&
                        content[i + 1] === "\n"
                    ) {
                        i++;
                    }

                    row.push(value.trim());
                    value = "";

                    // Ignore completely blank rows
                    if (
                        row.some(cell =>
                            String(cell).trim() !== ""
                        )
                    ) {
                        rows.push(row);
                    }

                    row = [];

                } else {

                    value += char;
                }
            }

            // Last row
            if (
                value.length > 0 ||
                row.length > 0
            ) {

                row.push(value.trim());

                if (
                    row.some(cell =>
                        String(cell).trim() !== ""
                    )
                ) {
                    rows.push(row);
                }
            }

            return rows;
        }


        const rows = parseCSV(fileContent);

        if (!rows || rows.length === 0) {
            return "Failed : No readable records found in CSV";
        }


        // ============================================================
        // 6. NORMALIZATION HELPERS
        // ============================================================

        function normalizeHeader(value) {

            return String(value || "")
                .replace(/^\uFEFF/, "")
                .trim()
                .toUpperCase()
                .replace(/[\s\-\/]+/g, "_")
                .replace(/[^A-Z0-9_]/g, "")
                .replace(/_+/g, "_")
                .replace(/^_|_$/g, "");
        }


        function normalizeText(value) {

            return String(value ?? "")
                .trim()
                .replace(/\s+/g, " ")
                .toUpperCase();
        }


        function normalizeIdentifier(value) {

            // Important:
            // Do NOT convert MID / TID / AUTH to number.
            // Leading zeroes must be preserved.

            return String(value ?? "").trim();
        }


        function normalizeAmount(value) {

            let val = String(value ?? "")
                .trim()
                .replace(/,/g, "")
                .replace(/\s/g, "");

            // Remove currency symbols while keeping
            // digits, decimal point and minus sign.
            val = val.replace(/[^\d.\-]/g, "");

            if (val === "") {
                return null;
            }

            const number = Number(val);

            if (!Number.isFinite(number)) {
                return null;
            }

            return number;
        }


        function normalizePaymentType(value) {

            const val = normalizeText(value);

            const mapping = {

                "PURCHASE": "PRCH",
                "SALE": "PRCH",
                "PRCH": "PRCH",

                "REFUND": "RFND",
                "RFND": "RFND",

                "REVERSAL": "RVSL",
                "RVSL": "RVSL",

                "CASH": "CASH",
                "WITHDRAWAL": "CASH"
            };

            return mapping[val] || val;
        }


        // ============================================================
        // 7. EXACT BUSINESS INPUT -> CSV HEADER MAPPING
        //
        // Based on the approved enrichment CSV layout.
        // ============================================================

        const CSV_HEADER_MAP = {
            AUTH_CODE: "AUTH_CD",
            MERCHANT_ID: "MERCH_ID",
            TERMINAL_ID: "POST_NO",
            CARD_TYPE: "CARD_ISSUER",
            AMOUNT: "SRC_AMOUNT",
            PAYMENT_TYPE: "TRAN_TYPE"
        };


        // ============================================================
        // 8. FIND HEADER ROW
        //
        // CSV may contain records such as HD before the real column
        // heading, therefore do not assume row 1 is the header.
        // ============================================================

        let headerRowIndex = -1;
        let normalizedHeaders = [];


        for (let i = 0; i < rows.length; i++) {

            const candidateHeaders =
                rows[i].map(normalizeHeader);

            const hasAllRequiredHeaders =
                Object.values(CSV_HEADER_MAP).every(header =>
                    candidateHeaders.includes(header)
                );

            if (hasAllRequiredHeaders) {

                headerRowIndex = i;
                normalizedHeaders = candidateHeaders;

                break;
            }
        }


        if (headerRowIndex === -1) {

            return "Failed : Required CSV header row not found. Expected headers: " +
                Object.values(CSV_HEADER_MAP).join(", ");
        }


        // ============================================================
        // 9. RESOLVE ACTUAL COLUMN POSITIONS
        // ============================================================

        const columnIndex = {
            AUTH_CODE: normalizedHeaders.indexOf(CSV_HEADER_MAP.AUTH_CODE),
            MERCHANT_ID: normalizedHeaders.indexOf(CSV_HEADER_MAP.MERCHANT_ID),
            TERMINAL_ID: normalizedHeaders.indexOf(CSV_HEADER_MAP.TERMINAL_ID),
            CARD_TYPE: normalizedHeaders.indexOf(CSV_HEADER_MAP.CARD_TYPE),
            AMOUNT: normalizedHeaders.indexOf(CSV_HEADER_MAP.AMOUNT),
            PAYMENT_TYPE: normalizedHeaders.indexOf(CSV_HEADER_MAP.PAYMENT_TYPE)
        };


        // ============================================================
        // 10. VERIFY REQUIRED CSV COLUMNS
        // ============================================================

        const missingColumns = [];

        for (const inputName of Object.keys(columnIndex)) {
            if (columnIndex[inputName] === -1) {
                missingColumns.push(
                    inputName + " -> " + CSV_HEADER_MAP[inputName]
                );
            }
        }


        if (missingColumns.length > 0) {

            return "Failed : Required CSV column(s) not found - " +
                missingColumns.join(", ");
        }


        // ============================================================
        // 11. SAFE CELL VALUE
        // ============================================================

        function getCell(row, index) {

            if (
                index === -1 ||
                index === undefined ||
                index >= row.length
            ) {
                return "";
            }

            return String(row[index] ?? "").trim();
        }


        // ============================================================
        // 12. FIND ALL ROWS WITH AUTH CODE
        //
        // Do NOT assume AUTH CODE will always be globally unique.
        // ============================================================

        const authMatches = [];

        for (
            let i = headerRowIndex + 1;
            i < rows.length;
            i++
        ) {

            const row = rows[i];

            const actualAuth =
                normalizeIdentifier(
                    getCell(
                        row,
                        columnIndex.AUTH_CODE
                    )
                );

            if (
                actualAuth ===
                normalizeIdentifier(expected.AUTH_CODE)
            ) {

                authMatches.push({
                    row: row,
                    csvRowNumber: i + 1
                });
            }
        }


        if (authMatches.length === 0) {

            return "Failed : No transaction found for AUTH_CODE = " +
                expected.AUTH_CODE;
        }


        // ============================================================
        // 13. CARD TYPE VALIDATION
        // CARD_TYPE maps exactly to CSV column CARD ISSUER.
        // ============================================================

        function cardTypeMatches(row) {

            return normalizeText(
                getCell(row, columnIndex.CARD_TYPE)
            ) === normalizeText(expected.CARD_TYPE);
        }


        // ============================================================
        // 14. VALIDATE EACH AUTH MATCH
        //
        // Transaction passes only when ONE row matches ALL supplied
        // business attributes.
        // ============================================================

        const attemptedRows = [];

        for (const match of authMatches) {

            const row = match.row;

            const actual = {

                AUTH_CODE:
                    getCell(
                        row,
                        columnIndex.AUTH_CODE
                    ),

                MERCHANT_ID:
                    getCell(
                        row,
                        columnIndex.MERCHANT_ID
                    ),

                TERMINAL_ID:
                    getCell(
                        row,
                        columnIndex.TERMINAL_ID
                    ),

                CARD_TYPE:
                    getCell(
                        row,
                        columnIndex.CARD_TYPE
                    ),

                AMOUNT:
                    getCell(
                        row,
                        columnIndex.AMOUNT
                    ),

                PAYMENT_TYPE:
                    getCell(
                        row,
                        columnIndex.PAYMENT_TYPE
                    )
            };


            const mismatches = [];


            // --------------------------------------------------------
            // MERCHANT ID
            // --------------------------------------------------------

            if (
                normalizeIdentifier(actual.MERCHANT_ID) !==
                normalizeIdentifier(expected.MERCHANT_ID)
            ) {

                mismatches.push(
                    "MERCHANT_ID [Expected: " +
                    expected.MERCHANT_ID +
                    ", Actual: " +
                    actual.MERCHANT_ID +
                    "]"
                );
            }


            // --------------------------------------------------------
            // TERMINAL ID
            // --------------------------------------------------------

            if (
                normalizeIdentifier(actual.TERMINAL_ID) !==
                normalizeIdentifier(expected.TERMINAL_ID)
            ) {

                mismatches.push(
                    "TERMINAL_ID [Expected: " +
                    expected.TERMINAL_ID +
                    ", Actual: " +
                    actual.TERMINAL_ID +
                    "]"
                );
            }


            // --------------------------------------------------------
            // CARD TYPE
            // --------------------------------------------------------

            if (!cardTypeMatches(row)) {

                mismatches.push(
                    "CARD_TYPE [Expected: " +
                    expected.CARD_TYPE +
                    ", Actual: " +
                    actual.CARD_TYPE +
                    "]"
                );
            }


            // --------------------------------------------------------
            // AMOUNT
            // --------------------------------------------------------

            const expectedAmount =
                normalizeAmount(expected.AMOUNT);

            const actualAmount =
                normalizeAmount(actual.AMOUNT);


            if (expectedAmount === null) {

                return "Failed : Invalid AMOUNT supplied in testdata - " +
                    expected.AMOUNT;
            }


            if (actualAmount === null) {

                mismatches.push(
                    "AMOUNT [Expected: " +
                    expected.AMOUNT +
                    ", Actual value is invalid: " +
                    actual.AMOUNT +
                    "]"
                );

            } else if (
                Math.abs(actualAmount - expectedAmount) > 0.000001
            ) {

                mismatches.push(
                    "AMOUNT [Expected: " +
                    expected.AMOUNT +
                    ", Actual: " +
                    actual.AMOUNT +
                    "]"
                );
            }


            // --------------------------------------------------------
            // PAYMENT TYPE
            // --------------------------------------------------------

            if (
                normalizePaymentType(actual.PAYMENT_TYPE) !==
                normalizePaymentType(expected.PAYMENT_TYPE)
            ) {

                mismatches.push(
                    "PAYMENT_TYPE [Expected: " +
                    expected.PAYMENT_TYPE +
                    ", Actual: " +
                    actual.PAYMENT_TYPE +
                    "]"
                );
            }


            // ========================================================
            // COMPLETE MATCH FOUND
            // ========================================================

            if (mismatches.length === 0) {

                return "Passed : Transaction verified successfully" +
                    " | AUTH_CODE=" + expected.AUTH_CODE +
                    " | MERCHANT_ID=" + expected.MERCHANT_ID +
                    " | TERMINAL_ID=" + expected.TERMINAL_ID +
                    " | CARD_TYPE=" + expected.CARD_TYPE +
                    " | AMOUNT=" + expected.AMOUNT +
                    " | PAYMENT_TYPE=" +
                    normalizePaymentType(expected.PAYMENT_TYPE) +
                    " | CSV_ROW=" + match.csvRowNumber;
            }


            attemptedRows.push(
                "Row " +
                match.csvRowNumber +
                " -> " +
                mismatches.join(" ; ")
            );
        }


        // ============================================================
        // 15. AUTH FOUND BUT TRANSACTION DETAILS DID NOT MATCH
        // ============================================================

        return "Failed : AUTH_CODE " +
            expected.AUTH_CODE +
            " found in " +
            authMatches.length +
            " row(s), but no row matched all expected transaction details. " +
            attemptedRows.join(" || ");


    } catch (err) {

        return "Failed : " + err.message;
    }

});
