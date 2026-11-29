(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    try {
        // --- DYNAMIC FRAME DETECTION ---
        const dynamicIframe = page.locator('iframe').first();
        const iframeAttr = (await dynamicIframe.getAttribute('id')) || (await dynamicIframe.getAttribute('name')) || 'iframe';
        
        const topFrameSelector = iframeAttr.includes('=') ? iframeAttr : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;
        const topFrameLocator = page.frameLocator(topFrameSelector);
        
        const dynamicInnerFrame = topFrameLocator.locator('frame').last(); 
        const innerFrameAttr = (await dynamicInnerFrame.getAttribute('name')) || (await dynamicInnerFrame.getAttribute('id')) || 'frame';
        
        let rows = await page.frameLocator(topFrameSelector)
                             .frameLocator(`frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`)
                             .locator(xpathval).all(); 
        // -------------------------------

        let curIndex = 0;
        let negativeAmounts = [];
        let positiveAmounts = [];
        
        for(let row of rows){
            const rowCells = await row.locator('td').all();
            for(let cell of rowCells){
                curIndex++;
                const cellTxt = await cell.textContent();
                const cellTxtTrim = cellTxt.trim();
                
                if(curIndex == 3 && cellTxtTrim.match(/-\d+/)){
                    console.log("Negative Number: ", cellTxtTrim);
                    negativeAmounts.push(cellTxtTrim);
                        
                } else if(curIndex == 3 && cellTxtTrim.match(/\d+/)){
                    console.log("Positive Number: ", cellTxtTrim);
                    positiveAmounts.push(cellTxtTrim);
                }
            }
            curIndex = 0;
        }
        
        let negSum = 0;
        let psvSum = 0;
        
        for(let negAmt of negativeAmounts){
            negSum = negSum + parseFloat(negAmt.replace(/[,-]/g, ''));
        }
        
        for(let psvAmt of positiveAmounts){
            psvSum = psvSum + parseFloat(psvAmt.replace(/,/g, ''));
        }
        
        let netDifference = negSum - psvSum;
        let percentValue = netDifference * 0.05;
        
        console.log("Net Difference: ", netDifference);
        console.log("Percentage Value (5%): ", percentValue);
        
        // Bundle both values safely into a text string
        let finalData = JSON.stringify({
            "netDifference": netDifference,
            "percentValue": percentValue
        });
        
        global.retvalue = finalData;
        
        // Return the JSON string so your framework stores it in the datasheet
        return "Success." + finalData;

    } catch (err) {
        return "Failed : " + err.message;
    }

});


// (async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

//     try {
//         // --- DYNAMIC FRAME DETECTION ---
//         // 1. Locate the parent iframe dynamically and read its identifying attribute
//         const dynamicIframe = page.locator('iframe').first();
//         const iframeAttr = (await dynamicIframe.getAttribute('id')) || (await dynamicIframe.getAttribute('name')) || 'iframe';
        
//         // Construct a robust selector to build the top frame context
//         const topFrameSelector = iframeAttr.includes('=') ? iframeAttr : `iframe#${iframeAttr}, iframe[name="${iframeAttr}"]`;
//         const topFrameLocator = page.frameLocator(topFrameSelector);
        
//         // 2. Query inside the top frame to dynamically discover the inner frame element and its attribute
//         const dynamicInnerFrame = topFrameLocator.locator('frame').last(); 
//         const innerFrameAttr = (await dynamicInnerFrame.getAttribute('name')) || (await dynamicInnerFrame.getAttribute('id')) || 'frame';
        
//         // 3. Chain them cleanly together using the live values and pass your table xpath
//         let rows = await page.frameLocator(topFrameSelector)
//                              .frameLocator(`frame[name="${innerFrameAttr}"], frame#${innerFrameAttr}`)
//                              .locator(xpathval).all();  //table[@id="ctl00_col_dgBalBreakdown"]//tr
//         // -------------------------------

//         let curIndex = 0
//         let negativeAmounts = []
//         let positiveAmounts = []
        
//         for(let row of rows){
//             const rowCells = await row.locator('td').all()
//             for(let cell of rowCells){
//                 curIndex++
//                 const cellTxt = await cell.textContent()
//                 const cellTxtTrim = cellTxt.trim()
//                 if(curIndex == 3 && cellTxt.trim().match(/-\d+/)){
//                     console.log("Negative Number: ",cellTxtTrim)
//                     negativeAmounts.push(cellTxtTrim)
                        
//                 }else if(curIndex == 3 && cellTxt.trim().match(/\d+/)){
//                     console.log("Positive Number: ",cellTxtTrim)
//                     positiveAmounts.push(cellTxtTrim)
//                 }
//             }
//             curIndex = 0
//         }
        
//         let negSum = 0
//         let psvSum = 0
        
//         for(let negAmt of negativeAmounts){
//             negSum = negSum + parseFloat(negAmt.replace(/[,-]/g, ''))
//         }
        
//         for(let psvAmt of positiveAmounts){
//             psvSum = psvSum + parseFloat(psvAmt.replace(/,/g, ''))
//         }
        
//         let netDifference = negSum - psvSum
//         let percentValue = netDifference * 0.05
        
//         console.log("Net Difference: ", netDifference)
//         console.log("Percentage Value (5%): ", percentValue)
        
//         global.retvalue = {
//             sumValue: netDifference,
//             percentValue: percentValue
//         }
        
//         return `Success. Total Sum: ${netDifference}, Percent Value: ${percentValue}`;
//     } catch (err) {
//         return "Failed : " + err.message;
//     }

// });