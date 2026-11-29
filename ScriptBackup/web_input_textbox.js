(async function (page, reqElement, cssSelector, testdata, timeoutsec, expect, fieldname, curScreenName) {

    console.log("Inside keyword Input - Fieldtype Textbox");
    console.log("Parameters are ---- ", cssSelector, testdata, timeoutsec);

    try {
        // Standard Playwright/Puppeteer approach
        await reqElement.fill("");
        await reqElement.click();
        await reqElement.fill(testdata);
        await page.keyboard.press('Tab');

        var succmsg = `Success. Successfully entered the value -- ${testdata} -- in ${fieldname} field`;
        return succmsg;

    } catch (err) {
        
        try {
            if (!global.useFrame) {
                
                // Fallback: Executing vanilla JavaScript directly in the browser using document.querySelector
                await page.evaluate(({ selector, data }) => {
                    
                    const element = document.querySelector(selector);
                    
                    if (!element) {
                        throw new Error(`Element with selector ${selector} not found in the DOM.`);
                    }

                    // Set the value using the assignment operator
                    element.value = data;

                    // Trigger events for frameworks like React/Angular so they recognize the change
                    element.dispatchEvent(new Event("input", { bubbles: true }));
                    element.dispatchEvent(new Event("change", { bubbles: true }));
                    
                }, { selector: cssSelector, data: testdata });

                var succmsg = `Success. Successfully entered the value -- ${testdata} -- in ${fieldname} field`;
                return succmsg;

            } else {
                console.log("Failure --- Could not find element. You might be currently inside a frame. Try switchtodefault before looking for this element");
                return `Failure. Failed to enter value -- ${testdata} -- in ${fieldname} field`;
            }

        } catch (fallbackErr) {
            console.log("Failure --- ", fallbackErr);
            return `Failure. Failed to enter value -- ${testdata} -- in ${fieldname} field. Error: ${fallbackErr}`;
        }
    }
});


// (async function (page, reqElement, xpathval, testdata, timeoutsec, expect, fieldname, curScreenName) {

//     console.log("Inside keyword Input - Fieldtype Textbox");
//     console.log("Parameters are ---- ", xpathval, testdata, timeoutsec);

//     try {

//         await reqElement.fill("");
//         await reqElement.click();

//         await reqElement.fill(testdata);

//         await page.keyboard.press('Tab');

//         var succmsg = `Success. Successfully entered the value -- ${testdata} -- in ${fieldname} field`;
//         // var succmsg = global.stepDes;

//         return succmsg;

//     }

//     catch (err) {

//         try {

//             if (!global.useFrame) {

//                 await page.$eval(xpathval, (element, testdata) => {
//                     element.value = testdata;

//                     // Trigger events for frameworks like React/Angular
//                     element.dispatchEvent(new Event("input", { bubbles: true }));
//                     element.dispatchEvent(new Event("change", { bubbles: true }));
//                 }, testdata);

//                 var succmsg = `Success. Successfully entered the value -- ${testdata} -- in ${fieldname} field`;
//                 return succmsg;

//             } else {

//                 console.log("Failure --- Could not find element. You might be currently inside a frame. Try switchtodefault before looking for this element");
//                 return `Failure. Failed to enter value -- ${testdata} -- in ${fieldname} field`;

//             }

//         } catch (err) {

//             console.log("Failure --- ", err);
//             return `Failure. Failed to enter value -- ${testdata} -- in ${fieldname} field. Error: ${err}`

//         }

//     }

// });


// (async function (page, reqElement, xpathval, testdata, timeoutsec) {
    
//     console.log("Inside keyword Input - Fieldtype Textbox")
//     console.log("Parameters are ---- ", xpathval, testdata, timeoutsec)
//     var eleStatus = "";
//     try{
//         await reqElement.fill("")
//         await reqElement.fill(testdata)
//         await page.keyboard.press('Tab');
//         var succmsg = "Success. Successfully entered the value in the textbox "
//         return succmsg
//     }catch(err){
//         try{   
//             if(!global.useFrame){
//                 await page.$eval(xpathval,(element, testdata) => {element.value=testdata;}, testdata);
//                 var succmsg = "Success. Successfully entered the value in the textbox "
//                 return succmsg 
//             }else{
//                  console.log("Failure --- Could not find element. You might be currently inside a frame. Try switchtodefault before looking for this element")
//                  var errmsg = "Failure. Failed to enter value in textbox."
//                   return errmsg
//             }
            
//         }catch (err){
//             console.log("Failure --- ", err)
//             var errmsg = "Failure. Failed to enter value in textbox. Error: " + err
//             return errmsg
//         }                                   
//     }
    
// });
