// {   "FILE_PATH": "C:\\Terra-Agent\\PJRreports\\",   "MID": "{{mid}}",   "FIELDS": "MERCH ID,POST NO,AUTH CD,AMOUNT,ARN",   "KEY_FIELDS": "AUTH CD",   "EXPECT_STATUS": "PASS",   "NORMALIZE_SIGN": true}

(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  const fs = require('fs');
  const path = require('path');
  const clean = v => String(v ?? '').replace(/^\uFEFF/, '').trim().replace(/^'/, '').trim();
  const identifier = v => clean(v).replace(/\s+/g, '');
  const list = v => Array.isArray(v) ? v.map(x => String(x).trim().toUpperCase()).filter(Boolean) : String(v ?? '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
  const enabled = (v, fallback = false) => v === undefined ? fallback : String(v).toLowerCase() === 'true';
  const parseAmount = v => {
    let s = clean(v).replace(/\b[A-Za-z]{3}\b/g, '').replace(/\s+/g, '').replace(/,/g, '');
    if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
  };
  const DEFAULT_FIELDS = {
    'MERCH ID': 'txtMerID', 'POST NO': 'txtPosID', 'AUTH CD': 'txtCardAuthID',
    'AMOUNT': 'txtBillAmt', 'REFERENCE ID': null,
    'REFERENCE NUM': 'txtMerRefNum', 'ARN': 'txtMerArn',
    'TXN TYPE': null, 'DR/CR': null
  };
  // Quote-aware CSV parser, including embedded newlines.
  function csvRecords(data) {
    const records = []; let fields = [], field = '', quoted = false, line = 1, start = 1;
    const push = () => { fields.push(clean(field)); field = ''; };
    const finish = () => { push(); if (fields.some(x => x !== '')) records.push({ cells: fields, line: start }); fields = []; start = line; };
    for (let i = 0; i < data.length; i++) {
      const c = data[i];
      if (c === '"') { if (quoted && data[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
      else if (c === ',' && !quoted) push();
      else if ((c === '\r' || c === '\n') && !quoted) { if (c === '\r' && data[i + 1] === '\n') i++; finish(); line++; start = line; }
      else { field += c; if (c === '\n') line++; }
    }
    if (quoted) throw Error('Unclosed CSV quoted field');
    if (field || fields.length) finish();
    return records;
  }
  function parseRows(file) {
    const records = csvRecords(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    let headers = null; const rows = [];
    for (const { cells, line } of records) {
      const type = clean(cells[0]).toUpperCase();
      if (type === 'DH') { headers = cells.slice(1).map(x => x.toUpperCase()); if (new Set(headers).size !== headers.length) throw Error('Duplicate DH column names'); }
      else if (type === 'DT' && headers) {
        const row = {}; headers.forEach((h, i) => { row[h] = cells[i + 1] ?? ''; });
        rows.push({ row, line });
      }
    }
    return rows;
  }
  try {
    const p = typeof testdata === 'string' ? JSON.parse(testdata) : (testdata || {});
    if (!p.FILE_PATH) throw Error('FILE_PATH is required');
    const target = path.resolve(String(p.FILE_PATH));
    const recursive = enabled(p.RECURSIVE);
    const extensions = list(p.FILE_EXT || 'csv').map(x => x.toLowerCase().replace(/^\./, ''));
    function listFiles(dir) {
      return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return recursive ? listFiles(full) : [];
        return extensions.includes(path.extname(full).slice(1).toLowerCase()) ? [full] : [];
      });
    }
    const files = (fs.statSync(target).isDirectory() ? listFiles(target) : [target]).sort((a, b) => a.localeCompare(b));
    if (!files.length) throw Error('No matching CSV files: ' + target);
    const mappings = { ...DEFAULT_FIELDS };
    for (const [k, v] of Object.entries(p.FIELD_MAPPING || {})) mappings[k.trim().toUpperCase()] = v;
    const selected = [...new Set(list(p.FIELDS || 'MERCH ID,POST NO,AUTH CD,AMOUNT'))];
    const keys = [...new Set(list(p.KEY_FIELDS || 'AUTH CD'))];
    if (!selected.length || !keys.length) throw Error('FIELDS and KEY_FIELDS must not be empty');
    const signedColumns = list(p.SIGNED_COLUMNS || 'AMOUNT');
    const amountColumns = new Set([...signedColumns, 'AMOUNT', ...list(p.AMOUNT_COLUMNS || '')]);
    // Optional discriminator values can come from APP_VALUES, explicit test data, or FIELD_MAPPING.
    const discriminator = {};
    if (p.TRANSACTION_TYPE !== undefined) discriminator['TXN TYPE'] = p.TRANSACTION_TYPE;
    if (p.DR_CR !== undefined) discriminator['DR/CR'] = p.DR_CR;
    const needed = [...new Set([...selected, ...keys, 'MERCH ID'])];
    const direct = {}; for (const [k, v] of Object.entries(p.APP_VALUES || {})) direct[k.trim().toUpperCase()] = v;
    for (const col of needed) if (!(col in mappings) && !(col in direct)) throw Error('Unknown field: ' + col);
    const timeout = (Number(timeoutsec) > 0 ? Number(timeoutsec) : 30) * 1000;
    let frame; const start = Date.now();
    while (!frame && Date.now() - start < timeout) {
      const pages = page.context && typeof page.context === 'function' ? page.context().pages() : [page];
      for (const pg of pages) {
        for (const fr of pg.frames()) {
          try {
            if (await fr.locator('[id$="txtMerID"]').count() && await fr.locator('[id$="txtCardAuthID"]').count()) { frame = fr; break; }
          } catch (_) { /* navigating */ }
        }
        if (frame) break;
      }
      if (!frame) await new Promise(resolve => setTimeout(resolve, 300));
    }
    if (!frame) throw Error('PRIME Transaction Details frame not found');
    const app = await frame.evaluate(() => {
      const out = {};
      document.querySelectorAll('[id]').forEach(el => {
        const m = el.id.match(/(txt[A-Za-z0-9]+)$/);
        if (!m) return;
        const value = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ? el.value : el.textContent;
        out[m[1]] = String(value || el.getAttribute('title') || '').trim();
      });
      return out;
    });
    const getApp = col => Object.prototype.hasOwnProperty.call(direct, col) ? direct[col]
      : Object.prototype.hasOwnProperty.call(discriminator, col) ? discriminator[col]
      : mappings[col] ? app[mappings[col]] : undefined;
    // Optional CSV discriminators are applied only when an actual app/testdata value is available.
    const filters = [...new Set([...list(p.MATCH_FIELDS || ''), ...['TXN TYPE', 'DR/CR'].filter(c => getApp(c) !== undefined && clean(getApp(c)) !== '')])];
    for (const col of filters) if (getApp(col) === undefined || clean(getApp(col)) === '') throw Error('Missing discriminator value: ' + col);
    const missing = needed.filter(col => getApp(col) === undefined || getApp(col) === null || clean(getApp(col)) === '');
    if (missing.length) throw Error('Application mapping/value missing: ' + missing.join(', ') + '. Set FIELD_MAPPING or APP_VALUES.');
    if (typeof p.MID === 'string' && /\{\{[^{}]+\}\}/.test(p.MID)) throw Error('MID variable was not substituted by Terra Agent: ' + p.MID);
    const mid = identifier(p.MID || getApp('MERCH ID'));
    if (p.MID && identifier(p.MID) !== identifier(getApp('MERCH ID'))) throw Error('Testdata MID differs from PRIME MID');
    const normalizeSign = enabled(p.NORMALIZE_SIGN, true);
    const signMode = String(p.AMOUNT_SIGN_MODE || 'OPTIONAL').trim().toUpperCase();
    if (!['OPTIONAL', 'STRICT', 'EFFECT'].includes(signMode)) throw Error('AMOUNT_SIGN_MODE must be OPTIONAL, STRICT or EFFECT');
    const signField = p.SIGN_FIELD || 'txtFinancialEffect';
    const signMap = { debit: -1, dr: -1, credit: 1, cr: 1 };
    for (const [k, v] of Object.entries(p.SIGN_MAP || {})) signMap[k.trim().toLowerCase()] = Number(v);
    const effect = clean(p.FINANCIAL_EFFECT ?? app[signField]).toLowerCase();
    const direction = signMap[effect];
    const compare = (col, csv) => {
      const av = getApp(col);
      if (csv === undefined) return { ok: false, note: 'CSV column missing' };
      if (!amountColumns.has(col)) return { ok: identifier(av) === identifier(csv), note: '' };
      const a = parseAmount(av), b = parseAmount(csv);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return { ok: false, note: 'Invalid amount' };
      let ok;
      if (!normalizeSign || signMode === 'STRICT' || !signedColumns.includes(col)) ok = Math.abs(a - b) < 0.005;
      else if (signMode === 'EFFECT') {
        if (direction !== -1 && direction !== 1) return { ok: false, note: `Unknown financial effect: ${effect || '(blank)'}` };
        ok = Math.abs(Math.abs(a) - Math.abs(b)) < 0.005 && (b >= 0 || direction === -1);
      } else ok = Math.abs(Math.abs(a) - Math.abs(b)) < 0.005;
      return { ok, note: ok && Math.sign(a) !== Math.sign(b) && a !== 0 && b !== 0 ? 'Optional debit minus sign normalized' : '' };
    };
    const matches = [], skipped = [];
    for (const file of files) {
      let records;
      try { records = parseRows(file); } catch (e) { skipped.push(`${path.basename(file)}: ${e.message}`); continue; }
      if (!records.length) { skipped.push(`${path.basename(file)}: no DH/DT records`); continue; }
      for (const { row, line } of records) {
        if (identifier(row['MERCH ID']) !== mid) continue;
        if (!keys.every(col => compare(col, row[col]).ok)) continue;
        if (!filters.every(col => compare(col, row[col]).ok)) continue;
        const results = [...new Set([...selected, ...filters])].map(col => {
          const c = compare(col, row[col]);
          return { column: col, app: getApp(col), csv: row[col], note: c.note, status: row[col] === undefined ? 'COLUMN_MISSING' : c.ok ? 'MATCH' : 'MISMATCH' };
        });
        matches.push({ file, line, results });
      }
    }
    const full = matches.filter(m => m.results.every(r => r.status === 'MATCH'));
    let chosen = null, status, note = '';
    if (matches.length === 0) status = 'TXN_NOT_FOUND';
    else if (full.length > 0) {
      // Existence validation: any fully matching DT record is sufficient, even if duplicates exist.
      // Sort for reproducible reporting; do not claim the transaction was uniquely identified.
      full.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
      chosen = full[0];
      status = 'PASS';
      // Report only the chosen matching row, not the other candidate records.
    } else {
      status = 'FAIL';
      note = 'No DT row matches all selected fields.';
    }
    const show = chosen ? [chosen] : matches.slice(0, 1);
    const detail = show.map(m => [`File: ${m.file} | CSV line: ${m.line}`, ...m.results.map(r => `[${r.status}] ${r.column} | PRIME: ${JSON.stringify(r.app)} | CSV: ${JSON.stringify(r.csv)}${r.note ? ' | ' + r.note : ''}`)].join('\n')).join('\n');
    const report = `Status: ${status} | MID: ${mid} | Files: ${files.length} | Matched rows: ${chosen ? 1 : 0} | Discriminators: ${filters.join(', ') || 'none'}` + (note ? '\n' + note : '') + (detail ? '\n' + detail : '') + (skipped.length ? '\nSkipped: ' + skipped.join('; ') : '');
    global.retvalue = chosen && status === 'PASS' ? path.basename(chosen.file) : '';
    const expected = String(p.EXPECT_STATUS || (typeof expect === 'string' ? expect : 'PASS')).toUpperCase();
    return status === expected || String(p.FAIL_ON_MISMATCH).toLowerCase() === 'false' ? 'Success: ' + report : 'Failure : ' + report;
  } catch (error) { global.retvalue = ''; return 'Failure : ' + error.message; }
});
