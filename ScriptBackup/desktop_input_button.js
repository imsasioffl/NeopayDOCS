(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata) {

selectorVal = '[\''+selectorVal+'\']'

const pythonCode = `
from pywinauto import Application, Desktop
desktop = Desktop(backend="uia")
if "${selectorPath}" == "NoPathRequired":
    winApp = desktop.window(handle=int(${mainWindow}))
    reqButton = winApp${selectorVal}
else:
    winApp = Application(backend="uia").connect(handle=${mainWindow})
    reqButton = winApp${selectorPath}${selectorVal}
reqButton.draw_outline(colour='blue', thickness=2)
if "${testdata}" == "doubleclick":
    reqButton.click_input(double=True)
else:
    reqButton.click_input()
print("success")
`;

try {
  const result = await PythonShell.runString(pythonCode, pythonOptions);
   console.log("success")
    var succmsg = "Success. Successfully clicked button"
    return succmsg
}catch (err) {
        console.log("Failure --- ", err)
        var errmsg = "Failure. Unable to click button. Error: " + err
        return errmsg
} });