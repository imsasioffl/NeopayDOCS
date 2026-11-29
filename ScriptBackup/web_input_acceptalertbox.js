(async function (page, reqElement, xpathval, testdata, timeoutsec) {
try{
    var succmsg = "";
    page.on('dialog', async dialog => {
        await dialog.accept();
    });
    succmsg = "Success. Successfully accepted the alert window"
    return succmsg
}catch(err){
        console.log("Failure --- ", err)
        var errmsg = "Failure. Failed to accept the alert window. Error: " + err
        return errmsg
}
});