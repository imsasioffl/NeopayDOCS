(async function (page, reqElement, xpathval, verRetTestData, timeoutsec) {
const path = require('path');

try{
    
    const waitForDownload = async (maxAttempts, interval) => {
    let attempts = 0;
    let downloadPath = '';

    return new Promise((resolve, reject) => {
        const downloadHandler = async (download) => {
            try {
                console.log("Inside download event handler.");

                // Capture the suggested download path
                downloadPath = global.downloadsDirectory + download.suggestedFilename();
                
                // Save the download to the specified location
                await download.saveAs(downloadPath);

                // Clean up listener
                page.off('download', downloadHandler);

                console.log(`Downloaded file saved at: ${downloadPath}`);
                
                resolve(downloadPath); // Resolve the promise with the download path
            } catch (error) {
                reject(new Error('Download failed: ' + error.message));
            }
        };

        page.on('download', downloadHandler);

        const checkInterval = setInterval(() => {
            attempts++;
            if (downloadPath) {
                clearInterval(checkInterval);
                resolve(downloadPath);
            } else if (attempts >= maxAttempts) {
                clearInterval(checkInterval);
                reject(new Error('Download not completed within the specified time.'));
            }
         }, interval);
        });
    };
    

   
    if (global.downloadFilePathDynamic == null || global.downloadFilePathDynamic == "") {
        
        
        console.log("fild download path not found. Entering wait for file download")
        
        global.downloadFilePathDynamic = await waitForDownload(60, 500); // Check every 500 ms for up to 5 times
        
        if (!global.downloadFilePathDynamic) {
            throw new Error('File was not downloaded within the specified time.');
        } else {
            console.log(`File downloaded successfully: ${global.downloadFilePathDynamic}`);
            var newFilePath = path.normalize(global.downloadFilePathDynamic);
            var updatedFilePath = newFilePath.replace(/\\/g, '/');
            console.log("updatedFilePath: ", updatedFilePath)
            global.retvalue= updatedFilePath 
            global.downloadFilePathDynamic =''
            const succmsg = `Success: File download successfuly to -- ${updatedFilePath}`;
            return succmsg;
        }
     
    }else{
        
        console.log("downloadPath: ",  global.downloadFilePathDynamic)
        console.log("success")
        var newFilePath = path.normalize(global.downloadFilePathDynamic);
        var updatedFilePath = newFilePath.replace(/\\/g, '/');;
        console.log("updatedFilePath: ", updatedFilePath)
        global.retvalue= updatedFilePath 
       // global.retvalue= global.downloadFilePathDynamic
        global.downloadFilePathDynamic =''
        const succmsg = `Success: File download successfuly to -- ${updatedFilePath}`;
        return succmsg;
    }
    
    

     
}catch(err){
        console.log("Failure --- ", err)
        var failmsg = "Failure: Error in file download. Error: " + err
        return failmsg
}
 
});
 
 
