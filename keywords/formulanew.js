// Passport Number Generator
 
nova.wv__generatePassportNumber__${Generate_random_passport_number} = (length) => {
 
    return (function () {
 
        length = Number(length);
 
        const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const firstLetter = alphabets[Math.floor(Math.random() * alphabets.length)];
        let passportNumber = firstLetter;
 
        for (let i = 1; i < length; i++) {
            passportNumber += Math.floor(Math.random() * 10);
        }
 
        return passportNumber;
 
    })();
};

// ======================================================================
// 3 inputs 
nova.ww_calculateMinimumAmount__sCalculate_MinimumAmount =
    (closingAmount, overdueAmount, percentage) => {
 
    return (function () {
 
        // Remove minus symbols, commas, spaces and alphabetic characters
        const cleanClosing = String(closingAmount).replace(/[^0-9.]/g, '');
        const cleanOverdue = String(overdueAmount).replace(/[^0-9.]/g, '');
        const cleanPercentage = String(percentage).replace(/[^0-9.]/g, '');
 
        const numericClosing = parseFloat(cleanClosing) || 0;
        const numericOverdue = parseFloat(cleanOverdue) || 0;
        const numericPercentage = parseFloat(cleanPercentage) || 0;
 
        // ((Closing Amount - Overdue Amount) × 5%) + Overdue Amount
        const result =
            ((numericClosing - numericOverdue) * numericPercentage / 100)
            + numericOverdue;
 
        const finalValue = result.toFixed(2);
 
        console.log(finalValue); // 197.84
 
        return finalValue;
 
    })();
};



// =====================================================================
// 2inputs

nova.ww_calculateMinimumAmount__sCalculate_MinimumAmount =
    (closingAmount, overdueAmount) => {
 
    return (function () {
 
        const cleanClosingAmount =
            String(closingAmount).replace(/[^0-9.]/g, '');
 
        const cleanOverdueAmount =
            String(overdueAmount).replace(/[^0-9.]/g, '');
 
        const numericClosingAmount =
            parseFloat(cleanClosingAmount) || 0;
 
        const numericOverdueAmount =
            parseFloat(cleanOverdueAmount) || 0;
 
        const result =
            ((numericClosingAmount - numericOverdueAmount) * 5) / 100
            + numericOverdueAmount;
 
        const finalValue = result.toFixed(2);
 
        console.log(finalValue);
 
        return finalValue;
 
    })();
};


// ====================================================================
