import path from 'node:path'
import { stat, readFile } from 'node:fs/promises'
import { dialog, ipcMain } from 'electron'
import { dataDir } from './storage'
import { lockedData,readStored,writeStored } from './vault'

function approvedFiles():string[]{
  try{
    const result:unknown=JSON.parse(readStored(dataDir(),path.join(dataDir(),'excel-links.json')))
    return Array.isArray(result)?result.filter((entry):entry is string=>typeof entry==='string'):[]
  }catch{return []}
}

export function registerExcelLinks(): void {
  ipcMain.handle('excel:choose', async () => {
    const chosen=await dialog.showOpenDialog({title:'Link an Excel workbook',properties:['openFile'],
      filters:[{name:'Excel workbook',extensions:['xlsx']}]})
    const selected=chosen.canceled?undefined:chosen.filePaths[0]
    if(!selected)return null
    if(lockedData(dataDir()))throw Error('Workspace is locked.')
    const allowed=approvedFiles().filter(file=>file!==selected)
    writeStored(dataDir(),path.join(dataDir(),'excel-links.json'),JSON.stringify([...allowed,selected]))
    return selected
  })
  ipcMain.handle('excel:read', async (_event,file:string,known?:string)=>{
    if(typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.xlsx')throw Error('Choose an Excel workbook.')
    if(lockedData(dataDir())||!approvedFiles().includes(file))throw Error('Choose the workbook again to grant this workspace access.')
    const before=await stat(file)
    if(!before.isFile()||before.size>5_000_000)throw Error('Choose a workbook smaller than 5 MB.')
    const revision=before.mtimeMs+':'+before.size
    if(revision===known)return null
    const excel=await import('exceljs')
    const book=new (excel.default??excel).Workbook()
    await book.xlsx.load(await readFile(file))
    const after=await stat(file)
    if(after.mtimeMs!==before.mtimeMs||after.size!==before.size)throw Error('The workbook is being saved. Deskbase will retry.')
    const sheet=book.worksheets[0]
    if(!sheet||sheet.rowCount>10001||sheet.columnCount>100)throw Error('Use up to 10,000 data rows and 100 columns.')
    const values:string[][]=[]
    sheet.eachRow(row=>values.push(Array.from({length:sheet.columnCount},(_,i)=>row.getCell(i+1).text)))
    return {revision,sheet:sheet.name,values}
  })
}

