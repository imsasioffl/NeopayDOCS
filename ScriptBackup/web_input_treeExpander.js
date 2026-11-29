(async function (page, reqElement, xpathval, timeoutsec, expect) {
  try {
    // Guard against a zero/negative/garbage timeoutsec being handed down
    // (e.g. framework already spent most of the step budget locating reqElement)
    const safeTimeoutSec = (typeof timeoutsec === "number" && timeoutsec > 0) ? timeoutsec : 5;
    const timeoutMs = safeTimeoutSec * 1000;
    const startTime = Date.now();

    let totalClicked = 0;
    let pass = 0;
    const maxPasses = 10;

    const frame = page
      .frameLocator("#applicationFrame")
      .frameLocator(`//frame[@name="CardLeftPage"]`);

    let clickedThisPass;
    let nodeEntries = new Set()
    
    do {
      const elms = await frame.locator(xpathval).all();
      console.log(`Pass ${pass + 1}: found ${elms.length} candidate nodes`);

      clickedThisPass = 0;

      for (const elm of elms) {
        try {
          if (await elm.isVisible() && !nodeEntries.has(elm)) {
            await elm.click();
            let nodeE = nodeEntries.add(await elm.locator(`/parent::*/parent::div//span[@igtxt="1"]`).textContent())
            console.log("Node Entry", nodeE);
            totalClicked++;
            clickedThisPass++;
            await page.waitForTimeout(160);
          }
        } catch (e) {
          continue; // stale element from tree re-render, skip
        }
        console.log("node entried final: ",nodeEntries);
      }
    

      pass++;

      if (Date.now() - startTime > timeoutMs) {
        console.log("Timeout reached, stopping expansion.");
        break;
      }
    } while (clickedThisPass > 0 && pass < maxPasses);

    console.log(`Success. Total tree items clicked: ${totalClicked}`);
    return `Success. Total nodes expanded: ${totalClicked}`;
  } catch (err) {
    console.error("Failure expanding framework tree context:", err);
    return "Failure. " + err.message;
  }
});