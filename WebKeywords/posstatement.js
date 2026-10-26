(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  /**
   * KEYWORD: verifyprimetxnagainstfile  (standalone, Terra-Agent signature)
   * Verifies the open PRIME "Transaction Details" screen against the enrich/settlement file(s).
   * FILE_PATH can be ONE file or a FOLDER: every file is scanned for the MID, and the keyword reports
   * which file the transaction belongs to and compares all mapped fields in that file.
   *
   * testdata is JSON (an object works too; lenient with KEY=value, single quotes, missing commas):
   *   { "FILE_PATH": ".\\\\PJRreports\\\\", "MID": "001000352656" }
   *   FILE_PATH   required, a file or a folder
   *   MID         optional, default = Merchant ID shown on the PRIME screen
   *   FILE_EXT    optional, "csv,txt,dat"       RECURSIVE  optional, true/false (default false)
   *   SECTIONS    optional, "Amounts and Currencies|Dates"
   *   FAIL_ON_MISMATCH optional (default true)  EXPECT_STATUS optional: PASS | FAIL | TXN_NOT_FOUND | AMBIGUOUS
   *   MAPPING_PATH     optional JSON override of the embedded CFG
   * xpathval   optional root of the details area (usually blank)
   * timeoutsec seconds to wait for the PRIME fields (default 30)
   * expect     Playwright's expect (ignored)
   */
  try {
    const fs = require('fs');

  /* ===================== CONFIG (edit here: PRIME field -> file column) ===================== */
  const CFG = {
    "fileFormat": {
      "recordTypes": {
        "header": "HD",
        "columns": "DH",
        "detail": "DT",
        "trailer": "TR"
      },
      "trailer": {
        "countIndex": 5,
        "sums": [
          {
            "index": 6,
            "column": "AMOUNT"
          },
          {
            "index": 7,
            "column": "STTL AMNT"
          }
        ]
      }
    },
    "search": {
      "midPrimeId": "txtMerID",
      "midFileColumn": "MERCH ID",
      "extensions": ["csv", "txt", "dat"]
    },
    "frameDetect": {
      "anchorSelector": "fieldset span.field-text",
      "preferSelector": "span[id$=\"txtTrxnAmt\"]"
    },
    "headerFields": [
      {
        "id": "hdr:MerchantAccountNumber",
        "label": "Merchant Account Number",
        "regex": "Merchant Account Number\\s*[:#]?\\s*(\\d+)"
      },
      {
        "id": "hdr:MerchantId",
        "label": "Merchant ID (header)",
        "regex": "Merchant ID\\s*[:#]?\\s*(\\d+)"
      }
    ],
    "rules": [
      {
        "name": "Merchant ID",
        "prime": "txtMerID",
        "file": "MERCH ID",
        "type": "text",
        "stripZeros": false,
        "key": true
      },
      {
        "name": "Account Number",
        "prime": "hdr:MerchantAccountNumber",
        "file": "ACCOUNT ID",
        "type": "text",
        "key": true
      },
      {
        "name": "Transaction Date",
        "prime": "txtTrxnDate",
        "file": "TRANX DATE",
        "type": "date",
        "primeFmt": "DD/MM/YYYY",
        "fileFmt": "MM/DD/YYYY",
        "key": true
      },
      {
        "name": "Transaction Amount",
        "prime": "txtTrxnAmt",
        "file": "SRC AMOUNT",
        "type": "amount",
        "fileCcy": "SRC CRNCY",
        "sign": {
          "from": "txtFinancialEffect",
          "map": {
            "Debit": -1,
            "Credit": 1
          }
        },
        "key": true
      },
      {
        "name": "Billing Amount",
        "prime": "txtBillAmt",
        "file": "AMOUNT",
        "type": "amount",
        "fileCcy": "CRNCY",
        "sign": {
          "from": "txtFinancialEffect",
          "map": {
            "Debit": -1,
            "Credit": 1
          }
        }
      },
      {
        "name": "Net Amount To Pay",
        "prime": "txtTrxnPayAmt",
        "file": "STTL AMNT",
        "type": "amount"
      },
      {
        "name": "Commission",
        "prime": "txtTrxnComm",
        "file": "COMM AMNT",
        "type": "amount",
        "abs": true
      },
      {
        "name": "VAT Amount",
        "prime": "txtVATAmount",
        "file": "VAT AMT",
        "type": "amount",
        "abs": true
      },
      {
        "name": "Transaction Time",
        "prime": "txtTime",
        "file": "TIME",
        "type": "time"
      },
      {
        "name": "Card Number",
        "prime": "txtCardNumber",
        "file": "CARD",
        "type": "card"
      },
      {
        "name": "Auth ID",
        "prime": "txtCardAuthID",
        "file": "AUTH CD",
        "type": "text"
      },
      {
        "name": "ARN",
        "prime": "txtMerArn",
        "file": "ARN",
        "type": "text"
      },
      {
        "name": "Ret Ref Number",
        "prime": "txtMerRefNum",
        "file": "REFERENCE NUM",
        "type": "text"
      },
      {
        "name": "Interchange Region",
        "prime": "txtInterchangeRegion",
        "file": "REGION",
        "type": "text"
      },
      {
        "name": "Terminal ID (TID)",
        "prime": "txtPosID",
        "file": null,
        "type": "text",
        "note": "This file layout has no TID column. Put the column name in 'file' when your layout has one."
      },
      {
        "name": "Original Message Type",
        "prime": "txtOriginalMsgType",
        "file": "TRAN TYPE",
        "type": "text",
        "enabled": false,
        "valueMap": {},
        "note": "Fill valueMap (e.g. PRIME value -> accepted file values) and set enabled=true once the DBADJ/PRCH/RFND mapping is confirmed."
      }
    ]
  };

  /* =========================================================================
   * 1. PRIME scraper. Pure DOM function, runs inside page.evaluate().
   *    Walks every <fieldset> (one per section card), reads each <li> label + value.
   *    Uses the full 'title' attribute when the UI truncates text ("Manual Acquirer Adju...").
   * ========================================================================= */
  function extractPrimeFields(arg) {
    const root = (arg.root && arg.root.charAt(0) === '/'
      ? document.evaluate(arg.root, document, null, 9, null).singleNodeValue
      : document.querySelector(arg.root || 'body')) || document.body;
    const clean = s => (s || '').replace(/\s+/g, ' ').trim();
    const out = [];
    root.querySelectorAll('fieldset').forEach(fs => {
      const legend = fs.querySelector(':scope > legend');
      const section = legend ? clean(legend.textContent) : '';
      if (arg.sections && arg.sections.length && !arg.sections.includes(section)) return;
      fs.querySelectorAll(':scope > ul > li').forEach(li => {
        const lab = li.querySelector('label');
        const val = li.querySelector('span.field-text');
        if (!lab || !val) return;
        const empty = val.classList.contains('empty');
        out.push({
          id: (val.id || '').replace(/^ctl00_mainContent_(ctlInstalment_)?/, ''),
          section,
          label: clean(lab.textContent),
          value: empty ? null : clean(val.getAttribute('title') || val.textContent)
        });
      });
    });
    // Page header values (Merchant Account Number, Merchant ID ...) live outside the fieldsets
    const body = clean(document.body.innerText || document.body.textContent);
    (arg.headerFields || []).forEach(h => {
      const m = body.match(new RegExp(h.regex));
      out.push({ id: h.id, section: 'Header', label: h.label, value: m ? m[1] : null });
    });
    return out;
  }

  /* =========================================================================
   * 2. File parser (HD / DH / DT / TR layout)
   * ========================================================================= */
  function splitCsv(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === ',' && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }
  // trims padding and the leading apostrophe Excel-safe exports put on long numbers
  const cleanCell = s => String(s == null ? '' : s).trim().replace(/^'/, '').trim();

  function parseFile(filePath, fmt) {
    const t = fmt.recordTypes;
    const lines = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    let columns = null, header = null, trailer = null; const rows = [];
    for (const line of lines) {
      const f = splitCsv(line).map(cleanCell);
      if (f[0] === t.header) header = f;
      else if (f[0] === t.columns) columns = f;
      else if (f[0] === t.trailer) trailer = f;
      else if (f[0] === t.detail) {
        if (!columns) throw new Error('Detail record found before column-header record');
        const r = {};
        columns.forEach((c, i) => { if (i > 0) r[c] = f[i] === undefined ? '' : f[i]; });
        rows.push(r);
      }
    }
    return { header, columns: columns ? columns.slice(1) : [], rows, trailer };
  }

  function validateTrailer(parsed, fmt) {
    const tr = fmt.trailer, p = parsed.trailer, checks = [];
    if (!tr || !p) return checks;
    checks.push({ check: 'Record count', expected: parseInt(p[tr.countIndex], 10), actual: parsed.rows.length,
                  ok: parseInt(p[tr.countIndex], 10) === parsed.rows.length });
    (tr.sums || []).forEach(s => {
      const act = parsed.rows.reduce((a, r) => a + (parseAmount(r[s.column]) || { num: 0 }).num, 0);
      const exp = parseFloat(p[s.index]);
      checks.push({ check: 'Sum ' + s.column, expected: exp, actual: +act.toFixed(2), ok: Math.abs(exp - act) < 0.005 });
    });
    return checks;
  }

  /* =========================================================================
   * 3. Normalisers + comparators
   * ========================================================================= */
  function parseAmount(s) {
    if (s == null || s === '') return null;
    const str = String(s).replace(/,/g, '');
    const m = str.match(/-?\d+(\.\d+)?/);
    if (!m) return null;
    return { num: parseFloat(m[0]), ccy: (str.match(/[A-Z]{3}/) || [])[0] || null };
  }
  function parseDate(s, fmt) {
    if (!s) return null;
    const toks = fmt.match(/YYYY|MM|DD/g);
    const re = new RegExp(fmt.replace('YYYY', '(\\d{4})').replace('MM', '(\\d{2})').replace('DD', '(\\d{2})'));
    const m = String(s).match(re);
    if (!m) return null;
    const o = {}; toks.forEach((t, i) => { o[t] = m[i + 1]; });
    if (+o.MM < 1 || +o.MM > 12 || +o.DD < 1 || +o.DD > 31) return null; // impossible date: wrong format for this value
    return `${o.YYYY}-${o.MM}-${o.DD}`;
  }
  const hhmm = s => String(s || '').replace(/\D/g, '').slice(0, 4).padStart(4, '0');
  function cardEq(a, b) {
    const n = s => String(s).replace(/[^0-9*Xx]/g, '').toUpperCase().replace(/X/g, '*');
    const x = n(a), y = n(b);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== '*' && y[i] !== '*' && x[i] !== y[i]) return false;
    return true;
  }

  function compareValues(rule, pRaw, fRaw, ctx) {
    const eq = (ok, expected, actual, note = '') => ({ ok, expected, actual, note });
    switch (rule.type) {
      case 'amount': {
        const p = parseAmount(pRaw), f = parseAmount(fRaw);
        if (!p || !f) return eq(false, pRaw, fRaw, 'unparsable amount');
        let exp = p.num;
        if (rule.sign) {
          const s = rule.sign.map[ctx.get(rule.sign.from)];
          if (s === undefined) return eq(false, pRaw, fRaw, `no sign mapping for '${ctx.get(rule.sign.from)}'`);
          exp = Math.abs(p.num) * s;
        }
        let ok, act = f.num;
        if (rule.abs) { exp = Math.abs(exp); act = Math.abs(act); }
        ok = Math.abs(exp - act) < 0.005;
        let note = '';
        if (ok && rule.fileCcy && p.ccy) {
          const fc = ctx.row[rule.fileCcy];
          if (fc && fc !== p.ccy) { ok = false; note = `currency ${p.ccy} vs ${fc}`; }
        }
        return eq(ok, exp, act, note);
      }
      case 'date': {
        const p = parseDate(pRaw, rule.primeFmt), f = parseDate(fRaw, rule.fileFmt);
        return eq(!!p && p === f, p, f, !p || !f ? 'unparsable date' : '');
      }
      case 'time': { const p = hhmm(pRaw), f = hhmm(fRaw); return eq(p === f, p, f); }
      case 'card': return eq(cardEq(pRaw, fRaw), pRaw, fRaw);
      default: { // text
        const norm = s => {
          let v = String(s).trim();
          if (rule.stripZeros) v = v.replace(/^0+/, '');
          return rule.caseSensitive ? v : v.toUpperCase();
        };
        const accepted = rule.valueMap && rule.valueMap[pRaw] ? rule.valueMap[pRaw] : [pRaw];
        const ok = accepted.some(a => norm(a) === norm(fRaw));
        return eq(ok, accepted.join('|'), fRaw);
      }
    }
  }

  /* =========================================================================
   * 4. Verification engine (pure, testable without a browser)
   * ========================================================================= */
  function verify(primeFields, parsed, rules) {
    const byId = {}, byLabel = {};
    primeFields.forEach(f => { byId[f.id] = f; byLabel[(f.section + '::' + f.label).toLowerCase()] = f; });
    const getField = sel => byId[sel] || byLabel[String(sel).toLowerCase()];
    const getVal = sel => { const f = getField(sel); return f ? f.value : null; };
    const active = rules.filter(r => r.enabled !== false);
    const inFile = r => r.file && parsed.columns.includes(r.file);

    // ---- locate the file row using the key rules ----
    const keyRules = active.filter(r => r.key && inFile(r) && getVal(r.prime) != null);
    const mk = (r, row) => compareValues(r, getVal(r.prime), row[r.file], { row, get: getVal });
    const candidates = parsed.rows.filter(row => keyRules.every(r => mk(r, row).ok));

    if (!candidates.length) {
      return {
        status: 'TXN_NOT_FOUND', rows: [], matchedRow: null,
        diagnostics: keyRules.map(r => ({
          key: r.name, primeValue: getVal(r.prime),
          fileRowsMatchingThisKeyAlone: parsed.rows.filter(row => mk(r, row).ok).length, of: parsed.rows.length,
          ignoringSign: r.type === 'amount' ? parsed.rows.filter(row => compareValues(Object.assign({}, r, { abs: true }), getVal(r.prime), row[r.file], { row, get: getVal }).ok).length : null
        })),
        fileKeys: parsed.rows.slice(0, 15).map((row, i) => `row ${i + 1}: ` + keyRules.map(r => `${r.file}=${row[r.file]}`).join(', '))
      };
    }

    // ---- compare every rule against each candidate; best score wins ----
    const evalRow = row => active.map(r => {
      const p = getVal(r.prime);
      if (!getField(r.prime)) return { name: r.name, prime: null, file: null, result: 'MISMATCH', note: 'field not found on PRIME screen (check id / section::label in mapping)' };
      if (!inFile(r)) return { name: r.name, prime: p, file: null, result: 'NOT_IN_FILE', note: r.note || '' };
      const fv = row[r.file];
      if (p == null && (fv === '' || fv == null)) return { name: r.name, prime: null, file: '', result: 'MATCH', note: 'both empty' };
      if (p == null)  return { name: r.name, prime: null, file: fv, result: 'MISMATCH', note: 'PRIME empty, file has value' };
      if (fv === '' || fv == null) return { name: r.name, prime: p, file: '', result: 'MISMATCH', note: 'file empty, PRIME has value' };
      const c = compareValues(r, p, fv, { row, get: getVal });
      return { name: r.name, prime: p, file: fv, expected: c.expected, actual: c.actual, result: c.ok ? 'MATCH' : 'MISMATCH', note: c.note };
    });
    const scored = candidates.map(row => { const rs = evalRow(row); return { row, rs, score: rs.filter(x => x.result === 'MATCH').length }; })
                             .sort((a, b) => b.score - a.score);
    const best = scored[0];
    const ambiguous = scored.length > 1 && scored[1].score === best.score;
    const bad = best.rs.some(x => x.result === 'MISMATCH');
    return { status: bad ? 'FAIL' : ambiguous ? 'AMBIGUOUS' : 'PASS', rows: best.rs, matchedRow: best.row, candidateCount: scored.length };
  }

    /* ===================== KEYWORD BODY ===================== */
    const path = require('path');
    let P = testdata;
    if (typeof P === 'string') {
      const t = P.trim();
      let done = false;
      // 1) strict JSON; 2) JSON repair (KEY=value, single quotes, missing commas); 3) tolerant KEY=VALUE / KEY:VALUE lines
      const repair = x => x
        .replace(/'([^'\n]*)'/g, '"$1"')
        .replace(/("[^"\n]*")\s*=\s*/g, '$1:')
        .replace(/("(?:[^"\\]|\\.)*"|\d|true|false|null)[ \t]*\r?\n\s*"/g, '$1,\n"');
      for (const cand of [t, repair(t)]) {
        try { const o = JSON.parse(cand); if (o && typeof o === 'object') { P = o; done = true; break; } } catch (e) { /* try next */ }
      }
      if (!done) {
        P = {};
        t.replace(/^\{/, '').replace(/\}$/, '')
          .split(/\r?\n|;|,(?=\s*['"]?[A-Za-z_]\w*['"]?\s*[=:])/)
          .forEach(item => {
            const m = item.match(/^\s*['"]?([A-Za-z_]\w*)['"]?\s*[=:]\s*([\s\S]*)$/);
            if (!m) return;
            P[m[1]] = m[2].trim().replace(/,$/, '').trim().replace(/^(['"`])([\s\S]*)\1$/, '$2');
          });
      }
    }
    P = P || {};
    const pick = k => { const key = Object.keys(P).find(x => x.toLowerCase() === k.toLowerCase()); return key ? P[key] : undefined; };
    if (!pick('FILE_PATH')) throw new Error('testdata FILE_PATH is required (a file or a folder)');

    let cfg = CFG;
    if (pick('MAPPING_PATH')) cfg = JSON.parse(fs.readFileSync(pick('MAPPING_PATH'), 'utf8'));
    const tmo = (parseFloat(timeoutsec) > 0 ? parseFloat(timeoutsec) : 30) * 1000;

    /* ---- frame / tab detector: find where the Transaction Details fields really live ---- */
    const fd = cfg.frameDetect || {};
    const anchor = fd.anchorSelector || 'fieldset span.field-text';
    const prefer = fd.preferSelector || null;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('frame evaluate timeout')), ms))]);
    const allFrames = () => {
      const out = [];
      let pages = [page];
      try { if (page.context && page.context().pages) pages = page.context().pages(); } catch (e) {}
      pages.forEach((pg, pi) => { try { pg.frames().forEach(fr => out.push({ fr, pi })); } catch (e) {} });
      if (!out.length) { try { page.frames().forEach(fr => out.push({ fr, pi: 0 })); } catch (e) {} }
      return out;
    };
    const probe = async () => {
      let best = null;
      for (const c of allFrames()) {
        try {
          const n = await withTimeout(c.fr.evaluate(x => ({ n: document.querySelectorAll(x.a).length, p: x.p ? document.querySelectorAll(x.p).length : 0 }), { a: anchor, p: prefer }), 3000);
          const score = n.n + (n.p ? 100000 : 0);
          if (n.n > 0 && (!best || score > best.score)) best = { fr: c.fr, pi: c.pi, score, count: n.n };
        } catch (e) { /* detached, loading or inaccessible frame: skip */ }
      }
      return best;
    };
    const frameLabel = c => { let u = '', nm = ''; try { u = c.fr.url(); } catch (e) {} try { nm = c.fr.name(); } catch (e) {} return `tab ${c.pi + 1} / frame '${nm || 'main'}' ${u}`; };
    let target = null; const t0 = Date.now();
    while (Date.now() - t0 < tmo) { target = await probe(); if (target) break; await sleep(500); }
    if (!target) throw new Error(`PRIME Transaction Details fields not found in any frame or tab within ${tmo / 1000}s. Scanned: ` + allFrames().map(frameLabel).join(' | '));
    const frameInfo = `Frame used: ${frameLabel(target)} (${target.count} fields)`;

    const fields = await target.fr.evaluate(extractPrimeFields, {
      root: xpathval || pick('ROOT_SELECTOR') || 'body',
      sections: pick('SECTIONS') ? String(pick('SECTIONS')).split('|').map(s => s.trim()) : null,
      headerFields: cfg.headerFields
    });
    // header values (account number, MID) often sit in the parent frame, outside the details iframe
    if (fields.some(f => f.section === 'Header' && f.value == null)) {
      for (const c of allFrames()) {
        if (c.fr === target.fr) continue;
        try {
          const hf = await withTimeout(c.fr.evaluate(extractPrimeFields, { root: 'body', sections: ['__none__'], headerFields: cfg.headerFields }), 3000);
          hf.forEach(h => { const f = fields.find(x => x.id === h.id); if (f && f.value == null && h.value != null) f.value = h.value; });
        } catch (e) { /* skip */ }
      }
    }

    /* ---- resolve the file(s) to search ---- */
    const srch = cfg.search || {};
    const normPath = p => p.replace(/[\\/]+/g, path.sep);
    const target0 = path.resolve(normPath(String(pick('FILE_PATH')).trim()));
    if (!fs.existsSync(target0)) throw new Error('FILE_PATH not found: ' + target0);
    const exts = String(pick('FILE_EXT') || (srch.extensions || ['csv', 'txt', 'dat']).join(',')).toLowerCase().split(',').map(x => x.trim().replace(/^\./, '')).filter(Boolean);
    const recursive = String(pick('RECURSIVE') || 'false').toLowerCase() === 'true';
    const listFiles = (dir, depth) => {
      let out = [];
      fs.readdirSync(dir, { withFileTypes: true }).forEach(d => {
        const full = path.join(dir, d.name);
        if (d.isDirectory()) { if (recursive && depth < 5) out = out.concat(listFiles(full, depth + 1)); }
        else if (!exts.length || exts.includes(path.extname(d.name).replace('.', '').toLowerCase())) out.push(full);
      });
      return out;
    };
    let files = fs.statSync(target0).isDirectory() ? listFiles(target0, 0) : [target0];
    files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs); // newest first
    if (!files.length) throw new Error(`No ${exts.join('/')} files found in ${target0}`);

    /* ---- MID: from testdata, else from the PRIME screen ---- */
    const primeMid = ((fields.find(f => f.id === srch.midPrimeId) || {}).value) || '';
    const mid = String(pick('MID') || primeMid).trim().replace(/^(['"`])([\s\S]*)\1$/, '$2');
    if (!mid) throw new Error('No MID: pass MID in testdata or open a screen that shows Merchant ID');
    const strip0 = v => String(v || '').trim().replace(/^0+/, '');
    const midWarn = (pick('MID') && primeMid && strip0(mid) !== strip0(primeMid)) ? `WARNING: testdata MID ${mid} differs from the MID on the PRIME screen ${primeMid}` : '';

    /* ---- scan every file, evaluate those that contain the MID ---- */
    const evals = [], skipped = []; let noMid = 0;
    for (const fp of files) {
      const base = path.basename(fp);
      let raw;
      try { raw = fs.readFileSync(fp, 'utf8'); } catch (e) { skipped.push(`${base}: unreadable (${e.message})`); continue; }
      if (!raw.includes(strip0(mid))) { noMid++; continue; }
      let parsed;
      try { parsed = parseFile(fp, cfg.fileFormat); } catch (e) { skipped.push(`${base}: ${e.message}`); continue; }
      if (!parsed.columns.length) { skipped.push(`${base}: no column header record (not this file layout)`); continue; }
      const midRows = parsed.rows.filter(r => strip0(r[srch.midFileColumn]) === strip0(mid)).length;
      if (!midRows) { noMid++; continue; }
      evals.push({ fp, base, parsed, midRows, trailerChecks: validateTrailer(parsed, cfg.fileFormat), result: verify(fields, parsed, cfg.rules) });
    }
    const mism = e => e.result.rows.filter(r => r.result === 'MISMATCH').length;
    const located = evals.filter(e => e.result.status !== 'TXN_NOT_FOUND').sort((a, b) => mism(a) - mism(b));
    const chosen = evals.find(e => e.result.status === 'PASS') || located[0] || null;
    const status = chosen ? chosen.result.status : 'TXN_NOT_FOUND';

    const want = String((typeof expect === 'string' && expect.trim()) ? expect : (pick('EXPECT_STATUS') || 'PASS')).trim().toUpperCase();
    const failOn = String(pick('FAIL_ON_MISMATCH') === undefined ? 'true' : pick('FAIL_ON_MISMATCH')).toLowerCase() !== 'false';
    const show = v => (v === null || v === undefined || v === '') ? '(empty)' : v;

    const lines = [];
    lines.push(frameInfo);
    if (midWarn) lines.push(midWarn);
    lines.push(`PRIME vs FILE result=${status} (expected ${want}) | MID ${mid} | searched ${files.length} file(s) in ${target0}: ${evals.length} contain the MID, ${noMid} do not, ${skipped.length} skipped`);
    evals.forEach(e => lines.push(`  ${e.base}: ${e.midRows} row(s) for this MID, ${e.parsed.rows.length} total, ${e.result.status}${e === chosen ? '   <== TRANSACTION BELONGS TO THIS FILE' : ''}`));
    skipped.slice(0, 10).forEach(x => lines.push('  skipped ' + x));
    if (!evals.length) lines.push(`No file contains MID ${mid}. Files scanned: ` + files.slice(0, 20).map(f => path.basename(f)).join(', ') + (files.length > 20 ? ` ... (+${files.length - 20} more)` : ''));

    let trailerBad = [];
    if (chosen) {
      const result = chosen.result;
      trailerBad = chosen.trailerChecks.filter(c => !c.ok);
      lines.push(`File: ${chosen.fp}`);
      if (result.candidateCount > 1) lines.push(`Candidate rows by key: ${result.candidateCount}${result.status === 'AMBIGUOUS' ? ' (ambiguous, several rows equally good)' : ' (best match used)'}`);
      lines.push('Fields compared:');
      result.rows.forEach(r => {
        const tag = r.result === 'MATCH' ? 'OK      ' : r.result === 'MISMATCH' ? 'MISMATCH' : 'NOT IN FILE';
        const exp = (r.result === 'MISMATCH' && r.expected !== undefined && String(r.expected) !== String(r.prime) && Number(r.expected) !== Number(String(r.prime).replace(/[^0-9.\-]/g, ''))) ? ` [expected in file ${show(r.expected)}]` : '';
        lines.push(`  [${tag}] ${r.name}: PRIME=${show(r.prime)} | FILE=${r.result === 'NOT_IN_FILE' ? 'n/a' : show(r.file)}${exp}${r.note ? ' (' + r.note + ')' : ''}`);
      });
      lines.push('File integrity: ' + (chosen.trailerChecks.length ? chosen.trailerChecks.map(c => `${c.check} expected ${c.expected} actual ${c.actual} ${c.ok ? 'OK' : 'FAILED'}`).join('; ') : 'no trailer'));
    } else if (evals.length) {
      lines.push('Transaction not found in any file that contains the MID. Key comparison per file:');
      evals.slice(0, 5).forEach(e => {
        lines.push(`  ${e.base}:`);
        e.result.diagnostics.forEach(d => lines.push(`    ${d.key}: PRIME='${d.primeValue}' matched ${d.fileRowsMatchingThisKeyAlone}/${d.of} rows` + (d.ignoringSign ? ` (${d.ignoringSign} if sign is ignored: check Debit/Credit sign mapping)` : '')));
        e.result.fileKeys.slice(0, 10).forEach(k => lines.push('    ' + k));
      });
      if (evals.length > 5) lines.push(`  ... ${evals.length - 5} more file(s) not shown`);
    }
    const message = lines.join('\n');

    const ok = (status === want) && (want !== 'PASS' || !trailerBad.length);
    if (!ok && failOn) { global.retvalue = ''; return 'Failure : ' + message; }
    global.retvalue = chosen ? chosen.base : '';
    return 'Success: ' + message;
  } catch (err) {
    global.retvalue = '';
    return 'Failure : ' + err.message;
  }
});
