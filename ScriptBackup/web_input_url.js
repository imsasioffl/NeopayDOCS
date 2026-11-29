(async function (page, reqElement, xpathval, testdata, timeoutsec) {

try{
    
    console.log(`URL from testdata: ${testdata}`)
    await page.goto(testdata,{timeout:0, waitUntil:'networkidle'});
     
    await page.waitForLoadState();
    //await page.waitForLoadState('networkidle');
    console.log("success")
    var succmsg = `Successfully navigated to the URL: ${testdata}`
    return succmsg
    
}catch(err){
    
    console.log("Failure: ", err)
    var errmsg = `Failed to navigate to URL. Error is: ${err}`
    return errmsg
}

});