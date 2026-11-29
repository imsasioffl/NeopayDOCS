(async function (page, reqElement, xpathval, testdata, timeoutsec) {

try{
    await reqElement.check();
    var succmsg = "Success. Element Successfully selected"
    return succmsg
}catch(err){
    try{
        console.log(" ==== using eval method ==== ")
        await page.$eval(xpathval, testElement => testElement.click())                                                
        var succmsg = "Success. Element Successfully selected"
        return succmsg
    }catch(err){
        
        console.log("Failure --- ", err)
        var errmsg = "Failure. Failed to click. Error: " + err
        return errmsg
    } 
}

});