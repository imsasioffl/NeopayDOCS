(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    const normalize = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

    let expectedText = "";
    let actualText = "";

    try {
        expectedText = normalize(testdata);
        if (!expectedText) {
            throw new Error("Expected text is missing in testdata.");
        }

        let locator = reqElement;
        if (!locator) {
            const xpath = String(xpathval ?? "").trim();
            if (!xpath) {
                throw new Error("XPath is missing.");
            }
            locator = page.locator(xpath.startsWith("xpath=") ? xpath : `xpath=${xpath}`);
        }
        const element = locator.first();

        const timeoutMs = (Number(timeoutsec) || 30) * 1000;
        const deadline = Date.now() + timeoutMs;

        // Wait for the element to exist
        await element.waitFor({ state: "attached", timeout: timeoutMs });

        // Re-read the value until it matches or time runs out
        while (true) {
            const value = await element.evaluate(
                (el) => {
                    if (el instanceof HTMLSelectElement) {
                        return Array.from(el.selectedOptions, (o) => o.text).join(" ");
                    }
                    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
                        return el.value;
                    }
                    return el.innerText ?? el.textContent;
                },
                undefined,
                { timeout: Math.max(deadline - Date.now(), 1000) }
            );

            actualText = normalize(value);

            if (actualText.includes(expectedText)) {
                global.retvalue = true;
                return `Success. Actual: "${actualText}" contains Expected: "${expectedText}".`;
            }

            if (Date.now() >= deadline) break;
            await page.waitForTimeout(250);
        }

        global.retvalue = false;
        return `Failure. Expected text not found. Expected: "${expectedText}". Actual: "${actualText}".`;

    } catch (error) {
        global.retvalue = false;
        return `Failure. Unable to verify text: ${error.message || error}`;
    }
});

/*
testdata = UAE VISA DEBIT PURCHASE / Purchases

containstext||{{mdm value}}

global.retvalue = true / false
*/
