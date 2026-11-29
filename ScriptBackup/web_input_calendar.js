(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    console.log("--------inside select date from calendar....... testdata: ", testdata);

    try {
        // Validate testdata format (DD/MM/YYYY)
        const datePattern = /^\d{2}\/\d{2}\/\d{4}$/;
        if (!datePattern.test(testdata)) {
            throw new Error("Invalid date format. Please provide date in DD/MM/YYYY format.");
        }

        await reqElement.click();

        // Split testdata into day, month, and year
        let [day, month, year] = testdata.split("/");

        // Remove leading zero from the day if present
        if (day.startsWith("0")) {
            day = day.slice(1);
        }

        // Wait for the year dropdown and select the desired year
        const yearDropdownXpath = "//select[@aria-label='Select year']";
        const yearDropdown = await page.waitForSelector(yearDropdownXpath, { timeout: 30000 });
        if (!yearDropdown) throw new Error("Year dropdown not found.");
        console.log(`Selecting year: ${year}`);
        await yearDropdown.selectOption({ value: year });

        await global.pagenew.waitForTimeout(200);

        // Wait for the month dropdown, click to open, then select the desired month
        const monthDropdownXpath = "//select[@title='Select month']";
        const monthDropdown = await page.waitForSelector(monthDropdownXpath, { timeout: 30000 });
        if (!monthDropdown) throw new Error("Month dropdown not found.");
        
        // Ensure the dropdown is open and ready to interact with
        await monthDropdown.click(); // Click to open the dropdown
        console.log(`Selecting month: ${month}`);

        // Select the month using its numeric value
        await monthDropdown.selectOption({ value: String(parseInt(month)) });  // Convert month to integer (1-12)

        await global.pagenew.waitForTimeout(200);
        
        // Wait for the day and click the correct date
        const dayXpath = `//div[contains(@class, 'btn-light') and text()='${day}']`;
        const dayElement = await page.waitForSelector(dayXpath, { timeout: 30000 });
        if (!dayElement) throw new Error(`Day ${day} not found in the calendar.`);
        console.log(`Clicking on day: ${day}`);
        await dayElement.click();

        console.log(`Success: Successfully selected date ${testdata}.`);
        return `Success: Successfully selected date ${testdata}.`;
    } catch (err) {
        console.error("Failure --- ", err.message);
        return `Failure +++++ Unable to select date '${testdata}'. Error: ${err.message}`;
    }
});
