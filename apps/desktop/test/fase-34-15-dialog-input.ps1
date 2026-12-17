# Fase 34.15 / uji G: isi dialog "Open" Windows ASLI milik proses -ProcId lewat pesan Win32 yang menarget kontrol dialog itu saja (WM_SETTEXT pada kolom "File name" id 1148, lalu BM_CLICK
# pada tombol Open id 1 / Cancel id 2). Tidak memakai input OS global; hanya jendela top-level class #32770 milik proses itu yang disentuh. -Action close: WM_CLOSE semua dialog sisa milik proses itu.
param([Parameter(Mandatory)][int]$ProcId, [string]$Path = '', [int]$TimeoutSec = 20, [ValidateSet('open','cancel','close')][string]$Action = 'open')
Add-Type @'
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class F {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, P p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static List<IntPtr> Dialogs(uint pid) { var r = new List<IntPtr>(); EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { var c = new StringBuilder(80); GetClassName(h, c, 80); if (c.ToString() == "#32770") r.Add(h); } return true; }, IntPtr.Zero); return r; }
  public static string Title(IntPtr h) { var t = new StringBuilder(128); GetWindowText(h, t, 128); return t.ToString(); }
  public static IntPtr Child(IntPtr dlg, int id, string cls) { IntPtr f = IntPtr.Zero; EnumChildWindows(dlg, (h, l) => { var c = new StringBuilder(80); GetClassName(h, c, 80); if (GetDlgCtrlID(h) == id && c.ToString() == cls) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  public static void SetText(IntPtr h, string s) { SendMessage(h, 0x000C, IntPtr.Zero, s); }
  public static void Click(IntPtr h) { PostMessage(h, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
  public static void Close(IntPtr h) { PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); }
}
'@
if ($Action -eq 'close') { foreach ($d in [F]::Dialogs($ProcId)) { [F]::Close($d) }; 'closed'; exit 0 }
$end = (Get-Date).AddSeconds($TimeoutSec); $dlgs = @()
while ((Get-Date) -lt $end) { $dlgs = [F]::Dialogs($ProcId); if ($dlgs.Count -gt 0) { break }; Start-Sleep -Milliseconds 200 }
if ($dlgs.Count -eq 0) { Write-Error 'dialog tidak muncul'; exit 2 }
if ($dlgs.Count -gt 1) { Write-Error "dialog lebih dari satu ($($dlgs.Count)); jalankan -Action close dulu"; exit 3 }
$dlg = $dlgs[0]; $title = [F]::Title($dlg)
Start-Sleep -Milliseconds 500
if ($Action -eq 'cancel') { [F]::Click([F]::Child($dlg, 2, 'Button')); "cancelled dialog='$title'"; exit 0 }
$edit = [F]::Child($dlg, 1148, 'Edit'); $open = [F]::Child($dlg, 1, 'Button')
if ($edit -eq [IntPtr]::Zero -or $open -eq [IntPtr]::Zero) { Write-Error 'kontrol File name / Open tidak ditemukan'; exit 4 }
[F]::SetText($edit, $Path); Start-Sleep -Milliseconds 200; [F]::Click($open)
"filled dialog='$title'"
