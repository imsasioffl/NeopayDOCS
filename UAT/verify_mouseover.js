(async function () {
    try {
        const targetXPath = String(xpathval || "").trim();
        const expectedText = String(expectedval || "")
            .replace(/\s+/g, " ")
            .trim();

        if (!targetXPath) {
            throw new Error("Target XPath is required in xpathval.");
        }

        if (!expectedText) {
            throw new Error(
                "Expected tooltip text is required in expectedval."
            );
        }

        const target = page.locator(`xpath=${targetXPath}`).first();

        await target.waitFor({
            state: "visible",
            timeout: 15000
        });

        // Ensure a previous tooltip is not used
        await page.locator(".ui-tooltip:visible").waitFor({
            state: "hidden",
            timeout: 2000
        }).catch(() => {});

        await target.hover();

        const tooltip = page.locator(
            ".ui-tooltip:visible .ui-tooltip-content"
        ).last();

        await tooltip.waitFor({
            state: "visible",
            timeout: 10000
        });

        const actualText = (
            await tooltip.textContent()
        ).replace(/\s+/g, " ").trim();

        const isMatched = actualText === expectedText;

        Global.retvalue = isMatched;

        if (!isMatched) {
            return `Failure. Tooltip mismatch. Expected: "${expectedText}". Actual: "${actualText}".`;
        }

        return `Success. Tooltip text matched: "${actualText}".`;

    } catch (error) {
        Global.retvalue = false;

        return `Failure. Unable to verify tooltip text: ${
            error.message || error
        }`;
    }
})();


/*

xpathval    = //span[@id='ctl00_mainContent_txtLedgerType']
expectedval = UAE VISA DEBIT PURCHASE / Purchases

Global.retvalue = true

*/
