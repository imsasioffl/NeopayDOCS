(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    const { Client } = require('ssh2');
    const fs = require('fs');
    const path = require('path');

    let errorCode;

    // Validate the input contains both a local file and remote directory
    if (!testdata || !testdata.includes('|')) {
        return "Failure. testdata must be formatted as: LocalFilePath|RemoteDirectoryPath";
    }

    // Split the input into local path and remote directory
    const [localFilePath, remoteDir] = testdata.split('|').map(str => str.trim());

    // Verify the local file actually exists before trying to upload
    if (!fs.existsSync(localFilePath)) {
        return "Failure. Local file does not exist: " + localFilePath;
    }

    // Extract the file name (e.g., "mydata.txt") and build the full remote destination path
    const fileName = path.basename(localFilePath);
    const remoteFilePath = remoteDir.endsWith('/') ? `${remoteDir}${fileName}` : `${remoteDir}/${fileName}`;

    const config = {
        host: "10.172.52.11",
        port: "22",
        username: "prime",
        password: "NeoPay@NewWorld_2026"
    };

    const uploadFile = async () => {
        const conn = new Client();

        return new Promise((resolve, reject) => {
            conn.on("ready", () => {
                console.log("SSH Connected");

                conn.sftp((err, sftp) => {
                    if (err) {
                        conn.end(); 
                        return reject(err);
                    }

                    console.log(`Uploading ${localFilePath} to ${remoteFilePath}...`);

                    // fastPut handles the upload (Local -> Remote)
                    sftp.fastPut(localFilePath, remoteFilePath, {}, (err) => {
                        conn.end(); // Always close connection

                        if (err) {
                            return reject(err);
                        }

                        console.log("File uploaded successfully.");
                        resolve(remoteFilePath);
                    });
                });
            });

            conn.on("error", (err) => {
                reject(err);
            });

            conn.connect(config);
        });
    };

    try {
        const uploadedTo = await uploadFile();

        global.retvalue = uploadedTo;

        return "Success. File uploaded successfully to : " + uploadedTo;

    } catch (err) {
        errorCode = err.message || err;
        return "Failure. File upload failed : " + errorCode;
    }
});