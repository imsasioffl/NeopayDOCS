module.exports = (async function (page, reqElement, xpathval, testdata, timeoutsec) {
try {
    const fs = require('fs');
    const timeoutMs = (parseInt(timeoutsec, 10) || 30) * 1000;

    // ---------------------------------------------------------------------
    // 1. Trigger the download of the settlement report via the dynamically
    //    resolved element (no hardcoded selector / file name).
    // ---------------------------------------------------------------------
    const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: timeoutMs }),
        page.locator(xpathval).click()
    ]);

    const downloadPath = await download.path();
    if (!downloadPath) {
        throw new Error(`Download did not complete within ${timeoutsec}s`);
    }

    const fileText = fs.readFileSync(downloadPath, 'utf8');

    // ---------------------------------------------------------------------
    // 2. Parse the fixed-width settlement report into transaction rows.
    //    Nothing about merchant id / terminal id / auth code / amount /
    //    card type / number of pages is hardcoded - rows are recognised
    //    purely by their structural shape.
    // ---------------------------------------------------------------------
    function parseSettlementRows(text) {
        const lines = text.split(/\r\n|\r|\n/);
        const rows = [];

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;                       // blank line
            if (/^=+$/.test(line)) continue;            // separator line
            if (/^Total\b/i.test(line)) continue;       // total/summary row
            if (/^REF:/i.test(line)) continue;          // report header
            if (/M\s*A\s*S\s*H\s*R\s*E\s*Q/i.test(line)) continue; // bank banner
            if (/DETAILED BATCH REPORT/i.test(line)) continue;
            if (/^IC\+\+/i.test(line)) continue;        // merchant/date banner

            const tokens = line.split(/\s+/);
            if (tokens.length < 10) continue;

            // A real transaction row always starts with a purely numeric
            // Merchant ID, and its 7th token is the alphabetic transaction
            // type code (PRCH / RFND / etc.) - this is enough to reject
            // every column-heading / metadata line dynamically.
            if (!/^\d+$/.test(tokens[0])) continue;
            const tranType = tokens[6];
            if (!/^[A-Z]{2,8}$/.test(tranType)) continue;

            // Locate the AUTH CODE (token 8, 0-indexed) then walk forward
            // to find the first "decimal" looking token - that is the
            // COMM RATE column. Everything between AUTH CODE and that
            // point is the CARD TYPE + CAPTURE MODE combination (this can
            // be one, two or three words, e.g. "JAYWAN MANUAL",
            // "VISA INTL MANUAL", "MASTER PR ELECTR").
            const authCode = tokens[8];
            let commRateIdx = -1;
            for (let i = 9; i < tokens.length; i++) {
                if (/^-?\d+\.\d{2}$/.test(tokens[i])) {
                    commRateIdx = i;
                    break;
                }
            }
            if (commRateIdx === -1 || commRateIdx + 1 >= tokens.length) continue;

            const cardType = tokens.slice(9, commRateIdx).join(' ');
            const amountToken = tokens[commRateIdx + 1];
            if (!/^-?\d+\.\d{2}$/.test(amountToken)) continue;

            rows.push({
                merchantId: tokens[0],
                terminalId: tokens[1],
                type: tranType.toUpperCase(),
                authCode: authCode,
                cardType: cardType.toUpperCase().replace(/\s+/g, ' ').trim(),
                amount: amountToken,
                raw: line,
                used: false
            });
        }

        return rows;
    }

    const actualRows = parseSettlementRows(fileText);

    // ---------------------------------------------------------------------
    // 3. Parse the pipe-delimited testdata (header row drives field order,
    //    nothing about column names or values is hardcoded).
    // ---------------------------------------------------------------------
    function parseTestData(data) {
        const raw = typeof data === 'string' ? data : String(data);
        const lines = raw.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l.length > 0);
        if (lines.length < 1) {
            throw new Error('testdata must contain at least a header row');
        }

        const header = lines[0].split('|').map(h => h.trim());
        const expected = [];

        for (let i = 1; i < lines.length; i++) {
            const values = lines[i].split('|').map(v => v.trim());
            const record = {};
            header.forEach((col, idx) => {
                record[col] = values[idx] !== undefined ? values[idx] : '';
            });
            expected.push(record);
        }

        return expected;
    }

    const expectedTransactions = parseTestData(testdata);

    if (expectedTransactions.length === 0) {
        throw new Error('testdata did not resolve to any transactions to validate');
    }

    // ---------------------------------------------------------------------
    // 4. Normalisation helpers
    // ---------------------------------------------------------------------
    function normAmount(val) {
        const n = parseFloat(val);
        return Number.isNaN(n) ? null : n;
    }

    function amountsEqual(a, b) {
        const na = normAmount(a);
        const nb = normAmount(b);
        if (na === null || nb === null) return false;
        return Math.abs(na - nb) < 0.005;
    }

    function fullMatch(expected, actual) {
        return (
            String(expected.MerchantID).trim() === actual.merchantId &&
            String(expected.TerminalID).trim() === actual.terminalId &&
            String(expected.TYPE).trim().toUpperCase() === actual.type &&
            String(expected.Authcode).trim() === actual.authCode &&
            String(expected.cardtype).trim().toUpperCase().replace(/\s+/g, ' ') === actual.cardType &&
            amountsEqual(expected.amount, actual.amount)
        );
    }

    // ---------------------------------------------------------------------
    // 5. Match every expected transaction against the parsed settlement
    //    rows. Auth Code is only used to locate *candidates* - the final
    //    decision always requires all six fields to agree, and every
    //    settlement row can only be consumed by one expected transaction
    //    (handles duplicate auth codes and duplicate expected rows).
    // ---------------------------------------------------------------------
    const results = [];
    let validatedCount = 0;

    expectedTransactions.forEach((expected, idx) => {
        const authCode = String(expected.Authcode).trim();

        // Candidates located purely via Auth Code, regardless of consumed state.
        const candidatesByAuth = actualRows.filter(r => r.authCode === authCode);

        if (candidatesByAuth.length === 0) {
            results.push({
                index: idx + 1,
                status: 'Failed',
                reason: 'Transaction not found in settlement file.',
                expected
            });
            return;
        }

        // Among candidates, look for an *unused* full match.
        const unusedFullMatch = candidatesByAuth.find(r => !r.used && fullMatch(expected, r));

        if (unusedFullMatch) {
            unusedFullMatch.used = true;
            validatedCount++;
            results.push({
                index: idx + 1,
                status: 'Validated',
                expected,
                actual: unusedFullMatch
            });
            return;
        }

        // A full match exists but every occurrence has already been consumed
        // -> this is a duplicate-count problem, not a field mismatch.
        const anyFullMatch = candidatesByAuth.some(r => fullMatch(expected, r));
        if (anyFullMatch) {
            const matchKey = (r) => `${r.merchantId}|${r.terminalId}|${r.type}|${r.authCode}|${r.cardType}|${normAmount(r.amount)}`;
            const key = matchKey({
                merchantId: String(expected.MerchantID).trim(),
                terminalId: String(expected.TerminalID).trim(),
                type: String(expected.TYPE).trim().toUpperCase(),
                authCode,
                cardType: String(expected.cardtype).trim().toUpperCase().replace(/\s+/g, ' '),
                amount: expected.amount
            });

            const expectedCount = expectedTransactions.filter(e => {
                return `${String(e.MerchantID).trim()}|${String(e.TerminalID).trim()}|${String(e.TYPE).trim().toUpperCase()}|${String(e.Authcode).trim()}|${String(e.cardtype).trim().toUpperCase().replace(/\s+/g, ' ')}|${normAmount(e.amount)}` === key;
            }).length;

            const actualCount = actualRows.filter(r => matchKey(r) === key).length;

            results.push({
                index: idx + 1,
                status: 'Failed',
                reason: `Duplicate transaction: not enough occurrences in settlement file. Expected count: ${expectedCount}, Actual count: ${actualCount}`,
                expected
            });
            return;
        }

        // Auth Code exists, but no candidate matches on all fields -> report
        // the exact mismatching fields against the closest candidate
        // (the first row sharing the Auth Code).
        const closest = candidatesByAuth[0];
        const mismatchedFields = [];
        if (String(expected.MerchantID).trim() !== closest.merchantId) mismatchedFields.push('MerchantID');
        if (String(expected.TerminalID).trim() !== closest.terminalId) mismatchedFields.push('TerminalID');
        if (String(expected.TYPE).trim().toUpperCase() !== closest.type) mismatchedFields.push('TYPE');
        if (String(expected.cardtype).trim().toUpperCase().replace(/\s+/g, ' ') !== closest.cardType) mismatchedFields.push('cardtype');
        if (!amountsEqual(expected.amount, closest.amount)) mismatchedFields.push('amount');

        results.push({
            index: idx + 1,
            status: 'Failed',
            reason: 'Transaction type and amount mismatch.',
            expected,
            actual: closest,
            mismatchedFields
        });
    });

    // ---------------------------------------------------------------------
    // 6. Build the consolidated report.
    // ---------------------------------------------------------------------
    const total = expectedTransactions.length;
    const failedCount = total - validatedCount;

    let report;
    if (failedCount === 0) {
        report =
`Batch settlement validation successful.

Total transactions: ${total}
Validated: ${validatedCount}
Failed: 0`;
    } else {
        const failureBlocks = results
            .filter(r => r.status === 'Failed')
            .map(r => {
                const lines = [`Transaction ${r.index}`, `Auth Code: ${r.expected.Authcode}`];

                if (r.reason === 'Transaction not found in settlement file.') {
                    lines.push('Status: Failed');
                    lines.push('Reason: Transaction not found in settlement file.');
                } else if (r.reason && r.reason.startsWith('Duplicate transaction')) {
                    lines.push('Status: Failed');
                    lines.push(`Reason: ${r.reason}`);
                } else {
                    lines.push(`Expected TYPE: ${r.expected.TYPE}`);
                    lines.push(`Expected Amount: ${r.expected.amount}`);
                    lines.push(`Actual TYPE: ${r.actual.type}`);
                    lines.push(`Actual Amount: ${r.actual.amount}`);
                    lines.push('Status: Failed');
                    lines.push('Reason: Transaction type and amount mismatch.');
                    lines.push('');
                    lines.push('Expected:');
                    lines.push(`MerchantID = ${r.expected.MerchantID}`);
                    lines.push(`TerminalID = ${r.expected.TerminalID}`);
                    lines.push(`TYPE       = ${r.expected.TYPE}`);
                    lines.push(`Authcode   = ${r.expected.Authcode}`);
                    lines.push(`cardtype   = ${r.expected.cardtype}`);
                    lines.push(`amount     = ${r.expected.amount}`);
                    lines.push('');
                    lines.push('Actual:');
                    lines.push(`MerchantID = ${r.actual.merchantId}`);
                    lines.push(`TerminalID = ${r.actual.terminalId}`);
                    lines.push(`TYPE       = ${r.actual.type}`);
                    lines.push(`Authcode   = ${r.actual.authCode}`);
                    lines.push(`cardtype   = ${r.actual.cardType}`);
                    lines.push(`amount     = ${r.actual.amount}`);
                    lines.push('');
                    lines.push('Mismatched fields:');
                    r.mismatchedFields.forEach(f => lines.push(f));
                }

                return lines.join('\n');
            })
            .join('\n\n');

        report =
`Batch settlement validation failed.

Total transactions: ${total}
Validated: ${validatedCount}
Failed: ${failedCount}

${failureBlocks}`;
    }

    return report;
}
catch (e) {
    return 'Failed.' + e.message;
}
});