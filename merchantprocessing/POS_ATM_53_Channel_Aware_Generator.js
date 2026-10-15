/*
 * POS 5.3 fixed-width generator: POS PURCHASE/REFUND/REVERSAL and ATM WITHDRAWAL/WITHDRAWAL_REVERSAL.
 * No source/template file is read; the validated POS 5.3 records are embedded.
 *
 * Required common inputs:
 * MID, TID, MCC, SRC_CURRENCY_CODE, DEST_CURRENCY_CODE, OUTPUT_PATH
 *
 * Required transaction inputs:
 * TRANSACTION_TYPE, PAYMENT_SCHEME, CARD_NUMBER, AMOUNT
 * AMOUNT/REVERSAL_AMOUNT accept plain or comma-grouped values. Extra decimal
 * places are rounded half-up using CURRENCY_DECIMALS.
 *
 * REVERSAL / WITHDRAWAL_REVERSAL inherit original AUTH_CODE, STAN and RRN.
 * CHANNEL chooses POS or ATM TX/IS layout. ATM uses TXVO04/TXVR04 and ATMSRC.
 * ATM CF_RECORD must be supplied if a real EMV CF line is needed.
 * For production EMV transactions, supply actual CF_RECORD per ATM transaction;
 * a sample CF is not a valid card-generated cryptogram.
 * REVERSAL_AMOUNT is optional and defaults to AMOUNT for both reversal types.
 *
 * Optional routing/detail inputs (top-level or per transaction):
 * LOCAL_SWITCH, AUTHORIZATION_DESTINATION, PAYMENT_SYSTEM_INDICATOR,
 * ORIGINATORS_NAME, ONLINE_PIN_PRESENCE, AUTHORIZATION_MID and EDC_FLAG.
 * EDC_FLAG defaults to Y (to be captured). Valid overrides are Y, A, O, H,
 * G or a single blank, as defined by the POS 5.3 layout.
 *
 * PAYMENT_SCHEME: VISA, MASTERCARD (MASTER/MC), MAESTRO, JCB, CUP,
 *                 MERCURY or NPCI
 */
