(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        const targetXPath = String(xpathval || "").trim();

        if (!targetXPath) {
            throw new Error("Target XPath is required in xpathval.");
        }

        // --- DYNAMIC FRAME DETECTION ---
        const dynamicIframe = page.locator('iframe').first();
        const iframeAttr = (await dynamicIframe.getAttribute('id')) || (await dynamicIframe.getAttribute('name')) || 'iframe';

        const topFrameSelector = iframeAttr.includes('=') ? iframeAttr : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;
        const topFrameLocator = page.frameLocator(topFrameSelector);

        const dynamicInnerFrame = topFrameLocator.locator('frame').last();
        const innerFrameAttr = (await dynamicInnerFrame.getAttribute('name')) || (await dynamicInnerFrame.getAttribute('id')) || 'frame';

        const frameContext = page
            .frameLocator(topFrameSelector)
            .frameLocator(`frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`);
        // -------------------------------

        const target = frameContext.locator(`xpath=${targetXPath}`).first();

        await target.waitFor({
            state: "visible",
            timeout: 15000
        });

        // Remove any old tooltip before hovering
        await frameContext.locator(".ui-tooltip:visible").waitFor({
            state: "hidden",
            timeout: 2000
        }).catch(() => {});

        await target.hover();

        const tooltip = frameContext.locator(
            ".ui-tooltip:visible .ui-tooltip-content"
        ).last();

        // --- CHECK IF TOOLTIP IS PRESENT ---
        const tooltipPresent = await tooltip
            .waitFor({ state: "visible", timeout: 5000 })
            .then(() => true)
            .catch(() => false);

        let resultText = "";
        let source = "";

        if (tooltipPresent) {
            // Tooltip exists -> retrieve tooltip text
            resultText = ((await tooltip.textContent()) || "").replace(/\s+/g, " ").trim();
            source = "tooltip";
        }

        if (!resultText) {
            // Tooltip not present (or empty) -> retrieve visible text of the element in focus
            resultText = ((await target.innerText()) || "").replace(/\s+/g, " ").trim();
            source = "element";
        }

        if (!resultText) {
            // Last fallback -> visible text of the main tag
            const mainTag = frameContext.locator("main").first();
            if (await mainTag.count() > 0 && await mainTag.isVisible()) {
                resultText = ((await mainTag.innerText()) || "").replace(/\s+/g, " ").trim();
                source = "main";
            }
        }

        if (!resultText) {
            throw new Error("No tooltip and no visible text found.");
        }

        global.retvalue = resultText;

        return `Success. Text retrieved from ${source}: ${resultText}`;

    } catch (error) {
        global.retvalue = "";

        return `Failure. Unable to retrieve text: ${
            error.message || error
        }`;
    }
});