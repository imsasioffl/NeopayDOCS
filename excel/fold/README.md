# MIGS DCF purchase, refund and reversal keyword

## What the attachments establish

The supplied `DCF_m_mpgs_256_4.4.3(4).pdf` describes a 256-byte **Mastercard Gateway Draft Capture File (DCF GEN4)**. The attached `MIGS.txt` and `MIGS_01.txt` each have a `6200` header, six `6220` transactions with accompanying scheme-specific records, and a `6240` trailer. The separate BASE II PDF is a Visa clearing format and is **not** the layout of these MIGS files.

| Business operation | `6220` MTI at 5-8 | Processing code at 29-34 | Source evidence |
| --- | --- | --- | --- |
| Purchase / sale | `0100` | starts `00` | Native samples in both files |
| Refund | `0100` | starts `20` | Native samples in both files |
| Purchase reversal | `0420` | starts `00` | Native samples in both files |

The reversal is **not** represented by a third transaction type code at position 29. In `MIGS.txt`, its `6220` differs from the corresponding purchase at MTI positions 6-7; its `6221`, `6223`/`6222`, `6228`, and `6290` child records are identical. `MIGS_01.txt` also contains native `0420` blocks, but none can be uniquely linked to a purchase in that same file by the triple PAN + STAN + RRN. The keyword correctly refuses to make that unproven link.

### Correct field positions (1-based, inclusive)

| Record | Bytes | Length | Meaning |
| --- | ---: | ---: | --- |
| `6220` | 5-8 | 4 | MTI |
| `6220` | 9-28 | 20 | PAN, left justified, space padded |
| `6220` | 29-34 | 6 | Processing code (prefix 29-30 is transaction type) |
| `6220` | **35-46** | **12** | Transaction amount in minor units |
| `6220` | 47-58 | 12 | Settlement amount (distinct field) |
| `6220` | 59-70 | 12 | Cardholder billing amount (distinct field) |
| `6220` | 81-86 | 6 | STAN |
| `6220` | 114-125 | 12 | RRN |
| `6220` | 126-131 | 6 | Authorization ID |
| `6220` | 134-141 | 8 | Terminal ID |
| `6220` | 142-156 | 15 | Card acceptor ID (DE 42) |
| `6220` | 188-193 | 6 | Original STAN (if populated) |
| `6220` | 194-197 | 4 | Original UTC date (if populated) |
| `6228` | 45-60 | 16 | MiGS merchant ID (separate from DE 42) |
| `6240` | 49-56 | 8 | Financial transaction count |

The earlier keyword's amount at 49-66 (18 digits), PAN at 9-24 (16 only), and `6228` MID width 12 were wrong. Do not reuse that version.

## Integration

Paste `MIGS_Prepare_Transaction.js` as the full Terra JavaScript keyword body. Its top-level value is the async function Terra invokes with `(page, reqElement, xpathval, testdata, timeoutsec, expect)`. The runtime must allow `fs`, `path` and `crypto` and read/write access to the specified local paths. `Global.retvalue` holds the generated path on success and `false` on failure. The returned status starts `Success.` or `Failure.`. `xpathval` is unused.

`SOURCE_FILE_PATH` is mandatory and should point to a **verified 256-byte DCF fixture** on the machine executing the keyword. `OUTPUT_PATH` is a folder or a new `.txt` filename. The keyword writes one complete native transaction block and updates the trailer count to one. It never overwrites an existing output file. `TEMPLATE_INDEX` is the 1-based index among `6220` blocks, optional; if omitted it selects the first matching business operation (and for reversal, the first one matching the required original reference).

### Purchase example

```json
{
  "SOURCE_FILE_PATH": "C:\\TerraData\\MIGS.txt",
  "OUTPUT_PATH": "C:\\TerraData\\GeneratedMIGS",
  "TRANSACTION_TYPE": "PURCHASE",
  "TEMPLATE_INDEX": 1,
  "CARD_NUMBER": "<YOUR_TEST_PAN>",
  "AMOUNT": "12.34",
  "BILLING_AMOUNT": "12.34",
  "MID": "001000352524",
  "TID": "TERM0001",
  "STAN": "123456",
  "RRN": "123456789012",
  "AUTH": "Q12345",
  "MIGS_TRANSACTION_NUMBER": "<UNIQUE_GATEWAY_REFERENCE>",
  "MIGS_ORDER_ID": "<UNIQUE_ORDER_ID>"
}
```

Replace angle-bracket values with real test values. For `MIGS_01.txt`, the native `6228` MiGS merchant ID can differ from DE 42. Supply `MIGS_MERCHANT_ID` explicitly when changing `MID` on such a block.

### Refund example

```json
{
  "SOURCE_FILE_PATH": "C:\\TerraData\\MIGS.txt",
  "OUTPUT_PATH": "C:\\TerraData\\GeneratedMIGS",
  "TRANSACTION_TYPE": "REFUND",
  "TEMPLATE_INDEX": 3,
  "CARD_NUMBER": "<YOUR_TEST_PAN>",
  "AMOUNT": "12.34",
  "BILLING_AMOUNT": "12.34",
  "MID": "001000352524",
  "TID": "TERM0001",
  "STAN": "123457",
  "RRN": "123456789013",
  "AUTH": "Q12346"
}
```

The refund template can carry scheme-specific information. Confirm any original payment links and refund authorization requirements with the receiving service before posting. The keyword does not fabricate them.

### Reversal example

This example is grounded in the paired purchase/reversal records in the supplied `MIGS.txt`. Use an original STAN/RRN from the source fixture, not the sample values below, when changing fixtures. Its PAN and amount remain those of the native matched reversal unless the supplied values match the original exactly.

```json
{
  "SOURCE_FILE_PATH": "C:\\TerraData\\MIGS.txt",
  "OUTPUT_PATH": "C:\\TerraData\\GeneratedMIGS",
  "TRANSACTION_TYPE": "REVERSAL",
  "ORIGINAL_STAN": "089127",
  "ORIGINAL_RRN": "624918089127"
}
```

For reversal, the keyword requires exactly one matching original purchase in the same source fixture, and a native reversal block matching its PAN, STAN and RRN. It preserves native child records and MiGS identifiers. The sample's `6220` original-STAN field 188-193 is zero even in native reversal blocks, so the keyword does not invent values there. A general reversal of an arbitrary externally posted purchase needs its original capture/authorization identifiers and a confirmed processor mapping; this fixture alone is insufficient.

## Limits before posting

The DCF specification explicitly describes a file **sent from Mastercard Gateway to acquirers/merchants** for transaction reporting and clearing. It does not specify that a NeoPay ad hoc service accepts DCF as its input, nor its filename, processing directory, validations, scheduling, or acknowledgement format. Validate the actual service input contract and run an approved sandbox dry run before assuming the output will post. Changes to PAN, amount or identifiers may conflict with untouched gateway, scheme, order and timestamp fields carried by the template; use a corresponding valid fixture and supply each changed dependent field only when its rule is known. This tool proves structural generation, not business acceptance or settlement.
