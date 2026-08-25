module.exports = async function (page, reqElement, xpathval, testdata, timeoutsec) {
    try {
        const fs = require('fs');
        const timeoutMs = (parseInt(timeoutsec, 10) || 30) * 1000;

        // Trigger the download via the dynamically resolved element — no hardcoded selector
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: timeoutMs }),
            page.locator(xpathval).click()
        ]);

        const downloadPath = await download.path();
        if (!downloadPath) {
            throw new Error(`Download did not complete within ${timeoutsec}s`);
        }

        const fileText = fs.readFileSync(downloadPath, 'utf8');
        const actualRows = fileText.split(/\r\n|\r|\n/).filter(row => row.trim().length > 0);

        // testdata drives the expected rows — supports either plain strings (substring match)
        // or objects (each key/value checked dynamically), so no field names are hardcoded here
        const expectedRows = typeof testdata === 'string' ? JSON.parse(testdata) : testdata;
        if (!Array.isArray(expectedRows)) {
            throw new Error('testdata must resolve to an array of expected rows for row-by-row validation');
        }

        const mismatches = [];

        expectedRows.forEach((expected, idx) => {
            const actual = actualRows[idx];

            if (actual === undefined) {
                mismatches.push({ row: idx + 1, issue: 'Missing row in downloaded file', expected });
                return;
            }

            if (typeof expected === 'object' && expected !== null) {
                Object.keys(expected).forEach((field) => {
                    const expectedVal = String(expected[field]);
                    if (!actual.includes(expectedVal)) {
                        mismatches.push({ row: idx + 1, field, issue: 'Field value not found in row', expected: expectedVal, actual });
                    }
                });
            } else {
                const expectedVal = String(expected);
                if (!actual.includes(expectedVal)) {
                    mismatches.push({ row: idx + 1, issue: 'Row does not contain expected value', expected: expectedVal, actual });
                }
            }
        });

        if (actualRows.length !== expectedRows.length) {
            mismatches.push({
                issue: 'Row count mismatch',
                expectedCount: expectedRows.length,
                actualCount: actualRows.length
            });
        }

        if (mismatches.length > 0) {
            throw new Error(`File content validation failed with ${mismatches.length} mismatch(es): ${JSON.stringify(mismatches)}`);
        }

        return { valid: true, totalRows: actualRows.length, filePath: downloadPath };
    }
    catch (e) {
        throw e;
    }
};
