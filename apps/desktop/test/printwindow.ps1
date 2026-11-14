# Foto jendela asli lewat PrintWindow (termasuk strip titleBarOverlay yang digambar OS): printwindow.ps1 -ProcId <pid> -Out <out.png>
param([int]$ProcId, [string]$Out)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public class PW {
 public delegate bool EnumProc(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
 public struct RECT { public int L, T, R, B; }
 // Jendela "Works" yang terlihat milik pid yang diberikan (Electron membuat beberapa jendela tersembunyi).
 public static IntPtr Find(uint pid) {
  IntPtr found = IntPtr.Zero;
  EnumWindows((h, p) => { uint w; GetWindowThreadProcessId(h, out w); var s = new StringBuilder(256); GetWindowText(h, s, 256);
   if (w == pid && IsWindowVisible(h) && s.ToString() == "Works") { found = h; return false; } return true; }, IntPtr.Zero);
  return found;
 }
}
"@
[void][PW]::SetProcessDPIAware() # tanpa ini GetWindowRect mengecil mengikuti skala layar dan foto terpotong
$h = [PW]::Find($ProcId)
if ($h -eq [IntPtr]::Zero) { throw "jendela Works milik pid $ProcId tidak ditemukan" }
[void][PW]::SetForegroundWindow($h); Start-Sleep -Milliseconds 1200
$r = New-Object PW+RECT; [void][PW]::GetWindowRect($h, [ref]$r)
# PrintWindow pada jendela Chromium kadang mengembalikan isi web kosong (satu warna): ulangi sampai bitmap beragam.
for ($try = 0; $try -lt 6; $try++) {
  $bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
  $g = [System.Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc()
  [void][PW]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc)
  $seen = @{}
  for ($x = 20; $x -lt $bmp.Width; $x += 97) { for ($y = 20; $y -lt $bmp.Height; $y += 53) { $seen[$bmp.GetPixel($x, $y).ToArgb()] = 1 } }
  if ($seen.Count -ge 6) { break }
  Start-Sleep -Milliseconds 700
}
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
