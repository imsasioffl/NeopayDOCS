(async function (page, reqElement, xpathval, testdata, timeoutsec, assert, fieldname, curScreenName) {

global.retvalue = ""
let retText=""
try{
    retText = await reqElement.textContent();
    
     if(retText == null || retText == ""){
         try{
                retText = await reqElement.inputValue()
                global.retvalue=retText
                //console.log("retrieved text from clipboard is  --- ", retText)
                var succmsg = `Success. Successfully retrieved text -- ${retText} -- from ${fieldname} field in ${curScreenName} screen`
                
                return succmsg
         }catch(err){
                console.log("Retrieved text is null or empty")
                var errmsg = `Failure. Unable to retrieve text from ${fieldname} field in ${curScreenName} screen. Error:  ${err}`
            
                return errmsg
         }
    }else{
        global.retvalue=retText
        //console.log("retrieved text from clipboard is  --- ", retText)
        var succmsg = `Success. Successfully retrieved text -- ${retText} -- from ${fieldname} field in ${curScreenName} screen`
        return succmsg
    }
    
}catch(err){
    
    try{
        retText = await reqElement.inputValue()
        if(retText == null || retText ==""){
            console.log("Retrieved text is null or empty")
            var errmsg = "Failure. Retrieved text is null or empty"
            return errmsg
        }else{
            global.retvalue=retText
            //console.log("retrieved text from clipboard is  --- ", retText)
            var succmsg = `Success. Successfully retrieved text -- ${retText} -- from ${fieldname} field in ${curScreenName} screen`
            return succmsg
        }
       
    }catch(err){
        console.log("Failure --- ", err)
        var errmsg = `Failure. Unable to retrieve value from ${fieldname} field in ${curScreenName} screen. Error:  ${err}`
        return errmsg

    }
}

});