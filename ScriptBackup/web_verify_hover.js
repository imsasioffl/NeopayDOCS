(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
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

        // --- DYNAMIC FRAME DETECTION ---
        // 1. Locate the parent iframe dynamically and read its identifying attribute
        const dynamicIframe = page.locator('iframe').first();
        const iframeAttr = (await dynamicIframe.getAttribute('id')) || (await dynamicIframe.getAttribute('name')) || 'iframe';

        // Construct a robust selector to build the top frame context
        const topFrameSelector = iframeAttr.includes('=') ? iframeAttr : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;
        const topFrameLocator = page.frameLocator(topFrameSelector);

        // 2. Query inside the top frame to dynamically discover the inner frame element and its attribute
        const dynamicInnerFrame = topFrameLocator.locator('frame').last();
        const innerFrameAttr = (await dynamicInnerFrame.getAttribute('name')) || (await dynamicInnerFrame.getAttribute('id')) || 'frame';

        // 3. Chain them cleanly together using the live values to build the frame context
        const frameContext = page
            .frameLocator(topFrameSelector)
            .frameLocator(`frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`);
        // -------------------------------

        const target = frameContext.locator(`xpath=${targetXPath}`).first();

        await target.waitFor({
            state: "visible",
            timeout: 15000
        });

        // Ensure a previous tooltip is not used
        await frameContext.locator(".ui-tooltip:visible").waitFor({
            state: "hidden",
            timeout: 2000
        }).catch(() => {});

        await target.hover();

        const tooltip = frameContext.locator(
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

        global.retvalue = isMatched;

        if (!isMatched) {
            return `Failure. Failed to verify match. Expected: "${expectedText}". Actual: "${actualText}".`;
        }

        return `Success. Element verified with Expected: "${expectedText}" and Actual: "${actualText}".`;

    } catch (error) {
        global.retvalue = false;

        return `Failure. Unable to verify tooltip text: ${
            error.message || error
        }`;
    }
});

/*

xpathval    = //span[@id='ctl00_mainContent_txtLedgerType']
expectedval = UAE VISA DEBIT PURCHASE / Purchases

global.retvalue = true

*/