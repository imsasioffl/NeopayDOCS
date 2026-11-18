(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata, pythonDir, faker, autoIT, robot, imagevalue, resolution) {
    autoIT = require('autoit');
    // newtestdata = testdata.split("##")
    let width = null;
    let height = null;
    let pythonCode = "";

    console.log("imagevalue", imagevalue);

    let escpath = "";
    if (testdata) {
        const iname = testdata.trim();
        // const tdata = newtestdata[1].trim()
        const path = require('path');
        const currentDirectory = process.cwd();
        var ipath = path.join(currentDirectory, "OR", iname);
        console.log(ipath);
        ipath = ipath.trim();

        escpath = ipath.replace(/\\/g, "\\\\");
        console.log("ipathhhhh", escpath);
        let foundflag = false;
    }

    let isBase64 = false;
    if (imagevalue) {
        isBase64 = true;
    }

    if (resolution && typeof resolution === "string") {
        // Remove leading/trailing spaces
        resolution = resolution.trim();
        // Split using regex:
        // Matches x, X, *, or any whitespace between numbers
        const parts = resolution.split(/\s*[xX*]\s*|\s+/);
        if (parts.length === 2) {
            width = parseInt(parts[0], 10);
            height = parseInt(parts[1], 10);

            if (isNaN(width) || isNaN(height)) {
                width = null;
                height = null;
            }
        }
    }

    if (width && height) {
        console.log("inside image click keyword test1---------", width, height);
        pythonCode = `
import cv2
import numpy as np
import pyautogui
import base64
import time
import ctypes
import sys
import win32gui
import win32con
import win32api

def get_scaling_factor():
    try:
        # Queries the Windows API for the logical vs physical screen width
        user32 = ctypes.windll.user32
        logical_width = user32.GetSystemMetrics(0)

        # Set process as DPI aware to get actual pixels
        user32.SetProcessDPIAware()
        physical_width = user32.GetSystemMetrics(0)

        scaling = round((physical_width / logical_width) * 100)
        return scaling
    except:
        return 100 # Fallback

current_scale = get_scaling_factor()

if current_scale != 100:
    print(f"Please set the scaling to 100% and try again")
    sys.exit(1)

def draw_overlay(x, y, w, h, duration=2):
    class_name = "Static"
    hwnd = win32gui.CreateWindowEx(
        win32con.WS_EX_LAYERED | win32con.WS_EX_TOPMOST | win32con.WS_EX_TOOLWINDOW,
        class_name,
        None,
        win32con.WS_POPUP,
        x,
        y,
        w,
        h,
        0,
        0,
        0,
        None
    )
    win32gui.SetLayeredWindowAttributes(hwnd, 0x00ffffff, 100, win32con.LWA_COLORKEY | win32con.LWA_ALPHA)
    win32gui.ShowWindow(hwnd, win32con.SW_SHOWNORMAL)

    # Draw red border
    hdc = win32gui.GetDC(hwnd)
    pen = win32gui.CreatePen(win32con.PS_SOLID, 4, win32api.RGB(255, 0, 0))
    win32gui.SelectObject(hdc, pen)
    win32gui.Rectangle(hdc, 0, 0, w, h)

    # Wait before removing
    #time.sleep(duration)
    #win32gui.DestroyWindow(hwnd)


image_path = '${escpath}'

raw_input = """${imagevalue}"""
is_base64_mode = ${isBase64 ? 'True' : 'False'}

try:
    # 1. Base Resolution (when the image was captured/stored in DB)
    base_screen_width = float(${width})
    base_screen_height = float(${height})
    threshold = 0.72

    if is_base64_mode:
        template_bytes = base64.b64decode(raw_input)
        template_np = np.frombuffer(template_bytes, dtype=np.uint8)
        template = cv2.imdecode(template_np, cv2.IMREAD_COLOR)
    else:
        template = cv2.imread(raw_input.strip(), cv2.IMREAD_COLOR)

    if template is None:
        print("Invalid image")
        exit()

    # 2. Execution Resolution (The machine running the script right now)
    current_width, current_height = pyautogui.size()

    # Calculate exact ratio differences between the two machines
    scale_w = current_width / base_screen_width
    scale_h = current_height / base_screen_height

    screenshot = pyautogui.screenshot()
    screenshot = cv2.cvtColor(np.array(screenshot), cv2.COLOR_RGB2BGR)

    best_confidence = 0
    best_location = None

    # 3. Build Core Scenarios to Test
    core_scales = []

    # Scenario A: UI element stayed the exact same pixel size (Native Desktop Apps)
    core_scales.append((1.0, 1.0))

    # Scenario B: UI scaled uniformly based on width or height (Standard OS Zoom/DPI)
    core_scales.append((scale_w, scale_w))
    core_scales.append((scale_h, scale_h))

    # Scenario C: UI stretched completely to fit the new resolution (Citrix/VMs)
    core_scales.append((scale_w, scale_h))

    # 4. Generate Variations
    # Add +/- 10% micro-adjustments to catch slight rendering differences
    variations = np.linspace(0.90, 1.10, 5)

    final_scales_to_test = set() # Using a set prevents testing duplicate scales

    for sx, sy in core_scales:
        for v in variations:
            # Rounding to 3 decimals keeps the set clean
            final_scales_to_test.add((round(sx * v, 3), round(sy * v, 3)))

    # 5. Search Loop
    for sx, sy in final_scales_to_test:
        # Failsafe: Prevent OpenCV from crashing if scaling goes below 0.1 or way too large
        if sx <= 0.1 or sy <= 0.1 or sx > 5.0 or sy > 5.0:
            continue

        resized_template = cv2.resize(
            template,
            None,
            fx=sx,
            fy=sy,
            interpolation=cv2.INTER_LINEAR
        )

        th, tw = resized_template.shape[:2]

        # Skip if the scaled template becomes larger than the user's screen
        if screenshot.shape[0] < th or screenshot.shape[1] < tw:
            continue

        result = cv2.matchTemplate(screenshot, resized_template, cv2.TM_CCOEFF_NORMED)
        _, max_val, _, max_loc = cv2.minMaxLoc(result)

        if max_val > best_confidence:
            best_confidence = max_val
            best_location = (max_loc, tw, th, sx, sy)

        # Early exit: If we find a 95%+ match, stop searching to save time
        if best_confidence >= 0.95:
            break

    # 6. Click Execution
    if best_location and best_confidence >= threshold:
        (max_loc, tw, th, sx, sy) = best_location

        center_x = max_loc[0] + tw // 2
        center_y = max_loc[1] + th // 2

        pyautogui.click(center_x, center_y)

        # Ensure this prints exactly what your JS wrapper expects to see
        print(f"found and clicked at scale X:{sx:.3f} Y:{sy:.3f} with confidence {best_confidence:.3f}")
    else:
        print("Image not available.")

except Exception as e:
    time.sleep(1)
    print(f"Error occurred: Tyring Next12", e)
`;
    } else {
        console.log("inside image click keyword test2---------");
        pythonCode = `
import pyautogui
import base64
from PIL import Image
import io
import time
import os
from pywinauto import Application
import win32gui
import win32con
import win32api

def draw_overlay(x, y, w, h, duration=2):
    class_name = "Static"
    hwnd = win32gui.CreateWindowEx(
        win32con.WS_EX_LAYERED | win32con.WS_EX_TOPMOST | win32con.WS_EX_TOOLWINDOW,
        class_name,
        None,
        win32con.WS_POPUP,
        x,
        y,
        w,
        h,
        0,
        0,
        0,
        None
    )
    win32gui.SetLayeredWindowAttributes(hwnd, 0x00ffffff, 100, win32con.LWA_COLORKEY | win32con.LWA_ALPHA)
    win32gui.ShowWindow(hwnd, win32con.SW_SHOWNORMAL)

    # Draw red border
    hdc = win32gui.GetDC(hwnd)
    pen = win32gui.CreatePen(win32con.PS_SOLID, 4, win32api.RGB(255, 0, 0))
    win32gui.SelectObject(hdc, pen)
    win32gui.Rectangle(hdc, 0, 0, w, h)

    # Wait before removing
    #time.sleep(duration)
    #win32gui.DestroyWindow(hwnd)


image_path = '${escpath}'

raw_input = """${imagevalue}"""
is_base64_mode = ${isBase64 ? 'True' : 'False'}

try:
    if is_base64_mode:
        img_bytes = base64.b64decode(raw_input)
        target = Image.open(io.BytesIO(img_bytes))
    else:
        # Standard mode: use the file path string
        target = image_path

    location = pyautogui.locateOnScreen(target, confidence=0.8)

    if location:
        center = pyautogui.center(location)
        pyautogui.click(center)

        print("Image found and clicked at scale.")

except Exception as e:
    time.sleep(1)
    print(f"Error occurred: Tyring Next12", e)
`;
    }

    const { execSync } = require("child_process");
    let foundflag = false;
    // try {
    for (let i = 1; i <= 7; i++) {
        const result = await PythonShell.runString(pythonCode, pythonOptions);
        console.log("ressss", result);
        if (result[0].includes("clicked at scale")) {
            foundflag = true;
            break;
        } else {
            try {
                // await robot.moveMouse(global.centerX, global.centerY)
                // await autoIT.Sleep(500)
                await new Promise(r => setTimeout(r, 500));
                if (testdata.toLowerCase().includes("up")) {
                    await autoIT.MouseWheel("up", 8);
                } else {
                    await autoIT.MouseWheel("down", 8);
                }

                // await autoIT.Send(WHEELDOWN, 8)
                // await robot.scrollMouse(0, -8)
                // INLINE POWERSHELL SCROLL

                console.log("successfully moved mouse to", centerX, centerY);
                // await autoIT.Sleep(1000)
                await new Promise(r => setTimeout(r, 1000));
            } catch (err) {
                console.log("inside robocatch123", err);
                var errmsg = "Failure. Error in finding image. Error: " + err;
                return errmsg;
            }
        }
    }

    if (foundflag) {
        console.log("success");
        var succmsg = "Success - Successfully clicked image and entered data";
        return succmsg;
    } else {
        console.log("inside robocatch123");
        var errmsg = "Failure. Error in finding image. ";
        return errmsg;
    }
});
