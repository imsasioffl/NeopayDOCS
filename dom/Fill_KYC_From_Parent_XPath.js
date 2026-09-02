/* ============================================================
 * MERCHANT KYC - DYNAMIC DOM FILL KEYWORD
 *
 * xpathval : XPath of the Merchant KYC fieldset/parent
 * testdata : Object keyed by label number, or an array containing
 *            { "FIELD_NO": "01", "VALUE": "..." }
 *
 * Example xpathval:
 * //*[@id='ctl00_col_MerAcct_extflds_extensionFieldPanel']//fieldset
 *   [legend/span[normalize-space()='Merchant KYC']]
 * ============================================================ */
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  try {
    const MAX_FIELD = 30;
    const WIDTH = 2;
    const timeout = Math.max(1000, Number(timeoutsec || 30) * 1000);

    if (!xpathval || !String(xpathval).trim()) {
      throw new Error("xpathval is required for the Merchant KYC parent");
    }

    let raw = typeof testdata === "string" ? JSON.parse(testdata) : testdata;
    if (raw && !Array.isArray(raw) && (raw.KYC || raw.kyc)) raw = raw.KYC || raw.kyc;

    function normalizeData(value) {
      if (Array.isArray(value)) {
        const result = {};
        for (let i = 0; i < value.length; i++) {
          const row = value[i];
          if (!row || typeof row !== "object") {
            throw new Error(`testdata[${i}] must be an object`);
          }
          const fieldNo = row.FIELD_NO ?? row.fieldNo ?? row.field_no;
          if (fieldNo === undefined) throw new Error(`FIELD_NO missing at testdata[${i}]`);
          result[String(fieldNo)] = row.VALUE ?? row.value;
        }
        return result;
      }
      if (!value || typeof value !== "object") {
        throw new Error("testdata must be a JSON object or FIELD_NO/VALUE array");
      }
      return value;
    }

    const data = normalizeData(raw);
    const parentSelector = String(xpathval).trim().startsWith("xpath=")
      ? String(xpathval).trim()
      : "xpath=" + String(xpathval).trim();

    async function findParent() {
      const scopes = [page];
      if (page && typeof page.frames === "function") scopes.push(...page.frames());
      for (const scope of scopes) {
        const parent = scope.locator(parentSelector).first();
        if (await parent.count()) {
          await parent.waitFor({ state: "attached", timeout });
          return parent;
        }
      }
      throw new Error("KYC parent XPath was not found in the page or any frame");
    }

    async function fillRow(parent, fieldNo, value) {
      const row = parent.locator(
        `xpath=.//li[label[starts-with(normalize-space(.), '${fieldNo}.')]]`
      ).first();
      if (!(await row.count())) throw new Error(`label ${fieldNo}. was not found under KYC parent`);

      const dateInput = row.locator("input[id^='igtxt'][editid]").first();
      if (await dateInput.count()) {
        await dateInput.waitFor({ state: "visible", timeout });
        await dateInput.scrollIntoViewIfNeeded();
        await dateInput.click();
        await dateInput.press("Control+A");
        await dateInput.type(String(value));
        await dateInput.press("Tab");
        return "date";
      }

      const textInput = row.locator("input[type='text']:not([id^='igtxt'])").first();
      if (await textInput.count()) {
        await textInput.waitFor({ state: "visible", timeout });
        await textInput.scrollIntoViewIfNeeded();
        await textInput.fill(String(value));
        await textInput.press("Tab");
        return "text";
      }

      throw new Error(`supported text/date control not found for KYC field ${fieldNo}`);
    }

    const parent = await findParent();
    let filled = 0;
    let skipped = 0;
    let textFields = 0;
    let dateFields = 0;
    const errors = [];

    for (const [suppliedNo, value] of Object.entries(data)) {
      const numericNo = Number(String(suppliedNo).trim());
      if (!Number.isInteger(numericNo) || numericNo < 1 || numericNo > MAX_FIELD) {
        errors.push(`${suppliedNo}: field number must be 01-30`);
        continue;
      }
      const fieldNo = String(numericNo).padStart(WIDTH, "0");
      if (value === undefined || value === null || String(value).trim() === "") {
        skipped++;
        continue;
      }
      try {
        const type = await fillRow(parent, fieldNo, value);
        type === "date" ? dateFields++ : textFields++;
        filled++;
      } catch (fieldError) {
        errors.push(`${fieldNo}: ${fieldError.message}`);
      }
    }

    if (!filled && errors.length) throw new Error(errors.join(" | "));
    if (!filled) throw new Error("No non-empty KYC values were supplied");

    const result = `KYC filled=${filled}, text=${textFields}, date=${dateFields}, skipped=${skipped}, failed=${errors.length}`;
    return errors.length
      ? `Failed : ${result} | Errors: ${errors.join(" | ")}`
      : `Passed : ${result}`;
  } catch (err) {
    return "Failed : " + err.message;
  }
});
