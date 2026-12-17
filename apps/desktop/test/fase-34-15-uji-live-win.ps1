param([string]$Action, [string]$Pids, [string]$Title, [string]$Out)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public class W {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static List<string> All(HashSet<uint> pids) {
    var res = new List<string>();
    EnumWindows((h, l) => { uint pid; GetWindowThreadProcessId(h, out pid); if (pids.Contains(pid) && IsWindowVisible(h)) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); res.Add(pid + ":" + sb.ToString()); } return true; }, IntPtr.Zero);
    return res;
  }
  public static List<IntPtr> Find(HashSet<uint> pids, string title) {
    var res = new List<IntPtr>();
    EnumWindows((h, l) => { uint pid; GetWindowThreadProcessId(h, out pid); if (pids.Contains(pid) && IsWindowVisible(h)) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() == title) res.Add(h); } return true; }, IntPtr.Zero);
    return res;
  }
}
"@
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName UIAutomationClient
$set = New-Object 'System.Collections.Generic.HashSet[uint32]'
foreach ($p in $Pids.Split(',')) { [void]$set.Add([uint32]$p) }
if ($Action -eq "all") { Write-Output ([string]::Join(" ## ", [W]::All($set))); exit 0 }
$wins = [W]::Find($set, $Title)
if ($wins.Count -eq 0) { Write-Output "NONE"; exit 0 }
$h = $wins[0]
switch ($Action) {
  "list" { Write-Output "FOUND $($wins.Count)" }
  "shot" {
    $r = New-Object W+RECT; [void][W]::GetWindowRect($h, [ref]$r)
    $bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
    $g = [System.Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc(); [void][W]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose()
    $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); Write-Output "SHOT $Out"
  }
  "filename" {
    $el = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    $cond = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), ([System.Windows.Automation.ControlType]::Edit)
    foreach ($e in $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
      $vp = $null
      if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { if ($e.Current.Name -match "File name|Nama file") { Write-Output ("VALUE " + $vp.Current.Value) } }
    }
  }
  "close" { [void][W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); Write-Output "CLOSED" }
}
