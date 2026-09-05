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

        if (await element.count() === 0) {
            global.retvalue = false;
            return "Success : Element not found. global.retvalue=false";
        }

        /*
         * Trial mode checks whether the element is:
         * - visible
         * - enabled
         * - stable
         * - not blocked
         * - able to receive pointer events
         *
         * It does NOT click the element.
         */
        await element.click({
            trial: true,
            timeout: timeout
        });

        global.retvalue = true;
        return "Success : Element is clickable. global.retvalue=true";

    } catch (err) {
        global.retvalue = false;
        return "Success : Element is not clickable. global.retvalue=false";
    }

});
