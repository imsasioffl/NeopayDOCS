(async function (page, reqElement, xpathval, testdata, timeoutsec) {
try{
    var succmsg = "";
    page.on('dialog', async dialog => {
        await dialog.accept(testdata);
    });
    succmsg = "Success. Successfully input the value and accepted the alert window"
    return succmsg
}catch(err){
        console.log("Failure --- ", err)
        var errmsg = "Failure. Failed to input the value and accept the alert window. Error: " + err
        return errmsg
}
});