// Private JSON-lines helper. DXVA calls can block, so they run outside Electron.
export const brightnessScript = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::InputEncoding = New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class DeskbaseBrightness {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct Physical {
    public IntPtr handle;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string name;
  }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct MonitorInfo {
    public uint size;
    public int left, top, right, bottom, workLeft, workTop, workRight, workBottom;
    public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string device;
  }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct DisplayDevice {
    public uint size;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string name;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string description;
    public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string id;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string key;
  }
  delegate bool EnumMonitor(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumMonitor callback, IntPtr data);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool EnumDisplayDevices(string device, uint index, ref DisplayDevice child, uint flags);
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor, out uint count);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor, uint count, [Out] Physical[] found);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint count, [In] Physical[] devices);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr monitor, out uint min, out uint current, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr monitor, uint value);
  [DllImport("dxva2.dll")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr monitor, byte code, IntPtr type, out uint current, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetVCPFeature(IntPtr monitor, byte code, uint value);

  public class Reading {
    public string id, name, kind = "external";
    public int? percent;
  }
  static string DeviceKey(string path) {
    if (String.IsNullOrEmpty(path)) return "";
    var parts = path.Split('#');
    return parts.Length >= 3 && parts[0].EndsWith("DISPLAY", StringComparison.OrdinalIgnoreCase)
      ? ("DISPLAY\\" + parts[1] + "\\" + parts[2]).ToUpperInvariant() : path.ToUpperInvariant();
  }
  static Reading Read(string id, string name, IntPtr handle, int percent, bool direct) {
    var row = new Reading { id=id, name=name };
    uint min = 0, cur = 0, max = 0;
    bool high = !direct && handle != IntPtr.Zero && GetMonitorBrightness(handle, out min, out cur, out max);
    if (!high) {
      min = 0;
      if (handle == IntPtr.Zero || !GetVCPFeatureAndVCPFeatureReply(handle, 0x10, IntPtr.Zero, out cur, out max)) return row;
    }
    if (min >= max) return row;
    if (percent >= 0) {
      uint target = min + (uint)Math.Round((max-min) * (percent / 100.0));
      bool ok = high ? SetMonitorBrightness(handle, target) : SetVCPFeature(handle, 0x10, target);
      if (!ok) return row;
      cur = target;
    }
    row.percent = (int)Math.Round(100.0 * (Math.Min(max, Math.Max(min, cur))-min) / (max-min));
    return row;
  }
  public static Reading[] Run(string[] internalIds, string[] targets, int percent, bool direct) {
    var rows = new List<Reading>();
    var internalKeys = new HashSet<string>(internalIds, StringComparer.OrdinalIgnoreCase);
    var requested = new HashSet<string>(targets, StringComparer.Ordinal);
    var seen = new HashSet<string>(StringComparer.Ordinal);
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data) {
      var info = new MonitorInfo();
      info.size = (uint)Marshal.SizeOf(typeof(MonitorInfo));
      if (!GetMonitorInfo(monitor, ref info)) return true;
      var children = new List<DisplayDevice>();
      for (uint i=0; i<32; i++) {
        var device = new DisplayDevice();
        device.size = (uint)Marshal.SizeOf(typeof(DisplayDevice));
        if (!EnumDisplayDevices(info.device, i, ref device, 1)) break;
        if ((device.flags & 1) != 0) children.Add(device);
      }
      uint count;
      if (!GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, out count) || count > 32) count = 0;
      var devices = new Physical[count];
      bool opened = count > 0 && GetPhysicalMonitorsFromHMONITOR(monitor, count, devices);
      try {
        int total = opened ? devices.Length : Math.Max(1, children.Count);
        for (int i=0; i<total; i++) {
          var child = i < children.Count ? children[i] : new DisplayDevice();
          string key = DeviceKey(child.id);
          if (key.Length > 0 && internalKeys.Contains(key)) continue;
          string name = opened ? devices[i].name : child.description;
          string displayName = "Display " + info.device.Replace(@"\\.\DISPLAY", "");
          // Clone groups do not have a dependable one-to-one order. Keep their
          // entries read-only if the physical handles cannot be matched safely.
          bool ambiguous = total > 1 || children.Count > 1;
          string id = "display:" + (key.Length > 0 ? key : info.device.ToUpperInvariant() + ":" + name) + (ambiguous ? ":" + i : "");
          if (!seen.Add(id) || (percent >= 0 && !requested.Contains(id))) continue;
          var handle = opened && !ambiguous ? devices[i].handle : IntPtr.Zero;
          string label = String.IsNullOrWhiteSpace(name) ? displayName : name.Trim() + " (" + displayName + ")";
          rows.Add(Read(id, label, handle, percent, direct));
        }
      } finally { if (opened) DestroyPhysicalMonitors(count, devices); }
      return true;
    }, IntPtr.Zero);
    return rows.ToArray();
  }
}
'@

function Read-MonitorWmi([string]$class) {
  try {
    Get-CimInstance -Namespace root/wmi -ClassName $class -Filter 'Active = TRUE' -ErrorAction Stop
  } catch {
    try { Get-WmiObject -Namespace root/wmi -Class $class -Filter 'Active = TRUE' -ErrorAction Stop } catch { }
  }
}

while ($null -ne ($line = [Console]::ReadLine())) {
  try {
    $request = ConvertFrom-Json -InputObject $line
    $level = [int]$request.percent
    $ids = [string[]]@($request.ids | Where-Object { $_ })
    $internal = @(if ($request.method -ne 'ddc') { Read-MonitorWmi 'WmiMonitorBrightness' })
    $methods = @()
    if ($level -ge 0 -and $internal.Count -gt 0) {
      $methods = @(Read-MonitorWmi 'WmiMonitorBrightnessMethods')
    }
    $keys = [string[]]@($internal | ForEach-Object { $_.InstanceName -replace '_\d+$', '' })
    $rows = @(for ($i=0; $i -lt $internal.Count; $i++) {
      $monitor = $internal[$i]
      $id = 'internal:' + $keys[$i].ToUpperInvariant()
      $name = if ($internal.Count -eq 1) { 'Built-in display' } else { 'Built-in display ' + ($i + 1) }
      $value = [int]$monitor.CurrentBrightness
      if ($level -ge 0) {
        if ($ids -cnotcontains $id) { continue }
        $method = $methods | Where-Object InstanceName -eq $monitor.InstanceName | Select-Object -First 1
        $value = $null
        if ($method) {
          $candidate = $level
          if ($monitor.Level.Count) { $candidate = $monitor.Level | Sort-Object { [Math]::Abs([int]$_ - $level) } | Select-Object -First 1 }
          try {
            $result = if ($method -is [Microsoft.Management.Infrastructure.CimInstance]) {
              Invoke-CimMethod -InputObject $method -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = [byte]$candidate }
            } else { $method.WmiSetBrightness([uint32]0,[byte]$candidate) }
            if ($result.ReturnValue -eq 0) { $value = [int]$candidate }
          } catch { }
        }
      }
      @{ id=$id; name=$name; percent=$value; kind='internal' }
    })
    if ($request.method -ne 'windows') {
      $rows += @([DeskbaseBrightness]::Run($keys, $ids, $level, ($request.method -eq 'ddc')))
    }
    [Console]::WriteLine((ConvertTo-Json -InputObject @{ monitors=$rows } -Compress -Depth 5))
  } catch {
    [Console]::WriteLine('{"monitors":[],"error":"Could not read Windows brightness."}')
  }
}
`
