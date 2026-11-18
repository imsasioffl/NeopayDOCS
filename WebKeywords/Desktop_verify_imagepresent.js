(async function (
    PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal,
    testdata, pythonDir, faker, autoIT, robot, imagevalue
) {
    const os = require('os');
    const fs = require('fs');
    const { readFile } = fs.promises;
    const path = require('path');
    let auto_IT = require('autoit');

    try {
        if (typeof testdata !== 'string') {
            throw new Error('testdata must be a string');
        }

        const input = testdata.trim();

        console.log(
            "imagevalue--",
            String(imagevalue ?? "").substring(0, 50) + "..."
        );

        if (input.includes("iVBORw0KGg")) {
            imagevalue = input;
        } else if (/^retrievefromcommonpath/i.test(input)) {
            const commonPath = global.commonpath;

            const match = input.match(
                /^retrievefromcommonpath\(\s*([^()]+?)\s*\)$/i
            );

            if (!match) {
                throw new Error(
                    'Expected retrievefromcommonpath(filename.png)'
                );
            }

            const fileName = match[1].trim();

            if (
                path.win32.basename(fileName) !== fileName ||
                fileName.includes(':') ||
                path.win32.extname(fileName).toLowerCase() !== '.png'
            ) {
                throw new Error(
                    'Expected a PNG filename without a directory path'
                );
            }

            const imageBuffer = await readFile(
                path.win32.join(commonPath, fileName)
            );

            imagevalue = imageBuffer.toString('base64');
        }

        const useBase64 =
            imagevalue != null &&
            imagevalue !== "" &&
            imagevalue !== "null";

        let imageSetup;

        if (useBase64) {
            let base64Image;

            if (
                typeof imagevalue === 'string' &&
                imagevalue.trim().startsWith('{')
            ) {
                const imgObj = JSON.parse(imagevalue);

                if (
                    !imgObj ||
                    typeof imgObj !== 'object' ||
                    Array.isArray(imgObj)
                ) {
                    throw new Error('Expected an image JSON object');
                }

                const firstKey = Object.keys(imgObj)[0];
                base64Image = imgObj[firstKey];
            } else {
                base64Image = imagevalue;
            }

            if (typeof base64Image !== 'string') {
                throw new Error('Image Base64 must be a string');
            }

            base64Image = base64Image
                .replace(/^data:image\/[\w.+-]+;base64,/i, "")
                .replace(/\s+/g, "");

            if (!base64Image) {
                throw new Error('Image Base64 is empty');
            }

            const tempBase64Path = path.join(
                os.homedir(),
                'temp_base64.txt'
            );

            await fs.promises.writeFile(
                tempBase64Path,
                base64Image,
                'utf8'
            );

            console.log("Cleaned Base64 image length:", base64Image.length);

            const tempImagePath = path.join(
                os.homedir(),
                'temp_verify_image.png'
            );

            imageSetup = `
with open(${JSON.stringify(tempBase64Path)}, "r", encoding="utf-8") as f:
    base64_str = f.read().strip()

image_data = base64.b64decode(base64_str, validate=True)
image_path = ${JSON.stringify(tempImagePath)}

with Image.open(io.BytesIO(image_data)) as image:
    image.save(image_path)
`;
        } else {
            if (!input) {
                throw new Error('Image filename is empty');
            }

            const imagePath = path.join(process.cwd(), "OR", input);
            imageSetup = `image_path = ${JSON.stringify(imagePath)}`;
        }

        const locateImageCode = useBase64
            ? `
try:
    import cv2
except ImportError:
    location = pyautogui.locateOnScreen(image_path)
else:
    location = pyautogui.locateOnScreen(
        image_path, confidence=0.5, grayscale=True
    )
`
            : `
location = pyautogui.locateOnScreen(image_path, confidence=0.7)
`;

        const pythonCode = `
import pyautogui
import base64
from PIL import Image
import io
import time
import win32gui
import win32con
import win32api

${imageSetup}

def draw_overlay(x, y, w, h, duration=2):
    hwnd = win32gui.CreateWindowEx(
        win32con.WS_EX_LAYERED | win32con.WS_EX_TOPMOST | win32con.WS_EX_TOOLWINDOW,
        "Static",
        None,
        win32con.WS_POPUP,
        int(x),
        int(y),
        int(w),
        int(h),
        0,
        0,
        0,
        None
    )

    try:
        win32gui.SetLayeredWindowAttributes(
            hwnd,
            0x00ffffff,
            100,
            win32con.LWA_COLORKEY | win32con.LWA_ALPHA
        )
        win32gui.ShowWindow(hwnd, win32con.SW_SHOWNORMAL)

        hdc = win32gui.GetDC(hwnd)
        pen = win32gui.CreatePen(
            win32con.PS_SOLID, 4, win32api.RGB(255, 0, 0)
        )
        old_pen = win32gui.SelectObject(hdc, pen)

        try:
            win32gui.Rectangle(hdc, 0, 0, int(w), int(h))
        finally:
            win32gui.SelectObject(hdc, old_pen)
            win32gui.DeleteObject(pen)
            win32gui.ReleaseDC(hwnd, hdc)

        time.sleep(duration)
    finally:
        win32gui.DestroyWindow(hwnd)

try:
${locateImageCode.trim().split("\n").map(line => "    " + line).join("\n")}
except pyautogui.ImageNotFoundException:
    location = None

if location:
    draw_overlay(
        location.left, location.top,
        location.width, location.height
    )
    print("Image found and verified", flush=True)
else:
    print("Image not found", flush=True)
`;

        for (let attempt = 1; attempt <= 8; attempt++) {
            const result = await PythonShell.runString(
                pythonCode,
                pythonOptions
            );

            const output = Array.isArray(result)
                ? result.join("\n")
                : String(result);

            console.log("Python Result:", output);

            if (
                output.split(/\r?\n/).some(
                    line => line.trim() === "Image found and verified"
                )
            ) {
                return "Success - Image found.";
            }

            if (attempt < 8) {
                console.log(
                    `Image not found. Scrolling down... Attempt ${attempt}`
                );

                await robot.moveMouse(global.centerX, global.centerY);

                if (useBase64) {
                    await auto_IT.MouseWheel("down", 4);
                } else {
                    await robot.scrollMouse(0, -3);
                }

                await new Promise(resolve => setTimeout(resolve, 2000));
            }
        }

        return "Failure - Image not found on screen.";
    } catch (err) {
        console.error("Exception in image verification:", err);

        return "Failure. Error in finding image. Error: " +
            (err instanceof Error ? err.message : String(err));
    }
});
