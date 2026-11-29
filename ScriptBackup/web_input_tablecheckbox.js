(async function (page, reqElement, xpathval, testdata, timeoutsec) {
        const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

    let textMatched = false;

    try {
       const testDataArray = testdata.split("||").map(item => item.trim());
        const columnName = testDataArray.pop(); // Remove and store the column name

        // Find the row that contains the column names (header row)
        const headerRowXpath = `${xpathval}//thead/tr | ${xpathval}//tbody/tr[1]`;  // Try both header row and first body row
        const headerRowHandle = await reqElement.evaluateHandle((element, xpath) => {
            const xpathResult = document.evaluate(xpath, element, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
            return xpathResult.singleNodeValue;
        }, headerRowXpath);

        if (!headerRowHandle) {
            throw new Error(`Header row not found in the table.`);
        }

        // Get the text content of the header row cells, including nested elements like <span>
        const columnNames = await headerRowHandle.evaluate((row) => {
            return Array.from(row.querySelectorAll('th')).map(cell => cell.textContent.trim());
        });

        console.log("Column Names: ", columnNames);

        // Find the index of the specified column name
        const columnIndex = columnNames.findIndex(col => col.includes(columnName));
        if (columnIndex === -1) {
            throw new Error(`Column "${columnName}" not found in the header row.`);
        }

        console.log(`Column "${columnName}" found at index: ${columnIndex}`);

        // Now search for the data row that matches the remaining test data
        const dataRowsXpath = `${xpathval}//tbody/tr`;
        const dataRowsHandle = await reqElement.evaluateHandle((element) => {
            // Get all rows from the located element
            //return Array.from(element.querySelectorAll('tr')).map(row => row.innerText.trim());
            
             const tbody = element.querySelector('tbody');
            
            // If tbody exists, get all tr elements within it
            if (tbody) {
                return Array.from(tbody.querySelectorAll('tr')).map(row => row.innerText.trim());
            }
            
            // If tbody does not exist, return an empty array
            return [];
        });
        
        
        /*await reqElement.evaluateHandle((element, xpath) => {
            const rows = Array.from(document.evaluate(xpath, element, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null));
            return rows;
        }, dataRowsXpath);*/



            //const rows = 
    
        const dataRows = await dataRowsHandle.jsonValue();

        let matchedRowIndex = -1;

        // Iterate through each data row to find the matching row
        for (const [index, rowText] of dataRows.entries()) {
            console.log("Row Text: ", rowText);
            if (testDataArray.every(data => rowText.includes(data))) {
                matchedRowIndex = index;
                break;
            }
        }

        if (matchedRowIndex === -1) {
            throw new Error(`No row matching the data: ${testDataArray.join(', ')}.`);
        }

        console.log(`Matching row found at index: ${matchedRowIndex}`);

        // Locate the checkbox in the matching row and specified column
        const checkboxXpath = `${dataRowsXpath}[${matchedRowIndex + 1}]/td[${columnIndex + 1}]//input[@type='checkbox']`;
        const checkboxHandle = await reqElement.evaluateHandle((element, xpath) => {
            const xpathResult = document.evaluate(xpath, element, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
            return xpathResult.singleNodeValue;
        }, checkboxXpath);

        if (!checkboxHandle) {
            throw new Error(`Checkbox not found in the specified column "${columnName}" and matching row.`);
        }

        // Scroll to the checkbox
        await checkboxHandle.evaluate(el => el.scrollIntoView());
        
        await checkboxHandle.click()

        const sucmsg = `Successfully found the row containing all texts - [ ${testdata} ] - and clicked the checkbox.`;
        return sucmsg;
      

    } catch (err) {
        console.log("Failure --- ", err);
        const errmsg = `Failed to identify row from table based on - [ ${testdata} ] - Error is - ${err}`;
        return errmsg;
    }
});


