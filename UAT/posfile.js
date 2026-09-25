/* 
 * POS 5.3 fixed-width file keyword: SALE, REFUND or SALE_AND_REFUND.
 * Uses a complete embedded sale-file template and writes a new file.
 *
 * Required testdata:
 * {
 *   "TRANSACTION_MODE": "SALE_AND_REFUND",
 *   "CardNumber": "4413740000047278",
 *   "MID": "001000353498",
 *   "TID": "10120124",
 *   "AMOUNT": "906.00",
 *   "OUTPUT_PATH": "C:\\Documents\\GeneratedPOS"
 * }
 *
 * Supported example cards:
 *
 * VISA ON-US
 * 4198682424200664
 *
 * VISA OFF-US
 * 4698682424200664
 *
 * VISA CREDIT - LOCAL SWITCH
 * 4413740000047278
 *
 * VISA DEBIT ON-US
 * 4085658927194691
 *
 * MASTER ON-US
 * 5241361147145886
 *
 * MASTER OFF-US
 * 5123450000000008
 *
 * MASTER - LOCAL SWITCH
 * 5204720001000013
 */

(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  try {
    const fs = require("fs");
    const path = require("path");
    const crypto = require("crypto");

    // ------------------------------------------------------------
    // Parse test data
    // ------------------------------------------------------------

    const data =
      typeof testdata === "string"
        ? JSON.parse(testdata)
        : testdata;

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      throw new Error(
        "testdata must be a JSON object or valid JSON string"
      );
    }

    const value = (...keys) => {
      for (const key of keys) {
        if (
          data[key] !== undefined &&
          data[key] !== null &&
          String(data[key]).trim() !== ""
        ) {
          return String(data[key]).trim();
        }
      }

      return "";
    };

    // ------------------------------------------------------------
    // Inputs
    // ------------------------------------------------------------

    const mode = (
      value(
        "TRANSACTION_MODE",
        "MODE",
        "transactionMode"
      ) || "SALE_AND_REFUND"
    ).toUpperCase();

    const cardNumber = value(
      "CardNumber",
      "CARD_NUMBER",
      "CARD_NO",
      "cardNumber",
      "PAN"
    ).replace(/\s+/g, "");

    const mid = value(
      "MID",
      "MERCHANT_ID",
      "merchantId"
    );

    const tid = value(
      "TID",
      "TERMINAL_ID",
      "terminalId"
    );

    const amountInput = value(
      "AMOUNT",
      "amount"
    );

    // ------------------------------------------------------------
    // Input validation
    // ------------------------------------------------------------

    if (
      !new Set([
        "SALE",
        "REFUND",
        "SALE_AND_REFUND"
      ]).has(mode)
    ) {
      throw new Error(
        "TRANSACTION_MODE must be SALE, REFUND, or SALE_AND_REFUND"
      );
    }

    // POS PAN field width = 19.
    // Do NOT perform Luhn validation because UAT/test PANs
    // may intentionally use synthetic card numbers.
    if (!/^\d{13,19}$/.test(cardNumber)) {
      throw new Error(
        "CardNumber must contain 13 to 19 numeric digits"
      );
    }

    if (!/^\d{12}$/.test(mid)) {
      throw new Error(
        "MID must contain exactly 12 digits"
      );
    }

    if (!/^[A-Za-z0-9]{8}$/.test(tid)) {
      throw new Error(
        "TID must contain exactly 8 alphanumeric characters"
      );
    }

    if (!/^\d+(?:\.\d{1,2})?$/.test(amountInput)) {
      throw new Error(
        "AMOUNT must be non-negative and have no more than 2 decimal places"
      );
    }

    // ------------------------------------------------------------
    // Amount conversion
    // ------------------------------------------------------------
    // Example:
    // 906.00
    // => 90600
    //
    // Avoid floating-point conversion.

    const parts = amountInput.split(".");

    const whole =
      parts[0].replace(/^0+(?=\d)/, "") || "0";

    const cents =
      (parts[1] || "").padEnd(2, "0");

    const minor =
      (whole + cents).replace(/^0+(?=\d)/, "") || "0";

    if (minor.length > 12) {
      throw new Error(
        "AMOUNT exceeds the 12-digit TX amount limit"
      );
    }

    const txAmount =
      minor.padStart(12, "0");

    const btAmount =
      minor.padStart(14, "0");

    const ftAmount =
      minor.padStart(16, "0");

    // ------------------------------------------------------------
    // Random digit generator
    // ------------------------------------------------------------

    const randomDigits = (length) => {
      let result = "";

      while (result.length < length) {
        result += String(
          crypto.randomInt(0, 1000000000)
        ).padStart(9, "0");
      }

      return result.slice(0, length);
    };

    // ------------------------------------------------------------
    // Fixed-width replacement utility
    // ------------------------------------------------------------

    const replaceRange = (
      line,
      start,
      end,
      replacement,
      label
    ) => {

      const width =
        end - start + 1;

      if (line.length < end) {
        throw new Error(
          label +
          ": record length " +
          line.length +
          " is shorter than position " +
          end
        );
      }

      if (replacement.length !== width) {
        throw new Error(
          label +
          " must be exactly " +
          width +
          " characters"
        );
      }

      return (
        line.slice(0, start - 1) +
        replacement +
        line.slice(end)
      );
    };

    // ------------------------------------------------------------
    // Format PAN into fixed POS field
    // ------------------------------------------------------------
    //
    // PAN positions : 7-25
    // Width         : 19
    //
    // Example:
    //
    // 4413740000047278
    //
    // becomes:
    //
    // "4413740000047278   "
    //

    const formattedCardNumber =
      cardNumber.padEnd(19, " ");

    // ------------------------------------------------------------
    // Fixed POS 5.3 template
    // ------------------------------------------------------------

    const originalLines = [

      "FHONLINE ELECTR. DC20260830198573 12056820260831",

      "BH00012608317842001000353498   LEGAL8360                          AE              5031000001                         ",

      "TXVO014698682424200664   000231082608311036590000000000000000090600000000000000078551000044598410137501001538041011000000007390741284807100000000000000000000000000000    784                                                                  784D00000000019 00000 00000000260831E068C878422809833B8B0CCF40004002015A3E276BC72D69B0112000000000003A000000         0 10011203A00000                    0                               F0E3F865038200003030000000000200784000000000000   0                                                               000                                                                                                                                               201000000000010000000000000000000000        000000000000000000000000000000000000000000000000           454899     00000454899                  261947-91014                             00000000000POSISRC       30450                    000000000000000000000000                                          00000000                                                  0000091014                                        784                                N001000353498   10120124                        0    MBCSNK001000353498                       Y                      10",

      "ISVI070100825063659I12006103659I130040825I150040825I19003784I22003071I2500200I3900200I43040LEGAL8360      AE                     AEI520010I60012041011000000",

      "BT000100000000000009060000000000000000000001",

      "FT000100000100000000000906000000000000000000000001000000001"
    ];

    const eol = "\r\n";

    // ------------------------------------------------------------
    // Find template records
    // ------------------------------------------------------------

    const findUnique = (type) => {

      const matches =
        originalLines.filter(
          line => line.slice(0, 2) === type
        );

      if (matches.length !== 1) {
        throw new Error(
          "Template must contain exactly one " +
          type +
          " record; found " +
          matches.length
        );
      }

      return matches[0];
    };

    let fh = findUnique("FH");
    let bh = findUnique("BH");

    const templateTx =
      findUnique("TX");

    const templateIs =
      findUnique("IS");

    let bt = findUnique("BT");
    let ft = findUnique("FT");

    // ------------------------------------------------------------
    // FH
    // ------------------------------------------------------------

    fh = replaceRange(
      fh,
      26,
      29,
      randomDigits(4),
      "FH random number"
    );

    // ------------------------------------------------------------
    // BH - Merchant ID
    // ------------------------------------------------------------

    bh = replaceRange(
      bh,
      17,
      28,
      mid,
      "BH MID"
    );

    // ------------------------------------------------------------
    // Build TX record
    // ------------------------------------------------------------

    const buildTx = (kind) => {

      const isSale =
        kind === "SALE";

      let tx =
        templateTx;

      // --------------------------------------------------------
      // TX record identifier
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        4,
        4,
        "O",
        kind + " transaction identifier"
      );

      // --------------------------------------------------------
      // Transaction code
      //
      // 01 = SALE
      // 09 = REFUND
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        5,
        6,
        isSale ? "01" : "09",
        kind + " transaction code"
      );

      // --------------------------------------------------------
      // CARD NUMBER / PAN
      //
      // POSITIONS : 7-25
      // LENGTH    : 19
      //
      // Example:
      //
      // Input
      // 4413740000047278
      //
      // Written as
      // 4413740000047278___
      //
      // where "_" represents spaces.
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        7,
        25,
        formattedCardNumber,
        kind + " CardNumber"
      );

      // --------------------------------------------------------
      // Transaction amount
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        56,
        67,
        txAmount,
        kind + " transaction amount"
      );

      // --------------------------------------------------------
      // Reversed amount
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        68,
        79,
        "0".repeat(12),
        kind + " reversed amount"
      );

      // --------------------------------------------------------
      // Authorization Code
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        80,
        85,
        randomDigits(6),
        kind + " authorization code"
      );

      // --------------------------------------------------------
      // Voucher/reference number
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        86,
        95,
        randomDigits(10),
        kind + " reference number"
      );

      // --------------------------------------------------------
      // Terminal ID
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        96,
        103,
        tid,
        kind + " terminal ID"
      );

      // --------------------------------------------------------
      // STAN
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        104,
        109,
        randomDigits(6),
        kind + " STAN"
      );

      // --------------------------------------------------------
      // MID occurrence #1
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        1129,
        1140,
        mid,
        kind + " MID-1"
      );

      // --------------------------------------------------------
      // TID embedded occurrence
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        1144,
        1151,
        tid,
        kind + " embedded TID"
      );

      // --------------------------------------------------------
      // MID occurrence #2
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        1187,
        1198,
        mid,
        kind + " MID-2"
      );

      // --------------------------------------------------------
      // Processing code
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        262,
        267,
        isSale
          ? "000000"
          : "200000",
        kind + " processing code"
      );

      // --------------------------------------------------------
      // Online transaction type
      // --------------------------------------------------------

      tx = replaceRange(
        tx,
        688,
        699,
        isSale
          ? "000000000010"
          : "000000000018",
        kind + " online transaction type"
      );

      return tx;
    };

    // ------------------------------------------------------------
    // Generate transaction records
    // ------------------------------------------------------------

    const transactionLines = [];

    if (
      mode === "SALE" ||
      mode === "SALE_AND_REFUND"
    ) {
      transactionLines.push(
        buildTx("SALE"),
        templateIs
      );
    }

    if (
      mode === "REFUND" ||
      mode === "SALE_AND_REFUND"
    ) {
      transactionLines.push(
        buildTx("REFUND"),
        templateIs
      );
    }

    // ------------------------------------------------------------
    // Calculate trailer counts
    // ------------------------------------------------------------

    const debitCount =
      mode === "REFUND"
        ? 0
        : 1;

    const creditCount =
      mode === "SALE"
        ? 0
        : 1;

    const txCount =
      debitCount +
      creditCount;

    // One IS record for every TX record.
    const addendumCount =
      txCount;

    // ------------------------------------------------------------
    // BT
    // ------------------------------------------------------------

    bt = replaceRange(
      bt,
      3,
      6,
      String(debitCount).padStart(4, "0"),
      "BT debit count"
    );

    bt = replaceRange(
      bt,
      7,
      10,
      String(creditCount).padStart(4, "0"),
      "BT credit count"
    );

    bt = replaceRange(
      bt,
      11,
      24,
      debitCount
        ? btAmount
        : "0".repeat(14),
      "BT debit amount"
    );

    bt = replaceRange(
      bt,
      25,
      38,
      creditCount
        ? btAmount
        : "0".repeat(14),
      "BT credit amount"
    );

    bt = replaceRange(
      bt,
      39,
      44,
      String(addendumCount).padStart(6, "0"),
      "BT non-monetary count"
    );

    // ------------------------------------------------------------
    // FT
    // ------------------------------------------------------------

    ft = replaceRange(
      ft,
      3,
      6,
      "0001",
      "FT batch count"
    );

    ft = replaceRange(
      ft,
      7,
      12,
      String(txCount).padStart(6, "0"),
      "FT TX count"
    );

    ft = replaceRange(
      ft,
      13,
      28,
      debitCount
        ? ftAmount
        : "0".repeat(16),
      "FT debit amount"
    );

    ft = replaceRange(
      ft,
      29,
      44,
      creditCount
        ? ftAmount
        : "0".repeat(16),
      "FT credit amount"
    );

    ft = replaceRange(
      ft,
      45,
      50,
      "000001",
      "FT batch reference count"
    );

    ft = replaceRange(
      ft,
      51,
      59,
      String(txCount).padStart(9, "0"),
      "FT TX reference count"
    );

    // ------------------------------------------------------------
    // Final output
    // ------------------------------------------------------------

    const outputLines = [
      fh,
      bh,
      ...transactionLines,
      bt,
      ft
    ];

    const stamp =
      new Date()
        .toISOString()
        .replace(/[-:TZ.]/g, "")
        .slice(0, 14);

    const requestedOutput =
      value(
        "OUTPUT_PATH",
        "outputPath"
      );

    let outputFile;

    if (!requestedOutput) {

      outputFile = path.join(
        process.cwd(),
        "POS53_" +
        mode +
        "_" +
        stamp +
        ".txt"
      );

    } else if (
      path.extname(requestedOutput)
        .toLowerCase() === ".txt"
    ) {

      outputFile =
        requestedOutput;

    } else {

      outputFile = path.join(
        requestedOutput,
        "POS53_" +
        mode +
        "_" +
        stamp +
        ".txt"
      );
    }

    fs.mkdirSync(
      path.dirname(outputFile),
      {
        recursive: true
      }
    );

    fs.writeFileSync(
      outputFile,
      outputLines.join(eol) + eol,
      "utf8"
    );

    // ------------------------------------------------------------
    // Read generated values for return message
    // ------------------------------------------------------------

    const generated =
      outputLines
        .filter(
          line => line.startsWith("TX")
        )
        .map(tx => ({
          type: tx.slice(3, 6),

          cardNumber:
            tx.slice(6, 25).trim(),

          authCode:
            tx.slice(79, 85),

          referenceNumber:
            tx.slice(85, 95),

          terminalId:
            tx.slice(95, 103),

          stan:
            tx.slice(103, 109)
        }));

    // ------------------------------------------------------------
    // Global return value
    // ------------------------------------------------------------

    global.retvalue =
      outputFile;

    return (
      "Success : POS 5.3 " +
      mode +
      " file created" +

      " | FILE_PATH=" +
      outputFile +

      " | CARD_NUMBER=" +
      cardNumber +

      " | TX_COUNT=" +
      txCount +

      " | TRANSACTIONS=" +
      JSON.stringify(generated)
    );

  } catch (err) {

    return (
      "Failure : " +
      err.message
    );
  }
});
