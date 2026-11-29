(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    
     let elementFoundFlag = { isFound: false };
try{
    
    if(xpathval.includes("select")){

       try{
         
        // Wait for the dropdown element to be visible and clickable
        
        var reqElement = await findElementInFrame(page.mainFrame(),xpathval, false, 2000);
        
        await reqElement.waitForElementState('visible');
        await reqElement.click();
        
        // Wait for a short moment to see if the spinner or background filter appears
        await page.waitForTimeout(1000);
        
        const MAX_RETRIES = 20; // Maximum number of retries
        const RETRY_INTERVAL = 500; // Time in milliseconds between retries
        
        await reqElement.evaluate(async (element) => {
            return new Promise((resolve, reject) => {
                let attempts = 0;
                
                const checkOptions = () => {
                    const options = element.querySelectorAll('option');
                    if (options.length > 0) {
                        resolve();
                    } else if (attempts < MAX_RETRIES) {
                        attempts++;
                        setTimeout(checkOptions, RETRY_INTERVAL);
                    } else {
                        reject(new Error('Timeout waiting for options to be available'));
                    }
                };
                
                checkOptions();
            });
        });
        
        // Verify that the options are present in the dropdown
        const options = await reqElement.evaluate((element) => {
            return Array.from(element.querySelectorAll('option')).map(option => option.value);
        });
        
        console.log("options: " , options)
        
        if (options.length === 0) {
            console.log("No options available in the dropdown")
            throw new Error('No options available in the dropdown');
        }
        
        // Select the option from the dropdown
        await reqElement.selectOption(testdata);
        
        
        await page.waitForTimeout(1000);
        
    
        
        const succmsg = `Success. Successfully selected value -- ${testdata} -- from dropdown`;
        return succmsg;


       }catch(err){
             console.log('inside catch.Error: ', err)
             
     
                        console.log("Failure --- ", err)
                        var errmsg = "Failure. Failed to select value from dropdown. Error: " + err
                        return errmsg;
                  
            }
            
    }else{
        
     
        try {
            
            await reqElement.click();
               await page.waitForTimeout(1000)
           // await page.waitForSelector("//span/input[@type='checkbox']", { state: 'visible', timeout: timeoutsec })
           
        
               const checkboxSelector = `//span/label[text()='${testdata}']/preceding-sibling::input[@type='checkbox']`;
                const checkboxLocator =  await findElementInFrame(page.mainFrame(),checkboxSelector, false, 2000);
                                      
            
                await checkboxLocator.click();
                console.log(`Successfully selected the checkbox for the option: ${testdata}`);
                var succmsg = `Success. Successfully selected the checkbox for the option: ${testdata}`
                return succmsg;
          
        } catch (err) {
            console.log("Failure --- ", err);
            var errmsg = `Failure. Failed to select the checkbox for the option: ${testdata} - Error is - ` + err;
            return errmsg;
        }


        
        
        
    }
    
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

    /**
     * Searches for an element within a frame and its nested child frames.
     * @param {Frame} frame - The frame to search in.
     * @param {string} selector - The selector to search for.
     * @param {Object} elementFoundFlag - Flag indicating whether the element is already found.
     * @param {number} [timeout=20000] - The maximum time to search for the element.
     * @returns {Promise<ElementHandle | null>} - Resolves with the found element or null.
     */
    async function findElementInFrame(frame, selector, elementFoundFlag, timeout = 5000) {
        const startTime = Date.now();

        try {
            // Search for the element in the main frame
            const element = await frame.waitForSelector(selector, { state: 'attached', timeout });

            if (element) {
                console.log("Element found in main frame.");
                return element;
            }

        } catch (error) {
            console.error(`Error finding element in main frame: ${error.message}`);
            // Continue to search in child frames if an error occurs
        }

        // If not found, search recursively in child frames (including nested frames)
        return await searchInChildFrames(frame, selector, startTime, timeoutsec);
    }

    /**
     * Recursively searches for an element within a frame's nested child frames.
     * @param {Frame} frame - The frame to search in.
     * @param {string} selector - The selector to search for.
     * @param {number} startTime - The start time of the search.
     * @param {number} timeout - The maximum time to search for the element.
     * @returns {Promise<ElementHandle | null>} - Resolves with the found element or null.
     */
    async function searchInChildFrames(frame, selector, startTime, timeout) {
        const childFrames = frame.childFrames();
        const searchPromises = childFrames.map(async (childFrame) => {
            try {
                // Search for the element in the child frame
                const element = await childFrame.waitForSelector(selector, { state: 'attached', timeout });

                if (element) {
                    console.log("Element found in child frame.");
                    return element;
                }

                // Recursively search in nested child frames
                return await searchInChildFrames(childFrame, selector, startTime, timeout);
            } catch (error) {
                console.error(`Error finding element in child frame: ${error.message}`);
                return null;
            }
        });

        // Wait for any of the searches to find the element
        const results = await Promise.all(searchPromises);
        return results.find(result => result !== null) || null;
    }

}catch(err){
    console.log("Failure --- ", err)
    var errmsg = "Failure. Failed to select value from dropdown. Error: " + err
     return errmsg;
}


});

