/* ============================================================
 * GENERIC DOM FILL KEYWORD (label-driven)
 *
 * xpathval : XPath of ANY parent (fieldset / div / ul / li container)
 * testdata : Either
 *   - object  { "Manufacturer": "Diebold", "Model Number": "Opteva720", "003": "x" }
 *   - array   [ { "FIELD_NO": "001", "VALUE": "..." },
 *               { "LABEL": "Manufacturer", "VALUE": "Diebold" } ]
 *
 * Key rules:
 *   - Digits only ("1","001")   -> matches label starting with that number + "." / ")"
 *   - Text ("Manufacturer")     -> exact > starts-with > contains (case-insensitive)
 *   - "Name#2"                  -> 2nd match when the same label appears more than once
 *
 * Control support: text, textarea, select, checkbox, radio, igtxt date
 * Checkbox values: true/false/Y/N/yes/no/1/0/checked/unchecked/on/off
 * ============================================================ */
 
 
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  try {
    const timeout = Math.max(1000, Number(timeoutsec || 30) * 1000);

    if (!xpathval || !String(xpathval).trim()) {
      throw new Error("xpathval is required for the parent element");
    }

    // ---------- test data normalisation ----------
    let raw = typeof testdata === "string" ? JSON.parse(testdata) : testdata;
    if (raw && !Array.isArray(raw) && typeof raw === "object") {
      const keys = Object.keys(raw);
      if (keys.length === 1 && raw[keys[0]] && typeof raw[keys[0]] === "object") raw = raw[keys[0]];
    }

    function normalizeData(value) {
      if (Array.isArray(value)) {
        const result = [];
        value.forEach((row, i) => {
          if (!row || typeof row !== "object") throw new Error(`testdata[${i}] must be an object`);
          const key = row.FIELD_NO ?? row.fieldNo ?? row.field_no ?? row.LABEL ?? row.label ?? row.FIELD_NAME;
          if (key === undefined) throw new Error(`FIELD_NO / LABEL missing at testdata[${i}]`);
          result.push([String(key), row.VALUE ?? row.value]);
        });
        return result;
      }
      if (!value || typeof value !== "object") {
        throw new Error("testdata must be a JSON object or an array of FIELD_NO/LABEL + VALUE");
      }
      return Object.entries(value);
    }

    const entries = normalizeData(raw);

    // ---------- helpers ----------
    const clean = (s) =>
      String(s || "").replace(/\s+/g, " ").trim().toLowerCase().replace(/[:*\s]+$/, "");
    const stripNumber = (s) => s.replace(/^\d+\s*[.)\-:]\s*/, "");
    const leadingNumber = (s) => {
      const m = /^(\d+)\s*[.)]/.exec(s);
      return m ? Number(m[1]) : null;
    };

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
      throw new Error("Parent XPath was not found in the page or any frame");
    }

    // Read all row labels once, then match in JS (no XPath quoting issues)
    async function loadRows(parent) {
      const rowLoc = parent.locator("xpath=.//li[label]");
      const texts = await rowLoc.evaluateAll((els) =>
        els.map((li) => {
          const lb = li.querySelector(":scope > label") || li.querySelector("label");
          return (lb ? lb.textContent : "").replace(/\s+/g, " ").trim();
        })
      );
      return { rowLoc, texts };
    }

    function findRowIndex(texts, rawKey) {
      let key = String(rawKey).trim();
      let occurrence = 1;
      const m = /^(.*)#(\d+)$/.exec(key);
      if (m) { key = m[1].trim(); occurrence = Number(m[2]); }

      let matches = [];
      if (/^\d+$/.test(key)) {
        const n = Number(key);
        matches = texts.map((t, i) => (leadingNumber(t) === n ? i : -1)).filter((i) => i >= 0);
      } else {
        const k = clean(key);
        const tiers = [
          (t) => clean(t) === k || clean(stripNumber(t)) === k,
          (t) => clean(t).startsWith(k) || clean(stripNumber(t)).startsWith(k),
          (t) => clean(t).includes(k),
        ];
        for (const test of tiers) {
          matches = texts.map((t, i) => (test(t) ? i : -1)).filter((i) => i >= 0);
          if (matches.length) break;
        }
      }
      return matches[occurrence - 1] ?? -1;
    }

    const truthy = (v) => {
      if (typeof v === "boolean") return v;
      return ["true", "y", "yes", "1", "checked", "on"].includes(String(v).trim().toLowerCase());
    };

    async function fillRow(row, value) {
      // 1. Infragistics date/text editor
      const dateInput = row.locator("input[id^='igtxt'][editid]").first();
      if (await dateInput.count()) {
        await dateInput.waitFor({ state: "visible", timeout });
        await dateInput.scrollIntoViewIfNeeded();
        await dateInput.click();
        await dateInput.press("Control+A");
        if (typeof dateInput.pressSequentially === "function") {
          await dateInput.pressSequentially(String(value));
        } else {
          await dateInput.type(String(value));
        }
        await dateInput.press("Tab");
        return "date";
      }

      // 2. Dropdown
      const select = row.locator("select").first();
      if (await select.count()) {
        await select.waitFor({ state: "visible", timeout });
        await select.scrollIntoViewIfNeeded();
        const v = String(value);
        try {
          await select.selectOption({ label: v }, { timeout });
        } catch (_) {
          try {
            await select.selectOption({ value: v }, { timeout });
          } catch (_) {
            // last resort: case-insensitive / partial text match
            const opts = await select.locator("option").allTextContents();
            const idx = opts.findIndex((o) => clean(o) === clean(v)) >= 0
              ? opts.findIndex((o) => clean(o) === clean(v))
              : opts.findIndex((o) => clean(o).includes(clean(v)));
            if (idx < 0) throw new Error(`option '${v}' not found in dropdown`);
            await select.selectOption({ index: idx }, { timeout });
          }
        }
        return "select";
      }

      // 3. Checkbox / radio
      const check = row.locator("input[type='checkbox'], input[type='radio']").first();
      if (await check.count()) {
        await check.waitFor({ state: "visible", timeout });
        await check.scrollIntoViewIfNeeded();
        await check.setChecked(truthy(value), { timeout });
        return "check";
      }

      // 4. Textarea
      const area = row.locator("textarea").first();
      if (await area.count()) {
        await area.waitFor({ state: "visible", timeout });
        await area.scrollIntoViewIfNeeded();
        await area.fill(String(value));
        await area.press("Tab");
        return "text";
      }

      // 5. Plain text-like input
      const textInput = row
        .locator(
          "input:not([type='hidden']):not([type='checkbox']):not([type='radio'])" +
          ":not([type='button']):not([type='submit']):not([id^='igtxt'])"
        )
        .first();
      if (await textInput.count()) {
        await textInput.waitFor({ state: "visible", timeout });
        await textInput.scrollIntoViewIfNeeded();
        await textInput.fill(String(value));
        await textInput.press("Tab");
        return "text";
      }

      throw new Error("no supported input control found in row");
    }

    // ---------- main ----------
    const parent = await findParent();
    const { rowLoc, texts } = await loadRows(parent);
    if (!texts.length) throw new Error("No <li><label> rows found under the given parent");

    const counts = { text: 0, date: 0, select: 0, check: 0 };
    let filled = 0;
    let skipped = 0;
    const errors = [];

    for (const [key, value] of entries) {
      if (value === undefined || value === null || String(value).trim() === "") {
        skipped++;
        continue;
      }
      try {
        const idx = findRowIndex(texts, key);
        if (idx < 0) throw new Error("label not found under parent");
        const type = await fillRow(rowLoc.nth(idx), value);
        counts[type]++;
        filled++;
      } catch (e) {
        errors.push(`${key}: ${e.message}`);
      }
    }

    if (!filled && errors.length) throw new Error(errors.join(" | "));
    if (!filled) throw new Error("No non-empty values were supplied");

    const result =
      `filled=${filled}, text=${counts.text}, date=${counts.date}, select=${counts.select}, ` +
      `check=${counts.check}, skipped=${skipped}, failed=${errors.length}`;
    return errors.length
      ? `Failure : ${result} | Errors: ${errors.join(" | ")}`
      : `Success : ${result}`;
  } catch (err) {
    return "Failure : " + err.message;
  }
});