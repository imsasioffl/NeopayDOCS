(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    // let smsg = [];
try{
    
    const fs = require('fs');
    const path = require('path');
    
    // Helper function to generate a random 5-digit number
    function generateRandomNumber() {
        return Math.floor(10000 + Math.random() * 90000);
    }
    
     const originalFilePath = path.resolve(testdata);
        const originalFileName = path.basename(originalFilePath);
        const fileDir = path.dirname(originalFilePath);

        // Generate a new file name with a random 5-digit number
        const randomNumber = generateRandomNumber();
        const newFileName = `${path.basename(originalFileName, path.extname(originalFileName))}_${randomNumber}${path.extname(originalFileName)}`;
        const newFilePath = path.join(fileDir, newFileName);

        // Copy the original file to the new file with the new name
        fs.copyFileSync(originalFilePath, newFilePath);

    
    // Start waiting for file chooser before clicking. Note no await.
    const fileChooserPromise = page.waitForEvent('filechooser');
    await reqElement.click();
    const fileChooser = await fileChooserPromise;
        await page.waitForTimeout(3000);

    await fileChooser.setFiles(newFilePath);
    // await page.waitForTimeout(3000);

        smsg = "Success. File successfully uploaded";
        global.retvalue= newFileName
        // smsg[2] = "";
        return smsg;  
}
   catch(err){
        console.log("Failure --- ", err);
//   smsg[0] = "Failure";
        smsg = "Failure. Failed to upload file. Error: " + err;
        return smsg;  
}
});