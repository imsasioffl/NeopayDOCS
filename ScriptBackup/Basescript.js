/**
 * Configuration for Automation - Set the following variables in the parameter tab before execution.
 *
 * Note: The following settings are common for all automation scenarios.
 *
 * @param {number} timeoutSec - Timeout duration for individual actions in milliseconds.
 * @param {number} globalTimeout - Global timeout for the entire automation process in milliseconds.
 *
 * Settings specific for Mobile Automation.
 *
 * @param {string} platformVersion - Version of the mobile platform (e.g., Android version, iOS version).
 * @param {string} udid - Unique Device Identifier for the mobile device.
 * @param {string} appPackage - Package name of the mobile app.
 * @param {string} appActivity - Activity or main screen of the mobile app.
 * @param {string} devicePlatform - 'local' for local devices, 'cloud' for cloud devices.
 * @param {string} platformType - 'ios', 'android' for local devices; 'browserstack' for cloud devices.
 * @param {string} [user] - Your BrowserStack username (only for cloud setup).
 * @param {string} [password] - Your BrowserStack access key (only for cloud setup).
 * @param {string} [app] - Link to the uploaded mobile app on BrowserStack (only for cloud setup).
 * @param {string} [XcodeOrgId] - Your Xcode Organization ID (required for local iOS).
 * @param {string} [XcodeSigningId] - Your Xcode Signing ID (required for local iOS).
 * 
 * Settings specific for Web Automation.
 *
 * @param {string} headless - 'ON' for running in headless mode, 'OFF' otherwise.
 * @param {string} highlighter - 'ON' to enable element highlighting, 'OFF' otherwise.
 * @param {string} browser - Specify the browser to use for automation (e.g., 'chrome', 'firefox')
 * @param {string} [use_default_profile] - for chrome browser - 'ON' to use the default Chrome browser profile, 'OFF' otherwise.
 * 
*/

