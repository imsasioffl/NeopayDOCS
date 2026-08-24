Please complete the Playwright asynchronous JavaScript snippet below. 

Inside the `if(global.glFieldName == "TableVerify_td")` block, replace the placeholder comment `// code goes here` with a robust `while` or `for` loop that handles pagination for a table inside nested frames.

Here are the specific requirements:
1. **Target Identification:** The goal is to find and click a specific link (e.g., matching the row criteria: `//tr[td[text()='0.15'] and td[text()='General'] and td[text()='0220  Cr']]//a[text()='View']` as currently written, or generalizable).
2. **Pagination Logic:** 
   - Check if the target element exists on the current page.
   - If it is found, click it (or perform the required action) and break the loop.
   - If it is not found, click the forward pagination button (`let forward_btn = "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[1]";`) to go to the next page.
   - Include a safety check or max-page limit to prevent infinite loops (e.g., max 10 or 20 pages).
   - Use the already established frame locators (`topFrameSelector` and `innerFrameAttr`) to maintain context across page turns.
3. **Context Maintenance:** Ensure the frame chain is correctly re-evaluated or queried on each iteration if the DOM refreshes.

Here is the code snippet to complete:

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
            
            // TODO: Add pagination loop here using topFrameSelector, innerFrameAttr, and forward_btn
            
        }else{
            
        }

    } catch (err) {
        return "Failed : " + err.message;
    }

});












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
