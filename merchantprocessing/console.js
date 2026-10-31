(async function () {
    const tableId = "transactionTable";
    const testdata = "purchase||cash||velocity";

    const values = testdata.split("||")
        .map(v => v.trim())
        .filter(Boolean);

    function findTable(doc, path = "Main Page") {
        const table = doc.getElementById(tableId);

        if (table) {
            return { table, path };
        }

        const frames = doc.querySelectorAll("iframe, frame");

        for (let i = 0; i < frames.length; i++) {
            try {
                const frameDoc = frames[i].contentDocument;

                if (!frameDoc) continue;

                const result = findTable(
                    frameDoc,
                    `${path} > Frame ${i}`
                );

                if (result) return result;

            } catch (e) {
                console.warn(`Cannot access frame ${i}: ${e.message}`);
            }
        }

        return null;
    }

    const result = findTable(document);

    if (!result) {
        console.error(`FAIL | Table not found: ${tableId}`);
        return false;
    }

    console.log(`Table Found In: ${result.path}`);

    const actualValues = Array.from(
        result.table.querySelectorAll("th, td")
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
