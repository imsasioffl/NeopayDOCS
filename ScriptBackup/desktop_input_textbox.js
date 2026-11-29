(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata) {


selectorVal = '[\''+selectorVal+'\']'

const pythonCode = `
from pywinauto import Application, Desktop
desktop = Desktop(backend="uia")
#winApp = desktop.window(handle=int(${mainWindow}))
if "${selectorPath}" == "NoPathRequired":
    winApp = desktop.window(handle=int(${mainWindow}))
    reqTextbox = winApp${selectorVal}
else:
    winApp = Application(backend="uia").connect(handle=${mainWindow})
    reqTextbox = winApp${selectorPath}${selectorVal}
reqTextbox.draw_outline(colour='blue', thickness=2)
reqTextbox.type_keys("{BACKSPACE}")
reqTextbox.type_keys("${testdata}")
print("success")
`;

try {
  const result = await PythonShell.runString(pythonCode, pythonOptions);
   console.log("success")
    var succmsg = "Success. Successfully entered text"
    return succmsg
}catch (err) {
        console.log("Failure --- ", err)
        var errmsg = "Failure. Unable to enter text. Error: " + err
        return errmsg
} });