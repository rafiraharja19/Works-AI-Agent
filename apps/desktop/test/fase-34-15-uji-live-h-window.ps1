# Fase 34.15 / kategori H: tangkap jendela foreground (dialog konfirmasi Windows) dan batalkan dengan Escape.
# Escape hanya dikirim bila foreground = CredentialUIBroker, atau powershell anak dari -ElectronPid (proses milik uji ini). Selain itu: tidak mengirim apa pun.
param([Parameter(Mandatory)][ValidateSet('info','esc','altf4')][string]$Mode, [Parameter(Mandatory)][int]$ElectronPid, [string]$OutPng = '')
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class FW {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
}
'@
[FW]::SetProcessDPIAware() | Out-Null
$h = [FW]::GetForegroundWindow()
[uint32]$procId = 0
[FW]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
$sb = New-Object System.Text.StringBuilder 256
[FW]::GetWindowText($h, $sb, 256) | Out-Null
$r = New-Object FW+RECT
[FW]::GetWindowRect($h, [ref]$r) | Out-Null
$proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
$name = if ($proc) { $proc.ProcessName } else { '' }
$parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$procId" -ErrorAction SilentlyContinue).ParentProcessId
$ours = ($name -ieq 'CredentialUIBroker') -or ($name -ieq 'powershell' -and $parent -eq $ElectronPid)
if ($OutPng -and $r.R -gt $r.L) {
  $w = $r.R - $r.L; $ht = $r.B - $r.T
  $bmp = New-Object System.Drawing.Bitmap $w, $ht
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, (New-Object System.Drawing.Size $w, $ht))
  $bmp.Save($OutPng, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
}
$sent = $false
if ($Mode -eq 'altf4' -and $ours) { [FW]::keybd_event(0x12, 0x38, 0, [UIntPtr]::Zero); [FW]::keybd_event(0x73, 0x3E, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [FW]::keybd_event(0x73, 0x3E, 2, [UIntPtr]::Zero); [FW]::keybd_event(0x12, 0x38, 2, [UIntPtr]::Zero); $sent = $true }
if ($Mode -eq 'esc' -and $ours) { [FW]::keybd_event(0x1B, 0x01, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [FW]::keybd_event(0x1B, 0x01, 2, [UIntPtr]::Zero); $sent = $true }
@{ title = ($sb.ToString() -replace '[^\x20-\x7E]','');  proc = $name; ours = $ours; width = ($r.R - $r.L); height = ($r.B - $r.T); escSent = $sent } | ConvertTo-Json -Compress
