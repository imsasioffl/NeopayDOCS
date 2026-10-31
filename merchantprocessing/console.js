(async function () {
    const tableId = "transactionTable";
    const testdata = "purchase||cash||velocity";

    const table = document.getElementById(tableId);

    if (!table) {
        console.error(`FAIL | Table not found: ${tableId}`);
        return false;
    }

    const values = testdata.split("||")
        .map(v => v.trim())
        .filter(Boolean);

    const actualValues = Array.from(
        table.querySelectorAll("th, td")
    ).map(cell =>
        cell.innerText.replace(/\s+/g, " ").trim().toLowerCase()
    );

    const results = values.map(value => {
        const found = actualValues.some(actual =>
            actual.includes(value.toLowerCase())
        );

        return {
            Value: value,
            Status: found ? "PASS" : "FAIL",
            Result: found ? "Found" : "Not Found"
        };
    });

    console.table(results);

    const allPassed = results.every(r => r.Status === "PASS");

    console.log(`Overall Result: ${allPassed ? "PASS" : "FAIL"}`);

    return allPassed;
})();