(async function (page, reqElement, xpathval, testdata, timeoutsec, expect) {
  try {
    const fs = require("fs");
    const path = require("path");
    const crypto = require("crypto");

    const data = typeof testdata === "string" ? JSON.parse(testdata) : testdata;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("testdata must be a JSON object or a valid JSON string");
    }

    const pick = (object, keys, fallback = "") => {
      for (const key of keys) {
        if (object[key] !== undefined && object[key] !== null && String(object[key]).trim() !== "") {
          return String(object[key]).trim();
        }
      }
      return fallback;
    };

    const randomDigits = (length) => {
      let result = "";
      while (result.length < length) {
        result += String(crypto.randomInt(0, 1000000000)).padStart(9, "0");
      }
      return result.slice(0, length);
    };

    const replaceRange = (line, start, end, replacement, label) => {
      const width = end - start + 1;
      if (line.length < end) {
        throw new Error(label + ": record length " + line.length + " is shorter than position " + end);
      }
      if (replacement.length !== width) {
        throw new Error(label + " must be exactly " + width + " characters");
      }
      return line.slice(0, start - 1) + replacement + line.slice(end);
    };

    const validateDigits = (value, min, max, label) => {
      const regex = new RegExp("^\\d{" + min + "," + max + "}$");
      if (!regex.test(value)) {
        const expected = min === max ? "exactly " + min : min + " to " + max;
        throw new Error(label + " must contain " + expected + " digits");
      }
    };

    const parseOptionalBoolean = (value, label) => {
      const normalized = String(value === undefined || value === null ? "" : value)
        .trim().toUpperCase();
      if (["", "FALSE", "NO", "N", "0", "SCHEME", "INTERNATIONAL"].includes(normalized)) return false;
      if (["TRUE", "YES", "Y", "1", "LOCAL"].includes(normalized)) return true;
      throw new Error(label + " must be true/false, yes/no, 1/0, or local/scheme");
    };

    const parseBusinessDate = (input) => {
      const raw = input || new Date().toISOString().slice(0, 10);
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
      if (!match) throw new Error("BUSINESS_DATE must use YYYY-MM-DD format");
      const check = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
      if (
        check.getUTCFullYear() !== Number(match[1]) ||
        check.getUTCMonth() !== Number(match[2]) - 1 ||
        check.getUTCDate() !== Number(match[3])
      ) {
        throw new Error("BUSINESS_DATE is not a valid calendar date");
      }
      return {
        yyyyMMdd: match[1] + match[2] + match[3],
        yyMMdd: match[1].slice(2) + match[2] + match[3],
        mmdd: match[2] + match[3]
      };
    };

    const formatMinor = (minor, decimals) => {
      if (decimals === 0) return minor.toString();
      const digits = minor.toString().padStart(decimals + 1, "0");
      return digits.slice(0, -decimals) + "." + digits.slice(-decimals);
    };

    const parseAmount = (amount, decimals, label) => {
      let raw = String(amount === undefined || amount === null ? "" : amount).trim();
      if (raw.startsWith("+")) raw = raw.slice(1);

      // Accept 1000, 1000.5, .50, 1,000.50 and Indian grouping such as 1,00,000.50.
      if (!(/^(?:\d[\d,]*)(?:\.\d*)?$/.test(raw) || /^\.\d+$/.test(raw))) {
        throw new Error(label + " must be a non-negative number; comma grouping and decimals are allowed");
      }

      const parts = raw.split(".");
      let groupedWhole = parts[0] || "0";
      const fractionInput = parts[1] || "";
      if (groupedWhole.includes(",")) {
        const internationalGrouping = /^\d{1,3}(?:,\d{3})+$/.test(groupedWhole);
        const indianGrouping = /^\d{1,3}(?:,\d{2})*,\d{3}$/.test(groupedWhole);
        if (!internationalGrouping && !indianGrouping) {
          throw new Error(label + " contains invalid comma grouping");
        }
      }

      const whole = groupedWhole.replace(/,/g, "").replace(/^0+(?=\d)/, "") || "0";
      const keptFraction = decimals === 0
        ? ""
        : fractionInput.slice(0, decimals).padEnd(decimals, "0");
      let minor = BigInt((whole + keptFraction).replace(/^0+(?=\d)/, "") || "0");

      // Half-up rounding: 100.005 becomes 100.01 when decimals=2.
      const roundingDigit = fractionInput.length > decimals ? fractionInput[decimals] : "0";
      if (roundingDigit >= "5") minor += 1n;

      return { minor, normalized: formatMinor(minor, decimals) };
    };

    const fixedNumber = (number, width, label) => {
      const text = number.toString();
      if (text.length > width) throw new Error(label + " exceeds the " + width + "-digit limit");
      return text.padStart(width, "0");
    };

    const updateIsTag = (record, wantedTag, newValue) => {
      let cursor = 3;
      let output = record.slice(0, 3);
      let found = false;
      while (cursor < record.length) {
        const tagLength = record[cursor] === "J" ? 7 : 3;
        if (cursor + tagLength + 3 > record.length) throw new Error("Invalid IS structure");
        const tag = record.slice(cursor, cursor + tagLength);
        const lengthText = record.slice(cursor + tagLength, cursor + tagLength + 3);
        if (!/^\d{3}$/.test(lengthText)) throw new Error("Invalid IS length for tag " + tag);
        const length = Number(lengthText);
        const valueStart = cursor + tagLength + 3;
        const valueEnd = valueStart + length;
        if (valueEnd > record.length) throw new Error("IS data overruns record for tag " + tag);
        let tagValue = record.slice(valueStart, valueEnd);
        if (tag === wantedTag) {
          if (newValue.length !== length) throw new Error(wantedTag + " must remain " + length + " characters");
          tagValue = newValue;
          found = true;
        }
        output += tag + lengthText + tagValue;
        cursor = valueEnd;
      }
      if (!found) throw new Error("Required IS tag " + wantedTag + " is missing");
      return output;
    };

    const schemeAliases = {
      VISA: "V", V: "V",
      // POS 5.3 samples: E + MCCSNK = Mastercard; M + MDCSNK = Maestro.
      MASTERCARD: "E", MASTER: "E", MC: "E",
      MASTERCARD_EUROPE: "E", MASTER_EUROPE: "E", EUROPE: "E", E: "E",
      MAESTRO: "M", MASTRO: "M", M: "M",
      JCB: "J", J: "J",
      CUP: "C", UNIONPAY: "C", C: "C",
      MERCURY: "Y", Y: "Y",
      NPCI: "Q", QR: "Q", Q: "Q"
    };

    const schemeSettings = {
      V: { name: "VISA", authDestination: "VSASNK" },
      E: { name: "MASTERCARD", authDestination: "MCCSNK" },
      M: { name: "MAESTRO", authDestination: "MDCSNK" },
      J: { name: "JCB", authDestination: "JCBSNK" },
      C: { name: "CUP", authDestination: "CUPSNK" },
      Y: { name: "MERCURY", authDestination: "MERSNK" },
      Q: { name: "NPCI", authDestination: "NPCISN" }
    };

    // The seven supplied scheme samples are byte-identical after replacing
    // scheme indicator, PAN, auth/RRN and authorization destination. One
    // canonical template is therefore sufficient and prevents drift.
    const template = {
      fh: "FHONLINE ELECTR. DC20260915161243 21237320260915",
      bh: "BH00012609157842001000352581   LEGAL8360                          AE              3067000001                         ",
      tx: "TXEO015153415380401137   000230122609031019220000000000000000004000000000000000881999000045035210137501001846041011000000016643100352505100000000000000000000000000000    784                                                                  784D00000000019 00000 00000000260903E0F8C87842280983376CB76F6003E3900C3ED6FC4B51F933F0112008004800003A0B8020         0 10011203A0B802                    0                               B3823787808800000601000000000100784000000000000   0                                                               000                                                                                                                                               226000000000010000000000000000000000        000000000000000000000000000000000000000000000000           784454899  00000454899               2662274-1263229                             00000000000POSISRC       30671                    000000000000000000000000                                          00000000                                                  0001263229                                        784                                N001000352581   10056786                        0    MCCSNK001000352581                       R                      10",
      is: "ISEI070100903061922I12006101922I130040903I150040825I19003784I22003051I2500200I3900200I43040LEGAL8360      AE                     AEI520011I60012041011000000",
      bt: "BT000700140000000002800000000000056000000021",
      // Supplied sample omitted one digit from FT field 7 (positions 51-59).
      // Keep the documented 59-character FT layout.
      ft: "FT000100002100000000000280000000000000056000000001000000210"
    };

    // ATM layouts taken directly from the supplied ATM withdrawal/reversal sample.
    const atmTemplates = {
      withdrawTx: "TXVO044600312460515930   00023108260827130113000000000000000005000000000000000016366500047142801000ABCD002301241009000000100004714280505100000000000000000000000000000    784                                                                  784S00000000018 00000 0100000126082760402078400000000959560B900823900D2200A06986254120112800004800003A0B8000         0 10011203A0B800                    0                               239ABBF3038200003030000000050000784000000000000   0                                                               000                                                                                                                                               201000000000004000000000000000000000        000000000000000000000000000000000000000000000000           454899     06111111118                  263960-91932                             00000000000ATMSRC        60111                    000000000000000000000000                                          00000000                                                  0000091932                                        784                                N10016798       1000ABCD                        0    MBCSNK10016798                           R                      10",
      reversalTx: "TXVR044600312460515930   00023108260827130804000000000000000002000000000002000011489600047142841000ABCD002303241009000000100004714284505100000000000000000000000000000    784                                                                  784S00000000018 00000 01000000000000000000000        000000000   39007BFDAB42AF1E11530 0 0         0       0         0 10                                0000000000000000000000000000000000000000000000000000000000000000000000000000000   0                                                               000                                                                                                                                               201000000000004000000000000000000000        000000000000000000000000000000000000000000000000           454899     06111111118                  263972-91936                             00000000000ATMSRC        60111                    000000000000000000000000                                          00000000                                                  0000000000      9603     91936                    784                                N10016798       1000ABCD                        0    MBCSNK10016798                           R                      10",
      withdrawIs: "ISVI070100827090113I12006130113I130040827I150040813I19003784I22003051I2500200I3900200I43040MASHREQBANK  LAB-000007DUBAI          AEI520011I60012241009000000",
      reversalIs: "ISVI070100827090900I12006130804I130040827I150040813I19003784I22003051I2500200I3900200I43040MASHREQBANK  LAB-000007DUBAI          AEI520011I60012241009000000"
    };
    const validateCf = (value) => {
      if (!/^CF[0-9]{3}[0-9A-F]+$/i.test(value)) throw new Error("CF_RECORD must be a CF record containing a 3-digit length and hex payload");
      const declared = Number(value.slice(2,5));
      if (declared !== value.length - 5) throw new Error("CF_RECORD length does not match its payload");
      return value.toUpperCase();
    };

    const mid = pick(data, ["MID", "MERCHANT_ID", "merchantId"]);
    const tid = pick(data, ["TID", "TERMINAL_ID", "terminalId"]);
    const srcCurrency = pick(data, ["SRC_CURRENCY_CODE", "SOURCE_CURRENCY_CODE", "SRC_CURRENCY"]);
    const destCurrency = pick(data, ["DEST_CURRENCY_CODE", "DESTINATION_CURRENCY_CODE", "DES_CURRENCY", "DEST_CURRENCY"]);
    const mcc = pick(data, ["MCC", "MERCHANT_CATEGORY_CODE"]);
    const decimalsText = pick(data, ["CURRENCY_DECIMALS", "DECIMALS"], "2");
    const businessDate = parseBusinessDate(pick(data, ["BUSINESS_DATE", "DATE"]));
    const defaultLocalSwitch = pick(data, ["LOCAL_SWITCH"], "false");
    const defaultPaymentIndicator = pick(data, ["PAYMENT_SYSTEM_INDICATOR", "PSI"]);
    const defaultAuthorizationDestination = pick(data, ["AUTHORIZATION_DESTINATION", "AUTH_DESTINATION"]);
    const defaultOriginatorsName = pick(data, ["ORIGINATORS_NAME", "ORIGINATOR_NAME"]);
    const defaultOnlinePinPresence = pick(data, ["ONLINE_PIN_PRESENCE", "PIN_PRESENCE"], "1");
    const defaultAuthorizationMid = pick(data, ["AUTHORIZATION_MID", "AUTH_MERCHANT_ID"], mid);
    const defaultEdcFlag = data.EDC_FLAG !== undefined && data.EDC_FLAG !== null
      ? String(data.EDC_FLAG)
      : "Y";

    validateDigits(mid, 1, 15, "MID");
    if (!/^[A-Za-z0-9]{8}$/.test(tid)) throw new Error("TID must contain exactly 8 alphanumeric characters");
    validateDigits(srcCurrency, 3, 3, "SRC_CURRENCY_CODE");
    validateDigits(destCurrency, 3, 3, "DEST_CURRENCY_CODE");
    validateDigits(mcc, 4, 4, "MCC");
    if (!/^[0-3]$/.test(decimalsText)) throw new Error("CURRENCY_DECIMALS must be 0, 1, 2, or 3");
    const decimals = Number(decimalsText);

    const inputTransactions = Array.isArray(data.TRANSACTIONS) ? data.TRANSACTIONS : [data];
    if (inputTransactions.length === 0) throw new Error("At least one transaction is required");
    if (inputTransactions.length > 9999) throw new Error("Maximum 9999 transactions are allowed per batch");

    /*
     * Transaction testdata rules:
     * 1. PURCHASE is a complete transaction and becomes the source transaction.
     * 2. REVERSAL can contain only { "TRANSACTION_TYPE": "REVERSAL" }.
     *    It inherits the complete data of the most recent PURCHASE and creates
     *    a reversal using the purchase's PAN, amount, scheme, MID/TID, etc.
     *    AUTH_CODE/STAN/RRN are also inherited from the generated PURCHASE.
     * 3. REFUND is always an independent transaction and must contain its own
     *    transaction data (including CARD_NUMBER and AMOUNT).
     *
     * A REVERSAL without a preceding PURCHASE is rejected because there is no
     * original transaction from which the reversal can be created.
     */
    let lastPurchaseSource = null;
    let lastWithdrawalSource = null;
    const normalizedTransactions = inputTransactions.map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error("TRANSACTIONS[" + index + "] must be a JSON object");
      }

      const requestedType = pick(item, ["TRANSACTION_TYPE", "TYPE", "transactionType"]).toUpperCase();

      const normalizedRequestedType = requestedType === "WITHDRAW" || requestedType === "CASH_WITHDRAWAL" ? "WITHDRAWAL" : requestedType;
      if (normalizedRequestedType === "WITHDRAWAL_REVERSAL" || normalizedRequestedType === "WITHDRAWAL REVERSAL") {
        if (!lastWithdrawalSource) throw new Error("WITHDRAWAL_REVERSAL requires a preceding WITHDRAWAL");
        const reversal = Object.assign({}, lastWithdrawalSource, item, { TRANSACTION_TYPE: "WITHDRAWAL_REVERSAL" });
        if (item.CF_RECORD === undefined) delete reversal.CF_RECORD;
        return reversal;
      }
      if (requestedType === "REVERSAL") {
        if (!lastPurchaseSource) {
          throw new Error(
            "TRANSACTIONS[" + index + "] REVERSAL requires a preceding PURCHASE transaction"
          );
        }

        // REVERSAL testdata may contain only TRANSACTION_TYPE.
        // Merge only the purchase source; any explicitly supplied reversal
        // overrides are retained.
        return Object.assign({}, lastPurchaseSource, item, {
          TRANSACTION_TYPE: "REVERSAL"
        });
      }

      const normalized = Object.assign({}, item);

      if (["PURCHASE", "SALE", "WITHDRAWAL", "WITHDRAW", "CASH_WITHDRAWAL"].includes(requestedType)) {
        // Fix the original's AUTH_CODE/STAN/RRN now (supplied or generated) so a
        // following REVERSAL inherits the same values.
        normalized.AUTH_CODE = pick(normalized, ["AUTH_CODE", "AUTH", "auth"]) || randomDigits(6);
        normalized.STAN      = pick(normalized, ["STAN", "stan"]) || randomDigits(6);
        normalized.RRN       = pick(normalized, ["RRN", "rrn"]) || (businessDate.yyMMdd + randomDigits(6));
        if (["WITHDRAWAL", "WITHDRAW", "CASH_WITHDRAWAL"].includes(requestedType)) {
          normalized.TRANSACTION_TYPE = "WITHDRAWAL";
          lastWithdrawalSource = Object.assign({}, normalized);
        } else {
          lastPurchaseSource = Object.assign({}, normalized);
        }
      }

      return normalized;
    });

    const now = new Date();
    const hhmmss = String(now.getUTCHours()).padStart(2, "0") +
      String(now.getUTCMinutes()).padStart(2, "0") +
      String(now.getUTCSeconds()).padStart(2, "0");
    const mid15 = mid.padEnd(15, " ");

    let fh = template.fh;
    fh = replaceRange(fh, 20, 34, businessDate.yyyyMMdd + hhmmss + randomDigits(1), "FH file reference");
    fh = replaceRange(fh, 35, 40, randomDigits(6), "FH tape number");
    fh = replaceRange(fh, 41, 48, businessDate.yyyyMMdd, "FH creation date");

    let bh = template.bh;
    bh = replaceRange(bh, 7, 12, businessDate.yyMMdd, "BH batch date");
    bh = replaceRange(bh, 13, 15, destCurrency, "BH destination currency");
    bh = replaceRange(bh, 16, 16, String(decimals), "BH currency decimals");
    bh = replaceRange(bh, 17, 31, mid15, "BH MID");
    bh = replaceRange(bh, 83, 86, mcc, "BH MCC");

    let debitCount = 0;
    let creditCount = 0;
    let debitMinor = 0n;
    let creditMinor = 0n;
    const transactionLines = [];
    const generated = [];

    for (let index = 0; index < normalizedTransactions.length; index++) {
      const item = normalizedTransactions[index];

      let type = pick(item, ["TRANSACTION_TYPE", "TYPE", "transactionType"]).toUpperCase();
      if (type === "SALE") type = "PURCHASE";
      if (type === "WITHDRAW" || type === "CASH_WITHDRAWAL") type = "WITHDRAWAL";
      if (!new Set(["PURCHASE", "REFUND", "REVERSAL", "WITHDRAWAL", "WITHDRAWAL_REVERSAL"]).has(type)) {
        throw new Error("TRANSACTIONS[" + index + "].TRANSACTION_TYPE must be PURCHASE, REFUND, REVERSAL, WITHDRAWAL, or WITHDRAWAL_REVERSAL");
      }

      const channel = pick(item, ["CHANNEL"], pick(data, ["CHANNEL"], type.startsWith("WITHDRAWAL") ? "ATM" : "POS")).toUpperCase();
      if (!["POS", "ATM"].includes(channel)) throw new Error("CHANNEL must be POS or ATM");
      if ((type.startsWith("WITHDRAWAL") && channel !== "ATM") || (!type.startsWith("WITHDRAWAL") && channel !== "POS")) {
        throw new Error("Transaction type and CHANNEL do not match");
      }
      const rawScheme = pick(item, ["PAYMENT_SCHEME", "CARD_SCHEME", "SCHEME"])
        .toUpperCase().replace(/[ -]+/g, "_");
      const schemeCode = schemeAliases[rawScheme];
      const scheme = schemeSettings[schemeCode];
      if (!scheme) throw new Error("TRANSACTIONS[" + index + "].PAYMENT_SCHEME is unsupported");

      const localSwitchRequested = parseOptionalBoolean(
        pick(item, ["LOCAL_SWITCH"], defaultLocalSwitch),
        "TRANSACTIONS[" + index + "].LOCAL_SWITCH"
      );
      let authorizationDestination = pick(
        item,
        ["AUTHORIZATION_DESTINATION", "AUTH_DESTINATION"],
        defaultAuthorizationDestination || scheme.authDestination
      ).toUpperCase();
      const localSwitch = localSwitchRequested || authorizationDestination === "UAESNK";
      if (localSwitch) authorizationDestination = "UAESNK";
      if (!/^[A-Z0-9]{6}$/.test(authorizationDestination)) {
        throw new Error("TRANSACTIONS[" + index + "].AUTHORIZATION_DESTINATION must contain exactly 6 alphanumeric characters");
      }

      let paymentSystemIndicator = pick(
        item,
        ["PAYMENT_SYSTEM_INDICATOR", "PSI"],
        defaultPaymentIndicator || schemeCode
      ).toUpperCase();
      // Keep the actual card scheme for local-switch transactions. PRIME uses
      // this indicator for the displayed payment-system name, while UAESNK
      // continues to identify the channel as Local Switch.
      if (!/^[ACDEJMORVYQ ]$/.test(paymentSystemIndicator)) {
        throw new Error("TRANSACTIONS[" + index + "].PAYMENT_SYSTEM_INDICATOR is invalid");
      }

      const originatorsName = pick(
        item,
        ["ORIGINATORS_NAME", "ORIGINATOR_NAME"],
        defaultOriginatorsName || (channel === "ATM" ? "ATMSRC" : "POSISRC")
      ).toUpperCase();
      if (!/^[A-Z0-9 ]{1,8}$/.test(originatorsName)) {
        throw new Error("TRANSACTIONS[" + index + "].ORIGINATORS_NAME must contain 1 to 8 alphanumeric characters");
      }

      const onlinePinPresence = pick(
        item,
        ["ONLINE_PIN_PRESENCE", "PIN_PRESENCE"],
        defaultOnlinePinPresence
      );
      if (!/^[01]$/.test(onlinePinPresence)) {
        throw new Error("TRANSACTIONS[" + index + "].ONLINE_PIN_PRESENCE must be 0 or 1");
      }

      const authorizationMid = pick(
        item,
        ["AUTHORIZATION_MID", "AUTH_MERCHANT_ID"],
        defaultAuthorizationMid
      );
      validateDigits(authorizationMid, 1, 15, "TRANSACTIONS[" + index + "].AUTHORIZATION_MID");

      const edcFlagInput = item.EDC_FLAG !== undefined && item.EDC_FLAG !== null
        ? String(item.EDC_FLAG)
        : defaultEdcFlag;
      const edcFlag = edcFlagInput === " " ? " " : edcFlagInput.trim().toUpperCase();
      if (!/^[YAOHG ]$/.test(edcFlag)) {
        throw new Error(
          "TRANSACTIONS[" + index + "].EDC_FLAG must be Y, A, O, H, G, or a single blank"
        );
      }

      const pan = pick(item, ["CARD_NUMBER", "CARD_NO", "CardNumber", "PAN"]).replace(/\s+/g, "");
      validateDigits(pan, 13, 19, "TRANSACTIONS[" + index + "].CARD_NUMBER");

      // REVERSAL inherits AMOUNT (and all other purchase fields) from the
      // preceding PURCHASE through normalizedTransactions.
      const amountInput = pick(item, ["AMOUNT", "TRANSACTION_AMOUNT", "amount"]);
      if (!amountInput) throw new Error("TRANSACTIONS[" + index + "].AMOUNT is required");
      const parsedAmount = parseAmount(amountInput, decimals, "TRANSACTIONS[" + index + "].AMOUNT");
      const amountMinor = parsedAmount.minor;
      const reversalInput = pick(item, ["REVERSAL_AMOUNT", "REVERSED_AMOUNT"], amountInput);
      const parsedReversal = (type === "REVERSAL" || type === "WITHDRAWAL_REVERSAL")
        ? parseAmount(reversalInput, decimals, "TRANSACTIONS[" + index + "].REVERSAL_AMOUNT")
        : { minor: 0n, normalized: formatMinor(0n, decimals) };
      const reversalMinor = parsedReversal.minor;
      if (reversalMinor > amountMinor) throw new Error("REVERSAL_AMOUNT cannot exceed AMOUNT");

      let auth = pick(item, ["AUTH_CODE", "AUTH", "auth"]);
      let stan = pick(item, ["STAN", "stan"]);
      let rrn = pick(item, ["RRN", "rrn"]);

      /*
       * For REVERSAL these values are inherited from the normalized PURCHASE
       * when the reversal testdata contains only TRANSACTION_TYPE.
       * If the caller explicitly supplies them, those values are respected.
       */
      if ((type === "REVERSAL" || type === "WITHDRAWAL_REVERSAL") && (!auth || !stan || !rrn)) {
        throw new Error(
          "TRANSACTIONS[" + index + "] reversal could not inherit AUTH_CODE, STAN, and RRN from the original transaction"
        );
      }

      auth = auth || randomDigits(6);
      stan = stan || randomDigits(6);
      rrn = rrn || businessDate.yyMMdd + randomDigits(6);
      if (!/^[A-Za-z0-9]{6}$/.test(auth)) throw new Error("AUTH_CODE must contain exactly 6 alphanumeric characters");
      validateDigits(stan, 6, 6, "STAN");
      validateDigits(rrn, 12, 12, "RRN");
      const voucher = pick(item, ["VOUCHER_NUMBER", "VOUCHER"], rrn.slice(-10));
      if (!/^[A-Za-z0-9]{10}$/.test(voucher)) throw new Error("VOUCHER_NUMBER must contain exactly 10 alphanumeric characters");

      let tx = channel === "ATM"
        ? (type === "WITHDRAWAL_REVERSAL" ? atmTemplates.reversalTx : atmTemplates.withdrawTx)
        : template.tx;
      tx = replaceRange(tx, 3, 3, paymentSystemIndicator, "TX payment system indicator");
      tx = replaceRange(tx, 4, 4, ["REVERSAL", "WITHDRAWAL_REVERSAL"].includes(type) ? "R" : "O", "TX identifier");
      tx = replaceRange(tx, 5, 6, type === "REFUND" ? "09" : (channel === "ATM" ? "04" : "01"), "TX code");
      tx = replaceRange(tx, 7, 25, pan.padEnd(19, " "), "TX card number");
      tx = replaceRange(tx, 34, 39, businessDate.yyMMdd, "TX date");
      tx = replaceRange(tx, 40, 45, hhmmss, "TX time");
      tx = replaceRange(tx, 56, 67, fixedNumber(amountMinor, 12, "TX amount"), "TX amount");
      tx = replaceRange(tx, 68, 79, fixedNumber(reversalMinor, 12, "TX reversed amount"), "TX reversed amount");
      tx = replaceRange(tx, 80, 85, auth, "TX auth code");
      tx = replaceRange(tx, 86, 95, voucher, "TX voucher");
      tx = replaceRange(tx, 96, 103, tid, "TX TID");
      tx = replaceRange(tx, 104, 109, stan, "TX STAN");
      tx = replaceRange(tx, 122, 133, rrn, "TX RRN");
      tx = replaceRange(tx, 171, 173, srcCurrency, "TX source currency");
      tx = replaceRange(tx, 240, 242, destCurrency, "TX destination currency");
      if (channel === "POS") tx = replaceRange(tx, 262, 267, "000000", "TX processing code");
      tx = replaceRange(tx, 270, 275, businessDate.yyMMdd, "TX terminal date");
      if (channel === "POS") tx = replaceRange(tx, 688, 699, "000000000010", "TX online transaction type");
      tx = replaceRange(tx, 880, 887, originatorsName.padEnd(8, " "), "TX originators name");
      tx = replaceRange(tx, 894, 897, mcc, "TX MCC");
      tx = replaceRange(tx, 898, 898, onlinePinPresence, "TX online PIN presence");
      tx = replaceRange(tx, 1129, 1143, mid15, "TX primary MID");
      tx = replaceRange(tx, 1144, 1151, tid, "TX primary TID");
      tx = replaceRange(tx, 1181, 1186, authorizationDestination, "TX auth destination");
      tx = replaceRange(tx, 1187, 1201, authorizationMid.padEnd(15, " "), "TX authorization MID");
      tx = replaceRange(tx, 1222, 1222, edcFlag, "TX EDC flag");

      let isRecord = replaceRange(channel === "ATM"
        ? (type === "WITHDRAWAL_REVERSAL" ? atmTemplates.reversalIs : atmTemplates.withdrawIs)
        : template.is, 3, 3, schemeCode, "IS payment scheme");
      isRecord = updateIsTag(isRecord, "I07", businessDate.mmdd + hhmmss);
      isRecord = updateIsTag(isRecord, "I12", hhmmss);
      isRecord = updateIsTag(isRecord, "I13", businessDate.mmdd);
      isRecord = updateIsTag(isRecord, "I15", businessDate.mmdd);
      transactionLines.push(tx);
      // CF contains card-generated EMV data; never reuse a sample cryptogram as genuine.
      // Supply a CF_RECORD for ATM EMV cases; omit for non-EMV sample-driven tests.
      const cfRecord = pick(item, ["CF_RECORD"], type === "WITHDRAWAL_REVERSAL" ? "" : pick(data, ["CF_RECORD"]));
      if (channel === "ATM" && cfRecord) transactionLines.push(validateCf(cfRecord));
      transactionLines.push(isRecord);

      if (type === "PURCHASE" || type === "WITHDRAWAL") {
        debitCount++;
        debitMinor += amountMinor;
      } else if (type === "REFUND") {
        creditCount++;
        creditMinor += amountMinor;
      } else {
        creditCount++;
        creditMinor += reversalMinor;
      }

      generated.push({
        transactionType: type,
        channel,
        paymentScheme: scheme.name,
        cardNumber: pan,
        amount: parsedAmount.normalized,
        reversedAmount: parsedReversal.normalized,
        localSwitch,
        paymentSystemIndicator: paymentSystemIndicator === " " ? "SPACE" : paymentSystemIndicator,
        authorizationDestination,
        edcFlag: edcFlag === " " ? "SPACE" : edcFlag,
        authCode: auth,
        stan,
        rrn
      });
    }

    const txCount = generated.length;
    let bt = template.bt;
    bt = replaceRange(bt, 3, 6, String(debitCount).padStart(4, "0"), "BT debit count");
    bt = replaceRange(bt, 7, 10, String(creditCount).padStart(4, "0"), "BT credit count");
    bt = replaceRange(bt, 11, 24, fixedNumber(debitMinor, 14, "BT debit amount"), "BT debit amount");
    bt = replaceRange(bt, 25, 38, fixedNumber(creditMinor, 14, "BT credit amount"), "BT credit amount");
    bt = replaceRange(bt, 39, 44, String(txCount).padStart(6, "0"), "BT non-monetary count");

    let ft = template.ft;
    ft = replaceRange(ft, 3, 6, "0001", "FT batch count");
    ft = replaceRange(ft, 7, 12, String(txCount).padStart(6, "0"), "FT TX count");
    ft = replaceRange(ft, 13, 28, fixedNumber(debitMinor, 16, "FT debit amount"), "FT debit amount");
    ft = replaceRange(ft, 29, 44, fixedNumber(creditMinor, 16, "FT credit amount"), "FT credit amount");
    ft = replaceRange(ft, 45, 50, "000001", "FT batch reference count");
    ft = replaceRange(ft, 51, 59, String(txCount).padStart(9, "0"), "FT TX reference count");

    const outputLines = [fh, bh, ...transactionLines, bt, ft];
    const requestedOutput = pick(data, ["OUTPUT_PATH", "outputPath"]);
    const channelPart = [...new Set(generated.map(tx => tx.channel))].join("_");
    const typePart = txCount === 1 ? generated[0].transactionType : "MULTI";
    const schemePart = txCount === 1 ? generated[0].paymentScheme : "SCHEME";
    const fileName = channelPart + "53_" + typePart + "_" + schemePart + "_" + businessDate.yyyyMMdd + "_Oct_" + hhmmss + ".txt";
    let outputFile;
    if (!requestedOutput) {
      outputFile = path.join(process.cwd(), fileName);
    } else if (path.extname(requestedOutput).toLowerCase() === ".txt") {
      outputFile = requestedOutput;
    } else {
      outputFile = path.join(requestedOutput, fileName);
    }

    fs.mkdirSync(path.dirname(outputFile), { recursive: true });
    fs.writeFileSync(outputFile, outputLines.join("\r\n") + "\r\n", "ascii");
    global.retvalue = outputFile;

    return "Success : " + channelPart + " 5.3 file created | FILE_PATH=" + outputFile +
      " | TX_COUNT=" + txCount +
      " | DEBIT_COUNT=" + debitCount +
      " | CREDIT_COUNT=" + creditCount +
      " | TRANSACTIONS=" + JSON.stringify(generated);
  } catch (err) {
    global.retvalue = "";
    return "Failure : " + err.message;
  }
});



