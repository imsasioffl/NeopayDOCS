(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        console.log("inside try ...");
        const locator = reqElement || page.locator(xpathval);
        console.log("verified locator ...");

        // Check if the element has the 'disabled' attribute natively.
        const isDisabled = await locator.isDisabled();
        
        console.log(`Element disabled status: ${isDisabled}`);

        // Force a mouse hover/highlight action
        await locator.hover({ force: true }).catch(() => console.log("Hover skipped"));

        if (typeof msg !== 'undefined') {
            console.log("nova msg ");
        }

        // Assign the string directly instead of a boolean
        if (isDisabled) {
            global.retvalue = "disabled";
            return "Success: Element is disabled.";
        } else {
            global.retvalue = "enabled";
            return "Success: Element is enabled.";
        }

    } catch (err) {
        console.log("inside catch ...");
        
        // Assign error string instead of boolean false
        global.retvalue = "error";
        return `Failure: ${err.message}`;
    }
});