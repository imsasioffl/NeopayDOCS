/*
 * Terra custom keyword: Mastercard Gateway MiGS Draft Capture File (DCF GEN4).
 * One 256-byte 6220 transaction block per generated file.
 * Modes: PURCHASE (SALE), REFUND, REVERSAL.
 * Positions are 1-based bytes from DCF v4.4.3, not Visa BASE II.
 * Returns a "Success." / "Failure." string and sets Global.retvalue.
 * IMPORTANT: DCF is a gateway OUTPUT/report layout. Structural validity here
 * does not prove that a service accepts the result as an INPUT file.
 */
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  let outputFile;
  let createdOutput = false;
  try {
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const d = typeof testdata === 'string' ? JSON.parse(testdata) : testdata;
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('testdata must be a JSON object');
    const has = k => Object.prototype.hasOwnProperty.call(d, k) && d[k] !== null && d[k] !== undefined && String(d[k]).trim() !== '';
    const get = (...ks) => { for (const k of ks) if (has(k)) return String(d[k]).trim(); return ''; };
    const required = (v, name) => { if (!v) throw new Error(`${name} is required`); return v; };
    const ascii = (v, name, max) => {
      if (!/^[\x20-\x7e]*$/.test(v) || v.length > max) throw new Error(`${name} must be printable ASCII, at most ${max} bytes`);
      return v;
    };
    const numeric = (v, name, max) => {
      if (!new RegExp(`^\\d{1,${max}}$`).test(v)) throw new Error(`${name} must be 1-${max} digits`);
      return v;
    };
    const at = (record, pos, len) => record.slice(pos - 1, pos - 1 + len);
    const put = (record, pos, len, value) => {
      if (record.length !== 256 || value.length !== len) throw new Error(`Invalid record/field width at ${pos}`);
      return record.slice(0, pos - 1) + value + record.slice(pos - 1 + len);
    };
    const amount = (s, name) => {
      if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(s)) throw new Error(`${name} must be a nonnegative decimal with at most 2 places`);
      const [whole, frac = ''] = s.split('.');
      const minor = (BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0') || '0')).toString();
      if (minor.length > 12) throw new Error(`${name} exceeds the 12-digit DCF amount field`);
      return minor.padStart(12, '0');
    };
    const readFile = file => {
      const bytes = fs.readFileSync(file);
      if (!bytes.length || !/^[\x00-\x7f]*$/.test(bytes.toString('latin1'))) throw new Error('Source must contain only ASCII bytes');
      const raw = bytes.toString('latin1');
      const eol = raw.includes('\r\n') ? '\r\n' : '\n';
      if (raw.includes('\r\n') && raw.replaceAll('\r\n', '').includes('\n')) throw new Error('Mixed line endings in source');
      let lines = raw.split(eol);
      if (lines.at(-1) === '') lines.pop();
      if (lines.some(line => line.length !== 256)) throw new Error('Every source record must be exactly 256 bytes; no padding or truncation is applied');
      if (lines[0]?.slice(0, 4) !== '6200' || lines.at(-1)?.slice(0, 4) !== '6240') throw new Error('Expected one 6200 header and a final 6240 trailer');
      if (lines.slice(1, -1).some(l => l.startsWith('6200') || l.startsWith('6240'))) throw new Error('Unexpected header/trailer inside transaction blocks');
      const starts = [];
      for (let i = 1; i < lines.length - 1; i++) if (lines[i].startsWith('6220')) starts.push(i);
      if (!starts.length || starts[0] !== 1) throw new Error('No valid 6220 transaction blocks found');
      const blocks = starts.map((start, n) => lines.slice(start, starts[n + 1] ?? lines.length - 1));
      if (blocks.some(b => b.slice(1).some(l => /^62(?:00|20|40)/.test(l)))) throw new Error('Malformed transaction block');
      return {lines, blocks, eol};
    };

    const source = required(get('SOURCE_FILE_PATH'), 'SOURCE_FILE_PATH');
    const destination = required(get('OUTPUT_PATH'), 'OUTPUT_PATH');
    const modeInput = required(get('TRANSACTION_TYPE', 'MODE').toUpperCase(), 'TRANSACTION_TYPE');
    const mode = modeInput === 'SALE' ? 'PURCHASE' : modeInput;
    if (!['PURCHASE', 'REFUND', 'REVERSAL'].includes(mode)) throw new Error('TRANSACTION_TYPE must be PURCHASE, SALE, REFUND or REVERSAL');
    if (!fs.existsSync(source)) throw new Error('SOURCE_FILE_PATH does not exist');
    const {lines, blocks, eol} = readFile(source);
    const kind = l => {
      const mti = at(l, 5, 4), code = at(l, 29, 2);
      if (mti === '0420' && code === '00') return 'REVERSAL';
      if (mti === '0100' && code === '00') return 'PURCHASE';
      if (mti === '0100' && code === '20') return 'REFUND';
      return 'OTHER';
    };
    const templateNumber = get('TEMPLATE_INDEX');
    let chosen;
    if (templateNumber) {
      if (!/^[1-9]\d*$/.test(templateNumber) || Number(templateNumber) > blocks.length) throw new Error('TEMPLATE_INDEX is outside available 6220 blocks');
      chosen = Number(templateNumber) - 1;
      if (kind(blocks[chosen][0]) !== mode) throw new Error(`TEMPLATE_INDEX ${templateNumber} is ${kind(blocks[chosen][0])}, expected ${mode}`);
    } else {
      chosen = blocks.findIndex(b => kind(b[0]) === mode);
      if (chosen < 0) throw new Error(`No native ${mode} block in source; supply a valid source containing this type`);
    }
    const originalStan = get('ORIGINAL_STAN');
    const originalRrn = get('ORIGINAL_RRN');
    if (mode === 'REVERSAL') {
      numeric(required(originalStan, 'ORIGINAL_STAN'), 'ORIGINAL_STAN', 6);
      ascii(required(originalRrn, 'ORIGINAL_RRN'), 'ORIGINAL_RRN', 12);
      const originals = blocks.filter(b => kind(b[0]) === 'PURCHASE' &&
        at(b[0], 81, 6) === originalStan.padStart(6, '0') && at(b[0], 114, 12).trim() === originalRrn);
      if (originals.length !== 1) throw new Error(`Expected one original PURCHASE matching ORIGINAL_STAN and ORIGINAL_RRN; found ${originals.length}`);
      const orig = originals[0][0];
      const reversalMatches = b => at(b[0], 81, 6) === at(orig, 81, 6) &&
        at(b[0], 114, 12) === at(orig, 114, 12) && at(b[0], 9, 20) === at(orig, 9, 20);
      if (!reversalMatches(blocks[chosen])) {
        if (templateNumber) throw new Error('Selected reversal template does not refer to ORIGINAL_STAN/ORIGINAL_RRN/PAN');
        chosen = blocks.findIndex(b => kind(b[0]) === 'REVERSAL' && reversalMatches(b));
        if (chosen < 0) throw new Error('No native reversal block linked to the specified original purchase');
      }
      if (has('STAN') && get('STAN') !== originalStan) throw new Error('For reversal, STAN must match ORIGINAL_STAN');
      if (has('RRN') && get('RRN') !== originalRrn) throw new Error('For reversal, RRN must match ORIGINAL_RRN');
      if (has('CARD_NUMBER') && get('CARD_NUMBER') !== at(orig, 9, 20).trim()) throw new Error('Reversal CARD_NUMBER must match original purchase PAN');
      if (has('AMOUNT') && amount(get('AMOUNT'), 'AMOUNT') !== at(orig, 35, 12)) throw new Error('Reversal AMOUNT must match original purchase; partial reversals need an approved fixture');
    }
    const block = [...blocks[chosen]];
    const old = block[0];
    let main = old;
    // PAN is a 20-byte field; 16 digits in samples, up to 19 allowed by this keyword.
    if (has('CARD_NUMBER')) main = put(main, 9, 20, numeric(get('CARD_NUMBER'), 'CARD_NUMBER', 19).padEnd(20, ' '));
    if (has('AMOUNT')) main = put(main, 35, 12, amount(get('AMOUNT'), 'AMOUNT'));
    if (has('STAN')) main = put(main, 81, 6, numeric(get('STAN'), 'STAN', 6).padStart(6, '0'));
    if (has('RRN')) main = put(main, 114, 12, ascii(get('RRN'), 'RRN', 12).padEnd(12, ' '));
    if (has('AUTH')) main = put(main, 126, 6, ascii(get('AUTH'), 'AUTH', 6).padEnd(6, ' '));
    if (has('TID')) main = put(main, 134, 8, ascii(get('TID'), 'TID', 8).padEnd(8, ' '));
    if (has('MID')) main = put(main, 142, 15, ascii(get('MID'), 'MID', 15).padEnd(15, ' '));
    if (has('BILLING_AMOUNT')) main = put(main, 59, 12, amount(get('BILLING_AMOUNT'), 'BILLING_AMOUNT'));
    if (has('SETTLEMENT_AMOUNT')) main = put(main, 47, 12, amount(get('SETTLEMENT_AMOUNT'), 'SETTLEMENT_AMOUNT'));
    // Native block retains MTI, processing code, scheme addenda and original references.
    block[0] = main;
    const oldDE42 = at(old, 142, 15).trim();
    for (let i = 1; i < block.length; i++) {
      if (!block[i].startsWith('6228')) continue;
      const oldMigsMid = at(block[i], 45, 16).trim();
      if (has('MIGS_MERCHANT_ID')) {
        block[i] = put(block[i], 45, 16, ascii(get('MIGS_MERCHANT_ID'), 'MIGS_MERCHANT_ID', 16).padEnd(16, ' '));
      } else if (has('MID') && oldMigsMid === oldDE42) {
        block[i] = put(block[i], 45, 16, ascii(get('MID'), 'MID', 15).padEnd(16, ' '));
      } else if (has('MID') && oldMigsMid !== oldDE42) {
        throw new Error('6228 MiGS Merchant ID differs from original DE42; pass MIGS_MERCHANT_ID explicitly');
      }
      if (mode !== 'REVERSAL') {
        for (const [key, position, width] of [
          ['MIGS_TRANSACTION_NUMBER', 61, 40],
          ['MIGS_ORDER_ID', 101, 21],
          ['MIGS_MERCHANT_TRANSACTION_REFERENCE', 156, 40],
          ['MIGS_PURCHASE_ID', 196, 39]
        ]) {
          if (has(key)) block[i] = put(block[i], position, width, ascii(get(key), key, width).padEnd(width, ' '));
        }
      }
    }
    if (has('MIGS_MERCHANT_ID') && !block.some(l => l.startsWith('6228'))) throw new Error('No 6228 record to update MIGS_MERCHANT_ID');
    if (mode === 'REVERSAL' && ['MIGS_TRANSACTION_NUMBER', 'MIGS_ORDER_ID', 'MIGS_MERCHANT_TRANSACTION_REFERENCE', 'MIGS_PURCHASE_ID'].some(has)) {
      throw new Error('Reversal must retain native MiGS linkage fields; do not override 6228 references');
    }
    const header = lines[0];
    const trailer = put(lines.at(-1), 49, 8, '00000001');
    const result = [header, ...block, trailer];
    if (result.some(l => l.length !== 256) || kind(result[1]) !== mode) throw new Error('Internal output validation failed');
    const base = path.extname(destination).toLowerCase() === '.txt' ? destination :
      path.join(destination, `MIGS_${mode}_${new Date().toISOString().replace(/[-:.TZ]/g, '')}_${crypto.randomBytes(3).toString('hex')}.txt`);
    outputFile = base;
    fs.mkdirSync(path.dirname(outputFile), {recursive: true});
    if (fs.existsSync(outputFile)) throw new Error('Output file already exists; choose another path');
    const content = result.join(eol) + eol;
    fs.writeFileSync(outputFile, content, {encoding: 'latin1', flag: 'wx'});
    createdOutput = true;
    if (!fs.readFileSync(outputFile).equals(Buffer.from(content, 'latin1'))) throw new Error('Post-write byte verification failed');
    if (typeof Global !== 'undefined') Global.retvalue = outputFile;
    return `Success. ${mode} DCF block prepared at ${outputFile}. Template index ${chosen + 1}.`;
  } catch (err) {
    if (typeof Global !== 'undefined') Global.retvalue = false;
    // Remove a partial output only if this invocation created it.
    if (createdOutput) { try { require('fs').unlinkSync(outputFile); } catch (_) {} }
    return `Failure. MIGS transaction preparation failed: ${err.message}`;
  }
})