/*

[
  {
    "MID": "001000190122",
    "TID": "10171930",
    "MCC": "3067",
    "SRC_CURRENCY_CODE": "840",
    "DEST_CURRENCY_CODE": "784",
    "OUTPUT_PATH": "C:\\Terra-Agent\\POSFile\\",
    "BUSINESS_DATE": "2026-09-28",
    "TRANSACTION_TYPE": "PURCHASE",
    "PAYMENT_SCHEME": "MASTER",
    "CARD_NUMBER": "5204720001000013",
    "AMOUNT": "986.50",
    "LOCAL_SWITCH": true,
    "ORIGINATORS_NAME": "POSISRC"
  },
  {
    "TRANSACTION_TYPE": "REVERSAL"
  },
  {
    "MID": "001000190122",
    "TID": "10171930",
    "MCC": "3067",
    "SRC_CURRENCY_CODE": "840",
    "DEST_CURRENCY_CODE": "784",
    "OUTPUT_PATH": "C:\\Terra-Agent\\POSFile\\",
    "BUSINESS_DATE": "2026-09-28",
    "TRANSACTION_TYPE": "REFUND",
    "PAYMENT_SCHEME": "MASTER",
    "CARD_NUMBER": "5204720001000013",
    "AMOUNT": "986.50",
    "LOCAL_SWITCH": true,
    "ORIGINATORS_NAME": "POSISRC"
  }
]

*/