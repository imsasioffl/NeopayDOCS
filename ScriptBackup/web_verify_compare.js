(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        const normalize = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

        const raw = String(testdata ?? "");
        const sepIndex = raw.indexOf("::");

        if (sepIndex === -1) {
            throw new Error('testdata must be in the format "actual :: expected".');
        }

        // Split on the first "::" only, so the expected text may contain ":" or "/"
        const actualText = normalize(raw.substring(0, sepIndex));
        const expectedText = normalize(raw.substring(sepIndex + 2));

        if (!actualText) {
            throw new Error("Actual value is missing before '::' in testdata.");
        }
        if (!expectedText) {
            throw new Error("Expected value is missing after '::' in testdata.");
        }

        const isMatched = actualText === expectedText;

        global.retvalue = isMatched;

        if (!isMatched) {
            return `Failure. Failed to verify match. Expected: "${expectedText}". Actual: "${actualText}".`;
        }

        return `Success. Verified with Expected: "${expectedText}" and Actual: "${actualText}".`;

    } catch (error) {
        global.retvalue = false;

        return `Failure. Unable to verify values: ${error.message || error}`;
    }
});

/*

testdata = UAE VISA DEBIT PURCHASE / Purchases :: UAE VISA DEBIT PURCHASE / Purchases


compare||{{mdm value}}::{{mdm value}}


global.retvalue = true

*/
