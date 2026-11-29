(async function (page, reqElement, xpathval, testdata, timeoutsec) {
try{
    var succmsg = "";
    page.on('dialog', async dialog => {
        await dialog.dismiss();
    });
    succmsg = "Success. Successfully cancelled the alert window"
    return succmsg
}catch(err){
        console.log("Failure --- ", err)
        var errmsg = "Failure. Failed to cancel the alert window. Error: " + err
        return errmsg
}
});