try {

    /**
     * External Dependencies:
     * -----------------------------------------------------------------------------
     * This section imports external libraries and modules required for various
     * functionalities within the script. 
     * -----------------------------------------------------------------------------
     */
    const async = require("async");
    const os = require('os')
    const fs = require('fs')
    const path = require('path')
    const Jimp = require("jimp")
    const lodash = require('lodash');
    const agent = require('nova-agent-utils')
    const Controller = require('appium-controller')
    const { remote } = require('webdriverio')
    const request = require("request");
  //  const wd = require('wd')
    const axios = require('axios');
    const { chromium, firefox, ie, webkit, test, expect } = require('@playwright/test')
    const { PythonShell } = require('python-shell');
    const { NodeSSH } = require('node-ssh')
    const ssh = new NodeSSH()
    const platform = os.platform();
    const sharp = require('sharp');
    const { Buffer } = require('buffer');

    // if (platform.includes('win32')) {
    //     const autoIT = require('autoit')
    // } else {
    //     console.log("OS not windows. Hence autoit not loaded")
    // }

    async function resizeBase64Image(base64Str, scale = 0.6) {
        // Remove base64 header if present
        const matches = base64Str.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        const buffer = Buffer.from(matches ? matches[2] : base64Str, 'base64');

        // Get original image dimensions
        const metadata = await sharp(buffer).metadata();

        const resizedBuffer = await sharp(buffer)
            .resize({
                width: Math.round(metadata.width * scale),
                height: Math.round(metadata.height * scale),
            })
            .toBuffer();

        const resizedBase64 = `${resizedBuffer.toString('base64')}`;
        return resizedBase64;
    }
    /**
     * Variables for Script Control:
     * -----------------------------------------------------------------------------
     * These variables serve various roles in the script and are used to control
     * aspects such as automation initiation, headless mode, and other script-related
     * functionalities. They are referenced and modified as needed during the script
     * execution.
     * -----------------------------------------------------------------------------
     */
    let runMode = false; // Flag indicating headless mode
    let timeoutSec = parseInt(timeoutsec);  // Timeout (used as default timeout for web automation) duration in seconds (converted to integer)
    let browserPlay;  // Playwright browser instance
    let context;  // Playwright context for browser pages
    let wdriver;  // Playwright page acting as the WebDriver for browser automation
    let keyword; // Current automation keyword
    let webAutomateInvoked = false; // Flag to track if webAutomate function has been invoked
    let mobileAutomateInvoked = false; // Flag to track if mobileAutomate function has been invoked
    let mdriver; //Appium mobile driver instance
    let appiumStarted = false; // Flag indicating whether Appium server has been started
    let appiumHost = "127.0.0.1" // Host address for Appium server
    let appiumPort = '4723' // Port number for Appium server
    let desiredCapabilities // Desired capabilities for mobile automation
    let mbPlatformName = "" //variable to store the platform name to pass to keywords to distinguish ios or android
    //let startAuto = false; // Flag to determine if automation should start
    // const userDataDir = path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'User Data'); // User data directory for Chrome browser profile
    const userDataDir = path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'PlaywrightUserData');

    // const userDataDir = path.join(os.tmpdir(), 'playwright-chrome-profile');
    const testdataDelimiter = "||"; // Test data delimiter for splitting test data values
    const currentDirectory = process.cwd(); // Get the current working directory of the Node.js process
    const pythonDir = path.join(currentDirectory, "python-3.12.0rc3-embed-amd64", "python"); // Construct the full path to the Python executable directory
    
    console.log("pythonDir",pythonDir);
    // Configuration for running Python scripts
    const pythonOptions = {
        mode: 'text',
        pythonPath: pythonDir, // To set the path to Python executable
        pythonOptions: ['-u'], // To Use unbuffered output
        scriptPath: '.', // To set the path to the directory containing Python script
    };
    const imageLocatorPath = path.join(process.cwd(), 'Locator_images'); // Define the path to the directory where locator images are stored
    global.userTimeout = timeoutSec // Timeout (used as default timeout for desktop and java application automation) duration in seconds
    global.downloadsDirectory = os.homedir() + '/Downloads/'; // Downloads directory for storing downloaded files
    globalObj.sys_screenshot = false; // Flag indicating whether to capture screenshots or not.
    globalObj.previous_step_ha = false; // Flag indicating whether to highlight elements or not.
    globalObj.report_result_upd = false; // Flag for report result update
    globalObj.tcpass = 0; // Counter for passed test cases
    globalObj.tcfail = 0; // Counter for failed test cases
    globalObj.tchold = 0; // Counter for on-hold test cases
    globalObj.attachement = []; // Initialize an empty array for attachments
    global.fieldlist= []; // Initialize an empty array for fieldlist
    global.retvalue = ""; // Global variable to store return values
    global.mainWindow = ""; // Global variable to store the main window handle of desktop application
    global.appHandle = ""; // Global variable to store the main window handle of Java application
    global.useDialog = "" // Global flag to check if main handle or dialog handle should be used in Java application automation
    global.appDialogHandle = ""; // Global variable to store the dialog handle of Java application
    global.selectorImageFilePath = ""; // Global variable to convert and store the image if the selector is a image
    global.alertmsg = ""; //Global variable to store the message in alert
    global.capturedDialog = "" //Global variable to store the alert handle
    let report_stepdata; //Variable to store the stepdata for reportval function
    global.screenname = ""; // Current screen name, made available to keyword functions (e.g. for radio-button handling); not used for hardcoded branching here
    global.ismasked = false; // Whether the current step's testdata should be masked in reporting

    /**
     * Config: Generic overlay/spinner selectors.
     * -----------------------------------------------------------------------------
     * Any selector in this list is checked after a button/link action; if present,
     * the script waits for it to become hidden before continuing. This is project
     * agnostic - to support a new spinner/loader, add its selector here rather than
     * writing a screen-name-specific if-condition.
     * -----------------------------------------------------------------------------
     */
    const overlaySelectors = [
        "//*[@class='loader']//*[@class='spinner-border']",
        "//mat-spinner[@role='progressbar']",
        "//div[@class='progBarContent']/img",
        "//div[@id='content']//img[contains(@src, 'loading.gif')]",
    ];

    /**
     * Config: Generic auto-confirm selectors.
     * -----------------------------------------------------------------------------
     * Any selector in this list is checked after a button/link action; if a matching
     * element is visible (e.g. a "session already active", "continue?" or "confirm"
     * popup), it is clicked automatically. Add/remove selectors here as needed for a
     * given project - no screen/field name matching is required in code.
     * -----------------------------------------------------------------------------
     */
    const autoConfirmSelectors = [
        "//input[@id='ctl00_MainPlaceHolder_btnTerminateSession']",
        // ProcessMerchantDetails -> Process_btn: after "New merchant application has been approved
        // successfully!" is shown, click the button that follows it. Skipped silently if not present.
        "//li[normalize-space(text())='New merchant application has been approved successfully!']//following::button",
    ];

    // Max wait (ms) for a spinner to disappear, and the short pause that lets a
    // spinner appear after a click before we look for it.
    const overlayWaitMs = 30000;
    const overlayDetectDelayMs = 300;

    global.reportResultFinal // Global variable to store report result from keyword.
    globalObj.stepresult = []; //To store the variables.


    /**
     * Section: Utility Functions
     * -----------------------------------------------------------------------------
     * This section contains all the utility functions used in the script.
     * Please refer to individual function comments for detailed descriptions.
     * -----------------------------------------------------------------------------
     */

    /**
     * Delays the execution by a specified duration.
     * @param {number} ms - The delay duration in milliseconds.
     * @returns {Promise} - A Promise that resolves after the specified delay.
     */
    function delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Switch to a specific page and update the activePage variable.
     * @param {Page} page - The page to switch to.
     * @returns {Promise<void>} - Resolves when the switch is complete.
     */
    async function switchToPage(page) {
        // Switch to the new page
        wdriver = page;
        // Bring the new page to the front 
        await wdriver.bringToFront();
    }

    /**
     * Check for new pages in the context and switch to the latest one if it's different.
     * @param {BrowserContext} context - The browser context to check for pages.
     * @returns {Promise<void>} - Resolves when the check and switch are complete.
     */
    async function checkAndSwitchToNewPage(context) {
        const pageSwitchTimeout = 1000; // Timeout for switching to the new page
        const titleChangeTimeout = 10000; // Timeout for waiting for the title change

        let isNewPageFound = false;

        // First loop: Check for a new page
        const pageSwitchStartTime = Date.now();
        while (Date.now() - pageSwitchStartTime < pageSwitchTimeout) {
            // Get all pages in the context
            const allPages = await context.pages();
            const newPage = allPages[allPages.length - 1];

            // Check if the new page is different from the active page
            if (newPage !== wdriver) {
                await switchToPage(newPage);
                isNewPageFound = true;
                break; // Exit the loop if a new page is found
            }

            // Add a delay before checking again
            await delay(50); // Adjust the delay interval as needed
        }

        if (isNewPageFound) {
            // Second loop: Wait for the title change if needed
            const titleChangeStartTime = Date.now();
            while (Date.now() - titleChangeStartTime < titleChangeTimeout) {
                // Get the current title
                const title = await wdriver.title();
                // console.log("Full title:", title);

                // Check if the title includes "Untitled" (case-insensitive)
                // if (!title.toLowerCase().includes("untitled")) {
                //     // Example: maximize the window using autoIT
                //     // await autoIT.WinWaitActive(title, '', 5);
                //     // const windowPos = autoIT.WinGetPos(title);
                //     // console.log("Window Position:", windowPos.top);
                //     // const titleBarX = windowPos.left + 50;
                //     // const titleBarY = windowPos.top + 10;
                //     // await autoIT.MouseClick('left', titleBarX, titleBarY, 2);
                //     return; // Exit the loop once the title changes
                // }

                // Add a delay before checking again
                await delay(50); // Adjust the delay interval as needed
            }

            // If the title doesn't change within the timeout, log an error
            console.log("Timeout: Title did not change within the specified time.");
        } else {
            // If a new page is not found within the timeout, log an error
            console.log("Timeout: New page did not load within the specified time.");
        }
    }



    /**
     * Check for closed pages in the context and switch to the previous one if needed.
     * @param {BrowserContext} context - The browser context to check for pages.
     * @returns {Promise<void>} - Resolves when the check and switch are complete.
     */
    async function checkAndSwitchToPreviousPage(context) {
        const timeout = 2000; // Maximum time to wait for the previous page
        const startTime = Date.now();

        while (Date.now() - startTime < timeout) {
            // Get all pages in the context
            const allPages = await context.pages();

            // Check if the activePage is still in the list of pages
            if (!allPages.includes(wdriver)) {
                // Get the previous page in the list
                const previousPage = allPages[allPages.length - 2];

                // Switch to the previous page if it exists
                if (previousPage) {
                    await switchToPage(previousPage);
                    return; // Return once switched to the previous page
                } else {
                    // Handle the case when there are no more pages (close the browser, etc.)
                    wdriver = null;
                    return;
                }
            }

            await delay(50); // Adjust the delay interval as needed
        }

        console.log("Timeout: Previous page not found within the specified time.");
    }



    /**
     * Checks each selector in `selectors` for a visible overlay/spinner - on the main page
     * and in every child frame - and, if found, waits for it to become hidden before
     * returning. Purely selector-driven - callers don't need to know which screen they're on.
     * @param {Page} page - The Playwright page to check on.
     * @param {string[]} [selectors=overlaySelectors] - XPath/CSS selectors to check.
     * @param {number} [hiddenTimeout=overlayWaitMs] - Max time (ms) to wait for the overlay to disappear.
     */
    async function waitForOverlaysToDisappear(page, selectors = overlaySelectors, hiddenTimeout = overlayWaitMs) {
        for (const selector of selectors) {
            // Main page plus every child frame (TSYS screens render inside frames)
            for (const frame of page.frames()) {
                try {
                    const matches = await frame.$$(selector);
                    if (matches && matches.length > 0) {
                        console.log(`Overlay/spinner detected (${selector}). Waiting for it to disappear...`);
                        await frame.waitForSelector(selector, { state: "hidden", timeout: hiddenTimeout }).catch(() => {
                            console.log(`Overlay (${selector}) did not disappear within ${hiddenTimeout}ms.`);
                        });
                    }
                } catch (err) {
                    // Frame detached / selector not applicable - move on
                }
            }
        }
    }

    /**
     * Checks each selector in `selectors` (main page and every child frame) for a visible
     * element and clicks it (e.g. a "continue anyway" or "terminate session" prompt).
     * Purely selector-driven - no screen/field name conditionals required to add new prompts.
     * @param {Page} page - The Playwright page to check on.
     * @param {string[]} [selectors=autoConfirmSelectors] - XPath/CSS selectors to check.
     * @returns {Promise<boolean>} - True if at least one element was clicked.
     */
    async function autoConfirmIfPresent(page, selectors = autoConfirmSelectors) {
        let clicked = false;
        for (const selector of selectors) {
            for (const frame of page.frames()) {
                try {
                    const matches = await frame.$$(selector);
                    if (matches && matches.length > 0) {
                        const el = matches[0];
                        const isVisible = await el.isVisible().catch(() => false);
                        if (isVisible) {
                            console.log(`Auto-confirm element found (${selector}). Clicking...`);
                            await el.click();
                            clicked = true;
                        }
                    }
                } catch (err) {
                    // Frame detached / selector not applicable - move on
                }
            }
        }
        return clicked;
    }

    /**
     * Wait out spinners; if a confirm/terminate prompt appears, click it, then wait out the
     * spinner that follows. Repeats (max `maxRounds`) until nothing is left to handle.
     * @param {Page} page - The Playwright page to check on.
     * @param {number} [maxRounds=5] - Maximum number of wait/confirm rounds.
     */
    async function handlePageBlockers(page, maxRounds = 5) {
        await delay(overlayDetectDelayMs);
        for (let round = 0; round < maxRounds; round++) {
            await waitForOverlaysToDisappear(page);
            const confirmed = await autoConfirmIfPresent(page);
            if (!confirmed) break;
            await delay(overlayDetectDelayMs);
        }
    }

    /**
     * Performs a generic upward swipe gesture on a mobile driver.
     * @param {Object} driver - The mobile/webdriverio driver instance.
     */
    async function swipeUp(driver) {
        const action = new remote.PointerActionSequence(driver);
        await action.pointerMove({ x: 500, y: 800 }).pointerDown().pause(500).pointerMove({ x: 500, y: 100 }).pointerUp().perform();
    }

    /**
     * Switches the mobile driver to a context whose name includes `targetContext`
     * (e.g. "WEBVIEW" or "NATIVE_APP").
     * @param {Object} mdriver - The mobile driver instance.
     * @param {string} targetContext - Substring to match against available context names.
     * @returns {Promise<boolean>} - True if the switch succeeded.
     */
    async function switchToContext(mdriver, targetContext) {
        try {
            const contexts = await mdriver.contexts();
            const context = contexts.find(ctx => ctx.includes(targetContext));
            if (context) {
                await mdriver.context(context);
                return true;
            } else {
                throw new Error(`${targetContext} context not found`);
            }
        } catch (err) {
            console.log(`Error switching to ${targetContext} context: `, err);
            return false;
        }
    }

    /**
     * Waits for a mobile spinner/loading indicator to disappear. Fully parameter-driven:
     * pass the platform-appropriate selector(s) instead of hardcoding an app package name.
     * @param {Object} mdriver - The mobile driver instance.
     * @param {string} spinnerSelector - Selector for the spinner element on the current platform.
     * @param {number} [timeout=30000] - Max time (ms) to wait for the spinner to disappear.
     */
    async function waitForSpinnerToDisappear(mdriver, spinnerSelector, timeout = 30000) {
        if (!spinnerSelector) {
            console.log("No spinner selector supplied. Skipping spinner wait.");
            return;
        }
        try {
            const spinner = await mdriver.$(spinnerSelector);
            const isPresent = await spinner.isExisting();
            if (isPresent) {
                console.log("Spinner detected, waiting for it to disappear...");
                await spinner.waitForExist({ reverse: true, timeout, interval: 200 });
                console.log("Spinner has disappeared.");
            } else {
                console.log("Spinner not present.");
            }
        } catch (err) {
            console.log("Unexpected spinner wait issue:", err.message);
        }
    }

    /**
     * Scrolls a native mobile screen (in the given direction) until `xpathval` becomes
     * visible, or `maxAttempts` swipes have been made.
     * @param {Object} mdriver - The mobile driver instance.
     * @param {string} xpathval - Selector to look for after each swipe.
     * @param {number} [maxAttempts=10] - Maximum number of swipe attempts.
     * @param {'up'|'down'} [direction='down'] - Swipe direction.
     * @returns {Promise<Object>} - The found element.
     */
    async function scrollToEnd(mdriver, xpathval, maxAttempts = 10, direction = 'down') {
        try {
            let attempts = 0;
            const { width, height } = await mdriver.getWindowRect();
            const centerX = Math.floor(width * 0.5);

            const getSwipeCoordinates = (dir) => {
                if (dir === 'up') {
                    return { startX: centerX, startY: Math.floor(height * 0.5), endX: centerX, endY: Math.floor(height * 0.8) };
                } else {
                    return { startX: centerX, startY: Math.floor(height * 0.5), endX: centerX, endY: Math.floor(height * 0.17) };
                }
            };

            while (attempts < maxAttempts) {
                try {
                    const el = await mdriver.$(xpathval);
                    if (await el.isDisplayed()) {
                        console.log("Element is visible. No need to scroll.");
                        return el;
                    } else {
                        console.log("Element found but not visible. Scrolling...");
                    }
                } catch (e) {
                    console.log("Element not in DOM yet. Scrolling...");
                    await mdriver.pause(100);
                }

                const { startX, startY, endX, endY } = getSwipeCoordinates(direction);
                await mdriver.performActions([{
                    type: 'pointer',
                    id: 'finger1',
                    parameters: { pointerType: 'touch' },
                    actions: [
                        { type: 'pointerMove', duration: 0, x: startX, y: startY },
                        { type: 'pointerDown', button: 0 },
                        { type: 'pointerMove', duration: 800, x: endX, y: endY },
                        { type: 'pointerUp', button: 0 }
                    ]
                }]);

                await mdriver.pause(300);
                attempts++;
                console.log(`Scroll attempt ${attempts} of ${maxAttempts}`);
            }

            throw new Error("Element not found after scrolling.");
        } catch (err) {
            console.error("Error during scrolling:", err);
            throw new Error("Failed to scroll: " + err.message);
        }
    }

    /**
     * Scrolls upward to find `xpathval`; falls back to scrolling downward if not found.
     */
    async function scrollToTextUp(mdriver, xpathval, maxAttempts = 10) {
        try {
            await scrollToEnd(mdriver, xpathval, maxAttempts, "up");
        } catch {
            await scrollToEnd(mdriver, xpathval, maxAttempts, "down");
        }
    }

    /**
     * Scrolls downward to find `xpathval`; falls back to scrolling upward if not found.
     */
    async function scrollToTextDown(mdriver, xpathval, maxAttempts = 10) {
        try {
            await scrollToEnd(mdriver, xpathval, maxAttempts, "down");
        } catch {
            await scrollToEnd(mdriver, xpathval, maxAttempts, "up");
        }
    }

    /**
     * Searches for an element within a frame and its nested child frames simultaneously.
     * @param {Frame} frame - The frame to search in.
     * @param {string} selector - The selector to search for.
     * @param {number} [timeout=20000] - The maximum time to search for the element.
     * @returns {Promise<ElementHandle | null>} - Resolves with the found element or null.
     */
    async function findElementInFrameAndChildrenParallel(frame, selector, timeout = timeoutSec) {
        const startTime = Date.now();

        async function searchFrameAndChildren(currentFrame) {
            // Calculate remaining time for the search
            const elapsedTime = Date.now() - startTime;
            const remainingTime = timeout - elapsedTime;

            if (remainingTime <= 0) {
                return null; // Timeout reached, stop searching
            }

            // Search for the element in the current frame and its child frames in parallel
            try {
                const elementPromise = currentFrame.waitForSelector(selector, { state: 'attached', timeout: remainingTime });
                const childFrames = currentFrame.childFrames();
                const childSearchPromises = childFrames.map(childFrame => searchFrameAndChildren(childFrame));

                const allPromises = [elementPromise, ...childSearchPromises];

                // Wait for any of the searches to resolve with an element
                const foundElement = await Promise.any(allPromises);
                return foundElement;
            } catch (error) {
                // If none of the promises resolve, return null
                return null;
            }
        }

        return await searchFrameAndChildren(frame);
    }

    /**
     * Waits for the page to fully load by checking the document's readiness, jQuery and Angular states.
     * @returns {Promise<void>} - Resolves when the page has fully loaded or a timeout occurs.
     */
    async function waitForPageToLoad() {
        try {
            // Wait for the page to reach the 'load' state
            await wdriver.setImplicitWaitTimeout(3000)
            await wdriver.waitForEvent('domcontentloaded');
            console.log("DOMContentLoaded event fired.");
            await wdriver.setImplicitWaitTimeout(timeoutSec);
            /*await wdriver.setImplicitWaitTimeout(3000);
            await wdriver.waitForLoadState('load');
    
            // Wait for the document.readyState to be 'complete'
            await wdriver.waitForFunction(() => document.readyState === 'complete');
    
            // Wait for jQuery to be loaded and no active AJAX requests
            await wdriver.waitForFunction(() => {
                return !window.jQuery || (!window.jQuery.active && !window.jQuery.ajax?.active);
            });
    
            // Wait for AngularJS to be loaded and rendering to be completed
            await wdriver.waitForFunction(() => {
                return !window.angular ||
                    !window.angular.element('body').injector() ||
                    !window.angular.element('body').injector().get('$rootScope').$$phase;
            });
    
            // Wait for network idle to ensure no more network requests are pending
            await wdriver.waitForLoadState('networkidle');
    
            console.log("Page has fully loaded.");
            await wdriver.setImplicitWaitTimeout(timeoutSec);*/
        } catch (err) {
            await wdriver.setImplicitWaitTimeout(timeoutSec);
            //console.error("Error during page load: ", err);
        }
    }


    /**
     * Highlights an identified element and captures a screenshot if configured to do so.
     * @param {ElementHandle} highlightlocator - The identified element to highlight.
     * @returns {Promise<void>} - Resolves when the element is highlighted and the screenshot is captured.
     */
    // async function highlightelement(highlightlocator) {
    //     let originalBorder;
    //     try {
    //         // Check if highlighting is enabled
    //         if (highlighter.toLowerCase() === "on") {
    //             if (highlightlocator !== "notrequired") {
    //                 try {
    //                     // Determine the border color based on the global status
    //                     const borderColor = (!globalObj.status || globalObj.status.toLowerCase() !== "fail") ? 'Green' : 'Red';

    //                     // Highlight the element with the specified border color
    //                     // await highlightlocator.waitFor({ state: 'visible', timeout: 10000 });
    //                     await highlightlocator.evaluate((element, borderColor) => {
    //                         // Store the original border style
    //                         element.style.border = `4px solid ${borderColor}`;
    //                     }, borderColor);

    //                 } catch (err) {
    //                     //console.log("Error highlighting element: " + err);
    //                 }
    //             }
    //         }

    //         // Capture a screenshot if sys_screenshot is not disabled            
    //         if (!globalObj.sys_screenshot) {
    //             try {
    //                 if (globalObj.sys_ess) {
    //                     const screenshotBuffer = await highlightlocator.screenshot();
    //                     globalObj.screenshot = await screenshotBuffer.toString('base64');
    //                 } else {
    //                     const screenshotBuffer = await wdriver.screenshot({ type: 'jpeg', quality: 50, fullPage: false });
    //                     globalObj.screenshot = await screenshotBuffer.toString('base64');
    //                 }
    //             } catch (err) {
    //                 console.log("Error taking screenshot: " + err);
    //             }
    //         } else {
    //             globalObj.screenshot = "";
    //         }


    //         // Reset the element's border after capturing the screenshot
    //         if (highlighter.toLowerCase() === "on" && highlightlocator !== "notrequired") {
    //             await highlightlocator.evaluate((element) => {
    //                 // Reset the border to its original style
    //                 element.style.border = '';
    //             });
    //         }

    //     } catch (err) {
    //         console.log("Error in highlighting element or taking screenshot. Error is: ", err);
    //     }
    // }

    //highlighter
    async function highlightelement(highlightlocator) {
    // "notrequired" / "noElementRequired" strings, null or undefined -> no element to highlight
    const hasElement = highlightlocator && typeof highlightlocator !== "string";
    let originalBorder;
    try {
        if (highlighter.toLowerCase() === "on" && hasElement) {
            try {
                const borderColor = (!globalObj.status || globalObj.status.toLowerCase() !== "fail") ? 'Green' : 'Red';
                await highlightlocator.evaluate((element, borderColor) => {
                    element.style.border = `4px solid ${borderColor}`;
                }, borderColor);
            } catch (err) { }
        }

        if (!globalObj.sys_screenshot) {
            try {
                if (globalObj.sys_ess && hasElement) {
                    const screenshotBuffer = await highlightlocator.screenshot();
                    globalObj.screenshot = screenshotBuffer.toString('base64');
                } else {
                    const screenshotBuffer = await wdriver.screenshot({ type: 'jpeg', quality: 50, fullPage: false });
                    globalObj.screenshot = screenshotBuffer.toString('base64');
                }
            } catch (err) {
                console.log("Error taking screenshot: " + err);
            }
        } else {
            globalObj.screenshot = "";
        }

        if (highlighter.toLowerCase() === "on" && hasElement) {
            await highlightlocator.evaluate((element) => { element.style.border = ''; }).catch(() => {});
        }
    } catch (err) {
        console.log("Error in highlighting element or taking screenshot. Error is: ", err);
    }
}

    /**
     * Starts the automation process.
     * @returns {Promise<void>} - Resolves when the automation is complete.
     */
    async function startAuto() {
        await drive("Test");
    }

    /**
     * Closes the browser if it is open.
     * @returns {Promise<void>} - Resolves when the WebDriver / Browser is closed.
     */
    async function closeWebDriver() {
        console.log("Inside quit...");

        // Check if the browser instance is not null before attempting to close
        if (browserPlay != null) {
            await browserPlay.close();
        }
    }

    /**
     * Initiates the browser for automation based on the specified configuration.
     * @returns {Promise<void>} - Resolves when the WebDriver / Browser is successfully initiated.
     */
    async function initiateWebDriver() {
        try {
            // Check if headless mode is enabled
            console.log("Check if headless mode is enabled")
            if (headless.toLowerCase() === "on") {
                runMode = true;
            }

            // Ensure the OS temp dir Playwright will mkdtemp into actually exists.
            const tempDir = process.env.TEMP || process.env.TMP || os.tmpdir();
            try {
                if (!fs.existsSync(tempDir)) {
                    fs.mkdirSync(tempDir, { recursive: true });
                    console.log("Created missing temp dir:", tempDir);
                }
                else{
                    console.log("Already path Exist in :", tempDir);

                }
            } catch (tempErr) {
                console.log("Could not verify/create temp dir:", tempDir, tempErr);
            }

            // Launch the browser based on the specified type
            if (browser.toLowerCase() === "edge") {
                // Launch Microsoft Edge browser
                browserPlay = await chromium.launch({ args: ["--start-maximized"], headless: runMode, channel: 'msedge' });

            } else if (browser.toLowerCase() === "chrome") {
                 console.log("Check if headless mode is enabled loop 2")
                // Launch Google Chrome browser
                if (use_default_profile.toLowerCase() === "on") {
                    // Code when use_default_profile is "on"
                    browserPlay = await chromium.launchPersistentContext(userDataDir, {
                        headless: false,
                        channel: 'chrome',
                        args: [
                            '--start-maximized',
                            '--disable-blink-features=AutomationControlled', // Reduces detection
                            '--disable-features=IsolateOrigins,site-per-process', // Avoid isolation issues
                            '--allow-running-insecure-content', // (if needed)
                        ],
                        viewport: null,
                        ignoreHTTPSErrors: true,
                        acceptDownloads: true,
                        // downloadsPath: path.join(__dirname, 'downloads')
                        downloadsPath: path.join(typeof __dirname !== 'undefined' ? __dirname : process.cwd(), 'downloads'),

                    });

                } else {
                    // Code for other cases when use_default_profile is not "on"
                    browserPlay = await chromium.launch({ args: ["--start-maximized"], headless: runMode, channel: 'chrome' });
                }

            } else if (browser.toLowerCase() === "firefox") {
                // Launch Mozilla Firefox browser
                browserPlay = await firefox.launch({ args: ["--start-maximized"], headless: runMode });

            } else {

                console.log("unsupported browser type: ", browser)
                throw new Error(`Unsupported Browser Type: ${browser}`);
            }

            //page handling
            if (use_default_profile.toLowerCase() === "on") {


                const pages = browserPlay.pages();
                wdriver = await browserPlay.newPage();
                wdriver.setDefaultTimeout(timeoutSec);
            } else {
                context = await browserPlay.newContext({
                    viewport: null,
                    downloadsPath: global.downloadsDirectory,
                    ignoreHTTPSErrors: true,
                    acceptDownloads: true
                });

                wdriver = await context.newPage();
                wdriver.setDefaultTimeout(timeoutSec);
            }


            let alertMessage = '';

            // Listen for the dialog event to capture the alert
            wdriver.on('dialog', async dialog => {

                console.log("inside wedriver alert capture.")
                global.alertmsg = dialog.message();
                // console.log("global.alertmsg:", global.alertmsg)
                global.capturedDialog = dialog;
                //console.log("global.capturedDialog: ", global.capturedDialog)
                //await dialog.accept(); // Accept the alert to close it
            });

        } catch (err) {
            console.log("Automation not started. Error in initiating browser - ", err);
            node.error("[function:test:BrowserInitializeErr] " + err);
            throw err
        }
    }

    /**
     * Asynchronous function to start the Appium server.
     *
     * @returns {boolean} - Returns true if the Appium server started successfully, otherwise false.
     */
    async function startAppiumServer() {
        // Maximum number of retries to check Appium server status
        const maxRetries = 10;
        try {
            // Start the Appium server
            // await Controller.startAppium({ port: appiumPort, host: appiumHost });

            // Check Appium server status and initiate the mobile driver
            let tries = 0;
            while (tries < maxRetries) {
                try {
                    const response = await axios.get(`http://${appiumHost}:${appiumPort}/wd/hub/status`);
                    console.log('Status Code:', response.status); // Print the response status code
                    //console.log('Response Body:', response.data); // Print the response body
                    console.log('Appium Server started successfully');
                    return true;
                } catch (error) {
                    console.error('Error in starting Appium Server:', error);
                    tries++;
                    //await new Promise(resolve => setTimeout(resolve, interval));
                    await delay(5000)
                }
            }
            return false;
        } catch (err) {
            // Log error if there is an issue starting Appium server
            console.log("Error in starting Appium Server: ", err);
            node.error("[function: startAppium] " + err);
        }

        // Appium not started successfully
        return false;
    }

    /**
     * Stops the Appium server and waits for confirmation.
     * If the Appium server doesn't stop within the given time, it is assumed to be stopped.
     *
     * @returns {Promise<boolean>} Promise that resolves with a boolean indicating whether Appium was successfully stopped.
     */
    async function stopAppiumServer() {
        try {
            // Stop the Appium server
            await Controller.stopAppium();

            // Check if Appium server is truly stopped by pinging
            let tries = 0;
            while (tries < 3) {
                try {
                    const response = await axios.get(`http://${appiumHost}:${appiumPort}/wd/hub/status`);
                    console.log('Status Code:', response.status); // Print the response status code                  
                    console.log("Appium server still running. Retrying...");
                    tries++;
                    await delay(5000)
                } catch (error) {
                    console.log("Appium server stopped successfully...");
                    return true;
                }
            }
            console.log("Appium server didn't stop within the given time. Assuming stopped.");
            return true;

        } catch (err) {
            console.log("Error in stopping Appium. Exception: ", err);
            node.error("[function: stopAppium] " + err);
            return false;
        }
    }

    /**
     * Function to extract testdataToUse based on the specified conditions.
     * @param {string} keyword - The keyword to determine the extraction logic.
     * @param {string} testdata - The original testdata.
     * @param {string} testdataDelimiter - The delimiter to split the testdata.
     * @returns {string} The extracted and trimmed testdataToUse.
     */
    async function extractTestdataToUse(keyword, testdata, testdataDelimiter) {
        // Check if the keyword involves verification or retrieval actions
        if (keyword.includes("verify") || keyword.includes("retrieve")) {
            // Split the testdata into parts using the specified delimiter
            const splitTestData = testdata.split(testdataDelimiter);
              console.log("splitTestData-------------",splitTestData)
            if (splitTestData.length === 1){
                 return  splitTestData[0].trim();

            }else if(splitTestData.length === 2){
               return splitTestData[1].trim()

            }else{
                console.log("newtestdata : ", splitTestData.slice(1).join(testdataDelimiter))
                return splitTestData.slice(1).join(testdataDelimiter)

            }
          
           
        } else {
            // For other keywords, use the original testdata
            return testdata;
        }
    }

    /**
     * Asynchronous function to execute web automation based on the specified keyword.
     * Handles various cases and web-specific frame switches, element highlighting,
     * screenshots, and switching pages.
     *
     * @returns {Promise<void>} Promise that resolves after the step is executed.
     */
    async function webAutomate(keyword, fieldname, fieldtype, xpathval, testdata, curScreenName, ismasked) {
       
        let testdataToUse;
        let webReturnStatus;
        let elementFoundFlag = { isFound: false };
        let elementFoundInFrames = false;

        try {

            // Make the current screen name available globally to keyword functions (e.g. radio-button handling)
            global.screenname = curScreenName;

            // Extract and trim the appropriate testdata for the specified keyword
            testdataToUse = await extractTestdataToUse(keyword, testdata, testdataDelimiter);

            // Execute the specified keyword action// Check if the keyword involves URL navigation (excluding 'navigateurl')
            if (keyword.toLowerCase().includes("url") && !keyword.toLowerCase().includes("navigateurl") && !webAutomateInvoked) {
                // Close the existing browser and initiate a new one
                if (wdriver != null) {
                    await wdriver.close();
                    await initiateWebDriver();
                }
            } else if (keyword.toLowerCase().includes("navigateurl")) {
                // Replace 'navigateurl' with 'url'
                keyword = keyword.replace("navigateurl", "url");
            } else {


                // Handle element-related actions, such as finding elements and scrolling
                if (xpathval != null && xpathval != '' && !keyword.toLowerCase().includes("dragdrop") && !keyword.toLowerCase().includes("url")) {
                    if (keyword.includes("downloadedfile")) {
                        // Set a special value for downloaded file actions
                        global.reqElement = "notRequired";
                    } else {

                        try {

                            // Wait out any spinner still on screen (main page or frames) before locating the element
                            await waitForOverlaysToDisappear(wdriver);

                             // code to build xpath based on testdata
                            if (xpathval.includes("testdata") && typeof testdataToUse === 'string') {
                                if ((keyword.includes("verify") && testdataToUse.includes("|")) || (keyword.includes("retrieve") && testdataToUse.includes("|"))) {
                                    // Split testdata by comma and handle the parts
                                    const testdataArray = testdataToUse.split("|").map(part => part.trim());
                                    // When testdata has 3 values
                                    if (testdataArray.length == 3) {
                                        xpathval = xpathval.replace("testdata", testdataArray[0]); // Use first part in xpath
                                        xpathval = xpathval.replace("testdata1", testdataArray[2]); // Use third part in xpath
                                        xpathval = xpathval.replace("testvalue", testdataArray[2]); // Use third part in xpath
                                        testdataToUse = testdataArray[1]; // Assign second part to testdata
                                    } else if (testdataArray.length == 2) {   // When testdata has 2 values
                                        xpathval = xpathval.replace("testdata", testdataArray[0]); // Use first part in xpath
                                        testdataToUse = testdataArray[1]; // Assign second part to testdata
                                    } else {
                                        testdataToUse = testdataToUse;
                                    }
                                } else if (keyword.includes("verify")) {
                                    testdataToUse = testdataToUse;
                                } else if (keyword.includes("ischecked")) {
                                    xpathval = xpathval.replace("testdata", testdataToUse.trim()); // Use first part in xpath
                                    testdataToUse = ""; // Assign second part to testdata
                                } else {
                                    xpathval = xpathval.replace("testdata", testdataToUse.trim());
                                }
                            } else {
                                // Handle case when testdata is not a string or is undefined/null
                                xpathval = xpathval.replace("testdata", testdataToUse || "");
                            }

                            console.log("xpathval:", xpathval)

                            // Call the findElementInFrame function
                            global.reqElement = await findElementInFrameAndChildrenParallel(wdriver.mainFrame(), xpathval, timeoutSec)//await findElementInFrame(wdriver.mainFrame(), xpathval, elementFoundFlag);
                            if (global.reqElement) {
                                elementFoundInFrames = true;
                                console.log("Element found and stored in global.reqElement.");

                                // Ensure the element is visible in the viewport
                                await global.reqElement.evaluate((element) => {
                                    if (element.scrollIntoViewIfNeeded) {
                                        // For Playwright (or similar environments), ensure the element is scrolled into view
                                        element.scrollIntoViewIfNeeded();
                                    } else if (typeof element.scrollIntoView === 'function') {
                                        // For environments where scrollIntoView is available
                                        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                    }
                                });

                            } else {
                                elementFoundInFrames = false;
                                console.log("No element found. global.reqElement is null.");
                            }
                            console.log("global.reqElement found ---- ", elementFoundInFrames);


                        } catch (outerException) {
                            // Handle errors in finding elements in frames
                            console.error("Error finding element in mainpage / frames: ", outerException);
                            throw outerException;
                        }
                    }

                    // Scroll into view if needed (excluding 'downloadedfile' keyword)
                    /* if (!keyword.includes("downloadedfile")) {
                         try {
                             await global.reqElement.scrollIntoViewIfNeeded({ block: 'end', inline: 'nearest', behavior: 'smooth' });
                         } catch (err) {
                             // Handle exceptions in scrolling to view
                             console.error("Exception in scroll to view:", err);
                         }
                     }*/
                } else {
                    global.reqElement = "notrequired"
                }

                if (global.reqElement) {
                    // Highlight button or link before the action
                    try {
                        if (keyword.toLowerCase().includes("button") || keyword.toLowerCase().includes("link") || keyword.toLowerCase().includes("fulltable")) {
                            await global.reqElement.waitForElementState('visible', { timeout: 10000 });

                            await highlightelement(global.reqElement);
                        }
                    } catch (err) {
                        // Handle errors in highlighting elements
                        console.error("Button highlight error:", err);
                    }
                }
            }

            webReturnStatus = await global.nova.sys.ae[node.id].keywordContext[keyword](wdriver, global.reqElement, xpathval, testdataToUse, timeoutSec, expect, fieldname, curScreenName, ismasked);

            if (keyword.includes("button") || keyword.includes("link")) {
                console.log("highlight or screenshot not called from here!!!!")

                // Generic, selector-driven checks - no screen/field name conditionals.
                // Spinner wait -> auto-click terminate prompt -> spinner wait again
                await handlePageBlockers(wdriver);

                // A button/link click can also open a new tab/window - check for that too.
                await checkAndSwitchToNewPage(wdriver.context());

            } else {

                if (keyword.includes("alertmsg")) {

                    globalObj.screenshot = ""

                } else {
                    await highlightelement(global.reqElement)

            await checkAndSwitchToNewPage(wdriver.context());
                }
            }
            try {
                await waitForPageToLoad()
            } catch (err) {
                //console.log("pageload error")
            }

        } catch (err) {
            // Handle errors during automation       
            globalObj.status = "Fail";
            const errMsg = err.toString();
            // Normalize common overlay/spinner-related failures into a friendlier message
            if (errMsg.includes("mat-spinner") || errMsg.includes("progBarContent") || errMsg.includes("spinner-border")) {
                err = "Spinner/progressbar is not visible";
            } else {
                err = errMsg;
            }
            globalObj.msg = `ERROR: Unable to invoke keyword '${keyword}' - ${err}`;
            await highlightelement("notrequired");
            webReturnStatus = globalObj.msg;
        }

        return webReturnStatus;
    }

    /**
     * Asynchronous function to initialize the mobile driver based on the specified platform setup (local or cloud).
     * Handles common capabilities, platform-specific capabilities, and initialization of the Appium server.
     *
     * @throws {Error} If Appium server couldn't be started or an unsupported platformType is provided.
     */
    async function initiateMobileDriver(testdata) {
        try {
            //Empty desiredCapabilities object
            desiredCapabilities = {}
            if (typeof testdata === 'object' && testdata !== null) {
                console.log("desired caps from MDM", testdata);
                const platformType = testdata.platformType;
                console.log("platformType --- ", platformType)
                if (platformType == null || platformType == "" || platformType == undefined) {
                    console.log("Error: PlatformType not defined")
                    throw new Error("Error: PlatformType not defined");
                } else {
                    // Field to remove
                    delete testdata.platformType;

                    //remove capabilities with empty values
                    for (let key in testdata) {
                        if (testdata.hasOwnProperty(key) && testdata[key] === '') {
                            delete testdata[key];
                        }
                    }
                    desiredCapabilities = testdata
                    // desiredCapabilities.newCommandTimeout = 300;
                    //desiredCapabilities.autoGrantPermissions = true;
                }
                console.log("desired capabilities set is --- ", desiredCapabilities)

                if (platformType.toLowerCase() === "browserstack") {
                    devicePlatform = "cloud";

                    mdriver = await remote({
                        protocol: 'http',
                        hostname: 'hub-cloud.browserstack.com',
                        path: '/wd/hub',
                        capabilities: desiredCapabilities
                    });

                } else if (platformType.toLowerCase() === "saucelabs") {
                    devicePlatform = "cloud";

                    mdriver = await remote({
                        protocol: 'http',
                        hostname: 'appium.testobject.com',
                        path: '/wd/hub',
                        capabilities: desiredCapabilities
                    });

                } else if (platformType.toLowerCase() === "perfecto") {
                    devicePlatform = "cloud";

                    mdriver = await remote({
                        protocol: 'https',
                        hostname: 'trial.perfectomobile.com',
                        port: 443,
                        path: "/nexperience/perfectomobile/wd/hub",
                        capabilities: desiredCapabilities
                    });

                } else if (platformType.toLowerCase() === "local") {
                    devicePlatform = "local";

                } else {
                    throw new Error(`Unsupported platformType: ${platformType}`);
                }
            }

            // Local (on-premises) setup
            if (devicePlatform === "local") {

                if (desiredCapabilities) {
                    console.log("ins descap");
                    desiredCapabilities['browserName'] = ""
                } else {
                    if (typeof platformVersion === 'undefined' || typeof udid === 'undefined') {
                        throw new Error('platformVersion or udid not available. Cannot proceed.');
                    }

                    // Common capabilities for both iOS and Android
                    const commonCapabilities = {
                        'appium:platformVersion': platformVersion,
                        'appium:udid': udid,
                        'noReset': noReset !== undefined ? noReset : true,
                        'appium:autoAcceptAlerts': autoAcceptAlerts !== 'undefined' ? autoAcceptAlerts : true,
                        'autoGrantPermissions': autoGrantPermissions !== undefined ? autoGrantPermissions : true,
                        'disableWindowAnimation': disableWindowAnimation !== undefined ? disableWindowAnimation : true,
                        'appium:newCommandTimeout': newCommandTimeout !== undefined ? newCommandTimeout : 240,
                        'appium:shouldTerminateApp': typeof shouldTerminateApp !== 'undefined' ? shouldTerminateApp : true,

                    };
                    if (platformName.toLowerCase() === "android") {
                        mbPlatformName = "android"
                        // Android-specific capabilities for local setup
                        if (typeof appPackage === 'undefined' || typeof appActivity === 'undefined') {
                            throw new Error('appPackage / appActivity are not available. Cannot proceed.');
                        }

                        // Use capability 'app' instead of appPackage and appActivity and set the path to the APK file if the application has to be installed by automation and deinstalled at the end of the run.
                        desiredCapabilities = {
                            ...commonCapabilities,
                            'appium:platformName': platformName !== undefined ? platformName : 'Android',
                            'appium:automationName': automationName !== undefined ? automationName : 'UiAutomator2',
                            'appium:appPackage': appPackage,
                            'appium:appActivity': appActivity,
                            'appium:browserName': browsername,
                            'appium:chromedriverExecutable': directorypath,
                            'appium:autoAcceptAlerts': autoAcceptAlerts !== 'undefined' ? autoAcceptAlerts : true,
                            'appium:autoGrantPermissions': autoGrantPermissions !== undefined ? autoGrantPermissions : true,
                            'appium:shouldTerminateApp': typeof shouldTerminateApp !== 'undefined' ? shouldTerminateApp : true,

                        };
                    } else if (platformName.toLowerCase() === "ios") {
                        mbPlatformName = "ios"
                        // iOS-specific capabilities for local setup
                        if (typeof app === 'undefined' || typeof XcodeOrgId === 'undefined' || typeof XcodeSigningId === 'undefined') {
                            throw new Error('app or XcodeOrgId or XcodeSigningId for iOS capabilities are not available. Cannot proceed.');
                        }

                        desiredCapabilities = {
                            ...commonCapabilities,
                            'platformName': platformName !== undefined ? platformName : 'iOS',
                            'automationName': automationName !== undefined ? automationName : 'XCUITest',
                            'app': app,
                            'xcodeOrgId': XcodeOrgId,
                            'xcodeSigningId': XcodeSigningId,
                            'bundleId': BundleId
                        };
                    } else {
                        throw new Error(`Unsupported platformType: ${platformType}`);
                    }
                }

                // Start Appium server and initiate driver
                const appiumStarted = await startAppiumServer();

                if (!appiumStarted) {
                    // Handle the case where Appium couldn't be started
                    console.log("Appium server couldn't be started.");
                    throw new Error("Appium server couldn't be started.");
                }

                mdriver = await remote({
                    protocol: 'http',
                    hostname: appiumHost,
                    port: Number(appiumPort),
                    path: '/wd/hub',
                    capabilities: desiredCapabilities
                });
            } else if (devicePlatform === "cloud") {
                if (!desiredCapabilities) {
                    const cloudCommonCapabilities = {
                        'os_version': version,
                        'newCommandTimeout': 240,
                    };

                    if (platformType.toLowerCase() === "browserstack") {
                        // BrowserStack-specific capabilities for cloud setup
                        desiredCapabilities = {
                            ...cloudCommonCapabilities,
                            'device': deviceName,
                            'project': 'Terra_Project',
                            'build': 'Terra_Build',
                            'name': 'Terra_Test',
                            'app': appid,
                            'browserstack.user': username,
                            'browserstack.key': accesskey,
                        };

                    } else if (platformType.toLowerCase() === "saucelabs") {
                        desiredCapabilities = {
                            ...cloudCommonCapabilities,
                            'testobject_api_key': app,
                            'platformName': 'android',
                            'platformVersion': version,
                            'acceptInsecureCerts': true,
                            'sauce:options': {
                                user: 'your_saucelabs_username',
                                accessKey: 'your_saucelabs_access_key'
                            }
                        };

                    } else if (platformType.toLowerCase() === "perfecto") {
                        desiredCapabilities = {
                            ...cloudCommonCapabilities,
                            'deviceType': 'type',
                            'automationName': automationname,
                            'platformName': 'android',
                            'platformVersion': version,
                            'model': model,
                            'deviceName': devicename,
                            'app': appname,
                            'platformBuild': bulidid,
                            'location': location,
                            'openDeviceTimeout': 5,
                            'perfecto:options': {
                                'securityToken': your_security_token
                            }
                        };

                    } else {
                        throw new Error(`Unsupported platformType: ${platformType}`);
                    }
                }
            }

            // Initialize the driver
            // console.log("desiredCapabilities: ", desiredCapabilities)
            //await mdriver.init(desiredCapabilities);
            //await mdriver.setImplicitWaitTimeout(timeoutSec);
            console.log("MobileDriver initiated successfully.");
        } catch (err) {
            console.log("Error in MobileDriver initialization: ", err);
            node.error("[function:test:MobileDriverInitializeErr] " + err);
            throw err; // Re-throw the error for higher-level error handling
        }
    }

    /**
     * Asynchronous function to execute mobile automation based on the specified keyword.
     * Handles various cases of element identification, screenshots, and keyword execution.
     *
     * @param {string} keyword - The keyword specifying the action to be performed.
     * @param {string} fieldname - The name of the field associated with the action.
     * @param {string} fieldtype - The type of the field associated with the action.
     * @param {string} xpathval - The XPath value for identifying the element.
     * @param {string} testdata - The test data associated with the action.
     * @returns {Promise<string>} Promise that resolves with the status of the mobile automation.
     */
    async function mobileAutomate(keyword, fieldname, fieldtype, xpathval, testdata, curScreenName, ismasked) {
        let testdataToUse;
        let mobileReturnStatus;
        global.screenname = curScreenName;
        // added to pass testdata - KP
        // try {

        //      // Extract and trim the appropriate testdata for the specified keyword
        //     testdataToUse = await extractTestdataToUse(keyword, testdata, testdataDelimiter);

        //       if (xpathval.includes("testdata") && typeof testdata === 'string') {
        //         xpathval = xpathval.replace("testdata", testdata.trim());
        //     } else {
        //         // Handle case when testdata is not a string or is undefined/null
        //         xpathval = xpathval.replace("testdata", testdata);
        //     }
        // added to use multiple testdata in xpathval - KP   

        try {
            // Extract and trim the appropriate testdata for the specified keyword
            testdataToUse = await extractTestdataToUse(keyword, testdata, testdataDelimiter);


            // Split testdata using the delimiter and trim each part
            const testdataArray = String(testdataToUse).split(",").map(part => part.trim());

            // Replace placeholders in xpathval based on number of testdata values
            if (testdataArray.length === 2) {
                xpathval = xpathval.replace("testdata", testdataArray[0]);
                xpathval = xpathval.replace("testdata1", testdataArray[1]);
                testdataToUse = testdataArray[1]; // Use second part for further processing
            } else if (testdataArray.length === 1) {
                xpathval = xpathval.replace("testdata", testdataArray[0]);
                testdataToUse = testdataArray[0];
            } else {
                console.warn("Expected one or two test data values separated by a comma.");
            }

            // Fallback: if xpath still includes "testdata" and not yet replaced
            if (xpathval.includes("testdata") && typeof testdata === 'string') {
                xpathval = xpathval.replace("testdata", testdata.trim());
            } else if (xpathval.includes("testdata")) {
                xpathval = xpathval.replace("testdata", testdata);
            }



            //  ================================================== KP end


            // Handle element identification based on xpathval
            if (xpathval != null && xpathval != '' && !keyword.toLowerCase().includes("isdisplayed") && !keyword.toLowerCase().includes("invoke")) {
                try {

                    try {
                        const startTime = new Date();
                        console.log("Finding ele:++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++", startTime.toLocaleTimeString());
                        // await mdriver.$(xpathval).waitForExist({ timeout: timeoutSec });
                        // global.reqElement = await mdriver.$(xpathval);
                        const startFind = Date.now();

                        // Find once
                        global.reqElement = await mdriver.$(xpathval);
                        await global.reqElement.waitForExist({ timeout: timeoutSec, interval: 500 });

                        console.log(`Find took ${(Date.now() - startFind) / 1000} sec`);
                        /* await mdriver.waitForElementByXPath(xpathval, timeoutSec);
                         global.reqElement = await mdriver.elementByXPath(xpathval);*/
                        console.log("Element found in app.");
                        const endTime = new Date();
                        console.log("Exit finding ele:+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++", endTime.toLocaleTimeString());
                        const elapsedMs = endTime - startTime;
                        console.log(`Elapsed Time: ${elapsedMs} ms`)
                    } catch (err) {
                        console.log("Error finding element in app: ", err);

                        throw new Error(`Element not found: ${err}`);
                    }



                    //await mdriver.waitForElementByXPath(xpathval, timeoutSec);
                    //global.reqElement = await mdriver.elementByXPath(xpathval);                                     
                } catch (err) {
                    console.log("Error finding element: ", err);
                    throw new Error(err);
                }
            } else {
                //console.log("Invalid or empty xpath received");
                global.reqElement = "noElementRequired"
            }



            // Take screenshot of button or link before the action if skip screenshot is disabled
            if (!globalObj.sys_screenshot) {
                try {
                    if (keyword.toLowerCase().includes("button") || keyword.includes("link")) {
                        globalObj.screenshot = await mdriver.takeScreenshot();
                        globalObj.screenshot = await globalObj.screenshot.replace(/\n/g, '');

                        const originalBase64 = 'data:image/png;base64,...'; // Your image here
                        try {
                            const resized = await resizeBase64Image(globalObj.screenshot, 0.6);
                            console.log('Resized Image:', resized);
                            globalObj.screenshot = resized
                        } catch (err) {
                            throw new Error(err)
                        }
                    }
                } catch (err) {
                    console.error("Error in taking screenshot of button element: ", err);
                    globalObj.screenshot = "";
                }
            }

            const startTime1 = new Date();
            console.log("Entering mob return status:------------------------------------------------------------------------------------------------------", startTime1.toLocaleTimeString());

            // Execute the specified keyword action
            mobileReturnStatus = await global.nova.sys.ae[node.id].keywordContext[keyword](mdriver, global.reqElement, xpathval, testdataToUse, timeoutSec, fieldtype, mbPlatformName, fieldname, curScreenName, ismasked);
            const endTime1 = new Date();
            console.log("exiting mob return status:--------------------------------------------------------------------------------------------------------", endTime1.toLocaleTimeString());
            const elapsedMs = endTime1 - startTime1;
            console.log(`Elapsed Time: ${elapsedMs} ms`)
            // Take screenshot of all elements except button & link after the action if skip screenshot is disabled
            if (!globalObj.sys_screenshot) {
                if (keyword.includes("button") || keyword.includes("link")) {
                    console.log("Screenshot not called from here!!!!")
                } else {
                    globalObj.screenshot = await mdriver.takeScreenshot();
                    globalObj.screenshot = await globalObj.screenshot.replace(/\n/g, '');
                    console.log('after screenshot resize',globalObj.screenshot);

                    try {
                        const resized = await resizeBase64Image(globalObj.screenshot, 0.6);
                        console.log('Resized Image:', resized);
                        globalObj.screenshot = resized
                    } catch (err) {
                        console.log(err)
                        throw new Error(err)
                    }
                }
            } else {
                globalObj.screenshot = ""
            }

        } catch (err) {
            // Handle errors during automation       
            globalObj.status = "Fail";
            globalObj.msg = `ERROR: Unable to invoke keyword '${keyword}' - ${err}`;
            globalObj.screenshot = "";
            mobileReturnStatus = globalObj.msg;
        }

        return mobileReturnStatus;
    }

    /**
     * Asynchronously captures a full page screenshot using PIL (Python Imaging Library).
     */
    async function captureScreenshotPIL() {
        // Python code for capturing screenshot using PIL
        const pythonCodePIL = `
from PIL import ImageGrab
import io
import base64
import time
try:
    time.sleep(2)
    reqimg = ImageGrab.grab()
    buffer = io.BytesIO()
    reqimg.save(buffer, format="PNG")
    base64_screenshot = base64.b64encode(buffer.getvalue()).decode()
    print(base64_screenshot)
except TimeoutError as e:
    print(e)
    raise e;
except Exception as e:
    print(e)
    raise e;
`;

        try {
            // Execute the Python code and capture the result
            const result = await PythonShell.runString(pythonCodePIL, pythonOptions);
            // Set the global screenshot variable with the result
            globalObj.screenshot = result[0];
        } catch (err) {
            // Handle any errors during Python execution
            console.log("Error capturing screenshot with PIL: " + err);
            // Set the global screenshot variable to an empty string
            globalObj.screenshot = "";
        }
    }

    /**
     * Asynchronously captures screenshot for desktop automation using Python scripts.
     * @param {number} winHandle - Window handle for the target application.
     */
    async function takeDesktopScreenshot(winHandle) {
        const pythonCode = `
import time
from PIL import Image
import io
import base64
from pywinauto import Application, Desktop

desktop = Desktop(backend="uia")
winApp = desktop.window(handle=int(${winHandle}))
screenshot = winApp.capture_as_image()
buffer = io.BytesIO()
screenshot.save(buffer, format="PNG")
base64_screenshot = base64.b64encode(buffer.getvalue()).decode()
time.sleep(2)
print(base64_screenshot)
`;


        // Check if skip screenshot is disabled
        if (!globalObj.sys_screenshot) {
            try {
                // Try capturing a screenshot ot application window using pywinauto
                const result = await PythonShell.runString(pythonCode, pythonOptions);
                globalObj.screenshot = result[0];
            } catch (err) {
                // An error occurred while capturing with pywinauto, attempt to use PIL for full screen screenshot
                try {
                    await captureScreenshotPIL();
                } catch (err) {
                    // Both methods failed, log the error and set screenshot to an empty string
                    console.log("Error taking screenshot: " + err);
                    globalObj.screenshot = "";
                }
            }
        } else {
            // skip screenshot is enabled, set screenshot to an empty string
            globalObj.screenshot = "";
        }
    }

    /**
     * Asynchronously closes a Windows application based on the provided handle.
     * @param {number} winHandle - Window handle for the target application.
     */
    async function closeDesktopApplication(winHandle) {
        // Python code for closing a Windows application using pywinauto
        const pythonCode = `
            import os
            from pywinauto import Application, Desktop            
            desktop = Desktop(backend="uia")
            winApp = desktop.window(handle=int(${winHandle}))
            winApp.close()
        `;
        try {
            // Execute the Python code to close the application window
            await PythonShell.runString(pythonCode, pythonOptions);
            console.log(`Window with handle ${winHandle} closed successfully.`);
        } catch (err) {
            // Log the error
            console.log(`Error in closing application window (${winHandle}): ${err}`);
        }
    }

    /**
     * Asynchronously performs desktop automation based on the provided parameters.
     *
     * @param {string} keyword - The action keyword for desktop automation.
     * @param {string} fieldname - The field name associated with the action.
     * @param {string} fieldtype - The field type associated with the action.
     * @param {string} xpathval - The XPath value for identifying UI elements.
     * @param {string} testdata - Input test data for the automation action.
     * @returns {Promise<string>} - Returns the status of the desktop automation.
     */
    async function desktopAutomate(keyword, fieldname, fieldtype, xpathval, testdata) {
        let testdataToUse;
        let desktopReturnStatus;
        let selectorPath;
        let selectorVal;
        let xpathSegments;
        let xpathSegment;

        try {
            // Extract and trim the appropriate testdata for the specified keyword
            testdataToUse = await extractTestdataToUse(keyword, testdata, testdataDelimiter);

            // Check if the keyword includes "fromclipboard"
            if (keyword.includes("fromclipboard")) {
                // If true, set default values for selectorVal and selectorPath
                selectorVal = "NoValRequired";
                selectorPath = "NoPathRequired";
            } else {
                // Split the xpathval into segments using '/'
                xpathSegments = xpathval.split('/');
                selectorPath = '';

                // Check if there are more than 2 segments in the XPath
                if (xpathSegments.length > 2) {
                    // Loop through the segments (excluding the first and last)
                    for (let i = 1; i < xpathSegments.length - 1; i++) {
                        // Trim and concatenate the segments for the selectorPath
                        xpathSegment = xpathSegments[i].trim();
                        selectorPath += `[u'${xpathSegment}']`;
                    }
                    // Set selectorVal to the last segment
                    selectorVal = xpathSegments[xpathSegments.length - 1].trim();
                } else {
                    // If there are 2 or fewer segments, set selectorVal and default selectorPath
                    selectorVal = xpathSegments[xpathSegments.length - 1].trim();
                    selectorPath = "NoPathRequired";
                }
            }

            // Execute the desktop automation action corresponding to the provided keyword
            desktopReturnStatus = await global.nova.sys.ae[node.id].keywordContext[keyword](PythonShell, pythonOptions, global.mainWindow, selectorPath, selectorVal, testdataToUse);

            // Take screenshot after the action           
            if (keyword.toLowerCase().includes("invokeapp")) {
                await captureScreenshotPIL()
            } else {
                await takeDesktopScreenshot(global.mainWindow);
            }

        } catch (err) {
            // Handle errors during automation
            globalObj.status = "Fail";
            globalObj.msg = `ERROR: Unable to invoke keyword '${keyword}' - ${err}`;
            globalObj.screenshot = "";
            desktopReturnStatus = globalObj.msg;
        }

        return desktopReturnStatus;
    }

    /**
     * Asynchronously captures a screenshot of a Java application window using pyjab or PIL.
     *
     * @param {string} reqAppHandle - The handle of the Java application window.
     * @returns {Promise<void>} - Resolves once the screenshot is captured.
     */
    async function takeJavaScreenshot(reqAppHandle) {

        const pythonCode = `
            from pyjab.jabdriver import JABDriver
            import io
            import base64
            import time
            try:
                jabdriver = JABDriver(hwnd=${reqAppHandle})
                reqimg = jabdriver.get_screenshot()   
                buffer = io.BytesIO()
                reqimg.save(buffer, format="PNG")
                base64_screenshot = base64.b64encode(buffer.getvalue()).decode()
                time.sleep(2)
                print(base64_screenshot)
            except TimeoutError as e:
                print(e)
        `;

        // Check if skip screenshot is disabled
        if (!globalObj.sys_screenshot) {
            try {
                // Try capturing a screenshot of java application using pyjab
                const result = await PythonShell.runString(pythonCode, pythonOptions);
                globalObj.screenshot = result[0];
            } catch (err) {
                // An error occurred while capturing with pyjab, attempt to use PIL for full screen screenshot
                try {
                    await captureScreenshotPIL();
                } catch (err) {
                    // Both methods failed, log the error and set screenshot to an empty string
                    console.log("Error taking screenshot: " + err);
                    globalObj.screenshot = "";
                }
            }
        } else {
            // skip screenshot is enabled, set screenshot to an empty string
            globalObj.screenshot = "";
        }

    }

    /**
     * Asynchronously closes a Java application using the provided application handle.
     *
     * @param {string} reqAppHandle - The handle of the Java application to close.
     * @returns {Promise<void>} - A Promise that resolves when the application is closed successfully.
     */
    async function closeJavaApplication(reqAppHandle) {
        const pythonCode = `
            from pyjab.jabdriver import JABDriver
            from pyjab.common.win32utils import Win32Utils
            import os
            import time
            try:
                time.sleep(4)
                jabdriver = JABDriver(hwnd=${reqAppHandle})      
                jabdriver.win32utils._set_window_foreground(hwnd=${reqAppHandle})
                reqpid = jabdriver.get_pid_from_hwnd()
                os.kill(reqpid, 9)
                print("Successfully quit application......")
            except TimeoutError as e:
                print(e)
        `;

        try {
            await PythonShell.runString(pythonCode, pythonOptions);
            console.log("Java application closed successfully");
        } catch (err) {
            console.log("Error in closing java application:", err);
            //throw err;
        }
    }

    /**
     * Asynchronously converts a base64-encoded image to a file and saves it to the specified path.
     *
     * @param {string} imagename - The name of the image file.
     * @param {string} imageval - The base64-encoded image data.
     * @returns {Promise<void>} - Resolves once the image is saved to the file system.
     */
    async function imageConverter(imagename, imageval) {
        global.selectorImageFilePath = path.join(imageLocatorPath, imagename);
        console.log("Image path:", global.selectorImageFilePath);
        if (fs.existsSync(global.selectorImageFilePath)) {
            fs.unlinkSync(global.selectorImageFilePath); // Delete the existing file if it exists
        }
        try {
            const base64string = Buffer.from(imageval, 'base64'); // Decode base64 string
            fs.writeFileSync(global.selectorImageFilePath, base64string); // Write the decoded binary data to the file
            console.log('Image saved:', global.selectorImageFilePath);
        } catch (error) {
            console.error('Error saving image:', error);
        }
    }

    /**
     * Executes Java automation actions based on the provided parameters.
     *
     * @param {string} keyword - The action keyword for Java automation.
     * @param {string} fieldname - The field name associated with the action.
     * @param {string} fieldtype - The field type associated with the action.
     * @param {string} xpathval - The XPath value for identifying UI elements.
     * @param {string} testdata - Input test data for the automation action.
     * @returns {Promise<string>} - Returns the status of the Java automation.
     */
    async function javaAutomate(keyword, fieldname, fieldtype, xpathval, testdata) {
        let testdataToUse;
        let javaReturnStatus;
        let javaSelectorType = "XPATH";
        let javaSelectorVal = xpathval;
        let handleToUse;

        try {
            // Extract and trim the appropriate testdata for the specified keyword
            testdataToUse = await extractTestdataToUse(keyword, testdata, testdataDelimiter);

            // Determine the handle to use based on the presence of a dialog
            handleToUse = global.useDialog ? global.appDialogHandle : global.appHandle;

            // Execute the Java automation action corresponding to the provided keyword
            if (keyword.includes("image")) {
                await imageConverter(JSON.parse(javaSelectorVal).name, JSON.parse(javaSelectorVal).file);
                javaReturnStatus = await global.nova.sys.ae[node.id].keywordContext[keyword](PythonShell, pythonOptions, handleToUse, javaSelectorType, global.selectorImageFilePath, testdataToUse);
            } else {
                javaReturnStatus = await global.nova.sys.ae[node.id].keywordContext[keyword](PythonShell, pythonOptions, handleToUse, javaSelectorType, javaSelectorVal, testdataToUse);
            }

            // Capture screenshots based on the keyword
            if (keyword.toLowerCase().includes("invokeapp")) {
                await captureScreenshotPIL()
            } else {
                await takeJavaScreenshot(global.appHandle);
            }

            // Close the dialog and switch the handle to the main window if applicable
            if (keyword.toLowerCase().includes("closedialog")) {
                console.log("Dialog closed. Switching handle to main window.");
                global.useDialog = false;
            }

        } catch (err) {
            // Handle errors during automation
            globalObj.status = "Fail";
            globalObj.msg = `ERROR: Unable to invoke keyword '${keyword}' - ${err}`;
            globalObj.screenshot = "";
            javaReturnStatus = globalObj.msg;
        }

        return javaReturnStatus;
    }

    /**
     * Downloads a file from a remote directory via SSH.
     * 
     * @param {NodeSSH} ssh - NodeSSH instance for SSH connection.
     * @param {object} connConfig - Configuration object for SSH connection.
     * @param {string} remdir - Remote directory path.
     * @param {string} remdiract - Active remote directory path.
     * @param {string} forremotename - Name of the remote file.
     * @param {string} forpath - Local path where the file will be downloaded.
     * @param {string} forname - Local filename.
     * @returns {boolean} - True if the file is downloaded successfully, false otherwise.
     */
    async function downloadRemoteFile(ssh, connConfig, remdir, remdiract, forremotename, forpath, forname) {
        try {
            // Connect to SSH server
            await ssh.connect(connConfig);

            // Check if the remote directory exists
            const directoryExists = await ssh.exists(remdir);
            if (directoryExists) {
                // Update active remote directory
                remdiract = remdir;

                // Construct the full path of the remote file
                remdir = remdir + forremotename;

                // Construct the local file path where the file will be downloaded
                const localFilePath = path.join(forpath, forname);

                // Download the file from the remote server
                await ssh.getFile(remdir, localFilePath);
                console.log('File downloaded successfully:', localFilePath);
                return true; // Return true indicating successful download
            } else {
                console.error('Remote directory does not exist:', remdir);
                return false; // Return false if the remote directory does not exist
            }
        } catch (err) {
            console.error('Error downloading remote file:', err);
            return false; // Return false if there is an error during the download process
        } finally {
            // Dispose the SSH connection
            ssh.dispose();
        }
    }

    startAuto();

    /**
     * Main function to execute test steps provided in the 'stepdata' parameter.
     * @param {Object} stepdata - Test step data including details like step number, baseKeyword,fieldname etc.
     */
    node.test = async function (stepdata) {

        console.log("inside node.test function")

        // Initialize variables and flags              
        let scriptstep = stepdata?.step;
        let baseKeyword = scriptstep?.keyword.toLowerCase().trim();
        let stepno, fieldname, testdata, retrieveval, screenname, scenarioname, ismasked, hubsce_name, skipScreenshot, skipHA
        let objrepdetails, uuid, platform, fieldtype, xpathval, convertedData

        if (baseKeyword != "reportval" && baseKeyword != "quit") {

            try {
                stepno = parseInt(scriptstep?.stepno);
                fieldname = scriptstep?.fieldname
                global.glFieldName = fieldname
                testdata = scriptstep?.defaultvalue;
                retrieveval = scriptstep?.sys_varname;
                screenname = scriptstep?.screenname;
                scenarioname = scriptstep?.sfname;
                ismasked = scriptstep?.mask;
                hubsce_name = scriptstep?.hubSfid || ""; // Initialize hubsce_name, ensuring it is not null or undefined, and defaulting to an empty string if necessary
                skipScreenshot = scriptstep?.sys_screenshot;
                skipHA = scriptstep?.sys_ha || ""
                objrepdetails = scriptstep?.sys_or;
                uuid = objrepdetails?.uuid.toLowerCase().trim()
                // if (uuid.includes("objweb") || uuid.includes("webobj")) {     //  KPPPPPPP
                 if (uuid.includes("objweb")){
                    platform = "web"
                } else if (uuid.includes("objmob")) {
                    platform = "mobile"
                } else {
                    platform = (objrepdetails?.platform || objrepdetails?.undefined).toLowerCase().trim();
                }
                fieldtype = objrepdetails?.type.toLowerCase().trim();
                xpathval = objrepdetails?.xpath;
                 keyword = `${platform}_${baseKeyword}_${fieldtype}`;
                // Create the 'keyword' based on baseKeyword - input, retrieve or verify    
                if (baseKeyword === "verify") {
                    // Splitting the testdata into parts using the testdataDelimiter

                    const splitTestData = testdata.split(testdataDelimiter)
                    // Creating the 'keyword' using the platform, keyword, and the first part of splitTestData
                    keyword = `${platform}_${baseKeyword}_${splitTestData[0].trim()}`;
                } else {
                    // Creating the 'keyword' using the platform, keyword, and type
                    keyword = `${platform}_${baseKeyword}_${fieldtype}`;
                }

            } catch (err) {
                throw new Error("Error in initializing variables: ", err)
            }

        }else{
            if(baseKeyword == "quit"){
                console.log("Keyword is quit")
            } else {
                console.log("inside reportval keyword")
                convertedData = {}
            }
        }

        globalObj.sys_screenshot = scriptstep?.sys_screenshot;
        globalObj.sys_ess = scriptstep?.sys_ess;
        globalObj.sys_ha = scriptstep?.sys_ha || ""
        globalObj.report_result_upd = false;

        
        if(baseKeyword == "reportval"){ 
            console.log("inside reportval keyword")
            let reportStartTime, fileStartTime, fileEndTime, reportEndtime, overallStartTime, overallEndTime, reportReturnStatus
            overallStartTime = Date.now()
            fileStartTime = Date.now()
            reportStartTime = Date.now()

             //let endtime   
            try {
                  console.log("inside reportval keyword try")   
                let localFilePath, forremotename, forremotepath, forname, forpath, fortype, conntype, connhost, connport, connusername, connpassword
                let isRemote = false
                let localCopySuccess = false
                 const readline = require('readline');
                globalObj.stepresult = [];

                // Iterate through scriptstep.data and assign variables accordingly.
                scriptstep.stepData.forEach(item => {
                    // Extract fieldname and defaultvalue from each item
                    let { fieldname, defaultvalue } = item;

                    // Dynamically create variable with fieldname as variable name
                    // and assign defaultvalue as value, or null if defaultvalue is not available
                    this[fieldname] = defaultvalue !== undefined ? defaultvalue : null;

                  
                    if (fieldname === "forremotename") {
                        forremotename = this[fieldname];
                    } else if (fieldname === "forremotepath") {
                        forremotepath = this[fieldname];
                    } else if (fieldname === "forname") {
                        forname = this[fieldname];
                        console.log("inside fornamee" , forname);
                    } else if (fieldname === "forpath") {
                        forpath = this[fieldname];
                        console.log("insode forpath" , forpath);
                    } else if (fieldname === "fortype") {
                        fortype = this[fieldname];
                        console.log("inside fortype", fortype);
                    } else if (fieldname === "conntype") {
                        conntype = this[fieldname];
                    } else if (fieldname === "connhost") {
                        connhost = this[fieldname];
                    } else if (fieldname === "connport") {
                        connport = this[fieldname];
                    } else if (fieldname === "connusername") {
                        connusername = this[fieldname];
                    } else if (fieldname === "connpassword") {
                        connpassword = this[fieldname];
                    }

                });

                if (!forremotename || !forremotepath || forremotename === "x" || forremotename === "X" || forremotepath === "x" || forremotepath === "X") {
                    isRemote = false;
                } else {
                    isRemote = true;
                }

                localFilePath = path.join(forpath, forname);

                if (isRemote) {

                    let remdir = forremotepath;
                    let remdiract = forremotepath;

                    const connConfig = {
                        host: connhost,
                        port: connport,
                        username: connusername,
                        password: connpassword
                    };

                    localCopySuccess = await downloadRemoteFile(ssh, connConfig, remdir, remdiract, forremotename, forpath, forname);

                } else {

                    console.log("inside else of isRemote function - so file is local")

                }

                fileEndTime = Date.now()

                let originalJson = scriptstep;    
                report_stepdata = scriptstep.stepData;
               
                console.log("originalJson: ", originalJson)           
            
                // Iterate through the schema array
                originalJson.schema.forEach(schemaItem => {
                    let jsonfieldname = schemaItem.fieldname;
                    convertedData[jsonfieldname] = {
                        recordtype: schemaItem.recordtype,
                        uuid: schemaItem.uuid,
                        vtype: schemaItem.vtype,
                        fields: {}
                    };
                     console.log("converted dataaaa:" ,convertedData );
                     console.log("original recordd dataaaa:" ,originalJson.records);
                    // Check if there's a corresponding true record in the records array
                    originalJson.records.forEach(record => {
                        if (record[jsonfieldname] === true) {
                             // Initialize field details

                            // convertedData[jsonfieldname][record.recordname] = {
                                let fieldDetails = {
                                stpos: parseInt(record.stpos, 10),
                                type: record.type,
                                length: parseInt(record.length, 10)
                            };
                             console.log("fielddetails: ", fieldDetails)

                            // Find the defaultvalue from stepData
                             originalJson.stepData.forEach(step => {
                               // console.log("inside fielduuid check")
                                if (step.fielduuid === record.uuid) {
                                    fieldDetails.defaultvalue = step.defaultvalue;
                                    fieldDetails.uuid = record.uuid;
                                    // Add the record details to convertedData
                                    convertedData[jsonfieldname].fields[record.recordname] = fieldDetails;
                                }else{
                                   // console.log("no matching uuid find in stepdata. hence not inserted")
                                }
                            });                            
                        }
                    });               

                });

                // Print the converted data
                // console.log("Converted Json:  ", JSON.stringify(convertedData, null, 2));

                if (fortype.toLowerCase().includes("generate")) {

                   reportReturnStatus = await global.nova.sys.ae[node.id].keywordContext["report_file_generate"](originalJson, report_stepdata, convertedData, fortype, localFilePath, overallStartTime, fileStartTime,  reportStartTime, timeoutSec);
                   if (reportReturnStatus.includes("Success")) {
                        console.log("Success. Report generated")

                        globalObj.stepresult = global.reportResultFinal
                        console.log("globalObj.stepresult final generate: " , globalObj.stepresult )
                   } else {
                        throw new Error (reportReturnStatus)
                   }

                }
            
                else if (fortype.toLowerCase().includes("verify")){

                    reportStartTime = Date.now();
                    console.log("fortype is verify. proceeding with validation");
                    
                    const fileStream = fs.createReadStream(localFilePath, "utf8");
                    console.log("readlineeeeee");
                    const rl = readline.createInterface({
                        input: fileStream,
                        crlfDelay: Infinity
                    });
                    
                    const topLevelKeys = Object.keys(convertedData);
                    let lineBuffer = [];
                    let lineCounter = 0;
                    let matchFound = false;
                    let similarities = [];
                    let discrepancies = [];
                    let recordCount = topLevelKeys.length;
                    console.log("starting to read line by line");
                    console.log("toppplevelkeyss: ", topLevelKeys);

                    await new Promise((resolve, reject) => {
                        rl.on('line', function onLine(line) {
                            lineCounter++;
                            console.log("matchFound: ", matchFound)
                    
                            if (!matchFound) {
                               console.log("inside match not found.")
                                const currentKey = topLevelKeys[0]; // Start with the first top-level record
                                const fields = Object.keys(convertedData[currentKey].fields);
                                 console.log("fieldsssss", fields);
                                //let allFieldsMatch = true;
                    
                                fields.forEach((field, index) => {
                                   // console.log("inside top level record key")
                                    const { stpos, length, defaultvalue } = convertedData[currentKey].fields[field];
                                    const valueInFile = line.substring(stpos - 1, stpos - 1 + length).trim();
                                     console.log("value in file: ", valueInFile)

                                    if (index === 0) {
                                        // For the first field, use it to determine the length of the substring to be compared
                                        const firstFieldLength = length;
                                        const firstFieldValue = line.substring(stpos - 1, stpos - 1 + firstFieldLength).trim();
                                        console.log("defaultValue or expected value: ", defaultvalue)
                                        if (firstFieldValue === defaultvalue) {
                                            // If the first field matches, proceed to check remaining fields
                                            matchFound = true
                                            similarities.push({
                                                field,
                                                expected: defaultvalue,
                                                actual: valueInFile,
                                                line: line,
                                                lineNumber: lineCounter,
                                                status: "pass",
                                                uuid: convertedData[currentKey].fields[field].uuid,
                                                sttime: reportStartTime,
                                                entime: Date.now()
                                            });
                                        } else {
                                            // If the first field does not match, set allFieldsMatch to false
                                           // console.log("firstrfiedlv alue did not match yet. ");
                                        }
                                    } else {
                                        if(matchFound){
                                        // For remaining fields, validate and push to similarities or discrepancies
                                            if (valueInFile !== defaultvalue) {
                                                discrepancies.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: valueInFile,
                                                    line: line,
                                                    lineNumber: lineCounter,
                                                    status: "fail",
                                                    uuid: convertedData[currentKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            } else {
                                                similarities.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: valueInFile,
                                                    line: line,
                                                    lineNumber: lineCounter,
                                                    status: "pass",
                                                    uuid: convertedData[currentKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            }
                                        }
                                    }
                                });
                
                            } else if (matchFound && lineBuffer.length < recordCount-1) {
                                //console.log("inside matchfound - pushing to line buffer")
                                lineBuffer.push(line); // Store the subsequent lines for checking
                               // console.log("linfeBuffer: ", lineBuffer)
                                //console.log("linfebuggerlength: ", lineBuffer.length)
                                //console.log("recorfdCount: ", recordCount)
                            }else if (matchFound && lineBuffer.length == recordCount-1) {
                                //console.log("reached required line buffer. starting validation.")
                                topLevelKeys.slice(1).forEach((key, index) => {
                                    const lineToMatch = lineBuffer[index];
                                    const fields = Object.keys(convertedData[key].fields);
                              //      let allFieldsMatch = true;
                                    let discrepanciesForLine = [];
                    
                                    fields.forEach(field => {
                                        const { stpos, length, defaultvalue } = convertedData[key].fields[field];
                                        const valueInFile = lineToMatch.substring(stpos - 1, stpos - 1 + length).trim();
                    
                                        if (valueInFile !== defaultvalue) {
                                            allFieldsMatch = false;
                                            discrepanciesForLine.push({
                                                field,
                                                expected: defaultvalue,
                                                actual: valueInFile,
                                                line: lineToMatch,
                                                status: "fail",
                                                uuid: convertedData[key].fields[field].uuid,
                                                sttime: reportStartTime,
                                                entime: Date.now()
                                            });
                                        } else {
                                            similarities.push({
                                                field,
                                                expected: defaultvalue,
                                                actual: valueInFile,
                                                line: lineToMatch,
                                                status: "pass",
                                                uuid: convertedData[key].fields[field].uuid,
                                                sttime: reportStartTime,
                                                entime: Date.now()
                                            });
                                        }
                                    });
                    
                                    discrepancies = [...discrepancies, ...discrepanciesForLine];
                                });
                    
                                //matchFound = true;
                                rl.close(); // Close the readline interface when done
                            }
                        });
                    
                        rl.on('close', async function onClose() {
                            console.log("inside rl.close");
                    
                            let updatedStepData = [];
                            report_stepdata.forEach(step => {
                                if (!matchFound) {
                                    var endTimeMatchNotFound = Date.now();
                                    const timeDuration = agent.utils.calculatDuration(fileStartTime, endTimeMatchNotFound);
                                    updatedStepData.push({
                                        ...step,
                                        actuals: "No matching line found with provided value",
                                        status: "fail",
                                        sttime: fileStartTime,
                                        endtime: endTimeMatchNotFound,
                                        duration: timeDuration
                                    });
                                } else {
                                    const matchingSimilarities = similarities.filter(sim => sim.uuid === step.fielduuid);
                                    const matchingDiscrepancies = discrepancies.filter(disc => disc.uuid === step.fielduuid);
                    
                                    let actuals = [];
                                    let status = 'not_found'; // Default status
                                    let startTimeNew = 0;
                                    let endTimeNew = 0;
                    
                                    if (matchingSimilarities.length > 0) {
                                        actuals.push(...matchingSimilarities.map(sim => `${sim.field}: Expected - ${sim.expected}, Actual - ${sim.actual}, Line - ${sim.line}`));
                                        startTimeNew = Math.min(...matchingSimilarities.map(sim => sim.sttime));
                                        endTimeNew = Math.max(...matchingSimilarities.map(sim => sim.entime));
                                        status = 'pass'; // Assuming that if there are similarities, the status is 'pass'
                                    }
                                    if (matchingDiscrepancies.length > 0) {
                                        actuals.push(...matchingDiscrepancies.map(disc => `${disc.field}: Expected - ${disc.expected}, Actual - ${disc.actual}, Line - ${disc.line}`));
                                        status = 'fail'; // If there are discrepancies, the status is 'fail'
                                        startTimeNew = Math.min(...matchingDiscrepancies.map(disc => disc.sttime));
                                        endTimeNew = Math.max(...matchingDiscrepancies.map(disc => disc.entime));
                                    }
                    
                                    if (matchingSimilarities.length === 0 && matchingDiscrepancies.length === 0) {
                                        status = 'pass';
                                        actuals.push('Successfully read file from location'); // Optionally add a message if desired
                                        startTimeNew = fileStartTime;
                                        endTimeNew = fileEndTime;
                                    }
                    
                                    const timeDuration = agent.utils.calculatDuration(startTimeNew, endTimeNew);
                                    updatedStepData.push({
                                        ...step,
                                        actuals: actuals.join('; '),
                                        status: status,
                                        sttime: startTimeNew,
                                        endtime: endTimeNew,
                                        duration: timeDuration
                                    });
                                }
                            });
                    
                            const finalResult = {
                                stepData: updatedStepData
                            };
                    
                            globalObj.stepresult = finalResult;
                    
                            resolve();
                        });
                    
                        rl.on('error', (err) => {
                            reject(err); // Reject the promise if an error occurs
                        });
                    });
                    
                   
                }
                else if(fortype.toLowerCase().includes("append")){
             
                        reportReturnStatus = await global.nova.sys.ae[node.id].keywordContext["report_file_append"](originalJson, report_stepdata, convertedData, fortype, localFilePath, overallStartTime, fileStartTime,  reportStartTime, timeoutSec);
                    if (reportReturnStatus.includes("Success")) {
                         console.log("Success. Report appended")
 
                         globalObj.stepresult = global.reportResultFinal
                         console.log("globalObj.stepresult final generate: " , globalObj.stepresult )
                    } else {
                         throw new Error (reportReturnStatus)
                    }
                  

                }else if(fortype.toLowerCase().includes("ptlf")){

                    console.log("fortype is ptlf. proceeding with validation")

                    console.log("convertedData: ", JSON.stringify(convertedData))

                    const fileStream = fs.createReadStream(localFilePath, "utf8");

                    const rl = readline.createInterface({
                        input: fileStream,
                        crlfDelay: Infinity
                    });

                    let similarities = [];
                    let discrepancies = [];
                    let lineCounter = 0;
                    const topLevelKey = Object.keys(convertedData)[0]; // Single top-level key
                    const fields = Object.keys(convertedData[topLevelKey].fields);
                    let ptlfMatchFound = false

                    console.log("starting to read line by line")

                    await new Promise((resolve, reject) => {

                        rl.on('line', function onLine(line) {
                            lineCounter++;
                            reportStartTime = Date.now();
                    
                            // Step 1: Identify the line using the first field (identifier)
                            const firstField = fields[0];
                            const { stpos: firstStpos, length: firstLength, defaultvalue: firstDefaultValue } = convertedData[topLevelKey].fields[firstField];
                            const firstFieldValue = line.substring(firstStpos - 1, firstStpos - 1 + firstLength).trim();
                    
                            if (firstFieldValue === firstDefaultValue) {
                                // Record is identified, proceed with validation
                                let currentLine = line;
                                let nextStartIndex = 0;  // Starting index for substring operations
                                let continueValidation = true;
                    
                                // Push first field result into similarities
                                similarities.push({
                                    field: firstField,
                                    expected: firstDefaultValue,
                                    actual: firstFieldValue,
                                    line: currentLine,
                                    status: "pass",
                                    uuid: convertedData[topLevelKey].fields[firstField].uuid,
                                    sttime: reportStartTime,
                                    entime: Date.now()
                                });
                    
                                console.log(`Record identified. First field ${firstField} matched: ${firstFieldValue}. Proceeding with validation...`);
                    
                                // Step 2: Continue validation for remaining fields
                                for (let i = 1; i < fields.length; i++) {
                                    const field = fields[i];
                                    const { stpos, length, defaultvalue } = convertedData[topLevelKey].fields[field];
                    
                                    if (continueValidation) {
                                        if (stpos) {
                                            // Regular field validation using stpos and length
                                            const fieldValue = currentLine.substring(stpos - 1, stpos - 1 + length).trim();
                    
                                            if (fieldValue === defaultvalue) {
                                                console.log(`Field ${field} matched: ${fieldValue}`);
                                                similarities.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: fieldValue,
                                                    line: currentLine,
                                                    status: "pass",
                                                    uuid: convertedData[topLevelKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            } else {
                                                console.log(`Field ${field} did not match: ${fieldValue}`);
                                                discrepancies.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: fieldValue,
                                                    line: currentLine,
                                                    status: "fail",
                                                    uuid: convertedData[topLevelKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            }
                                        } else {
                                            // When `stpos` is empty, find the next line using the default value
                                            console.log("inside else of stpos not found.....")
                                            const newLineStartIndex = line.indexOf(defaultvalue);

                                          
                                            if (newLineStartIndex === -1) {
                                                console.log("strich match no success. attempting partial search")
                                                // Attempt a partial match (e.g., check if line starts with the partial token)
                                                const regex = new RegExp(`^${defaultvalue}`);
                                                if (regex.test(line)) {
                                                    newLineStartIndex = line.search(regex);  // Update the index based on the partial match
                                                }
                                            }
                                            
                                            if (newLineStartIndex !== -1) {
                                                // New line starts from this index
                                                currentLine = line.substring(newLineStartIndex).trim();
                                                //nextStartIndex = newLineStartIndex;  // Update the index for next search
                    
                                                console.log(`New line formed: ${currentLine}`);
                                            
                                                similarities.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: `Formed NewLine: `,  // The new line formed based on default value
                                                    status: "pass",
                                                    line: currentLine,
                                                    uuid: convertedData[topLevelKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            
                                            } else {
                                                // If the default value is not found, stop validation
                                                console.log(`Could not find default value ${defaultvalue} in line.`);
                                                continueValidation = false;
                                                discrepancies.push({
                                                    field,
                                                    expected: defaultvalue,
                                                    actual: `Expected value ${defaultvalue} not found`,
                                                    line: line,
                                                    status: "fail",
                                                    uuid: convertedData[topLevelKey].fields[field].uuid,
                                                    sttime: reportStartTime,
                                                    entime: Date.now()
                                                });
                                            }
                                        }
                                    }
                                }
                    
                                ptlfMatchFound = true;
                                rl.close();
                            }
                        });
                    
                        rl.on('close', () => {
                            console.log('End of file reached.');
                            let updatedStepData = [];
                    
                            report_stepdata.forEach(step => {
                                if (!ptlfMatchFound) {
                                    // No matching record found, mark as fail
                                    updatedStepData.push({
                                        ...step,
                                        actuals: `No matching record found. Expected value: ${convertedData[topLevelKey].fields[fields[0]].defaultvalue} , not found in the record in the expected position: ${convertedData[topLevelKey].fields[fields[0]].stpos} `, // Provide the expected value and actual line content
                                        status: "fail",
                                        sttime: fileStartTime,
                                        endtime: Date.now(),
                                        duration: agent.utils.calculatDuration(fileStartTime, Date.now())
                                    });
                                } else {
                                    // Update based on matching similarities or discrepancies
                                    const matchingSimilarities = similarities.filter(sim => sim.uuid === step.fielduuid);
                                    const matchingDiscrepancies = discrepancies.filter(disc => disc.uuid === step.fielduuid);
                    
                                    let actuals = [];
                                    let status = 'skipped';
                                    let startTimeNew = 0;
                                    let endTimeNew = 0;
                    
                                    if (matchingSimilarities.length > 0) {
                                        actuals.push(...matchingSimilarities.map(sim => `${sim.field}: Expected - ${sim.expected}, Actual - ${sim.actual}, Line - ${sim.line}`));
                                        startTimeNew = parseInt(matchingSimilarities[0].sttime);
                                        endTimeNew = parseInt(matchingSimilarities[0].entime);
                                        status = 'pass';
                                    }
                                    if (matchingDiscrepancies.length > 0) {
                                        actuals.push(...matchingDiscrepancies.map(disc => `${disc.field}: Expected - ${disc.expected}, Actual - ${disc.actual}, Line - ${disc.line}`));
                                        status = 'fail';
                                        startTimeNew = parseInt(matchingDiscrepancies[0].sttime);
                                        endTimeNew = parseInt(matchingDiscrepancies[0].entime);
                                    }

                                    if (matchingSimilarities.length === 0 && matchingDiscrepancies.length === 0) {

                                            status = 'pass';
                                            actuals.push('Successfully read file from location'); 
                                            startTimeNew = fileStartTime
                                            endTimeNew = fileEndTime
                                       
                                    }
                    
                                    updatedStepData.push({
                                        ...step,
                                        actuals: actuals.join('; '),
                                        status: status,
                                        sttime: startTimeNew,
                                        endtime: endTimeNew,
                                        duration: agent.utils.calculatDuration(startTimeNew, endTimeNew)
                                    });
                                }
                            });
                    
                            const finalResult = {
                                stepData: updatedStepData
                            };
                    
                            globalObj.stepresult = finalResult;
                            resolve();
                        });
                    
                        rl.on('error', (err) => {
                            reject(err); // Reject the promise if an error occurs
                        });
                    }); 

                
                }

              
             }catch(err){
                console.log("reportValidation Error: ", err)
                overallEndTime = Date.now()
                await report_stepdata.forEach(async function(value, key) {
                    //if (value.fieldname == fldnm) {                               
                    report_stepdata[key].status = "fail"
                    report_stepdata[key].actuals = `Error: ${err}`
                    report_stepdata[key].screenshot = ""                   
                    report_stepdata[key].sttime = overallStartTime
                    report_stepdata[key].endtime = overallEndTime
                    report_stepdata[key].duration = agent.utils.calculatDuration(overallStartTime, overallEndTime);
                    //}
                });
            }

        } else {
            //Handles closing the browser or mobile driver based on the specified keyword and updates globalObj properties accordingly.
            if (baseKeyword.toLowerCase().includes("quit")) {
                try {
                    // Close the browser and update globalObj properties
                    if (wdriver != null) {
                        await closeWebDriver();
                    }
                    if (mdriver != null) {
                        // await mdriver.quit();
                        await mdriver.deleteSession();
                    }
                    if (appiumStarted) {
                        await stopAppiumServer()
                    }
                    if (global.mainWindow) {
                        await closeDesktopApplication(global.mainWindow)
                    }
                    if (global.appHandle) {
                        await closeJavaApplication(global.appHandle)
                    }

                    globalObj.status = "Pass";
                    globalObj.msg = "Driver successfully quit...";
                    globalObj.screenshot = "";
                } catch (err) {
                    // Handle any errors that may occur during browser closure
                    console.log("Error during quit:", err);
                    globalObj.status = "Fail";
                    globalObj.msg = "Unable to quit driver. Error: " + err;
                    globalObj.screenshot = "";
                }
            } else {
                // Initialize properties if status is not already set
                if (!globalObj.status) {
                    globalObj.status = "pass";
                    globalObj.prev_sce_name = "";
                    globalObj.status_hold = false;
                }

                // Check conditions for setting status to "Hold"
                if (globalObj.status.toLowerCase() === "fail" && !globalObj.previous_step_HA && hubsce_name === globalObj.prev_sce_name) {
                    globalObj.status = "Hold";
                    globalObj.status_hold = true;
                    console.log("Steps on hold as the hold conditions are true")
                } else {

                    if (globalObj.status === "Hold" && hubsce_name === globalObj.prev_sce_name) {
                        console.log("Step execution skipped due to status hold");
                        globalObj.status_hold = true;
                    } else {
                        console.log("Starting step execution as hold conditions are not met")
                        globalObj.status_hold = false;
                        try {
                            globalObj.status = "";
                            globalObj.status_hold = false;
                            globalObj.msg = "";
                            globalObj.screenshot = "";
                            globalObj.rtObjProp = "";
                            globalObj.varvalue = "";
                            globalObj.stepresult = [];
                            global.retvalue = ""
                            global.reqElement = ""
                            let returnStatus = "notset"

                            // Switch statement to handle different platforms
                            switch (platform) {
                                case 'web':
                                    if (!webAutomateInvoked) {
                                        // Call the initiateWebDriver function to initiate the webdriver       
                                        await initiateWebDriver();
                                        // Set the flag to true for the first invocation of webAutomate
                                        webAutomateInvoked = true;
                                    }
                                    // Execute web automation and store the returned status.
                                    returnStatus = await webAutomate(keyword, fieldname, fieldtype, xpathval, testdata, screenname, ismasked);
                                    break;

                                case 'mobile':
                                    if (!mobileAutomateInvoked) {
                                        // Call the initiateMobileDriver function to initiate the mobiledriver
                                        await initiateMobileDriver(testdata)
                                        // Set the flag to true for the first invocation of mobileAutomate
                                        mobileAutomateInvoked = true;
                                    }
                                    // Execute mobile automation and store the returned status.
                                    returnStatus = await mobileAutomate(keyword, fieldname, fieldtype, xpathval, testdata, screenname, ismasked);
                                    break;

                                case 'desktop':
                                    // Execute dektop application automation and store the returned status.                            
                                    returnStatus = await desktopAutomate(keyword, fieldname, fieldtype, xpathval, testdata);
                                    break;

                                case 'java':
                                    // Execute java application automation and store the returned status.                            
                                    returnStatus = await javaAutomate(keyword, fieldname, fieldtype, xpathval, testdata);
                                    break;

                                default:
                                    // Throw an error for unsupported platforms
                                    throw new Error(`Unsupported platform: ${platform}`);
                            }

                            // If this step's testdata is flagged as masked, redact it from the reported result.
                            if (ismasked) {
                                const masked = "*".repeat(String(testdata).length);
                                returnStatus = returnStatus.replace(String(testdata), masked);
                            }

                            // Check the status returned by the keyword
                            if (returnStatus.includes("Success")) {
                                // Set status to 'Pass' if the keyword execution is successful
                                globalObj.status = "Pass";
                                globalObj.msg = returnStatus;
                                globalObj.tcpass = globalObj.tcpass + 1;
                            } else {
                                // Set status to 'Fail' if the keyword execution fails
                                globalObj.status = "Fail";
                                globalObj.tcfail = globalObj.tcfail + 1;
                                globalObj.msg = returnStatus;
                            }

                            // Check if global.retvalue is not empty, update varvalue accordingly
                            /*Important Reminder - To get filedownload to work properly, push the filename to global.retvalue inside the keyword.
                                if (keyword.toLowerCase().includes("filedownload")) {
                                        globalObj.varvalue = global.downloadFileName;
                                    }
                            */
                            if (global.retvalue !== "") {
                                globalObj.varvalue = global.retvalue;
                            } else {
                                // If global.retvalue is empty, use the provided testdata for varvalue
                                globalObj.varvalue = testdata;
                            }

                        } catch (err) {
                            globalObj.status = "Fail"
                            globalObj.screenshot = "";
                            globalObj.msg = "Error in execution : " + err
                            node.error("[function:test] " + err);
                        }
                    }
                }

                // Update global variables to be used for next step execution
                globalObj.prev_sce_name = hubsce_name;
                globalObj.previous_step_kw = keyword;
                globalObj.previous_step_HA = skipHA;

                // Check if status is "Hold" and update related variables
                if (globalObj.status === "Hold") {
                    globalObj.msg = "Hold due to failure in previous steps";
                    globalObj.screenshot = "";
                    globalObj.varvalue = "";
                    globalObj.tchold = globalObj.tchold + 1;
                }
            }

            // Update the step result object with status, status message, actuals, screenshot, and varvalue (if available)
            globalObj.stepresult["status"] = globalObj.status.toLowerCase();
            globalObj.stepresult["statusMsg"] = globalObj.msg;
            globalObj.stepresult["actuals"] = globalObj.msg;
            globalObj.stepresult["screenshot"] = globalObj.screenshot;

            // Check if varvalue is available, update the step result with varvalue and reset globalObj.varvalue
            if (globalObj.varvalue) {
                globalObj.stepresult["varvalue"] = globalObj.varvalue;
                globalObj.varvalue = "";
            }

        }

    }

} catch (err) {
    console.log('Automation VM Script Error: ', err);
}
// Handle unhandled rejection events
process.on('unhandledRejection', (reason, p) => {
    console.error(reason, 'Unhandled Rejection at Promise', p);
    globalObj.status = "fail";
    globalObj.msg = "ERROR: SYSTEM ERROR: " + reason;
    console.log("Reason ---- ", reason);
    return;
})
// Handle uncaught exception events
process.on('uncaughtException', err => {
    console.error(err, 'Uncaught Exception thrown');
    globalObj.status = "fail";
    globalObj.msg = "ERROR: SYSTEM ERROR: " + err;
    console.log("Error ----- ", err);

    // Update globalObj.stepresult for reporting
    globalObj.stepresult["status"] = globalObj.status.toLowerCase();
    globalObj.stepresult["statusMsg"] = globalObj.msg
    globalObj.stepresult["actuals"] = globalObj.msg
    globalObj.stepresult["screenshot"] = globalObj.screenshot

    // Handle additional details in case of failure
    if (globalObj.varvalue) {
        globalObj.stepresult["varvalue"] = globalObj.varvalue;
        globalObj.varvalue = "";
    }

    if (globalObj.status === "Hold") {
        globalObj.msg = "Hold due to failure in previous steps";
        globalObj.screenshot = "";
        globalObj.varvalue = "";
        globalObj.tchold = globalObj.tchold + 1;
    } else {
        globalObj.status_hold = false;
    }
    return;
});
