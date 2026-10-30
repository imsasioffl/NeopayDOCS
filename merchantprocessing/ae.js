(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  // Terra-Agent keyword: compare only selected application fields with DT CSV values.
  const fs = require('fs');
  const path = require('path');
  const trim = v => String(v ?? '').replace(/^\uFEFF/, '').trim().replace(/^'/, '').trim();
  const id = v => trim(v).replace(/\s+/g, ''); // Keep leading zeros; remove CSV padding.
  const amount = v => {
    const s = trim(v).replace(/,/g, '').replace(/\b[A-Z]{3}\b/g, '').trim();
    return /^[-+]?\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN;
  };
  const equal = (a, b, type) => type === 'amount'
    ? Number.isFinite(amount(a)) && Number.isFinite(amount(b)) && Math.abs(amount(a) - amount(b)) < 0.005
    : id(a) === id(b);

  // CSV column -> PRIME element suffix. REFERENCE ID has no confirmed element in supplied HTML.
  const DEFAULT_FIELDS = {
    'MERCH ID': 'txtMerID',
    'POST NO': 'txtPosID',
    'AUTH CD': 'txtCardAuthID',
    'AMOUNT': 'txtBillAmt',
    'REFERENCE ID': null,
    'REFERENCE NUM': 'txtMerRefNum',
    'ARN': 'txtMerArn'
  };

  function csvCells(line) {
    const cells = []; let current = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { current += '"'; i++; }
        else quoted = !quoted;
      } else if (c === ',' && !quoted) { cells.push(trim(current)); current = ''; }
      else current += c;
    }
    cells.push(trim(current));
    return cells;
  }

  function parseRows(file) {
    const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    let headers = null;
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const cells = csvCells(lines[i]);
      const recordType = cells[0].toUpperCase();
      if (recordType === 'DH') headers = cells.slice(1).map(v => v.toUpperCase());
      else if (recordType === 'DT' && headers) {
        const row = {};
        headers.forEach((h, j) => row[h] = cells[j + 1] ?? '');
        rows.push({ row, line: i + 1 });
      }
    }
    return rows;
  }

  try {
    const p = typeof testdata === 'string' ? JSON.parse(testdata) : (testdata || {});
    if (!p.FILE_PATH) throw Error('FILE_PATH is required');
    const target = path.resolve(String(p.FILE_PATH));
    const recursive = String(p.RECURSIVE || false).toLowerCase() === 'true';
    const extensions = String(p.FILE_EXT || 'csv').toLowerCase().split(',').map(x => x.trim().replace(/^\./, ''));
    function listFiles(dir) {
      return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return recursive ? listFiles(full) : [];
        return extensions.includes(path.extname(full).slice(1).toLowerCase()) ? [full] : [];
      });
    }
    const files = fs.statSync(target).isDirectory() ? listFiles(target) : [target];
    if (!files.length) throw Error('No matching CSV files in ' + target);

    const mappings = { ...DEFAULT_FIELDS, ...(p.FIELD_MAPPING || {}) };
    const selected = (p.FIELDS ? String(p.FIELDS).split(',') : Object.keys(mappings))
      .map(x => x.trim().toUpperCase()).filter(Boolean);
    if (!selected.length) throw Error('No fields selected');
    for (const col of selected) if (!(col in mappings)) throw Error('Unknown CSV column: ' + col);

    // Find the live PRIME transaction-details frame, including nested frames/tabs.
    const timeout = (Number(timeoutsec) > 0 ? Number(timeoutsec) : 30) * 1000;
    let frame;
    const start = Date.now();
    while (!frame && Date.now() - start < timeout) {
      const pages = page.context && page.context().pages ? page.context().pages() : [page];
      for (const pg of pages) {
        for (const fr of pg.frames()) {
          try {
            if (await fr.locator('[id$="txtMerID"]').count() && await fr.locator('[id$="txtCardAuthID"]').count()) {
              frame = fr; break;
            }
          } catch (_) { /* frame may be navigating */ }
        }
        if (frame) break;
      }
      if (!frame) await new Promise(resolve => setTimeout(resolve, 300));
    }
    if (!frame) throw Error('PRIME Transaction Details frame not found');

    const app = await frame.evaluate(() => {
      const result = {};
      document.querySelectorAll('[id]').forEach(el => {
        const m = el.id.match(/(txt[A-Za-z0-9]+)$/);
        if (!m) return;
        result[m[1]] = (el.getAttribute('title') || (el.tagName === 'INPUT' ? el.value : el.textContent) || '').trim();
      });
      return result;
    });
    const mid = id(p.MID || app.txtMerID);
    if (!mid) throw Error('MID not available from application or testdata');
    if (p.MID && app.txtMerID && id(p.MID) !== id(app.txtMerID)) throw Error('Testdata MID differs from PRIME MID');

    const getApp = column => {
      const direct = p.APP_VALUES || {};
      if (Object.prototype.hasOwnProperty.call(direct, column)) return direct[column];
      const locator = mappings[column];
      return locator ? app[locator] : undefined;
    };
    // Sign normalisation: PRIME shows amounts unsigned and puts the direction in Financial Effect (Debit/Credit),
    // while the file stores debits as negative. Signed columns are compared as |PRIME| * sign(effect) against the file.
    const normalizeSign = String(p.NORMALIZE_SIGN === undefined ? true : p.NORMALIZE_SIGN).toLowerCase() !== 'false'; // NORMALIZE_SIGN:false = compare amounts exactly as PRIME shows them
    const signField = p.SIGN_FIELD || 'txtFinancialEffect';
    const signMap = { debit: -1, dr: -1, credit: 1, cr: 1 };
    Object.entries(p.SIGN_MAP || {}).forEach(([k, v]) => { signMap[String(k).toLowerCase()] = Number(v); });
    const signedColumns = (p.SIGNED_COLUMNS ? String(p.SIGNED_COLUMNS) : 'AMOUNT').split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
    const typeOf = col => (col === 'AMOUNT' || signedColumns.includes(col)) ? 'amount' : 'id';
    const compareCol = (col, csvValue, forceNormalize) => {
      const appValue = getApp(col);
      if (typeOf(col) !== 'amount') return { ok: equal(appValue, csvValue, 'id'), note: '' };
      const a = amount(appValue), c = amount(csvValue);
      if (!Number.isFinite(a) || !Number.isFinite(c)) return { ok: false, note: 'unparsable amount' };
      let expectedValue = a, note = '';
      const explicitSign = /^[-+]/.test(trim(appValue).replace(/,/g, '').replace(/\b[A-Z]{3}\b/g, '').trim());
      if ((normalizeSign || forceNormalize) && signedColumns.includes(col) && !explicitSign) {
        const effect = String(app[signField] ?? '').trim();
        const s = signMap[effect.toLowerCase()];
        if (s === undefined) return { ok: false, note: `sign unknown: PRIME ${signField}='${effect}' is not in SIGN_MAP` };
        expectedValue = Math.abs(a) * s;
        note = `${effect} => expected ${expectedValue.toFixed(2)} in file`;
      }
      const ok = Math.abs(expectedValue - c) < 0.005;
      if (!ok && !normalizeSign && !forceNormalize && Math.abs(Math.abs(a) - Math.abs(c)) < 0.005) note = 'same value, opposite sign (Debit/Credit sign normalisation is OFF)';
      return { ok, note };
    };

    // Never silently pass a field that has no live locator or supplied application value.
    const missing = selected.filter(col => getApp(col) === undefined);
    if (missing.length) throw Error('Application mapping/value missing for: ' + missing.join(', ') + '. Provide FIELD_MAPPING or APP_VALUES.');

    // MID locates merchant rows; AUTH CD or another explicitly supplied key identifies a transaction.
    const keyColumns = (p.KEY_FIELDS ? String(p.KEY_FIELDS).split(',') : ['AUTH CD'])
      .map(x => x.trim().toUpperCase()).filter(Boolean);
    if (!keyColumns.length) throw Error('KEY_FIELDS must identify a transaction');
    for (const col of keyColumns) if (getApp(col) === undefined || !id(getApp(col))) throw Error('Missing application key: ' + col);

    const matches = []; const skipped = [];
    for (const file of files) {
      let records;
      try { records = parseRows(file); }
      catch (e) { skipped.push(path.basename(file) + ': ' + e.message); continue; }
      if (!records.length) { skipped.push(path.basename(file) + ': no DH/DT records'); continue; }
      for (const { row, line } of records) {
        if (id(row['MERCH ID']) !== mid) continue;
        if (!keyColumns.every(col => compareCol(col, row[col]).ok)) continue;
        const results = selected.map(col => {
          const c = row[col] === undefined ? { ok: false, note: '' } : compareCol(col, row[col]);
          return { column: col, app: getApp(col), csv: row[col], note: c.note,
            status: row[col] === undefined ? 'COLUMN_MISSING' : c.ok ? 'MATCH' : 'MISMATCH' };
        });
        matches.push({ file, line, results });
      }
    }
    // Several rows can share the key (e.g. a purchase and its reversal with the same AUTH CD).
    // If exactly one of them matches every selected field, that row is the transaction shown in PRIME.
    // RESOLVE_AMBIGUOUS:false keeps the strict AMBIGUOUS result.
    let resolveNote = '';
    if (matches.length > 1 && String(p.RESOLVE_AMBIGUOUS === undefined ? true : p.RESOLVE_AMBIGUOUS).toLowerCase() !== 'false') {
      // rows are ranked with Debit/Credit sign normalisation always on, so a Debit never resolves to the positive row
      const full = matches.filter(m => m.results.every(r => r.status !== 'COLUMN_MISSING' && compareCol(r.column, r.csv, true).ok));
      if (full.length === 1) {
        const dropped = matches.filter(m => m !== full[0]).map(m => `${path.basename(m.file)} line ${m.line} (` +
          m.results.filter(r => r.status === 'COLUMN_MISSING' || !compareCol(r.column, r.csv, true).ok).map(r => `${r.column}: PRIME ${JSON.stringify(r.app)} vs CSV ${JSON.stringify(r.csv)}`).join('; ') + ')');
        resolveNote = `Resolved: ${matches.length} rows share the key [${keyColumns.join(',')}]; using the only row where all selected fields match (Debit/Credit sign taken into account). Excluded: ` + dropped.join(' | ');
        matches.splice(0, matches.length, full[0]);
      }
    }
    const status = matches.length === 0 ? 'TXN_NOT_FOUND'
      : matches.length > 1 ? 'AMBIGUOUS'
      : matches[0].results.every(r => r.status === 'MATCH') ? 'PASS' : 'FAIL';
    const detail = matches.map(m => [
      `File: ${m.file} | CSV line: ${m.line}`,
      ...m.results.map(r => `[${r.status}] ${r.column} | PRIME: ${JSON.stringify(r.app)} | CSV: ${JSON.stringify(r.csv)}${r.note ? ' | ' + r.note : ''}`)
    ].join('\n')).join('\n');
    const report = `Status: ${status} | MID: ${mid} | Files: ${files.length} | Matched rows: ${matches.length}`
      + (resolveNote ? '\n' + resolveNote : '')
      + (status === 'AMBIGUOUS' ? '\nHint: no single row matches every selected field. If the rows differ only by sign, set NORMALIZE_SIGN true (or add AMOUNT to KEY_FIELDS); otherwise they are true duplicates.' : '')
      + (detail ? '\n' + detail : '')
      + (skipped.length ? '\nSkipped: ' + skipped.join('; ') : '');
    global.retvalue = matches.length === 1 ? path.basename(matches[0].file) : '';
    const expected = String(p.EXPECT_STATUS || (typeof expect === 'string' ? expect : 'PASS')).toUpperCase();
    return status === expected || String(p.FAIL_ON_MISMATCH).toLowerCase() === 'false'
      ? 'Success: ' + report : 'Failure : ' + report;
  } catch (error) {
    global.retvalue = '';
    return 'Failure : ' + error.message;
  }
});
