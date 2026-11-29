(async function (page, reqElement, xpathval, testdata, timeoutsec, expect, fieldname, curScreenName) {
    try {
        
      /*  // Check if the checkbox element exists on the page
        const checkbox = await page.$(xpathval);
       // console.log("Checkbox element:", checkbox);
        // If checkbox element is not found, return failure
        if (!checkbox) {
            console.log("Checkbox element not found");
            return "Failure: Checkbox element not found";
        }*/
        
        // Check the current state of the checkbox
        const isChecked = await reqElement.isChecked();
        console.log("Checkbox state:", isChecked);
        // Log testdata value for debugging
        console.log("Testdata:", testdata);
        if(testdata=="check"){
            testdata = true
        }else{
            testdata = false
        }
        // Compare current state with test data
        if (isChecked === testdata) {
            console.log("Checkbox already matches the required state as per testdata. No action needed.");
            return "Success: Checkbox already matches the required state as per testdata. No action needed.";
        } else {
            // Perform action based on test data
            if (testdata === true || testdata === "true") {
                console.log("Checkbox not checked. Checking...");
                await page.waitForTimeout(500); // Add a delay of 1 second
                await reqElement.click();
                await page.waitForTimeout(500)
                return `Success. Checkbox was checked '${testdata}' in ${fieldname} field`;
            } else {
                console.log("Checkbox checked. Unchecking...");
                await reqElement.click();
                return `Success. Checkbox was Unchecked '${testdata}' in ${fieldname} field`;
            }
            return "Success: Checkbox state updated based on test data";
        }
    } catch (err) {
        console.log("Error:", err);
        return "Failure: " + err.message;
    }
});