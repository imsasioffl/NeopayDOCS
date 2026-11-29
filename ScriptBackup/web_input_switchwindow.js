(async function (driver, reqElement, xpathval, testdata, timeoutSec, fieldtype) {
    try {
        const context = driver.context();
        const allPages = context.pages();

        // Log an id (index-based, since Playwright doesn't expose a stable public id)
        // plus title/url for every open window - useful for debugging multi-window runs.
        for (let i = 0; i < allPages.length; i++) {
            const page = allPages[i];
            const title = await page.title().catch(() => "(title unavailable)");
            console.log(`Window[${i}] - Title: "${title}" - URL: ${page.url()}`);
        }

        if (allPages.length <= 1) {
            return "Failure --- Only one window is open. Nothing to close.";
        }

        // The page this keyword is running against IS the currently focused window.
        const focusedPage = driver;
        const focusedIndex = allPages.indexOf(focusedPage);
        console.log(`Closing focused window (index ${focusedIndex}).`);

        await focusedPage.close();

        // Re-enumerate remaining windows after the close.
        const remainingPages = context.pages();

        if (remainingPages.length === 0) {
            return "Failure --- Focused window closed but no windows remain.";
        }

        // Move focus to the most recently opened of the remaining windows.
        const nextPage = remainingPages[remainingPages.length - 1];
        await nextPage.waitForLoadState("domcontentloaded").catch(() => {});
        await nextPage.bringToFront();

        return `Success --- Closed focused window. Focus moved to remaining window (${remainingPages.length} window(s) left).`;
    } catch (err) {
        return "Failure --- " + err.message;
    }
});