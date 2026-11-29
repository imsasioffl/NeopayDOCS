(async function (page, reqElement, xpathval, testdata, timeoutsec, expect, fieldname, curScreenName){
    
try{
    
/*let eleType = reqElement.getAttribute("tag")

console.log("eletype is --------", eleType)

   if(eleType != "select"){
        await reqElement.click()
        //to be added later if required.
        
    }else{**/
        
       try{
            //select by using select tag in the DOM
            await reqElement.selectOption({ label: testdata }); //select by label
            var succmsg = `Success. Successfully selected value -- ${testdata} -- from dropdown in ${fieldname} field`;
            
            return succmsg;
       }catch(err){
            try{
               await reqElement.selectOption(testdata); //select by visible text
               var succmsg = `Success. Successfully selected value -- ${testdata} -- from dropdown in ${fieldname} field`;
               return succmsg;
            }catch(err){
                try{
                    await reqElement.selectOption({ value : testdata }); //select by value
                    var succmsg = `Success. Successfully selected value -- ${testdata} -- from dropdown in ${fieldname} field`;
                    return succmsg;
                }catch(err){
                    try{
                        const options = await page.$$(xpathval);
                        for(const option of options){
                            let val = await option.textContent();
                            if(val.includes(testdata)){
                                await page.selectOption(xpathval,val);
                                break;
                            }
                        }
                        var succmsg = `Success. Successfully selected value -- ${testdata} -- from dropdown in ${fieldname} field`;
                        return succmsg;
                    }catch(err){
                        console.log("Failure --- ", err)
                        var errmsg = `Failure. Failed to select value from dropdown in ${fieldname} field. Error:  ${err}`
                        
                        return errmsg;
                   }
                }
            }
        }
    //}

}catch(err){
    console.log("Failure --- ", err)
    var errmsg = "Failure. Failed to select value from dropdown. Error: " + err
     return errmsg;
 }

});