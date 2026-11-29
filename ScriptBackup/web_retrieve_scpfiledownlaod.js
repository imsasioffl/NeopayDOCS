(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    const { Client } = require('ssh2');
    const fs = require('fs');
    const path = require('path');

    // ---- config (unchanged) ----
    const config = {
        host: "10.172.52.11",
        port: "22",
        username: "prime",
        password: "NeoPay@NewWorld_2026"
    };

    // ---- testdata format ----
    // Multiple entries separated by ";;"
    // Each entry: "label::remoteDir/pattern"  (optionally "label::remoteDir/pattern::count")
    // Example:
    // "merchant::/primefs/0351_mashu/interfaces_outgoing/*Merchant_info_*;;txn::/primefs/0351_mashu/interfaces_outgoing/*Transaction_*::3"
    //
    // Whatever "label" you give is created as its own folder directly under the base path
    // (rooted — no parent wrapper folder), e.g. "Terminalfiles::..." -> ./Terminalfiles/
    const ENTRY_DELIM = ';;';
    const FIELD_DELIM = '::';   // was '|||' — Terra-Agent pre-splits on '||' and mangles it
    const DEFAULT_COUNT = 200; // kept for entries that still pass a count; unused by the latest-date filter

    const basePath = path.resolve(".");
    const epochTime = new Date().getTime();

    const parseEntries = (raw) => {
        return raw.split(ENTRY_DELIM).map(chunk => chunk.trim()).filter(Boolean).map(chunk => {
            const parts = chunk.split(FIELD_DELIM).map(p => p.trim());
            const [label, fullPath, countStr] = parts;
            if (!label || !fullPath) {
                throw new Error(`Malformed testdata entry (expected label${FIELD_DELIM}path): "${chunk}"`);
            }
            const lastSlashIndex = fullPath.lastIndexOf('/');
            const remoteDir = fullPath.substring(0, lastSlashIndex);
            const filePattern = fullPath.substring(lastSlashIndex + 1).replace(/\*/g, '');
            const count = countStr ? parseInt(countStr, 10) : DEFAULT_COUNT;
            return { label, remoteDir, filePattern, count: isNaN(count) ? DEFAULT_COUNT : count };
        });
    };

    // Helper: reduce an sftp mtime (epoch seconds) down to its calendar date (YYYY-MM-DD)
    // so we can group/compare files by "the day the system wrote them".
    const toDateStr = (mtimeSec) => new Date(mtimeSec * 1000).toISOString().slice(0, 10);

    const downloadForEntry = (sftp, entry) => {
        const { label, remoteDir, filePattern } = entry;
        return new Promise((resolve, reject) => {
            console.log(`[${label}] Reading directory: ${remoteDir}`);
            sftp.readdir(remoteDir, (err, list) => {
                if (err) return reject(`[${label}] readdir failed on ${remoteDir}: ${err.message || err}`);

                const patternMatches = list.filter(item => item.filename.includes(filePattern));

                if (patternMatches.length === 0) {
                    return reject(`[${label}] No files found containing: ${filePattern} in ${remoteDir}`);
                }

               const PAST_DAYS = 20; // change this: 0 = latest date only, 2 = latest date + 2 days before

                const latestDate = patternMatches.reduce((latest, item) => {
                    const d = toDateStr(item.attrs.mtime);
                    return d > latest ? d : latest;
                }, '');
                
                // Build cutoff date = latestDate - PAST_DAYS
                const cutoff = new Date(latestDate);          // assumes toDateStr returns 'YYYY-MM-DD'
                cutoff.setDate(cutoff.getDate() - PAST_DAYS);
                const cutoffDate = cutoff.toISOString().slice(0, 10);
                
                const matchedFiles = patternMatches.filter(item => {
                    const d = toDateStr(item.attrs.mtime);
                    return d >= cutoffDate && d <= latestDate;
                });
                
                console.log(`[${label}] Found ${patternMatches.length} files matching pattern, ${matchedFiles.length} from ${cutoffDate} to ${latestDate}`);

                // Folder is named exactly after the entry's label, created directly under basePath
                // (rooted — no shared parent wrapper folder).
                const labelFolder = path.join(basePath, label);
                if (fs.existsSync(labelFolder)) {
                    fs.rmSync(labelFolder, { recursive: true, force: true });
                }
                fs.mkdirSync(labelFolder, { recursive: true });
                console.log(`[${label}] Prepared local folder: ${labelFolder}`);

                const downloadPromises = matchedFiles.map(file => {
                    const exactRemoteFile = `${remoteDir}/${file.filename}`;
                    const localFilePath = path.join(labelFolder, `${epochTime}_${file.filename}`);
                    return new Promise((res) => {
                        sftp.fastGet(exactRemoteFile, localFilePath, {}, (err) => {
                            if (err) {
                                console.error(`[${label}] Failed to download: ${file.filename}`);
                                res(null);
                            } else {
                                console.log(`[${label}] Downloaded: ${file.filename}`);
                                res(localFilePath);
                            }
                        });
                    });
                });

                Promise.all(downloadPromises).then((results) => {
                    const downloadedPaths = results.filter(Boolean);
                    if (downloadedPaths.length > 0) {
                        console.log(`[${label}] Completed: ${downloadedPaths.length}/${matchedFiles.length} files downloaded`);
                        resolve({ label, paths: downloadedPaths });
                    } else {
                        reject(`[${label}] Files were found, but all failed to download.`);
                    }
                });
            });
        });
    };

    const runAll = (entries) => {
        const conn = new Client();
        return new Promise((resolve, reject) => {
            conn.on("ready", () => {
                console.log(`Connected to ${config.host} as ${config.username}`);
                conn.sftp((err, sftp) => {
                    if (err) {
                        conn.end();
                        return reject(err);
                    }
                    const tasks = entries.map(entry =>
                        downloadForEntry(sftp, entry)
                            .then(r => ({ status: 'fulfilled', value: r }))
                            .catch(e => ({ status: 'rejected', reason: e }))
                    );
                    Promise.all(tasks).then((results) => {
                        conn.end();
                        console.log('All entries processed, connection closed.');
                        resolve(results);
                    });
                });
            });
            conn.on("error", reject);
            conn.connect(config);
        });
    };

    try {
        const entries = parseEntries(testdata);
        console.log(`Parsed ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} from testdata`);
        const results = await runAll(entries);

        const succeeded = results.filter(r => r.status === 'fulfilled').map(r => r.value);
        const failed = results.filter(r => r.status === 'rejected').map(r => r.reason);

        const retvalueObj = {};
        succeeded.forEach(({ label, paths }) => { retvalueObj[label] = paths; });
        global.retvalue = JSON.stringify(retvalueObj);

        if (failed.length > 0 && succeeded.length === 0) {
            console.error('All entries failed: ' + failed.join(' | '));
            return "Failure. All entries failed: " + failed.join(" | ");
        }
        if (failed.length > 0) {
            console.error('Some entries failed: ' + failed.join(' | '));
            return "Partial success. Downloaded: " + JSON.stringify(retvalueObj) + " | Failures: " + failed.join(" | ");
        }
        console.log('Success. Files downloaded: ' + JSON.stringify(retvalueObj));
        return "Success. Files downloaded: " + JSON.stringify(retvalueObj);
    } catch (err) {
        console.error('File download failed: ' + (err.message || err));
        return "Failure. File download failed: " + (err.message || err);
    }
});