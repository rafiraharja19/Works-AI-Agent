# Fase 34.15 / G-6: input OS asli (SendInput) HANYA ke jendela utama proses -ProcId (Electron uji milik skrip). Berhenti (exit 3/4) bila jendela itu bukan foreground / bukan di bawah kursor,
# supaya input tidak pernah mendarat di jendela lain milik pengguna.
param([Parameter(Mandatory)][ValidateSet('info','click','appcommand','type')][string]$Mode, [Parameter(Mandatory)][int]$ProcId, [int]$X = 0, [int]$Y = 0, [string]$Text = '')
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll", SetLastError=true)] public static extern uint SendInput(uint n, INPUT[] i, int size);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] public struct U { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public U u; }
}
'@
[void][W]::SetProcessDPIAware()
$h = (Get-Process -Id $ProcId).MainWindowHandle
if ($h -eq [IntPtr]::Zero) { Write-Error 'tidak ada jendela utama'; exit 2 }
$owner = { param($hwnd) $p = 0; [void][W]::GetWindowThreadProcessId($hwnd, [ref]$p); $p }
if ($Mode -eq 'info') {
  $pt = New-Object W+POINT; [void][W]::ClientToScreen($h, [ref]$pt)
  @{ hwnd = $h.ToInt64(); cx = $pt.X; cy = $pt.Y } | ConvertTo-Json -Compress; exit 0
}
# appcommand: WM_APPCOMMAND (0x0319) persis seperti yang dikirim Windows untuk tombol mouse samping (-Text 1 = BROWSER_BACKWARD, 2 = BROWSER_FORWARD).
# -X 0: ke jendela utama; -X 1: ke setiap HWND render Chromium (kursor di atas halaman web). Tanpa fokus/kursor, jadi tidak mengganggu pemilik mesin; hanya ke proses -ProcId.
if ($Mode -eq 'appcommand') {
  $targets = New-Object Collections.ArrayList; [void]$targets.Add($h)
  if ($X -eq 1) {
    $targets.Clear()
    $cb = [W+EnumProc]{ param($c, $l) $sb = New-Object Text.StringBuilder 64; [void][W]::GetClassName($c, $sb, 64); if ($sb.ToString() -eq 'Chrome_RenderWidgetHostHWND') { [void]$targets.Add($c) }; $true }
    [void][W]::EnumChildWindows($h, $cb, [IntPtr]::Zero)
  }
  foreach ($t in $targets) { if ((& $owner $t) -ne $ProcId) { continue }; [void][W]::SendMessage($t, 0x0319, $h, [IntPtr]([int64](([int]$Text -shl 16) -bor 0x8000))) }
  "sent:$($targets.Count)"; exit 0
}
[void][W]::ShowWindow($h, 9)
[W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero) # Alt: izinkan SetForegroundWindow
[void][W]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 300
if ((& $owner ([W]::GetForegroundWindow())) -ne $ProcId) { Write-Error 'jendela uji bukan foreground; input dibatalkan'; exit 3 }
function Send($i) { $n = [W]::SendInput(1, @($i), [Runtime.InteropServices.Marshal]::SizeOf([type][W+INPUT])); if ($n -ne 1) { Write-Error "SendInput gagal (n=$n, err=$([Runtime.InteropServices.Marshal]::GetLastWin32Error()))"; exit 5 } }
if ($Mode -eq 'click') {
  # pemilik/alat lain bisa menggerakkan kursor bersamaan: pindah + verifikasi + klik dalam jendela waktu sangat pendek
  [void][W]::SetCursorPos($X, $Y)
  Start-Sleep -Milliseconds 30
  $cur = New-Object W+POINT; [void][W]::GetCursorPos([ref]$cur)
  if ([Math]::Abs($cur.X - $X) -gt 2 -or [Math]::Abs($cur.Y - $Y) -gt 2) { Write-Error "kursor tidak di tempat ($($cur.X),$($cur.Y))"; exit 6 }
  $pt = New-Object W+POINT; $pt.X = $X; $pt.Y = $Y
  $under = [W]::GetAncestor([W]::WindowFromPoint($pt), 2)
  if ((& $owner $under) -ne $ProcId) { Write-Error 'di bawah kursor bukan jendela uji; klik dibatalkan'; exit 4 }
  foreach ($flag in 0x0002, 0x0004) { $i = New-Object W+INPUT; $i.type = 0; $i.u.mi.dwFlags = $flag; Send $i; Start-Sleep -Milliseconds 20 }
  'clicked'
} else {
  foreach ($ch in $Text.ToCharArray()) {
    foreach ($flag in 0x0004, 0x0006) { # KEYEVENTF_UNICODE (+KEYUP)
      if ((& $owner ([W]::GetForegroundWindow())) -ne $ProcId) { Write-Error 'fokus pindah; ketikan dibatalkan'; exit 3 }
      $i = New-Object W+INPUT; $i.type = 1; $i.u.ki.scan = [uint16][char]$ch; $i.u.ki.flags = $flag; Send $i
    }
    Start-Sleep -Milliseconds 40
  }
  'typed'
}
