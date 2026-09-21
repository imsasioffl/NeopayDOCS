(async function () {
    try {
        const targetXPath = String(xpathval || "").trim();

        if (!targetXPath) {
            throw new Error("Target XPath is required in xpathval.");
        }

        const target = page.locator(`xpath=${targetXPath}`).first();

        await target.waitFor({
            state: "visible",
            timeout: 15000
        });

        // Remove any old tooltip before hovering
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

        const tooltipText = (
            await tooltip.textContent()
        ).replace(/\s+/g, " ").trim();

        if (!tooltipText) {
            throw new Error("Tooltip appeared, but its text is empty.");
        }

        Global.retvalue = tooltipText;

        return `Success. Tooltip text retrieved: ${tooltipText}`;

    } catch (error) {
        Global.retvalue = "";

        return `Failure. Unable to retrieve tooltip text: ${
            error.message || error
        }`;
    }
})();


/*

xpathval = //span[@id='ctl00_mainContent_txtLedgerType']

Global.retvalue = UAE VISA DEBIT PURCHASE / Purchases

*/
