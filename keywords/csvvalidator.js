(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {

        const fs = require("fs");

        // ============================================================
        // INPUT
        // ============================================================

        let data;

        try {
            data = typeof testdata === "string"
                ? JSON.parse(testdata)
                : testdata;
        } catch (e) {
            return "Failed : Invalid testdata JSON - " + e.message;
        }

        const filePath = data.FILE_PATH;
        const authCode = String(data.AUTH_CODE || "").trim();

        if (!filePath) {
            return "Failed : FILE_PATH is mandatory";
        }

        if (!authCode) {
            return "Failed : AUTH_CODE is mandatory";
        }

        // ============================================================
        // CHECK FILE
        // ============================================================

        if (!fs.existsSync(filePath)) {
            return "Failed : CSV file not found - " + filePath;
        }

        const fileContent = fs.readFileSync(filePath, "utf8");

        if (!fileContent.trim()) {
            return "Failed : CSV file is empty";
        }

        // ============================================================
        // READ CSV
        // ============================================================

        const lines = fileContent
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(Boolean);

        if (lines.length < 2) {
            return "Failed : CSV does not contain transaction records";
        }

        // ============================================================
        // FIND HEADER
        //
        // File can contain HD record before actual column header.
        // So search for the row containing AUTH CD.
        // ============================================================

        let headerIndex = -1;
        let headers = [];

        for (let i = 0; i < lines.length; i++) {

            const cols = lines[i]
                .split(",")
                .map(v => v.trim());

            if (cols.some(v => v.toUpperCase() === "AUTH CD")) {
                headerIndex = i;
                headers = cols;
                break;
            }
        }

        if (headerIndex === -1) {
            return "Failed : CSV header containing AUTH CD not found";
        }

        // ============================================================
        // NORMALIZE HEADER NAMES
        // ============================================================

        const normalizedHeaders = headers.map(h =>
            h.trim()
             .toUpperCase()
             .replace(/\s+/g, "_")
        );

        const authIndex = normalizedHeaders.indexOf("AUTH_CD");

        if (authIndex === -1) {
            return "Failed : AUTH CD column not found";
        }

        // ============================================================
        // SEARCH TRANSACTION BY AUTH CODE
        // ============================================================

        let matchedRow = null;

        for (let i = headerIndex + 1; i < lines.length; i++) {

            const columns = lines[i]
                .split(",")
                .map(v => v.trim());

            if (columns.length <= authIndex) {
                continue;
            }

            const rowAuthCode = String(columns[authIndex] || "").trim();

            if (rowAuthCode === authCode) {

                matchedRow = {};

                for (let j = 0; j < normalizedHeaders.length; j++) {
                    matchedRow[normalizedHeaders[j]] =
                        columns[j] !== undefined
                            ? columns[j].trim()
                            : "";
                }

                break;
            }
        }

        // ============================================================
        // AUTH NOT FOUND
        // ============================================================

        if (!matchedRow) {
            return "Failed : Transaction not found for AUTH_CODE = " + authCode;
        }

        // ============================================================
        // OPTIONAL FIELD VALIDATION
        //
        // Any field supplied inside EXPECTED will be validated.
        // Fields not supplied are ignored.
        // ============================================================

        const expectedValues = data.EXPECTED || {};

        const mismatches = [];

        for (const key in expectedValues) {

            const normalizedKey = key
                .trim()
                .toUpperCase()
                .replace(/\s+/g, "_");

            const expectedValue = String(expectedValues[key]).trim();

            if (!(normalizedKey in matchedRow)) {

                mismatches.push(
                    key + " column not found in CSV"
                );

                continue;
            }

            const actualValue =
                String(matchedRow[normalizedKey] || "").trim();

            if (actualValue !== expectedValue) {

                mismatches.push(
                    key +
                    " [Expected: " +
                    expectedValue +
                    ", Actual: " +
                    actualValue +
                    "]"
                );
            }
        }

        // ============================================================
        // RESULT
        // ============================================================

        if (mismatches.length > 0) {

            return "Failed : Transaction found for AUTH_CODE = " +
                authCode +
                " but validation failed -> " +
                mismatches.join(" | ");
        }

        return "Passed : Transaction verified successfully for AUTH_CODE = " +
            authCode;

    } catch (err) {

        return "Failed : " + err.message;
    }

});
