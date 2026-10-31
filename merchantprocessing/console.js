
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        const values = String(testdata ?? "")
            .split("||")
            .map(v => v.trim())
            .filter(Boolean);

        const timeout = (Number(timeoutsec) || 30) * 1000;

        const xpath = String(xpathval || "").trim();

        if (!xpath) {
            throw new Error("Table XPath is required");
        }

        const selector = xpath.startsWith("xpath=")
            ? xpath
            : `xpath=${xpath}`;

        console.log("\n========== TABLE VALIDATION ==========");
        console.log(`Table XPath : ${xpath}`);
        console.log(`Validation  : ${values.length ? "TABLE VALUES" : "TABLE PRESENCE"}`);

        // Detect table in main page or nested frames
        async function findTable() {
            const deadline = Date.now() + timeout;

            do {
                const frames = page.frames();

                for (let i = 0; i < frames.length; i++) {
                    const frame = frames[i];

                    try {
                        const table = frame.locator(selector).first();

                        if (await table.isVisible()) {
                            console.log(
                                `Table Found | Frame: ${i} | URL: ${frame.url()}`
                            );

                            return table;
                        }
                    } catch (err) {
                        // Ignore detached or navigating frames
                    }
                }

                if (Date.now() < deadline) {
                    await page.waitForTimeout(300);
                }

            } while (Date.now() < deadline);

            throw new Error(
                `Table not found in main page or any iframe: ${xpath}`
            );
        }

        const table = await findTable();

        // CASE 1: No testdata - validate table presence only
        if (values.length === 0) {
            console.log("PASS | Table is present and visible");
            console.log("Overall Result: PASS");
            console.log("======================================");
            return true;
        }

        // CASE 2: Testdata provided - validate table values
        const cells = table.locator("th, td");
        const cellTexts = await cells.allTextContents();

        const actualValues = cellTexts.map(text =>
            text.replace(/\s+/g, " ").trim().toLowerCase()
        );

        let passed = 0;
        let failed = 0;
        const missing = [];

        console.log(`Test Data : ${values.join(" || ")}`);
        console.log("---------- VALIDATION RESULTS ----------");

        for (const value of values) {
            const expectedValue = value
                .replace(/\s+/g, " ")
                .toLowerCase();

            const found = actualValues.some(actual =>
                actual.includes(expectedValue)
            );

            if (found) {
                passed++;
                console.log(`PASS | ${value} | Found`);
            } else {
                failed++;
                missing.push(value);
                console.log(`FAIL | ${value} | Not Found`);
            }
        }

        console.log("----------------------------------------");
        console.log(`Total   : ${values.length}`);
        console.log(`Passed  : ${passed}`);
        console.log(`Failed  : ${failed}`);
        console.log(`Overall : ${failed === 0 ? "PASS" : "FAIL"}`);
        console.log("========================================");

        if (failed > 0) {
            throw new Error(
                `Missing table values: ${missing.join(" || ")}`
            );
        }

        return true;

    } catch (e) {
        console.error(`TABLE VALIDATION FAILED: ${e.message}`);
        throw e;
    }
})
