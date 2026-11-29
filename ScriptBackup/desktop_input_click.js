(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata, fieldname, curScreenName, cropX, cropY, cropW, cropH) {

    const actionType = testdata ? testdata.toLowerCase().trim() : "";
    
    // Check if we have a valid selector or if we need to use CropX/CropY coordinates
    const hasSelector = selectorVal && selectorVal.trim() !== "" && selectorVal !== "undefined";
    const formattedSelectorVal = hasSelector ? `['${selectorVal}']` : "";

    const pythonCode = `
import time
from pywinauto import Application, Desktop, keyboard, mouse

desktop = Desktop(backend="uia")
winApp = desktop.window(handle=int(${mainWindow}))

has_selector = ${hasSelector ? "True" : "False"}
action = "${actionType}"

if has_selector:
    if "${selectorPath}" == "NoPathRequired":
        reqButton = winApp${formattedSelectorVal}
    else:
        app = Application(backend="uia").connect(handle=${mainWindow})
        reqButton = app${selectorPath}${formattedSelectorVal}
    
    reqButton.draw_outline(colour='blue', thickness=2)

    if action == "doubleclick":
        reqButton.click_input(double=True)
    elif action == "tripleclick":
        reqButton.click_input(double=True)
        reqButton.click_input()
    elif action == "rightclick":
        reqButton.right_click_input()
    elif action == "middleclick":
        reqButton.click_input(button='middle')
    elif action == "ctrlclick":
        keyboard.send_keys('{VK_CONTROL down}')
        try:
            reqButton.click_input()
        finally:
            keyboard.send_keys('{VK_CONTROL up}')
    elif action == "shiftclick":
        keyboard.send_keys('{VK_SHIFT down}')
        try:
            reqButton.click_input()
        finally:
            keyboard.send_keys('{VK_SHIFT up}')
    elif action == "altclick":
        keyboard.send_keys('{VK_MENU down}')
        try:
            reqButton.click_input()
        finally:
            keyboard.send_keys('{VK_MENU up}')
    elif action == "forceclick":
        try:
            reqButton.invoke()
        except Exception:
            reqButton.click_input()
    elif action == "accept":
        reqButton.click_input()
        time.sleep(0.5)
        keyboard.send_keys('{ENTER}')
    elif action == "dismiss":
        reqButton.click_input()
        time.sleep(0.5)
        keyboard.send_keys('{ESC}')
    else:
        reqButton.click_input()

else:
    # Coordinate-based click using CropX, CropY, CropW, CropH
    cx = int(${cropX || 0}) + (int(${cropW || 0}) // 2)
    cy = int(${cropY || 0}) + (int(${cropH || 0}) // 2)
    
    # Optional: If CropX/CropY are relative to the application window rather than full screen,
    # uncomment the 3 lines below to offset by the window's top-left corner:
    # rect = winApp.rectangle()
    # cx += rect.left
    # cy += rect.top

    coords = (cx, cy)

    if action == "doubleclick":
        mouse.double_click(button='left', coords=coords)
    elif action == "tripleclick":
        mouse.double_click(button='left', coords=coords)
        mouse.click(button='left', coords=coords)
    elif action == "rightclick":
        mouse.right_click(coords=coords)
    elif action == "middleclick":
        mouse.click(button='middle', coords=coords)
    elif action == "ctrlclick":
        keyboard.send_keys('{VK_CONTROL down}')
        try:
            mouse.click(button='left', coords=coords)
        finally:
            keyboard.send_keys('{VK_CONTROL up}')
    elif action == "shiftclick":
        keyboard.send_keys('{VK_SHIFT down}')
        try:
            mouse.click(button='left', coords=coords)
        finally:
            keyboard.send_keys('{VK_SHIFT up}')
    elif action == "altclick":
        keyboard.send_keys('{VK_MENU down}')
        try:
            mouse.click(button='left', coords=coords)
        finally:
            keyboard.send_keys('{VK_MENU up}')
    elif action == "accept":
        mouse.click(button='left', coords=coords)
        time.sleep(0.5)
        keyboard.send_keys('{ENTER}')
    elif action == "dismiss":
        mouse.click(button='left', coords=coords)
        time.sleep(0.5)
        keyboard.send_keys('{ESC}')
    else:
        mouse.click(button='left', coords=coords)

print("success")
`;

    try {
        const result = await PythonShell.runString(pythonCode, pythonOptions);
        console.log("success", result);

        if (actionType === "accept") {
            return `Success. Successfully clicked the ${fieldname} button in ${curScreenName} and accepted the alert window`;
        } else if (actionType === "dismiss") {
            return `Success. Successfully clicked the ${fieldname} button in ${curScreenName} and dismissed the alert window`;
        }
        return `Success. Successfully clicked ${fieldname} button in ${curScreenName} screen`;

    } catch (err) {
        console.log("Failure --- ", err);
        return `Failure. Failed to click ${fieldname} button in ${curScreenName}. Error is: ${err}`;
    }
});