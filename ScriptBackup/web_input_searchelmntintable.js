(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {
        const expected = testdata.split("|");

        if (global.glFieldName == "tableElm_tb") {

            const ownerFrame = await reqElement.contentFrame();

            const ownerFrame = await reqElement.contentFrame()
            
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
            
            // 3. Chain them cleanly together using the live values and pass your table xpath
            let rows = await page.frameLocator(topFrameSelector)
                                 .frameLocator(`frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`)
                                 .locator(xpathval).all();

            let forward_btn =
                "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[1]";

            let backward_btn =
                "//*[@id='ctl00_col_TrxnGrid']/tbody/tr[12]/td/a[2]";

            // Target row/link
            let targetXpath = rows;

            // Safety limit
            const maxPages = 20;

            let targetFound = false;

            for (let pageNo = 1; pageNo <= maxPages; pageNo++) {

                console.log("Checking table page: " + pageNo);

                // Re-create locator because table DOM can be refreshed
                const target =
                    innerFrameLocator.locator(targetXpath);

                // Check target
                if (await target.count() > 0) {

                    console.log(
                        "Target found on page: " + pageNo
                    );

                    await target.first().click();

                    targetFound = true;

                    break;
                }

                // Last page / safety limit
                if (pageNo === maxPages) {

                    console.log(
                        "Maximum page limit reached: " + maxPages
                    );

                    break;
                }

                // Locate forward button from CURRENT table DOM
                const forwardButton =
                    innerFrameLocator.locator(forward_btn);

                // Check if Next button exists
                if (await forwardButton.count() === 0) {

                    console.log(
                        "Forward button not available on page: " + pageNo
                    );

                    break;
                }

                // Check disabled state
                const disabled =
                    await forwardButton.first().getAttribute("disabled");

                const className =
                    await forwardButton.first().getAttribute("class");

                if (
                    disabled !== null ||
                    (className &&
                     className.toLowerCase().includes("disabled"))
                ) {

                    console.log(
                        "Forward button is disabled on page: " + pageNo
                    );

                    break;
                }

                // Click Next
                await forwardButton.first().click();

                // Wait for table refresh
                await page.waitForTimeout(500);
            }

            if (!targetFound) {
                return "Failed : Target not found in available pages";
            }

            return "Success";

        } else {

        }

    } catch (err) {
        return "Failed : " + err.message;
    }

});