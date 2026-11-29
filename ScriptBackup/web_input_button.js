(async function (page, reqElement, xpathval, testdata, timeoutsec, expect, fieldname, curScreenName) {
    
  
try{
    if(testdata=="doubleclick"){
        await reqElement.dblclick();
    }else if(testdata=="rightclick"){
        await reqElement.click({button: 'right'});
    }else if(testdata=="accept"){
        page.on('dialog', async dialog => {
            await dialog.accept();
        });
        await reqElement.click();
        return `Success. Successfully clicked the ${fieldname} button in ${curScreenName} and accepted the alert window`
    }else{
        await reqElement.click();
    }
    
    var succmsg = `Success. Successfully clicked ${fieldname} button in ${curScreenName} screen`
    return succmsg
}catch(err){
   
  /* try{                             
        await page.$eval(xpathval, testElement => testElement.click())                                                
        var succmsg = "Success +++++ Element Successfully clicked"
        return succmsg
    }catch(err){*/
        
        console.log("Failure --- ", err)
        var errmsg = `Failure. Failed to click ${fieldname} button in ${curScreenName}. Error is: ${err}`
        return errmsg
  // } 
}
});
