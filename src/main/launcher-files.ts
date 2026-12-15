import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { ipcMain, dialog, shell, type BrowserWindow } from 'electron'
import type { LauncherPickMode } from '../shared/desktop-launcher'

export interface LauncherFile { name: string; path: string; folder: boolean }

export function registerLauncherFiles(win: () => BrowserWindow | null): void {
  ipcMain.handle('launcher:search', async (_event, query:unknown, directory:unknown) => {
    if(process.platform!=='win32'||typeof query!=='string'||!query.trim()||query.length>500)return false
    let location=''
    if(typeof directory==='string'&&directory){
      if(!/^[a-z]:[\\/]/i.test(directory)||directory.length>2048)return false
      const info=await fs.stat(directory).catch(()=>null)
      if(!info?.isDirectory())return false
      location='&crumb='+encodeURIComponent('location:'+directory)
    }
    await shell.openExternal('search-ms:query='+encodeURIComponent(query.trim())+location)
    return true
  })
  ipcMain.handle('launcher:powershell', async (_event, code:unknown) => {
    if(process.platform!=='win32'||typeof code!=='string'||!code.trim()||code.length>6000||code.includes('\0'))return false
    const owner=win()
    if(!owner||owner.isDestroyed())return false
    const confirm=await dialog.showMessageBox(owner,{type:'question',title:'Run PowerShell shortcut',
      message:'Run this PowerShell command?',detail:code,buttons:['Cancel','Run'],defaultId:0,cancelId:0,noLink:true})
    if(confirm.response!==1)return false
    const windows=process.env.SystemRoot || 'C:\\Windows'
    const executable=path.join(windows,'System32','WindowsPowerShell','v1.0','powershell.exe')
    return new Promise<boolean>(resolve=>{
      const child=spawn(executable,['-NoLogo','-NoProfile','-NoExit','-EncodedCommand',Buffer.from(code,'utf16le').toString('base64')],{
        detached:true,windowsHide:false,stdio:'ignore'
      })
      child.once('error',()=>resolve(false))
      child.once('spawn',()=>{child.unref();resolve(true)})
    })
  })
  ipcMain.handle('launcher:pick', async (_event, mode: LauncherPickMode) => {
    const window = win()
    if (!window) return null
    const filters = mode === 'exe' ? [{ name: 'Programs', extensions: ['exe'] }]
      : mode === 'shortcut' ? [{ name: 'Windows shortcuts', extensions: ['lnk', 'url'] }] : undefined
    const picked = await dialog.showOpenDialog(window, { properties: [mode === 'folder' ? 'openDirectory' : 'openFile'], filters })
    return picked.canceled ? null : picked.filePaths[0] || null
  })
  ipcMain.handle('launcher:list', async (_event, directory: string, mode: 'browse' | 'recent' | 'shortcuts', excluded: string[]) => {
    if (typeof directory !== 'string' || !/^[a-z]:[\\/]/i.test(directory)) return []
    const blocked = (Array.isArray(excluded) ? excluded : []).filter(x=>typeof x==='string' && x.trim())
      .slice(0,50).map(x=>x.trim().replace(/\\/g,'/').toLowerCase())
    try {
      const entries = (await fs.readdir(directory,{withFileTypes:true})).filter(entry=>{
        if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isFile())) return false
        if (blocked.some(word=>path.join(directory,entry.name).replace(/\\/g,'/').toLowerCase().includes(word))) return false
        if (mode === 'shortcuts') return entry.isFile() && /\.(lnk|url)$/i.test(entry.name)
        return mode !== 'recent' || entry.isFile()
      })
      const items: LauncherFile[] = entries.map(e=>({name:e.name,path:path.join(directory,e.name),folder:e.isDirectory()}))
      if (mode === 'recent') {
        const recent: { item: LauncherFile; modified: number }[] = []
        for (let i=0;i<items.length;i+=32) {
          recent.push(...await Promise.all(items.slice(i,i+32).map(async item=>{
            const modified = await fs.stat(item.path).then(s=>s.mtimeMs,()=>0)
            return {item,modified}
          })))
        }
        return recent.filter(x=>x.modified).sort((a,b)=>b.modified-a.modified).slice(0,20).map(x=>x.item)
      }
      return items.sort((a,b)=>Number(b.folder)-Number(a.folder) || a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0,150)
    } catch { return [] }
  })
}
