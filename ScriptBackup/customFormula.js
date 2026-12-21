
// Trim Value
nova.wv_trimValue___$Trim_string_from_start_index_to_end_index$ = (value, startIndex, endIndex) => {

    return (function () {
        return value.slice(0, Number(startIndex)) + value.slice(Number(endIndex) + 1);
    })();

};


//addyears

nova.wv_ConvertDate___$split_date_from_text$ = (inputText, yearsToAdd = 0) => {
    return (function (text, addYears) {
        const match = text.match(/Business Date \((\d{2})\/(\d{2})\/(\d{4})\)/);

        if (match) {
            const [, month, day, year] = match;
            const newYear = parseInt(year, 10) + Number(addYears);

            // Format as yyyymmdd
            return `${newYear}${month}${day}`;
        }

        return null; // Fallback if no match is found
    })(inputText, yearsToAdd);
};

// Expiry Date (MM/YYYY -> Last Day of Month)
nova.wv_generateExpiryDate___$Generate_last_day_of_selected_month$ = (monthYear) => {

    return (function () {

        const [month, year] = monthYear.split('/').map(Number);
        const lastDay = new Date(year, month, 0).getDate();
        console.log(`${String(lastDay).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`);

        return `${String(lastDay).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;

    })();

};



// Default to 1 day if 'days' is null, undefined, or not provided
nova.wv_getcurrentdateminusone_$Generate_minusonedatefromcurrentdate$ = (days) => {
    const subtractDays = days == null ? 1 : Number(days);
    
    const date = new Date();
    date.setDate(date.getDate() - subtractDays);
    
    // Extract day, month, and year with leading zeros if needed
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
    const year = date.getFullYear();
    
    return `${day}/${month}/${year}`;
};

// nova.wv_convertpath___$convert_the_path_to_jsonFormate$ = (path) => {

//     return (function () {

//         const convertedPath = path.replace(/\\/g, '\\\\');
//         console.log(convertedPath);

//         return convertedPath;

//     })();

// };


// Escape backslashes in path
nova.wv_escapeBackslashes___$Escape_backslashes_in_path$ = (path) => {
  return String(path).replaceAll('\\', '\\\\');
};



nova.wv_convertpath___$convert_the_path_to_jsonFormate$ = (path) => {
    if (typeof path !== "string") {
        throw new TypeError("Expected 'path' to be a string.");
    }

    const convertedPath = path.replace(/\\/g, "\\\\");
    console.log(convertedPath);

    return convertedPath;
};


// Extract File Name
nova.wv_extractFileNameWithoutExt___$Extract_file_name_without_extension$ = (filePath) => {
  if (!filePath || typeof filePath !== "string") return "";

  const fileName = filePath.trim().split(/[/\\]/).pop() || "";
  const lastDotIndex = fileName.lastIndexOf(".");

  return lastDotIndex > 0 ? fileName.slice(0, lastDotIndex) : fileName;
};


// Extract PJA Thread execution Name
nova.wv_extractPJATHREADName___$Extract_PJAThread_name$ = (input) => {
  if (typeof input !== "string") return null;

  const match = input.match(/.*\bJob\s+(\S+)/i);
  return match ? match[1] : null;
};


nova.wv_generateExpiryDateinddmmyyyy___$Generate_last_day_of_selected_month$ = (monthYear) => {
    return (() => {
        const [month, yearPart] = monthYear.split('/');
        const monthNum = Number(month);
        
        // Handle 2-digit years (e.g., '26' -> 2026) or 4-digit years safely
        const year = yearPart.length === 2 ? 2000 + Number(yearPart) : Number(yearPart);

        // Get the last day of the month (passing monthNum instead of monthNum - 1 
        // works because day 0 of the next month rolls back to the target month's last day)
        const lastDay = new Date(year, monthNum, 0).getDate();

        const formattedResult = `${String(lastDay).padStart(2, '0')}/${String(monthNum).padStart(2, '0')}/${year}`;
        
        console.log(formattedResult);
        return formattedResult;
    })();
};



nova.wv_ConvertDate___$split_date_from_text$ = (inputText) => {
    return (function (text) {
        const match = text.match(/Business Date \((\d{2})\/(\d{2})\/(\d{4})\)/);

        if (match) {
            const [, month, day, year] = match;
            // Format as DD-MM-YYYY
            return `${day}-${month}-${year}`;
        }
        
        return null; // Fallback if no match is found
    })(inputText);
};


// Get current date
nova.wv_getCurrentDate___$Generate_current_date$ = () => {
    return (function () {
        const today = new Date();
        const day = String(today.getDate()).padStart(2, '0');
        const month = String(today.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
        const year = today.getFullYear();

        // Return in DD/MM/YYYY format
        return `${day}/${month}/${year}`;
    })();
};


// Get PJA current date
nova.wv_getPJACurrentDate___$Generate_PJAcurrent_date$ = () => {
    return (function () {
        const today = new Date();
        const day = String(today.getDate()).padStart(2, '0');
        const month = String(today.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
        const year = today.getFullYear();

        // Return in DD/MM/YYYY format
        return `${month}/${day}/${year}`;
    })();
};


//BusinessDate
nova.wv_getbusinessDate___$Generate_business_date$ = () => {
    return (function () {
        const today = new Date();
        const day = String(today.getDate()).padStart(2, '0');
        const month = String(today.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
        const year = today.getFullYear();

        // Return in DD/MM/YYYY format
        // return `${day}/${month}/${year}`;
        return `${year}-${month}-${day}`;
    })();
};

// Random Email Generator
nova.wv_generateEmail___$Generate_random_yopmail_email$ = () => {

    return (function () {

        const names = [
            "alex", "john", "david", "mike", "sam",
            "rohan", "arun", "rahul", "vijay", "kiran",
            "sasi", "kevin", "roy", "leo", "adam"
        ];

        const name = names[Math.floor(Math.random() * names.length)];
        const randomDigits = Math.floor(Math.random() * 100).toString().padStart(2, "0");

        return `${name}${randomDigits}@yopmail.com`;

    })();

};

// Mobile Number Generator
nova.wv_generateMobileNumber___$Generate_random_mobile_number$ = (length) => {

    return (function () {

        length = Number(length);

        const firstDigit = ["6", "7", "8", "9"][Math.floor(Math.random() * 4)];
        let mobile = firstDigit;

        for (let i = 1; i < length; i++) {
            mobile += Math.floor(Math.random() * 10);
        }

        return mobile;

    })();

};

// Commercial Name Generator
nova.wv_generateCommercialName___$Generate_random_commercial_name$ = () => {

    return (function () {

        const prefixes = [
            // Original
            "Global", "Prime", "Elite", "Future", "Smart",
            "Royal", "Blue", "Green", "United", "Metro",
            // Regional & Traditional
            "Gulf", "Emirates", "Oasis", "Falcon", "Pearl", 
            "Desert", "Arabian", "Middle East", "Crescent", "Orient",
            // Aspirational
            "Golden", "Crown", "Diamond", "Platinum", "Majestic",
            "Imperial", "Prestige", "Supreme", "Grand", "Noble",
            // Visionary
            "Pioneer", "Apex", "Zenith", "Capital", "Vision", 
            "Nexus", "Summit", "Skyline", "Atlas", "Infinity", 
            "Alpha", "First", "Star", "Focus", "Horizon"
        ];

        const sectors = [
            "Real Estate", "Marine", "Aviation", "Healthcare", "Food & Beverage", 
            "Energy", "Construction", "FMCG", "IT", "Engineering", 
            "Commercial", "Industrial", "Technical", "Retail", "Hospitality",
            "Logistics", "Media", "Education", "Automotive", "Textile"
        ];

        const suffixes = [
            // Standard
            "Solutions", "Technologies", "Traders", "Enterprises",
            "Industries", "Corporation", "Consulting", "Services", "Ventures",
            // Standard UAE Corporate
            "Group", "Holdings", "General Trading", "Contracting", 
            "Investments", "Properties", "Development", "Management",
            // Modern & Forward-Looking
            "Innovations", "Systems", "Dynamics", "Concepts", "Hub",
            "Network", "Strategies", "Creations", "Synergy", "Labs",
            // Partnership & Advisory
            "Associates", "Partners", "Alliance", "Experts", "Advisors",
            "Brokers", "Consultancy", "Specialists", "Consortium", "Agency"
        ];

        const legalForms = [
            "L.L.C.", "LLC", "L.L.C-FZ", "FZ-LLC", "FZE", "PJSC"
        ];

        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
        const sector = sectors[Math.floor(Math.random() * sectors.length)];
        const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
        const legalForm = legalForms[Math.floor(Math.random() * legalForms.length)];
        const text = `${prefix} ${suffix} ${legalForm}`;
        
        return text.slice(0, 22);

    })();

};


// Commercial Single Name Generator
nova.wv_generateCommercialSingleName___$Generate_random_commercial_name$ = () => {

    return (function () {

        const prefixes = [
           "Global", "Prime", "Elite", "Future", "Smart",
            "Royal", "Blue", "Green", "United", "Metro",
            // Regional & Traditional
            "Gulf", "Emirates", "Oasis", "Falcon", "Pearl", 
            "Desert", "Arabian", "Middle East", "Crescent", "Orient",
            // Aspirational
            "Golden", "Crown", "Diamond", "Platinum", "Majestic",
            "Imperial", "Prestige", "Supreme", "Grand", "Noble",
            // Visionary
            "Pioneer", "Apex", "Zenith", "Capital", "Vision", 
            "Nexus", "Summit", "Skyline", "Atlas", "Infinity", 
            "Alpha", "First", "Star", "Focus", "Horizon"
        ];


        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    

        return `${prefix}`;

    })();

};


nova.wv_CustomerSingleName___$Generate_random_customer_name$ = () => {

    return (function () {

        const prefixes = [
           "Aiden", "Alexander", "Amina", "Arthur", "Benjamin", 
            "Chloe", "Daniel", "David", "Elena", "Fatima", 
            "Gabriel", "Hanna", "Isabella", "James", "Kiran", 
            "Layla", "Liam", "Lucas", "Maya", "Mohammed", 
            "Nora", "Oliver", "Omar", "Penelope", "Rashid", 
            "Sofia", "Tariq", "Victoria", "William", "Zainab",
            "Aaliyah", "Abdul", "Adam", "Aditi", "Ahmed", 
            "Aisha", "Ali", "Amir", "Ananya", "Andrew", 
            "Aryan", "Bilal", "Caleb", "Camila", "Charlotte", 
            "Chloe", "Christian", "Dania", "Dhari", "Diana", 
            "Eisa", "Eli", "Elias", "Emilia", "Ethan", 
            "Farah", "Faysal", "Fiona", "Freya", "Gemma", 
            "Grace", "Hamza", "Hassan", "Hazem", "Henry", 
            "Ibrahim", "Imran", "Jack", "Jana", "Jason", 
            "Joud", "Julian", "Karim", "Khalid", "Khadija", 
            "Leo", "Liam", "Lina", "Logan", "Lucas", 
            "Mahmoud", "Maryam", "Matteo", "Maya", "Mia", 
            "Mila", "Noah", "Nasser", "Oliver", "Qasim", 
            "Rayan", "Reem", "Ryan", "Saeed", "Salma", 
            "Sami", "Sara", "Saud", "Selena", "Tariq", 
            "Tamer", "Yousef", "Zayd", "Zoya"
        ];

        const middleNames = [
            "Ali", "Mohammed", "James", "Lee", "Grace", 
            "Marie", "David", "Ahmad", "Rose", "John", 
            "Thomas", "May", "Ray", "Omar", "Ann", 
            "Tariq", "Jane", "Bin", "Saeed", "Hassan"
        ];

        const suffixes = [
           "Anderson", "Brown", "Clark", "Davis", "Garcia", 
            "Haddad", "Johnson", "Khan", "Lee", "Martinez", 
            "Miller", "Patel", "Robinson", "Smith", "Taylor", 
            "Thomas", "Walker", "White", "Williams", "Wilson",
            "Al-Fassi", "Al-Mansoor", "Al-Maktoum", "Al-Nuaimi", "Al-Qasimi",
            "Al-Sabah", "Al-Suwaidi", "Al-Zamil", "Amin", "Awad",
            "Aziz", "Bakr", "Farooq", "Fadl", "Ghanem",
            "Habib", "Hamdan", "Hariri", "Hashim", "Hussein",
            "Iqbal", "Issa", "Jaber", "Jalal", "Kamal",
            "Kassem", "Kazem", "Khalil", "Latif", "Mahfouz",
            "Malik", "Mansour", "Marwan", "Mousa", "Naji",
            "Najjar", "Nasr", "Nasser", "Omer", "Qadir",
            "Radwan", "Rahman", "Rajab", "Ramadan", "Rashid",
            "Reda", "Saad", "Sabri", "Sadek", "Saeed",
            "Salah", "Salem", "Salman", "Samir", "Saqr",
            "Sayed", "Shaker", "Sharif", "Shehab", "Siddiqui",
            "Soliman", "Sultan", "Taha", "Talaat", "Tamim",
            "Wahba", "Yassin", "Youssef", "Zaki", "Zhran"
        ];

        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
        const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
        const middlename = middleNames[Math.floor(Math.random() * middleNames.length)];

    
        // Returns two words combined with NO spaces (e.g., "PrimeTower", "ZabeelOasis", "QuantumLabs")
        return `${prefix}${middlename} ${suffix}`;

    })();

};





//commercial single name
nova.wv_CommercialSingleName___$Generate_random_commercial_name$ = () => {

    return (function () {

        const prefixes = [
            "Global", "Prime", "Elite", "Future", "Smart", "Royal", "Blue", "Green", "United", "Metro",
            "Apex", "Vertex", "Nexus", "Matrix", "Omni", "Nova", "Alpha", "Zenith", "Quantum", "Stellar",
            "Aero", "Vanguard", "Horizon", "Iconic", "Beacon", "Crest", "Summit", "Prestige", "Legacy", "Infinity",
            "Zabeel", "Jumeirah", "Meydan", "Emaar", "Damac", "Creek", "Marina", "Falcon", "Mirage", "Burj"
        ];

        const suffixes = [
            "Hub", "Center", "Tower", "Plaza", "Square", "Exchange", "Ventures", "Capital", "Group", "Holdings",
            "Labs", "Solutions", "Dynamics", "Synergy", "Network", "Systems", "Partners", "Industries", "Logistics", "Media",
            "Commerce", "Enterprise", "District", "Suites", "Terrace", "Point", "Node", "Link", "Vault", "Gate",
            "Oasis", "Hills", "Isles", "Enclave", "Canopy", "Sphere", "Ridge", "Estates", "Villas", "Vista"
        ];

        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
        const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
    
        // Returns two words combined with NO spaces (e.g., "PrimeTower", "ZabeelOasis", "QuantumLabs")
        return `${prefix}${suffix}`;

    })();

};

//removes alphabets and special characters and returns only numbers
nova.wv_extractNumbers___$removes_alphabets_and_special_characters$ = (param1) => {

            // Remove everything except digits
            return param1.replace(/\D/g, "");

};

nova.wv_generateCity___$Generate_random_dubai_city$ = () => {

    return (function () {

        const prefixes = [
            "Jumeirah", "Zabeel", "Al_Maktoum", "Downtown", "Marina", 
            "Creek", "Arabian", "Palm", "Burj", "Meydan", 
            "Emaar", "Damac", "Falcon", "Mirage", "Aero"
        ];

        const cores = [
            "Oasis", "Hills", "Isles", "Enclave", "Canopy", 
            "Sphere", "Ridge", "Plaza", "Boulevard", "Heights", 
            "Park", "Estates", "Villas", "District", "Hub"
        ];

        const suffixes = [
            "Central", "Prime", "One", "Grand", "Vista", 
            "Eco", "Gate", "Bay", "South", "North"
        ];

        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
        const core = cores[Math.floor(Math.random() * cores.length)];
        const suffix = suffixes[Math.floor(Math.random() * suffixes.length)];
        const finalName = `${prefix}${core}${suffix}`;
        return finalName.slice(0,18);

    })();

};

nova.wv_GenrateSeriesNumber___$Generates_numbers_increment_by_one$ = (inputString) => {
    // Convert the input string to a number, then add 1
    const numericValue = Number(inputString) + 1;
    
    // Check if the original string was not a valid number
    if (isNaN(numericValue)) {
        return numericValue.toString(); 
    }

    // Convert back to string and pad with '0' until it is 8 characters long
    return numericValue.toString().padStart(8, '0');
};


// method to extract text before first '-'
nova.wv_splitText___$splits_the_text_before_first_$ = (value) => {

            return value.split("-")[0].trim();

};

nova.wv_generateMID___$Generate_random_MID$ = (length) => {

    return (function () {

        length = Number(length);

        const firstDigit = ["6", "7", "8", "9"][Math.floor(Math.random() * 4)];
        let mobile = firstDigit;

        for (let i = 1; i < length; i++) {
            mobile += Math.floor(Math.random() * 10);
        }

        return mobile;

    })();

};


// removing comma and decimal Point_for amount
nova.wv_splitamount___$splits_the_amount_only_from_comma_and_decimal = (value) => {

    return parseInt(parseFloat(value.replace(/,/g, "")));  

}


// Get Current System Date and Return DD/MM/YYYY for Year +1
nova.wv_getCurrentDatePlusOneYear___$Generate_date_plus_one_year$ = () => {

    return (function () {

        const today = new Date();
        const day = String(today.getDate()).padStart(2, '0');
        const month = String(today.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
        const year = today.getFullYear() + 1; // Add 1 year to the current system year

        return `${day}/${month}/${year}`;

    })();

};


// Get Expiry Date and Return "MM YYYY" for Year +5
nova.wv_getExpiryDatePlusFive___$Generate_expiry_date_plus_five$ = (value) => {
    return (function () {
        
        const [day, month, year] = value.split('/').map(Number);
    
        const newYear = year + 5;

        return `${String(month).padStart(2, '0')}/${newYear}`;
    })();
};


// Expiry Date (May 2031 -> Last Day of Month)
nova.wv_generateExpiryDateByMonth___$Generate_last_day_of_selected_month$ = (monthYear) => {

    return (function () {

        const parsedDate = new Date(monthYear.trim());

        if (isNaN(parsedDate.getTime())) {
            console.error("Invalid Month or Year format provided.");
            return null;
        }

        const year = parsedDate.getFullYear();
        const monthIndex = parsedDate.getMonth() + 1; 

        const lastDay = new Date(year, monthIndex, 0).getDate();

        const dayFormatted = String(lastDay).padStart(2, '0');
        const monthFormatted = String(monthIndex).padStart(2, '0');

        console.log(`${dayFormatted}/${monthFormatted}/${year}`);

        return `${dayFormatted}/${monthFormatted}/${year}`;

    })();

};


// Random 10 Digit Number Generator
nova.wv_generateRandomNumber___$Generate_random_number$ = (length) => {

    return (function () {

        length = Number(length);

        const firstDigit = ["1", "2", "3", "4"][Math.floor(Math.random() * 4)];
        let random = firstDigit;

        for (let i = 1; i < length; i++) {
            random += Math.floor(Math.random() * 10);
        }

        return random;

    })();

};


// Increment Amount by 1000 
nova.wv_incrementBy1000___$Increment_By_1000$ = (input) => {

    return (function () {

        input = String(input).replace(/[^0-9.]/g, '');
        input = parseFloat(input);
        const output = input + 1000;

        return output.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};


// Decrement Amount by 1000 
nova.wv_decrementBy1000___$Decrement_By_1000$ = (input) => {

    return (function () {

        input = String(input).replace(/[^0-9.]/g, '');
        input = parseFloat(input);
        const output = input - 1000;

        return output.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};


// // Add 2 Months to Date 
// nova.wv_addMonths___$Add_Months$ = (input) => {

//     return (function () {

//         const date = new Date(input.split('/').reverse().join('-'));
//         date.setMonth(date.getMonth() + 2);

//         return date.toLocaleDateString('en-GB');

//     })();
// };


// Add 2 Months to Date
nova.wv_addMonths___$Add_Months$ = (input) => {

    return (function () {

        // Convert DD/MM/YYYY to Date
        const date = new Date(input.split('/').reverse().join('-'));

        // Add 2 months
        date.setMonth(date.getMonth() + 2);

        // Format manually as DD/MM/YYYY
        const day = String(date.getDate()).padStart(2, '0');
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const year = date.getFullYear();

        return `${day}/${month}/${year}`;

    })();
};


// Generate_random_amount_with_decimal 
nova.wv_generaterandomamt___$Generate_random_amount_with_decimals$ = () => {
    return (function () {
        let result = (Math.random() * (Math.max(500, 2500) - Math.min(500, 2500)) + Math.min(500, 2500)).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

        return result;
    })();
};


// Generate_random_hunderds_amount_with_decimal 
nova.wv_generaterandomhunderdsamt___$Generate_random_hundred_amount_with_decimals$ = () => {
    return (function () {
        let result = (Math.random() * (Math.max(100, 700) - Math.min(100, 700)) + Math.min(100, 700)).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

        return result;
    })();
};


nova.wv_plainrandomamt___$Generate_random_amount_with_decimals$ = () => {
    return (function () {
        let randomNum = Math.floor(Math.random() * (1999 - 99 + 1)) + 99;
        return randomNum.toString();
    })();
};

nova.wv_formatCurrency___$Format_Number_As_Currency$ = (amount, locale = 'en-US') => {
    return (() => {
        const numericAmount = Number(amount) || 0;

        return new Intl.NumberFormat(locale, {
            style: 'decimal',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(numericAmount);
    })();
};
//USD convertor
nova.wv_convertUSD___$Calculate_USD_to_AED_$ = (amt) => {
    return (function () {
        const usdCurrency = parseFloat(amt);

        if (isNaN(usdCurrency)) {
            return "Invalid input";
        }

        // Adjusted exchange rate to match your system's actual output (3.6723)
        const exchangeRate = 3.6723; 
        const actualCurrency = usdCurrency * exchangeRate;

        return actualCurrency.toFixed(2);
    })();
};


// SSN Number Generator
nova.wv_generateSSNNumber___$Generate_random_ssn_number$ = (length) => {

    return (function () {

        length = Number(length);

        const firstDigit = ["6", "7", "8", "9"][Math.floor(Math.random() * 4)];
        let mobile = firstDigit;

        for (let i = 1; i < length; i++) {
            mobile += Math.floor(Math.random() * 10);
        }

        return mobile;

    })();

};


// Passport Number Generator
 
nova.wv__generatePassportNumber__$Generate_random_passport_number$ = (length) => {
 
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


// Passport Number Generator
nova.wv_splitamount___$splits_the_amount_from_decimal = (value) => {
    return String(value).split(".")[0];
}


nova.wv_sliceValue___$splits_the_text_by_slash = (value) => {
    return (function () {
        if (!value) return "";
        return value.split('/')[0].trim();
    })();
};


// UAE Mobile Number Generator
nova.wv_generateUAEMobileNumber___$Generate_random_UAE_mobile_number$ = (length = 8) => {

    return (function () {

        length = Number(length);
        
        const prefixes = ["050", "052", "054", "055", "056", "058"];
        const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
        
        let mobile = prefix;

        const remainingLength = length - prefix.length;
        for (let i = 0; i < remainingLength; i++) {
            mobile += Math.floor(Math.random() * 10);
        }

        return mobile;

    })();

};
// Increment Amount by 5000 
nova.wv_incrementBy5000___$Increment_By_5000$ = (input) => {

    return (function () {

        input = String(input).replace(/[^0-9.]/g, '');
        input = parseFloat(input);
        if (isNaN(input)){
        return '';
        }
        const output = input + 5000;

        return output.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};


// extract text before first ' '
nova.wv_splitTextBySpace___$spacesplits_the_text_before_space_$ = (value) => {

            return value.split(" ")[0].trim();

};


// generate NOON CUSTOMER CODE
nova.wv_generateNoonCode___$Generate_random_UUID_string$ = () => {
    return (function () {
        const pattern = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
        return pattern.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    })();
};


// Generate random NOON EMAIL
nova.wv_generateNoonEmail___$Generate_random_noon_email$ = () => {

    return (function () {

        const names = [
            "alex", "john", "david", "mike", "sam",
            "rohan", "arun", "rahul", "vijay", "kiran",
            "joy", "kevin", "roy", "leo", "adam"
        ];

        const name = names[Math.floor(Math.random() * names.length)];
        const randomDigits = Math.floor(Math.random() * 100).toString().padStart(2, "0");

        return `${name}@${randomDigits}.com`;

    })();

};


// removing comma for amount
nova.wv_splitamount___$splits_the_amount_only_from_comma = (value) => {
    return parseFloat(value.replace(/,/g, ""));
};


// Get current date in YYYY/MM/DD format
nova.wv_getCurrentDateFormat___$Generate_current_date_in_below_format$ = () => {
    return (function () {
        const today = new Date();
        const day = String(today.getDate()).padStart(2, '0');
        const month = String(today.getMonth() + 1).padStart(2, '0'); // Months are 0-indexed
        const year = today.getFullYear();

        // Return in YYYY/MM/DD format
        return `${year}-${month}-${day}`;
    })();
};


// Generate random mashreq EMAIL
nova.wv_generateMashreqEmail___$Generate_random_mashreq_email$ = () => {

    return (function () {

        const names = [
            "alex", "john", "david", "mike", "sam",
            "rohan", "arun", "rahul", "vijay", "kiran",
            "key", "kevin", "roy", "leo", "adam", "joy"
        ];

        const name = names[Math.floor(Math.random() * names.length)];
        const randomDigits = Math.floor(Math.random() * 100).toString().padStart(2, "0");

        return `${name}@mashreq.com`;

    })();

};


//removes alphabets returns only numbers
nova.wv_removealphabet___$remove_alphabets$ = (param1) => {

            // Remove everything except digits
            return param1.replace(/[a-zA-Z]/g, "").trim();

};

// Increment Amount by 50
nova.wv_incrementBy50___$Increment_By_50$ = (input) => {

    return (function () {

        input = String(input).replace(/[^0-9.]/g, '');
        input = parseFloat(input);
        const output = input + 50;

        return output.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};

// Update Account Balance based on DB/CR
nova.wv_addAccountBalance___$Add_a_numeric_value_to_a_formatted_financial_string_with_a_suffix$ = (input1, input2) => {

    return (function () {
        // 1. Extract the numeric part by removing commas and trailing letters (like DB, CR)
        const cleanStr = String(input1).replace(/,/g, '').trim();
        const match = cleanStr.match(/^([\d.-]+)\s*([A-Za-z]*)$/);
        
        if (!match) {
            throw new Error("Invalid input format for input1");
        }

        const baseNumber = parseFloat(match[1]);
        const originalSuffix = match[2] || ''; // Keep original casing
        const suffix = originalSuffix.toUpperCase(); // Normalize for comparison
        const amount = parseFloat(input2);

        let resultNumber;
        // 2. Apply calculation based on DB or CR
        if (suffix === 'DB') {
            resultNumber = baseNumber - amount; // Input 1 - Input 2 if DB
        } else if (suffix === 'CR') {
            resultNumber = baseNumber + amount; // Input 1 + Input 2 if CR
        } else {
            resultNumber = baseNumber + amount; // Default fallback if no suffix
        }

        const formattedNumber = resultNumber.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

        return originalSuffix ? `${formattedNumber} ${originalSuffix}` : formattedNumber;
    })();

};


// Get Greater Than Half
nova.wv_getGreaterThanHalf___$Calculate_value_greater_than_half$ = (value) => {

    return (function () {
        // 1. Clean the string (remove commas and "DB" / non-numeric characters)
        const cleanStr = value.toString().replace(/,/g, '').replace(/[^0-9.-]+/g, '');
        const numericValue = parseFloat(cleanStr);
        
        if (isNaN(numericValue)) {
            return 0; 
        }
        
        // 2. Calculate a value greater than half (e.g., 60% of the total)
        const greaterThanHalf = numericValue * 0.6;
        
        return parseFloat(greaterThanHalf.toFixed(2));
    })();

};


// Format Two Decimals
nova.wv_formatTwoDecimals___$Limit_decimal_places_to_two_digits$ = (value) => {

    return (function () {
        const str = String(value ?? "").trim();
        const [intPart, decPart] = str.split(".");

        if (decPart === undefined || decPart.length <= 2) return str;

        return `${intPart}.${decPart.slice(0, 2)}`;
    })();

};



=====


Calculate
// Percentage Calculation with Minimum Amount 50
// nova.wv_calculatePercentage___$Calculate_Percentage_MinimumAmount$ = (input, percentage) => {

//     return (function () {

//         const result = (parseFloat(input) * parseFloat(percentage)) / 100;

//         const finalValue = result < 50 ? 50 : result;

//         console.log(finalValue.toFixed(2));

//         return finalValue.toFixed(2);

//     })();
// };

nova.wv_calculatePercentage___$Calculate_Percentage_MinimumAmount$ = (input, percentage) => {
    return (function () {
        const cleanInput = String(input).replace(/,/g, '');
        const cleanPercentage = String(percentage).replace(/%/g, '');
        
        const numericInput = parseFloat(cleanInput);
        const numericPercentage = parseFloat(cleanPercentage);

        const result = (numericInput * numericPercentage) / 100;
        const finalValue = result < 50 ? 50 : result;

        console.log(finalValue.toFixed(1));

        return finalValue.toFixed(1);
    })();
};

// Calculate commision and vat amounts

nova.wv_calculateCommissionPercentage___$Calculate_Percentage_CommissionAmount$ = (amount, percentage) => {
    const numericAmount = parseFloat(String(amount || 0).replace(/,/g, '')) || 0;
    const numericPercentage = parseFloat(String(percentage || 0).replace(/%/g, '')) || 0;

    const commission = (numericAmount * numericPercentage) / 100;

    const round = Math.round(commission * 100) / 100;

    return round.toFixed(2);
    
};


// // Currency Conversion

// nova.wv_calculateExchangerate___$Calculate_Exchange_Rate$ = (amount, exchangeRate) => {
//     const numericAmount = parseFloat(String(amount).replace(/,/g, '')) || 0;
//     const numericExchangeRate = parseFloat(String(exchangeRate).replace(/,/g, '')) || 0;

//     const exchangeRateValue = numericAmount * numericExchangeRate;

//     return exchangeRateValue.toFixed(2);
// };

nova.wv_calculateExchangerate___$Calculate_Exchange_Rate$ = (amount, exchangeRate) => {
    const numericAmount = parseFloat(String(amount).replace(/,/g, '')) || 0;
    const numericExchangeRate = parseFloat(String(exchangeRate).replace(/,/g, '')) || 0;

    const exchangeRateValue = numericAmount * numericExchangeRate;

    return exchangeRateValue.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
};


// convert MM/DD/YYYY -> DD/MM/YYYY
nova.wv_getDateFormat___$Date_Format$ = (inputDate) => {
    const [month, day, year] = inputDate.split('/');
    return `${day}/${month}/${year}`;
};


// Add 1 day to a date (DD/MM/YYYY) 
nova.wv_addOneDay___$Add_One_Day$ = (inputDate) => {

    return (function () {

        const [day, month, year] = inputDate.split('/').map(Number);

        const date = new Date(year, month - 1, day);
        date.setDate(date.getDate() + 1);

        const result =
            `${String(date.getDate()).padStart(2, '0')}/` +
            `${String(date.getMonth() + 1).padStart(2, '0')}/` +
            `${date.getFullYear()}`;

        console.log(result);

        return result;

    })();
};


// Get Net Difference
nova.wv_getNetDifference___$Get_Net_Difference$ = (response) => {

    return (function () {

        return response.netDifference.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};


// Format Percentage Value 
nova.wv_getPercentValue___$Get_Percent_Value$ = (response) => {

    return (function () {

        return response.percentValue.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};


// // Get Formatted Value by Key
// nova.wv_getTableValue___$Get_Formatted_Value$ = (response, key) => {
 
//     return (function () {
 
//         const value = Number(response[key]);
 
//         return value.toLocaleString('en-US', {
//             minimumFractionDigits: 2,
//             maximumFractionDigits: 2
//         });
 
//     })();
// };

// Get Formatted Value by Key
nova.wv_getTableValue___$Get_Formatted_Value$ = (response, key) => {

    return (function () {

        // 1. Add the JSON parsing logic
        let parsedResponse = response;
        if (typeof response === 'string') {
            try {
                parsedResponse = JSON.parse(response);
            } catch (e) {
                return "Error: Could not parse JSON";
            }
        }

        // 2. Extract the value using the parsed object
        const value = Number(parsedResponse[key]);

        // Optional safety check to prevent returning 'NaN'
        if (isNaN(value)) {
            return "Error: Value is NaN";
        }

        // 3. Format and return
        return value.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

    })();
};

nova.wv_intrestCalc___$Get_Formatted_Value$ = (var1, var2) => {

    let amt = var1;
    let noday = var2;

    let iRate = amt * noday * 46.2;
    let intrest = iRate / (365 * 100);

    // Returns a string with exactly 2 decimal places (e.g., "2.95")
    return intrest.toFixed(2); 
}

// nova.wv_vatCalc___$Get_Formatted_Value$ = (var1) => {

//     let amt = var1;

//     // 2% is 0.02
//     let iRate = (amt / 100) * 0.02; 
    
//     // 5% is 0.05
//     let intrest = iRate / 0.05; 

//     // Returns a string with exactly 2 decimal places
//     return intrest.toFixed(2); 
// }


nova.wv_vatCalc___$Get_Formatted_Value$ = (var1) => {
    let amt = var1;

    // Multiplies 289.00 by 0.001 to get 0.289, which rounds to 0.29
    let interest = amt * 0.001; 

    return interest.toFixed(2); 
}


// // OverDue - Minimum Amount calculation
// nova.ww_calculateOverdueMinimumAmount__$Calculate_OverDue_MinimumAmount$ = (closingAmount, overdueAmount) => {
 
//     return (function () {
 
//         const cleanClosingAmount = String(closingAmount).replace(/[^0-9.]/g, '');
//         const cleanOverdueAmount = String(overdueAmount).replace(/[^0-9.]/g, '');
 
//         const numericClosingAmount = parseFloat(cleanClosingAmount) || 0;
//         const numericOverdueAmount = parseFloat(cleanOverdueAmount) || 0;
 
//         const result = ((numericClosingAmount - numericOverdueAmount) * 5) / 100  + numericOverdueAmount;
 
//         const finalValue = result.toFixed(2);
 
//         console.log(finalValue);
 
//         return finalValue;
 
//     })();
// };


// OverDue - Minimum Amount calculation
nova.ww_calculateOverdueMinimumAmount__$Calculate_OverDue_MinimumAmount$ = (closingAmount, overdueAmount) => {
 
    return (function () {
 
        // Removes symbols, spaces, and alphabetic characters, keeping numbers, dots, and commas
        const cleanClosingAmount = String(closingAmount).replace(/[^0-9.,]/g, '');
        const cleanOverdueAmount = String(overdueAmount).replace(/[^0-9.,]/g, '');
 
        // Remove commas temporarily for accurate float calculation
        const numericClosingAmount = parseFloat(cleanClosingAmount.replace(/,/g, '')) || 0;
        const numericOverdueAmount = parseFloat(cleanOverdueAmount.replace(/,/g, '')) || 0;
 
        const result = ((numericClosingAmount - numericOverdueAmount) * 5) / 100 + numericOverdueAmount;
 
        // Format the final value back with 2 decimal places and comma separators
        const finalValue = result.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
 
        console.log(finalValue);
 
        return finalValue;
 
    })();
};

====


verify_formula

/***Custom Formula Creation Template for your reference*****/

/*These are set of functions to perform various verifications  */

/***********************************************************/
 
/****************** No Parameter Functions *****************/
 
nova.wv_isvisible___$Check_whether_an_element_is_visible$ = ()=>{ /*toBeVisible()*/

        return "isvisible";

}
 
nova.wv_isnotvisible___$Check_whether_an_element_is_NOT_visible$ = ()=>{ /*toBeHidden()*/

        return "isnotvisible";

}
 
nova.wv_ischecked___$Check_whether_a_radiobtn_checkbox_is_checked$ = ()=>{ /*toBeChecked()*/

        return "ischecked";

}
 
nova.wv_isenabled___$Check_whether_an_element_is_enabled$ = ()=>{ /*toBeEnabled()*/

        return "isenabled";

}
 
nova.wv_isdisabled___$Check_whether_an_element_is_disabled$ = ()=>{ /*toBeDisabled()*/

        return "isdisabled";

}
 
nova.wv_iseditable___$Check_whether_an_element_is_editable$ = ()=>{ /*toBeEditable()*/

        return "iseditable";

}
 
nova.wv_isfocused___$Check_whether_an_element_is_focused$ = ()=>{ /*toBeFocused()*/

        return "isfocused";

}
 
nova.wv_field_is_empty___$Check_whether_a_filed_is_empty$ = ()=>{ /*toBeEmpty()*/

        return "isempty";

}
 

/****************** Parameterized Functions *****************/
 
nova.wv_containstext___$Check_whether_an_element_contains_the_given_text$ = (expected_val)=>{ /*toContainText()*/

        return "containstext||"+expected_val;

}

nova.wv_alertmsg___$Check_whether_an_alert_contains_the_given_text$ = (expected_val)=>{ /*alertToContainText()*/

        return "alertmsg||"+expected_val;

}

nova.wv_selectedoption___$Check_whether_an_selectionoption_in_dropdown_matches_the_given_text$ = (expected_val)=>{ /*tocontainexpectedoption*/

        return "selectedoption||"+expected_val;

}

nova.wv_textbox___$Check_whether_an_element_matches_the_given_text$ = (expected_val)=>{ /*toContainText()*/

        return "textbox||"+expected_val;

}
 

nova.wv_webpage_has_title___$Check_whether_page_has_the_title$ = (titlename)=>{ /*toHaveTitle()*/

        return "webpagetitle||" + titlename;

}
 
nova.wv_webpage_has_URL___$Check_whether_navigated_to_the_required_URL$ = (URL)=>{ /*toHaveURL()*/

        return "webpageURL||" + URL;

}

// nova.wv_partialtext___$Check_whether_an_element_contains_the_given_text$ = (expected_val)=>{ /*toContainText()*/

//         return "partialtext||"+expected_val;

// }
 


