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
