(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    try {
        const timeoutMs = (timeoutsec || 10) * 1000;
        const maxPages = (testdata && testdata.maxPages) || 20;
        const nextButtonXpath = testdata && testdata.nextButtonXpath; // optional override from data sheet
        const waitAfterClick = (testdata && testdata.waitAfterClickMs) || 1000;

        // Generic, dynamic fallback patterns for a "Next" control — nothing screen-specific hardcoded.
        const autoNextCandidates = [
            "//tr[contains(@class,'grid-pager')]//a[contains(@href,'Page$Next')]",
            "//tr[contains(@class,'grid-pager')]//a[normalize-space(text())='>']",
            "//a[contains(@href,\"__doPostBack\") and contains(@href,'Page$Next')]",
            "//a[normalize-space(text())='Next' or normalize-space(text())='>']",
            "//button[normalize-space(text())='Next' or @aria-label='Next']"
        ];

        let pagesTraversed = 0;

        while (pagesTraversed <= maxPages) {
            // 1. Check if the target element is present/visible on the current page
            const target = page.locator(`xpath=${xpathval}`);
            const found = await target
                .first()
                .waitFor({ state: 'visible', timeout: timeoutMs })
                .then(() => true)
                .catch(() => false);

            if (found) {
                console.log(`[${reqElement}] Target element found after traversing ${pagesTraversed} page(s).`);
                return { status: 'PASS', reqElement, pagesTraversed, message: 'Element found' };
            }

            // 2. Not found — resolve a "Next" control to move to the following page
            let nextLocator = null;

            if (nextButtonXpath) {
                const loc = page.locator(`xpath=${nextButtonXpath}`);
                if (await loc.count() > 0) nextLocator = loc.first();
            }

            if (!nextLocator) {
                for (const candidate of autoNextCandidates) {
                    const loc = page.locator(`xpath=${candidate}`);
                    if (await loc.count() > 0) {
                        nextLocator = loc.first();
                        break;
                    }
                }
            }

            // 3. No pagination control at all → nowhere left to search
            if (!nextLocator) {
                console.log(`[${reqElement}] Element not found and no pagination/navigation control detected.`);
                return {
                    status: 'FAIL',
                    reqElement,
                    pagesTraversed,
                    message: 'Element not found and no Next control available'
                };
            }

            const isVisible = await nextLocator.isVisible().catch(() => false);
            const isEnabled = await nextLocator.isEnabled().catch(() => false);

            // 4. Next control exists but is hidden/disabled → last page reached
            if (!isVisible || !isEnabled) {
                console.log(`[${reqElement}] Reached last page (${pagesTraversed} traversed). Element not found.`);
                return {
                    status: 'FAIL',
                    reqElement,
                    pagesTraversed,
                    message: 'Element not found after reaching last page'
                };
            }

            // 5. Click Next and wait for the grid to reload (ASP.NET postback / async re-render)
            await nextLocator.click();
            await page.waitForLoadState('networkidle').catch(() => {});
            await page.waitForTimeout(waitAfterClick);

            pagesTraversed++;
        }

        // 6. Safety cap hit without finding the element
        console.log(`[${reqElement}] Max page limit (${maxPages}) reached without finding element.`);
        return {
            status: 'FAIL',
            reqElement,
            pagesTraversed,
            message: `Element not found within ${maxPages} pages (max limit reached)`
        };

    } catch (e) {
        console.log(`[${reqElement}] Exception in verifyElementWithPagination: ${e.message}`);
        return { status: 'ERROR', reqElement, message: e.message };
    }
});