import { execFile } from 'node:child_process'
import { shell } from 'electron'
import { brightnessPercent } from '../shared/brightness'
import type { AudioDirection, AudioLevel, SystemSetting, WifiState } from '../shared/system-controls'

const settings: Record<SystemSetting,string> = {
  display:'display', nightlight:'nightlight', sound:'sound', mixer:'apps-volume', wifi:'network-wifi',
  networks:'network-wifisettings', airplane:'network-airplanemode', bluetooth:'bluetooth', hotspot:'network-mobilehotspot',
  vpn:'network-vpn', ethernet:'network-ethernet', accessibility:'easeofaccess', text:'easeofaccess-display', magnifier:'easeofaccess-magnifier',
  filters:'easeofaccess-colorfilter', contrast:'easeofaccess-highcontrast', effects:'easeofaccess-visualeffects',
  narrator:'easeofaccess-narrator', captions:'easeofaccess-closedcaptioning', hearing:'easeofaccess-hearingaids', mono:'easeofaccess-audio',
  keyboard:'easeofaccess-keyboard', pointer:'easeofaccess-mousepointer', mouse:'easeofaccess-mouse',
  cursor:'easeofaccess-cursor', speech:'easeofaccess-speechrecognition', eye:'easeofaccess-eyecontrol'
}

export async function openSystemSetting(id: unknown): Promise<boolean> {
  if (process.platform!=='win32' || typeof id!=='string' || !Object.hasOwn(settings,id)) return false
  try { await shell.openExternal('ms-settings:'+settings[id as SystemSetting]); return true } catch { return false }
}

function powershell<T>(body: string): Promise<T | null> {
  if (process.platform!=='win32') return Promise.resolve(null)
  const source = "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)\n" + body
  const encoded = Buffer.from(source,'utf16le').toString('base64')
  return new Promise(resolve=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',encoded],
    {windowsHide:true,timeout:10_000,encoding:'utf8'},(error,output)=>{
      if (error) return resolve(null)
      try { resolve(JSON.parse(output) as T) } catch { resolve(null) }
    }))
}

const coreAudio = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DeskbaseAudio {
  [ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnumerator {}
  [ComImport,InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
  interface Enumerator {
    void EnumAudioEndpoints(int flow,int mask,out IntPtr devices);
    void GetDefaultAudioEndpoint(int flow,int role,out Device device);
  }
  [ComImport,InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("D666063F-1587-4E43-81F1-B948E807363F")]
  interface Device {
    void Activate(ref Guid iid,int context,IntPtr parameters,[MarshalAs(UnmanagedType.IUnknown)]out object result);
  }
  [ComImport,InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
  interface Volume {
    void Register(IntPtr callback);
    void Unregister(IntPtr callback);
    void GetChannelCount(out uint channels);
    void SetMasterVolumeLevel(float level,ref Guid context);
    void SetMasterVolumeLevelScalar(float level,ref Guid context);
    void GetMasterVolumeLevel(out float level);
    void GetMasterVolumeLevelScalar(out float level);
    void SetChannelVolumeLevel(uint channel,float level,ref Guid context);
    void SetChannelVolumeLevelScalar(uint channel,float level,ref Guid context);
    void GetChannelVolumeLevel(uint channel,out float level);
    void GetChannelVolumeLevelScalar(uint channel,out float level);
    void SetMute([MarshalAs(UnmanagedType.Bool)]bool mute,ref Guid context);
    void GetMute([MarshalAs(UnmanagedType.Bool)]out bool mute);
  }
  public class Reading { public int percent; public bool muted; }
  public static Reading Run(int flow,int percent,int mute) {
    var enumerator = (Enumerator)new DeviceEnumerator();
    Device device = null;
    object endpoint = null;
    try {
      enumerator.GetDefaultAudioEndpoint(flow,1,out device);
      Guid iid = typeof(Volume).GUID;
      device.Activate(ref iid,23,IntPtr.Zero,out endpoint);
      var volume = (Volume)endpoint;
      Guid eventId=Guid.Empty;
      if (percent>=0) volume.SetMasterVolumeLevelScalar(percent/100f,ref eventId);
      if (mute>=0) volume.SetMute(mute==1,ref eventId);
      float level; bool muted;
      volume.GetMasterVolumeLevelScalar(out level);
      volume.GetMute(out muted);
      return new Reading { percent=(int)Math.Round(level*100), muted=muted };
    } finally {
      if (endpoint!=null) Marshal.ReleaseComObject(endpoint);
      if (device!=null) Marshal.ReleaseComObject(device);
      Marshal.ReleaseComObject(enumerator);
    }
  }
}
'@
`

let audioQueue: Promise<AudioLevel|null> = Promise.resolve(null)
export function readOrSetAudio(direction: unknown, percent?: unknown, muted?: unknown): Promise<AudioLevel | null> {
  if (direction!=='output' && direction!=='input') return Promise.resolve(null)
  if (percent!==undefined && (typeof percent!=='number' || !Number.isFinite(percent))) return Promise.resolve(null)
  if (muted!==undefined && typeof muted!=='boolean') return Promise.resolve(null)
  const run = () => powershell<AudioLevel>(coreAudio+`ConvertTo-Json -Compress ([DeskbaseAudio]::Run(${(direction as AudioDirection)==='input'?1:0},${typeof percent==='number'?brightnessPercent(percent):-1},${muted===undefined?-1:muted?1:0}))`)
  audioQueue = audioQueue.then(run,run)
  return audioQueue
}

let wifiLast:{at:number;value:WifiState|null}|undefined
let wifiPending:Promise<WifiState|null>|undefined
export function readWifi(): Promise<WifiState | null> {
  if(wifiLast&&Date.now()-wifiLast.at<10000)return Promise.resolve(wifiLast.value)
  if(wifiPending)return wifiPending
  wifiPending=powershell<WifiState>(`
$adapters = @([System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object NetworkInterfaceType -eq 'Wireless80211')
$online = $adapters | Where-Object OperationalStatus -eq 'Up' | Select-Object -First 1
$profile = $null
if ($online) {
  try { $profile = Get-NetConnectionProfile -InterfaceAlias $online.Name -ErrorAction Stop | Select-Object -First 1 } catch { }
}
$status = if ($online) { 'Connected' } elseif ($adapters.Count) { 'Disconnected' } else { 'No Wi-Fi adapter' }
$ip = $null
$stats = $null
if ($online) {
  $ip = $online.GetIPProperties().UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1
  try { $stats = $online.GetIPv4Statistics() } catch { }
}
$address = if ($ip) { $ip.Address.ToString() }
ConvertTo-Json -Compress @{
  available=[bool]$adapters.Count; status=$status; name=$profile.Name; adapter=$online.Description;
  ip=$address;
  link=$online.Speed; received=$stats.BytesReceived; sent=$stats.BytesSent
}
`).then(value=>{wifiLast={at:Date.now(),value};return value}).finally(()=>{wifiPending=undefined})
  return wifiPending
}
