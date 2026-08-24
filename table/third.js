(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {
        const expected = testdata.split("|");

        if (global.glFieldName == "TableVerify_td") {

            const ownerFrame = await reqElement.contentFrame();

            // --- DYNAMIC FRAME DETECTION ---
            const dynamicIframe = page.locator('iframe').first();

            const iframeAttr =
                (await dynamicIframe.getAttribute('id')) ||
                (await dynamicIframe.getAttribute('name')) ||
                'iframe';

            const topFrameSelector = iframeAttr.includes('=')
                ? iframeAttr
                : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;

            const topFrameLocator = page.frameLocator(topFrameSelector);

            const dynamicInnerFrame = topFrameLocator.locator('frame').last();

            const innerFrameAttr =
                (await dynamicInnerFrame.getAttribute('name')) ||
                (await dynamicInnerFrame.getAttribute('id')) ||
                'frame';

            let forward_btn =
                "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[1]";

            let backward_btn =
                "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[2]";

            // Target element
            const targetXpath =
                "//tr[td[text()='0.15'] and td[text()='General'] and td[text()='0220  Cr']]//a[text()='View']";

            // Maximum number of pages to search
            const maxPages = 20;

            let targetFound = false;

            for (let pageNo = 1; pageNo <= maxPages; pageNo++) {

                console.log(`Checking table page: ${pageNo}`);

                /*
                 * Re-create the frame locator on every iteration.
                 * This is important because clicking pagination can refresh
                 * the frame/table DOM.
                 */
                const currentTopFrame =
                    page.frameLocator(topFrameSelector);

                const currentInnerFrame =
                    currentTopFrame.frameLocator(
                        `frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`
                    );

                // Check whether target exists on current page
                const target = currentInnerFrame.locator(targetXpath);

                const targetCount = await target.count();

                if (targetCount > 0) {

                    console.log(
                        `Target found on page ${pageNo}`
                    );

                    // Click the target
                    await target.first().click();

                    targetFound = true;

                    break;
                }

                // Target not found and maximum page reached
                if (pageNo === maxPages) {
                    console.log(
                        `Target not found after ${maxPages} pages`
                    );
                    break;
                }

                /*
                 * Target not found.
                 * Try to find and click the forward pagination button.
                 */
                const forwardButton =
                    currentInnerFrame.locator(forward_btn);

                const forwardCount =
                    await forwardButton.count();

                if (forwardCount === 0) {

                    console.log(
                        `Forward pagination button not found on page ${pageNo}`
                    );

                    break;
                }

                /*
                 * Check whether the button is actually usable.
                 * This prevents clicking a disabled "Next" button.
                 */
                const isDisabled =
                    await forwardButton.first().getAttribute("disabled");

                const className =
                    await forwardButton.first().getAttribute("class");

                if (
                    isDisabled !== null ||
                    (className && className.toLowerCase().includes("disabled"))
                ) {

                    console.log(
                        `Forward pagination is disabled on page ${pageNo}`
                    );

                    break;
                }

                // Move to next page
                await forwardButton.first().click();

                /*
                 * Wait for the table/frame to refresh.
                 * Adjust this if your application has a specific loading
                 * indicator that can be waited on instead.
                 */
                await page.waitForTimeout(500);
            }

            if (!targetFound) {
                return "Failed : Target element not found in available pages";
            }

            return "Success";

        } else {

        }

    } catch (err) {
        return "Failed : " + err.message;
    }

});
