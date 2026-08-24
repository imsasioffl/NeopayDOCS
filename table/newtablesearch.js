(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

try {
    const expected = testdata.split("|");

    if(global.glFieldName == "TableVerify_td"){
        const ownerFrame = await reqElement.contentFrame()
        
        // --- DYNAMIC FRAME DETECTION ---
        const dynamicIframe = page.locator('iframe').first();
        const iframeAttr = (await dynamicIframe.getAttribute('id')) || (await dynamicIframe.getAttribute('name')) || 'iframe';
        
        const topFrameSelector = iframeAttr.includes('=') ? iframeAttr : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;
        const topFrameLocator = page.frameLocator(topFrameSelector);
        
        const dynamicInnerFrame = topFrameLocator.locator('frame').last(); 
        const innerFrameAttr = (await dynamicInnerFrame.getAttribute('name')) || (await dynamicInnerFrame.getAttribute('id')) || 'frame';
        
        let forward_btn = "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[1]";
        let backward_btn = "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[2]";
        
        // --- PAGINATION LOOP ---
        const innerFrameLocator = topFrameLocator.frameLocator(
            innerFrameAttr.includes('=') ? innerFrameAttr : `frame#${innerFrameAttr}, frame[name="${innerFrameAttr}"]`
        );

        let maxPages = 20;
        let currentPage = 0;
        let found = false;

        while (currentPage < maxPages) {
            currentPage++;

            // Target element locator based on the provided criteria or fallback to xpathval
            const targetLocator = innerFrameLocator.locator(xpathval);

            // Check if the target element exists and is visible on the current page
            if (await targetLocator.isVisible().catch(() => false)) {
                await targetLocator.click();
                found = true;
                break;
            }

            // Check if the forward pagination button exists and is clickable
            const nextBtnLocator = innerFrameLocator.locator(forward_btn);
            if (await nextBtnLocator.isVisible().catch(() => false)) {
                // Optional: check if the button is disabled or we've reached the last page
                const isDisabled = await nextBtnLocator.evaluate(el => el.classList.contains('disabled') || el.getAttribute('disabled') !== null).catch(() => false);
                if (isDisabled) break;

                await nextBtnLocator.click();
                // Wait for a short duration or network idle for the table to refresh
                await page.waitForTimeout(1000);
            } else {
                // No forward button available, exit loop
                break;
            }
        }

        if (!found) {
            throw new Error(`Target element could not be found within ${maxPages} pages.`);
        }
        
    }else{
        
    }

} catch (err) {
    return "Failed : " + err.message;
}

});
