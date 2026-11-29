(async function (PythonShell, pythonOptions, page, reqElement, xpathval, testdata, timeoutsec) {
 
global.retvalue=""
let retText=""
 
const pythonCode = `
import pywinauto
from pywinauto import clipboard
textNew = clipboard.GetData()
print(textNew)
`;
 
try {
  const result = await PythonShell.runString(pythonCode, pythonOptions);
    retText = result[0].trim()
    if(retText == null || retText ==""){
       // console.log("retrieved text from clipboard is null or empty")
        var errmsg = "Failure. Unable to enter text. Error:  " + err
        return errmsg
    }else{
        global.retvalue=retText
        //console.log("retrieved text from clipboard is  --- ", retText)
        var succmsg = "Success. Successfully retrieved text from clipboard and stored to TerraParameter"
        return succmsg
    }
}catch (err) {
        console.log("Failure --- ", err)
        var errmsg = "Failure. Unable to retrieve text from clipboard. Error: " + err
        return errmsg
} 
});