(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    global.retvalue = false;

    try {
        const timeout = Number(timeoutsec) > 0
            ? Number(timeoutsec) * 1000
            : 30000;

        if (!xpathval || typeof xpathval !== "string") {
            return "Failure : xpathval is required";
        }

        const element = page.locator(`xpath=${xpathval}`).first();

        // Check whether the element exists
        if (await element.count() === 0) {
            return "Failure : Element not found";
        }

        // Wait until the element becomes visible
        try {
            await element.waitFor({
                state: "visible",
                timeout: timeout
            });
        } catch (err) {
            return "Failure : Element is not visible";
        }

        // Check normal and attribute-based disabled states
        const isEnabled = await element.isEnabled().catch(() => false);

        const disabledAttribute = await element
            .getAttribute("disabled")
            .catch(() => null);

        const ariaDisabled = await element
            .getAttribute("aria-disabled")
            .catch(() => null);

        const className = await element
            .getAttribute("class")
            .catch(() => "");

        const isDisabled =
            !isEnabled ||
            disabledAttribute !== null ||
            String(ariaDisabled).toLowerCase() === "true" ||
            /\bdisabled\b/i.test(className || "");

        if (isDisabled) {
            global.retvalue = false;
            return "Success : Element is disabled. global.retvalue=false";
        }

        // Trial click checks whether Playwright considers it clickable
        await element.click({
            trial: true,
            timeout: timeout
        });

        // Perform the actual click
        await element.click({
            timeout: timeout
        });

        global.retvalue = true;

        return "Success : Element clicked successfully. global.retvalue=true";

    } catch (err) {
        global.retvalue = false;
        return "Failure : Unable to click the element. " + err.message;
    }

});
