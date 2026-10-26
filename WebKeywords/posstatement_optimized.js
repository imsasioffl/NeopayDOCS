(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  // Terra-Agent: verify the open PRIME transaction against a CSV file or folder.
  const fs = require('fs');
  const path = require('path');
  const clean = v => String(v ?? '').replace(/^\uFEFF/, '').trim().replace(/^'/, '').trim();
  const compact = v => clean(v).replace(/\s+/g, '');
  const number = v => { const s = compact(v).replace(/,/g, '').replace(/[^\d.+-]/g, ''); return s && Number.isFinite(Number(s)) ? Number(s) : null; };
  const csv = line => {
    const cells = []; let value = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (quoted && line[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
      else if (c === ',' && !quoted) { cells.push(clean(value)); value = ''; }
      else value += c;
    }
    cells.push(clean(value));
    return cells;
  };
  const rules = [
    ['Merchant ID','txtMerID','MERCH ID','id'],
    ['Transaction Date','txtTrxnDate','TRANX DATE','date'],
    ['Transaction Amount','txtTrxnAmt','SRC AMOUNT','amount'],
    ['Billing Amount','txtBillAmt','AMOUNT','amount'],
    ['Net Amount','txtTrxnPayAmt','STTL AMNT','amount'],
    ['Commission','txtTrxnComm','COMM AMNT','absolute'],
    ['VAT','txtVATAmount','VAT AMT','absolute'],
    ['Time','txtTime','TIME','time'],
    ['Card Number','txtCardNumber','CARD','card'],
    ['Authorization Code','txtCardAuthID','AUTH CD','id'],
    ['ARN','txtMerArn','ARN','id'],
    ['Reference Number','txtMerRefNum','REFERENCE NUM','id'],
    ['Interchange Region','txtInterchangeRegion','REGION','text']
  ];
  const date = v => {
    const s = clean(v);
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!m) return null;
    // PRIME displays DD/MM/YYYY; exported file displays MM/DD/YYYY.
    return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
  };
  const fileDate = v => {
    const s = clean(v); const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!m) return date(s);
    return `${m[3]}-${String(m[1]).padStart(2,'0')}-${String(m[2]).padStart(2,'0')}`;
  };
  const cardMatch = (a,b) => {
    const x = compact(a).replace(/[^\d*xX]/g,'').toUpperCase().replace(/X/g,'*');
    const y = compact(b).replace(/[^\d*xX]/g,'').toUpperCase().replace(/X/g,'*');
    return !!x && x.length === y.length && [...x].every((c,i) => c === '*' || y[i] === '*' || c === y[i]);
  };
  const compare = (type, app, file, financialEffect) => {
    if (!clean(app) || !clean(file)) return clean(app) === clean(file);
    if (type === 'card') return cardMatch(app,file);
    if (type === 'date') return !!date(app) && date(app) === fileDate(file);
    if (type === 'time') return compact(app).replace(/\D/g,'').padStart(4,'0').slice(0,4) === compact(file).replace(/\D/g,'').padStart(4,'0').slice(0,4);
    if (type === 'amount' || type === 'absolute') {
      const a = number(app), b = number(file);
      if (a === null || b === null) return false;
      if (type === 'absolute') return Math.abs(Math.abs(a) - Math.abs(b)) < 0.005;
      // PRIME may display unsigned amounts while the file uses signed debits.
      return Math.abs(Math.abs(a) - Math.abs(b)) < 0.005; // File signs vary by transaction type
    }
    return type === 'text' ? clean(app).toUpperCase() === clean(file).toUpperCase() : compact(app) === compact(file);
  };
  const parseFile = filename => {
    let headers = null; const rows = [];
    for (const line of fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = csv(line);
      if (parts[0] === 'DH') headers = parts.slice(1);
      if (parts[0] === 'DT') {
        if (!headers) throw new Error('DT encountered before DH in ' + filename);
        const row = {};
        headers.forEach((h,i) => row[h] = parts[i+1] ?? '');
        rows.push(row);
      }
    }
    if (!headers || !headers.includes('MERCH ID')) throw new Error('Missing DH/MERCH ID in ' + filename);
    return { headers, rows };
  };
  try {
    const p = typeof testdata === 'string' ? JSON.parse(testdata) : (testdata || {});
    const input = p.FILE_PATH;
    if (!input) throw new Error('FILE_PATH is required');
    const root = path.resolve(String(input));
    const extensions = String(p.FILE_EXT || 'csv,txt,dat').toLowerCase().split(',').map(s => s.trim().replace(/^\./,''));
    const recursive = p.RECURSIVE === true || String(p.RECURSIVE).toLowerCase() === 'true';
    const list = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e => {
      const f = path.join(dir,e.name);
      return e.isDirectory() ? (recursive ? list(f) : []) : (extensions.includes(path.extname(f).slice(1).toLowerCase()) ? [f] : []);
    });
    const files = fs.statSync(root).isDirectory() ? list(root) : [root];
    if (!files.length) throw new Error('No matching files at ' + root);
    const waitMs = (Number(timeoutsec) > 0 ? Number(timeoutsec) : 30) * 1000;
    let frame = null;
    const started = Date.now();
    while (!frame && Date.now() - started < waitMs) {
      for (const pg of page.context().pages()) {
        for (const fr of pg.frames()) {
          try { if (await fr.locator('[id$="txtMerID"]').count() && await fr.locator('[id$="txtTrxnAmt"]').count()) { frame = fr; break; } } catch (_) {}
        }
        if (frame) break;
      }
      if (!frame) await new Promise(resolve => setTimeout(resolve,300));
    }
    if (!frame) throw new Error('PRIME transaction details not found in open frames');
    const values = await frame.evaluate(() => {
      const out = {};
      document.querySelectorAll('[id]').forEach(el => {
        if (!/^(INPUT|SPAN|DIV)$/.test(el.tagName)) return;
        const id = el.id.replace(/^.*?(?=txt[A-Z])/, '');
        if (!id.startsWith('txt')) return;
        out[id] = (el.getAttribute('title') || (el.tagName === 'INPUT' ? el.value : el.textContent) || '').trim();
      });
      return out;
    });
    const mid = compact(p.MID || values.txtMerID);
    if (!mid) throw new Error('Merchant ID missing from application and testdata');
    if (p.MID && values.txtMerID && compact(p.MID) !== compact(values.txtMerID)) throw new Error('MID differs from application: ' + p.MID + ' / ' + values.txtMerID);
    const checks = rules.filter(r => !p.FIELDS || String(p.FIELDS).split(',').map(s => s.trim().toLowerCase()).includes(r[0].toLowerCase()) || String(p.FIELDS).split(',').map(s => s.trim()).includes(r[2]));
    const identity = ['Merchant ID','ARN','Reference Number','Authorization Code','Card Number','Transaction Date','Transaction Amount','Time'];
    const selectors = checks.filter(r => identity.includes(r[0]) && values[r[1]]);
    if (!selectors.some(r => r[0] !== 'Merchant ID')) throw new Error('Insufficient transaction identifiers: supply application transaction details');
    const findings = [];
    const errors = [];
    for (const filename of files) {
      let parsed;
      try { parsed = parseFile(filename); } catch (e) { errors.push(e.message); continue; }
      const { headers, rows } = parsed;
      const midRows = rows.map((row,i) => ({row,line:i+1})).filter(x => compact(x.row['MERCH ID']) === mid);
      for (const item of midRows) {
        const usable = selectors.filter(r => headers.includes(r[2]));
        // Require all available identifiers. Never select the closest unrelated transaction.
        if (!usable.every(r => compare(r[3],values[r[1]],item.row[r[2]],values.txtFinancialEffect))) continue;
        const results = checks.map(([name,field,column,type]) => {
          if (!headers.includes(column)) return {name,status:'NOT_IN_FILE',app:values[field],file:''};
          if (!(field in values)) return {name,status:'APP_FIELD_MISSING',app:'',file:item.row[column]};
          return {name,status:compare(type,values[field],item.row[column],values.txtFinancialEffect) ? 'MATCH':'MISMATCH',app:values[field],file:item.row[column]};
        });
        findings.push({filename,line:item.line,results});
      }
    }
    if (errors.length && !findings.length) throw new Error('No usable CSV: ' + errors.join('; '));
    const summary = findings.length === 0 ? 'TXN_NOT_FOUND' : findings.length > 1 ? 'AMBIGUOUS' : findings[0].results.some(r => r.status === 'MISMATCH' || r.status === 'APP_FIELD_MISSING') ? 'FAIL' : 'PASS';
    const details = findings.map(f => [`File: ${f.filename} | DT row: ${f.line}`, ...f.results.map(r => `[${r.status}] ${r.name}: APP=${r.app || '(empty)'} | CSV=${r.file || '(empty)'}`)].join('\n')).join('\n');
    const report = `Status: ${summary} | MID: ${mid} | Files scanned: ${files.length} | Matching transactions: ${findings.length}\n${details}`;
    const expected = String(p.EXPECT_STATUS || (typeof expect === 'string' ? expect : 'PASS')).toUpperCase();
    const ok = summary === expected;
    global.retvalue = findings.length === 1 ? path.basename(findings[0].filename) : '';
    return ok || p.FAIL_ON_MISMATCH === false ? 'Success: ' + report : 'Failure : ' + report;
  } catch (e) { global.retvalue = ''; return 'Failure : ' + e.message; }
});
