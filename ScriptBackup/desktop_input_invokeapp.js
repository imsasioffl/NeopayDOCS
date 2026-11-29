(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata) {
    // Escape backslashes in the executable path for Python raw string / literal
    const appPath = String(testdata || "").trim().replace(/\\/g, "\\\\");

    const pythonCode = `
import time
from pywinauto import Application, Desktop

app = Application(backend="uia").start(r"${appPath}")
time.sleep(3)

# Grab the newly launched process's main window handle
desktop = Desktop(backend="uia")
win = desktop.window(process=app.process)
win.wait("visible", timeout=20)
print(win.handle)
`;

    try {
        const result = await PythonShell.runString(pythonCode, pythonOptions);
        const handle = result && result.length ? String(result[result.length - 1]).trim() : "";

        if (!handle || isNaN(Number(handle))) {
            throw new Error("Application launched, but could not retrieve a valid window handle. Output: " + JSON.stringify(result));
        }

        // Store the handle globally so subsequent steps (ActivateWindow, textbox, button) can connect to it
        global.mainWindow = handle;
        console.log("Application launched. global.mainWindow =", global.mainWindow);

        return "Success - Successfully initiated application";
    } catch (err) {
        console.log("Failure --- ", err);
        return "Failure. Error in initiating or interacting with the application. Error: " + err;
    }
});











// (async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata) {
//     // Define the Python code to launch an application and simulate user interactions
//     const pythonCode = `import win32com.client as win32
// import time
// excel = win32.Dispatch("Excel.Application")
// excel.Visible = True
// workbook = excel.Workbooks.Open(r'C:/excel_automation/ExcelMortgages.xlsm')
// excel_window = excel.Application.Hwnd
// win32.Dispatch("WScript.Shell").AppActivate(excel_window)
// excel.SendKeys('%', True)
// time.sleep(1)  # Short delay to ensure the ribbon is activated
// excel.SendKeys('Y', True)
// time.sleep(0.5)  # Short delay to ensure 'Y' is registered
// excel.SendKeys('1', True)
// time.sleep(0.5)  # Short delay to ensure 'Y' is registered
// workbook.Close(SaveChanges=True)            
//     `;
//     try {
//         // Execute the Python code using PythonShell in an asynchronous manner
//         const result = await PythonShell.runString(pythonCode, pythonOptions);
//         // Log success message if Python code executed without errors
//         console.log("success");
//         var succmsg = "Success - Successfully initiated application and simulated interactions";
//         return succmsg;
//     } catch (err) {
//         // If the Python code fails, log the error and return a failure message
//         console.log("Failure --- ", err);
//         var errmsg = "Failure. Error in initiating or interacting with the application. Error: " + err;
//         return errmsg;
//     }
// });