(async function(page, reqElement, xpathval, testdata, timeoutsec, expect) {
    try {
        let template = String(xpathval || "").trim().replace(/^xpath=/i, "");
        const rawValue = String(testdata).trim();
        const timeout = (Number(timeoutsec) || 15) * 1000;
        const edgeWait = 4000; // wait before deciding "no more pages"
        const maxPages = 30;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        if (!rawValue) return "Failure : testdata is empty";
        if (rawValue.includes('"')) return "Failure : testdata must not contain double quotes";

        // ---------- Mode detection by TABLE ID in the xpath ----------
        // id contains AcquirerTransactions or MerchantAdjustments -> batch mode (xpath = table only, tail added here)
        // id contains ctl00_col_TrxnGrid   -> amount mode (full xpath from the sheet)
        // empty xpath                      -> batch mode on gvAcquirerTransactions (old behaviour)
        // anything else                    -> custom mode (xpath used as is, with paging)
        let mode, label;
        if (!template || /AcquirerTransactions|MerchantAdjustments/i.test(template)) {
            mode = "batch";
            label = "Batch No.";
        } else if (/ctl00_col_TrxnGrid/i.test(template)) {
            mode = "amount";
            label = "Amount";
        } else {
            mode = "custom";
            label = "Element";
        }

        if (mode === "batch") {
            if (!template) template = '//table[@id="gvAcquirerTransactions"]';
            // keep only the leading //table[...] and add the tail for that grid
            const tbl = template.match(/^\(?(\/\/table\[[^\]]*\])/);
            if (!tbl) return "Failure : batch xpath must be //table[@id=\"gvAcquirerTransactions\"] or //table[@id=\"gvMerchantAdjustments\"] , got: " + template;

            // Column holding the batch value differs per grid; the link to click is always td[1]
            //   gvAcquirerTransactions : td[2] = Batch No.
            //   gvMerchantAdjustments  : td[3] = Batch Name
            const isAdj = /MerchantAdjustments/i.test(tbl[1]);
            const valueCol = isAdj ? 3 : 2;
            if (isAdj) label = "Batch Name";

            template = tbl[1] + '//tr[td[' + valueCol + '][normalize-space(.)="testdata"]]/td[1]//a[1]';
        }

        // ---------- Build the final xpath ----------
        let finalXpath;
        if (mode === "batch") {
            finalXpath = template.replace(/testdata/g, () => rawValue); // exact value only
        } else if (mode === "amount") {
            // as typed + grid format (1,234.50); placeholder is optional
            const candidates = [rawValue];
            const n = Number(rawValue.replace(/,/g, ""));
            if (!isNaN(n)) {
                candidates.push(n.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                }));
            }
            const uniq = [...new Set(candidates)];
            finalXpath = /testdata/.test(template) ?
                uniq.map((c) => template.replace(/\{testdata\}|testdata/g, () => c)).join(" | ") :
                template; // full xpath already contains the value
        } else {
            finalXpath = template;
        }

        // Grid xpath = the leading //table[...] part
        const m = template.match(/^\(?(\/\/table\[[^\]]*\])/);
        if (!m) return "Failure : xpath must start with //table[...] , got: " + template;
        const gridSel = "xpath=" + m[1];
        const targetSel = "xpath=" + finalXpath;

        // ---------- Frame detector ----------
        let frame = null;
        const t0 = Date.now();
        while (!frame && Date.now() - t0 < timeout) {
            for (const f of page.frames()) {
                try {
                    if ((await f.locator(gridSel).count()) > 0) {
                        frame = f;
                        break;
                    }
                } catch (e) {
                    /* detached or navigating */ }
            }
            if (!frame) await sleep(500);
        }
        if (!frame) return "Failure : Table not found in any frame for " + m[1];

        const grid = frame.locator(gridSel).first();
        const pagerLinks = grid.locator("xpath=./tbody/tr[contains(@class,'grid-pager')]//a");
        const nextLink = pagerLinks.filter({
            hasText: /^\s*>\s*$/
        });
        const prevLink = pagerLinks.filter({
            hasText: /^\s*<\s*$/
        });

        await grid.waitFor({
            state: "visible",
            timeout
        });

        const readSig = async () => {
            try {
                return await grid.evaluate(
                    (t) => [...t.querySelectorAll(":scope > tbody > tr")]
                    .filter((tr) => !/grid-pager/.test(tr.className))
                    .map((tr) => tr.innerText).join("|"),
                    undefined, {
                        timeout: 3000
                    }
                );
            } catch (e) {
                return "";
            }
        };

        const pageTo = async (link) => {
            const before = await readSig();
            await link.first().click({
                timeout
            });
            const start = Date.now();
            while (Date.now() - start < edgeWait) {
                await sleep(300);
                const now = await readSig();
                if (now && now !== before) return true;
            }
            return false;
        };

        // 1) Rewind to page 1
        for (let i = 0; i < maxPages && (await prevLink.count()) > 0; i++) {
            if (!(await pageTo(prevLink))) break;
        }

        // 2) Scan forward
        const visited = new Set();
        for (let p = 1; p <= maxPages; p++) {
            const sig = await readSig();
            if (!sig) {
                await sleep(500);
                p--;
                continue;
            }
            if (visited.has(sig)) break;
            visited.add(sig);

            const hits = frame.locator(targetSel);
            if ((await hits.count()) > 0) {
                await hits.first().click({
                    timeout
                });
                return "Success : " + label + " " + rawValue + " clicked on page " + p + " [" + mode + " mode]";
            }

            if ((await nextLink.count()) === 0) break;
            if (!(await pageTo(nextLink))) break;
        }

        return "Failure : " + label + " " + rawValue + " not found [" + mode + " mode] for xpath " + finalXpath;
    } catch (err) {
        return "Failure : " + err.message;
    }
});