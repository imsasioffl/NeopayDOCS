(async function (page, reqElement, xpathval, testdata, timeoutsec) {
  try {
    console.log("---------inside dbquery testdata passed is ----",testdata)     
    var reqResult, resultValue,resultValueTwo,resultValueOne
    
    const result = await global.dbconnection.execute(testdata);
    console.log("--------json stringify--------",JSON.stringify(result))
   try{
    if (result.rows.length>0){
    console.log("--------inside particular row-------")
    reqResult = result.rows
    resultValueOne = result.rows[0]
    resultValueTwo = resultValueOne[Object.keys(resultValueOne)[0]]
    resultValue = resultValueTwo
    global.retvalue = resultValue; 
    }
    //   else{
    //     // global.retvalue=result
    //     console.log("----update query  executed",global.retvalue)
    // }
    var succmsg = "Successfully executed query - " + testdata + " - and retrieved result - Cell - " + Object.keys(resultValueOne)[0] + " - Value - " + global.retvalue
    return succmsg
   }catch(error){
        global.retvalue=result
        console.log("----update query  executed",global.retvalue)
        var succmsg = "Successfully executed query - " + testdata + " - and retrieved result - " + global.retvalue
         return succmsg
}

  } catch (error) {
    console.error('Error retrieving from Database :',error);
    var errmsg = "Failed to retrieve value from database for query - " + testdata + " - Error is --> " +error
    return errmsg
  } 
});


















3. DB keyword: web_input_dbconnect

    Description: 
  
    Establish a connection to an Oracle database using the provided credentials(username, password,      connectString) 

    Keyword content:

      (async function (page, reqElement, xpathval, testdata, timeoutsec) {
    const oracledb = require('oracledb');
    oracledb.autoCommit=true

    oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
    let con;
    try{
        let testdata1 =testdata.split(","); 
        global.dbconnection = await oracledb.getConnection({
         user: testdata1[0].trim(),
         password: testdata1[1].trim(),
         connectString: testdata1[2].trim(),
         stmtTimeout:500
           
    });
    //  await global.dbconnection.setAutoCommit(true)
   var succmsg = "Successfully connected to database and connection is - " + global.dbconnection
        return succmsg
      }catch (err) {
        console.error(err);
        var errmsg = "Failed to connect to database. Error is - " + err
        return errmsg
    }
    });
    







4. DB keyword : web_input_db_disconnect

Description :

The Oracle database disconnect function is used to terminate an active connection between your application and the Oracle database. This function effectively closes the connection and releases any resources associated with it, such as memory or network connections 


Keyword content :

(async function (page, reqElement, xpathval, testdata, timeoutsec) {
    const oracledb = require('oracledb');


    try{
         console.log("-----------quiting db connection---------")
            global.dbconnection.close();
  
   var succmsg = "Successfully closed established dbconnection - " + global.dbconnection 
        return succmsg
      }catch (err) {
        console.error(err);
        var errmsg = "Failed to close the connection  - " + global.dbconnection + " - Error is - " + err
        return errmsg
    }
    });




























5. DB keyword: web_verify_dbvalue

Description:

We need to compare and verify the values stored in the database with the provided test data for validation purposes.

Keyword content:

(async function (page, reqElement, xpathval, testdata, timeoutsec,expect) {
try{
    console.log("Inside keyword verify - field type - dbvalue")
    const  testdata1 = testdata.trim();
    const testDataArray = testdata1.split('||');
    
    if(testDataArray[0]==(testDataArray[1])){
    var succmsg = "Success - Expected value - " + testDataArray[0] + " contains the Actual value - " + testDataArray[1]
    return succmsg
     }
    else{
        console.log("Failure --- Expected value does not contain the Actual value")
        var errmsg = "Failed - Expected value - " + testDataArray[0] + " does not contain the Actual value - " + testDataArray[1]
        return errmsg
    }
}catch(err){
        console.log("Failure --- ", err)
        var errmsg = "Failed to verify - Error is - " + err
        return errmsg
}

});




























6. DB keyword: web_verify_dbdate

Description:

verification of a date-related field (Verify fieldtype dbdate)against test data. It splits the test data and compares the extracted date components with the expected date. 


Keyword conetnt:

(async function (page, reqElement, xpathval, testdata, timeoutsec) {
try{
    console.log("--------- Inside keyword Verify fieldtype dbdate ---------") 
    const testDataArray = testdata.split('||');
    var splitDate = testDataArray[0].split('T');
    var splitDate1 = splitDate[0].split('-');
    var year = splitDate1[0];
    var month = splitDate1[1];
    var day = splitDate1[2]; 
    var newDate = month + '/' + day + '/' + year;
    if(newDate==testDataArray[1].trim()){
    var succmsg = "Success - Expected Date - " + newDate+ " matches Actual Date - " + testDataArray[1]
    return succmsg
    }else{
        var errmsg = "Failed - Expected Date - " + newDate+ " does not match Actual Date - " + testDataArray[1]
        return errmsg
        
    }
}catch(err){
        console.log("Failure --- ", err)
        var errmsg = "Failed - Error in verifying date. Error is - " + err
        return errmsg
}
});
