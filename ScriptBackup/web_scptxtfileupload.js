(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    const { Client } = require('ssh2');
    const fs = require('fs');
    const os = require('os');
    const path = require('path');

    global.retvalue = false;

    if (!testdata || !testdata.includes('|')) {
        return 'Failure. testdata must be: LocalFilePath|RemoteDirectoryPath';
    }

    const separatorIndex = testdata.indexOf('|');
    const localFilePath = testdata.slice(0, separatorIndex).trim();
    const remoteDir = testdata.slice(separatorIndex + 1).trim().replace(/\/+$/, '');

    if (!localFilePath || !remoteDir) {
        return 'Failure. Both local file path and remote directory are required.';
    }

    if (!fs.existsSync(localFilePath) || !fs.statSync(localFilePath).isFile()) {
        return 'Failure. Local file does not exist or is not a file: ' + localFilePath;
    }

    const fileName = path.basename(localFilePath);
    const remoteFilePath = remoteDir + '/' + fileName;
    const remoteTemporaryPath = remoteDir + '/.' + fileName + '.' + Date.now() + '.part';
    const localTemporaryPath = path.join(
        os.tmpdir(),
        'terra_scp_' + process.pid + '_' + Date.now() + '_' + fileName
    );
    
    const config = {
        host: "10.172.52.11",
        port: "22",
        username: "prime",
        password: "NeoPay@NewWorld_2026",
        readyTimeout: Math.max(Number(timeoutsec) || 30, 10) * 1000
    };


    function createUnixTextCopy(sourcePath, temporaryPath) {
        const source = fs.readFileSync(sourcePath);

        // A NUL byte normally means this is a binary file. Converting its line endings
        // would corrupt it, so fail instead of silently changing the data.
        if (source.includes(0x00)) {
            throw new Error('The selected file appears to be binary. Text-mode upload was not applied.');
        }

        // Reproduce WinSCP Text mode without re-encoding the file. This preserves
        // all non-line-ending bytes, including UTF-8 BOM and non-ASCII data.
        const convertedBytes = [];
        for (let index = 0; index < source.length; index++) {
            if (source[index] === 0x0D) {
                if (source[index + 1] === 0x0A) index++;
                convertedBytes.push(0x0A);
            } else {
                convertedBytes.push(source[index]);
            }
        }
        fs.writeFileSync(temporaryPath, Buffer.from(convertedBytes), { flag: 'wx' });
    }

    function uploadAtomically(sourcePath) {
        const conn = new Client();

        return new Promise((resolve, reject) => {
            let settled = false;

            const fail = (err) => {
                if (settled) return;
                settled = true;
                try { conn.end(); } catch (_) {}
                reject(err);
            };

            conn.once('ready', () => {
                conn.sftp((sftpError, sftp) => {
                    if (sftpError) return fail(sftpError);

                    // Upload under a temporary name first. The final rename prevents a
                    // folder watcher from reading the file while it is only partly uploaded.
                    sftp.fastPut(sourcePath, remoteTemporaryPath, {}, (putError) => {
                        if (putError) return fail(putError);

                        sftp.rename(remoteTemporaryPath, remoteFilePath, (renameError) => {
                            if (renameError) {
                                // Best-effort cleanup of an incomplete/temporary remote file.
                                return sftp.unlink(remoteTemporaryPath, () => fail(renameError));
                            }

                            if (settled) return;
                            settled = true;
                            conn.end();
                            resolve(remoteFilePath);
                        });
                    });
                });
            });

            conn.once('error', fail);
            conn.connect(config);
        });
    }

    try {
        createUnixTextCopy(localFilePath, localTemporaryPath);
        const uploadedTo = await uploadAtomically(localTemporaryPath);
        console.log("File uploaded to : ", uploadedTo)
        global.retvalue = uploadedTo;
        return 'Success. File uploaded in Unix text mode to: ' + uploadedTo;
    } catch (err) {
        global.retvalue = false;
        console.log("unable to upload File : ", err)
        return 'Failure. File upload failed: ' + (err && err.message ? err.message : String(err));
    } finally {
        try {
            if (fs.existsSync(localTemporaryPath)) fs.unlinkSync(localTemporaryPath);
        } catch (_) {}
    }
});