(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {

    // Default result
    global.retvalue = false;

    try {
        // TerrA already finds the element and provides it as reqElement
        if (!reqElement) {
            global.retvalue = false;
            return global.retvalue;
        }

        const isVisible = await reqElement
            .isVisible()
            .catch(() => false);

        const isEnabled = await reqElement
            .isEnabled()
            .catch(() => false);

        global.retvalue = Boolean(isVisible && isEnabled);

        // Returns true when enabled and visible; otherwise false
        return global.retvalue;

    } catch (err) {
        global.retvalue = false;
        return global.retvalue;
    }

});
