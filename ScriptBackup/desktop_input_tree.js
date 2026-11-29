(async function (PythonShell, pythonOptions, mainWindow, selectorPath, selectorVal, testdata) {
    
try {
    
let splitArray, NewselectorPath, NewselectorVal

let useindex

const regex = /\[(\d+)\]/

const matches = regex.exec(selectorVal)

if(matches){
    console.log("inside use index")
    useindex = true
     if(selectorPath == "NoPathRequired"){
            splitArray = selectorVal.split('->')
            NewselectorPath ='[\''+splitArray[0]+'\']' 
            NewselectorVal = splitArray[1].trim()
    }else{
            splitArray = selectorVal.split('->')
            NewselectorPath = selectorPath+'[\''+splitArray[0]+'\']'
            NewselectorVal = splitArray[1].trim()
    }
  
}else{
    useindex=false
    console.log("inside useindex false")

    if(selectorPath == "NoPathRequired"){
            splitArray = selectorVal.split('->')
            NewselectorPath ='[\''+splitArray[0]+'\']' 
            NewselectorVal = splitArray.slice(1).map(part => part).join('\\\\')
            NewselectorVal ='\\\\'+NewselectorVal
    }else{
            splitArray = selectorVal.split('->')
            NewselectorPath = selectorPath+'[\''+splitArray[0]+'\']'
            NewselectorVal = splitArray.slice(1).map(part => part).join('\\\\')
            NewselectorVal ='\\\\'+NewselectorVal
    }

}
console.log("selectorPath and selectorVal in tree is --- ", NewselectorPath, NewselectorVal)

const pythonCode = `
from pywinauto import Application, Desktop
desktop = Desktop(backend="uia")
if "${selectorPath}" == "NoPathRequired":
    winApp = desktop.window(handle=int(${mainWindow}))
else:
    winApp = Application(backend="uia").connect(handle=${mainWindow})
treeElement= winApp${NewselectorPath}
treeItem = treeElement.get_item('${NewselectorVal}')
treeItem.set_focus()
treeItem.click_input(double=True)
print("success")
`;

const pythonCodeIndex = `
from pywinauto import Application, Desktop
desktop = Desktop(backend="uia")
if "${selectorPath}" == "NoPathRequired":
    winApp = desktop.window(handle=int(${mainWindow}))
else:
    winApp = Application(backend="uia").connect(handle=${mainWindow})
treeElement= winApp${NewselectorPath}
treeItem = treeElement.get_item(${NewselectorVal})
treeItem.set_focus()
treeItem.click_input(double=True)
print("success")
`;

if (useindex){
const result = await PythonShell.runString(pythonCodeIndex, pythonOptions);
}else{
const result = await PythonShell.runString(pythonCode, pythonOptions);
}
console.log("success")
var succmsg = "Success. Successfully selected tree item"
return succmsg
}catch (err) {
        console.log("Failure --- ", err)
        var errmsg = "Failure. Unable to select tree item. Error: " + err
        return errmsg
} });