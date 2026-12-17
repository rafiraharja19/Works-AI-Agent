// Konfirmasi OS sebelum membaca profil browser (ADR §0). Gagal tertutup: hanya "verified" yang lolos.
// 1) Windows Hello / PIN lewat WinRT `UserConsentVerifier` (Windows PowerShell 5.1).
// 2) Hanya bila Hello TIDAK tersedia (belum disiapkan, kebijakan, tidak ada perangkat): dialog kredensial Windows
//    (`CredUIPromptForWindowsCredentials`), akun yang sedang login saja; nama pengguna diisi dan dikunci, lalu diverifikasi dengan `LogonUser`.
//    Kata sandi hidup hanya di memori native proses PowerShell anak (tidak pernah jadi string terkelola), dinolkan segera, dan tidak
//    pernah masuk argv, env, stdout, log, audit, atau berkas. Batal/salah/galat/timeout = "denied". Akun tanpa kata sandi yang bisa
//    diverifikasi (mis. akun Microsoft dengan PIN saja) = "denied" (tidak ada jalur ketiga).
// Teks yang dilihat pengguna dikirim lewat variabel lingkungan (bukan disisipkan ke skrip) agar tidak ada injeksi.
import { spawn } from "node:child_process";

const HELLO_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
$availability = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
if ($availability.ToString() -ne 'Available') { Write-Output 'unavailable'; exit 0 }
$result = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($env:WORKS_CONSENT_MESSAGE)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
Write-Output $result.ToString()
`;

// Kode C# tanpa `$` dan tanpa backtick (aman di dalam template JS dan here-string PowerShell). Satu-satunya keluaran: "Verified" atau "Denied".
const CRED_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security.Principal;

public static class WorksCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDUI_INFO { public int cbSize; public IntPtr hwndParent; public string pszMessageText; public string pszCaptionText; public IntPtr hbmBanner; }
  [DllImport("credui.dll", CharSet = CharSet.Unicode)] static extern int CredUIPromptForWindowsCredentialsW(ref CREDUI_INFO info, int authError, ref uint authPackage, IntPtr inBuf, uint inSize, out IntPtr outBuf, out uint outSize, ref bool save, int flags);
  [DllImport("credui.dll", CharSet = CharSet.Unicode)] static extern bool CredPackAuthenticationBufferW(int flags, string user, string pass, IntPtr buf, ref uint size);
  [DllImport("credui.dll", CharSet = CharSet.Unicode)] static extern bool CredUnPackAuthenticationBufferW(int flags, IntPtr buf, uint size, IntPtr user, ref int userLen, IntPtr domain, ref int domainLen, IntPtr pass, ref int passLen);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool LogonUserW(string user, string domain, IntPtr pass, int type, int provider, out IntPtr token);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("ole32.dll")] static extern void CoTaskMemFree(IntPtr ptr);

  static void Zero(IntPtr p, int bytes) { if (p != IntPtr.Zero) Marshal.Copy(new byte[bytes], 0, p, bytes); }
  static string After(string s) { int i = s.LastIndexOf((char)92); return i >= 0 ? s.Substring(i + 1) : s; }

  public static string Run(string caption, string message) {
    IntPtr inBuf = IntPtr.Zero, outBuf = IntPtr.Zero, user = IntPtr.Zero, dom = IntPtr.Zero, pass = IntPtr.Zero, token = IntPtr.Zero;
    uint outSize = 0;
    const int PassChars = 512;
    try {
      string me = WindowsIdentity.GetCurrent().Name;
      string meUser = After(me);
      string meDomain = me.Contains(((char)92).ToString()) ? me.Substring(0, me.LastIndexOf((char)92)) : Environment.MachineName;
      uint size = 0;
      CredPackAuthenticationBufferW(0, me, "", IntPtr.Zero, ref size);
      if (size == 0) return "Denied";
      inBuf = Marshal.AllocCoTaskMem((int)size);
      if (!CredPackAuthenticationBufferW(0, me, "", inBuf, ref size)) return "Denied";
      CREDUI_INFO info = new CREDUI_INFO();
      info.cbSize = Marshal.SizeOf(typeof(CREDUI_INFO));
      info.pszMessageText = message;
      info.pszCaptionText = caption;
      uint pkg = 0;
      bool save = false;
      // 0x20 = IN_CRED_ONLY (hanya kredensial yang diisi), 0x200 = ENUMERATE_CURRENT_USER.
      int rc = CredUIPromptForWindowsCredentialsW(ref info, 0, ref pkg, inBuf, size, out outBuf, out outSize, ref save, 0x20 | 0x200);
      if (rc != 0) return "Denied";
      user = Marshal.AllocCoTaskMem(513 * 2);
      dom = Marshal.AllocCoTaskMem(257 * 2);
      pass = Marshal.AllocCoTaskMem(PassChars * 2);
      int ul = 513, dl = 257, pl = PassChars;
      if (!CredUnPackAuthenticationBufferW(0, outBuf, outSize, user, ref ul, dom, ref dl, pass, ref pl)) return "Denied";
      // Nama pengguna terkunci: harus akun yang sedang login. Verifikasi memakai identitas SENDIRI, bukan yang diketik.
      string typed = After(Marshal.PtrToStringUni(user) ?? "");
      if (!string.Equals(typed, meUser, StringComparison.OrdinalIgnoreCase)) return "Denied";
      if (pl <= 1) return "Denied";
      // LOGON32_LOGON_NETWORK = 3, provider default = 0. Kata sandi dioper sebagai pointer native, tidak pernah jadi string terkelola.
      if (!LogonUserW(meUser, meDomain, pass, 3, 0, out token)) return "Denied";
      return "Verified";
    } catch {
      return "Denied";
    } finally {
      Zero(pass, PassChars * 2);
      Zero(user, 513 * 2);
      if (outBuf != IntPtr.Zero) { Zero(outBuf, (int)outSize); CoTaskMemFree(outBuf); }
      if (pass != IntPtr.Zero) Marshal.FreeCoTaskMem(pass);
      if (user != IntPtr.Zero) Marshal.FreeCoTaskMem(user);
      if (dom != IntPtr.Zero) Marshal.FreeCoTaskMem(dom);
      if (inBuf != IntPtr.Zero) Marshal.FreeCoTaskMem(inBuf);
      if (token != IntPtr.Zero) CloseHandle(token);
    }
  }
}
'@
Write-Output ([WorksCred]::Run($env:WORKS_CONSENT_CAPTION, $env:WORKS_CONSENT_MESSAGE))
`;

export const CONSENT_MESSAGE = "Works wants to read data from your browser profile.";
export const CONSENT_CAPTION = "Confirm it's you";

/** Terjemahan keluaran skrip Hello -> "verified" | "denied" | "unavailable". Hanya "Verified" persis yang lolos. */
export function interpretConsent(stdout, code) {
  const text = String(stdout ?? "").trim().split(/\r?\n/).pop()?.trim();
  if (code === 0 && text === "Verified") return "verified";
  if (text === "unavailable" || text === "DeviceNotPresent" || text === "NotConfiguredForUser" || text === "DisabledByPolicy") return "unavailable";
  return "denied";
}

/** Keluaran skrip kredensial: hanya "Verified" persis dengan exit 0 = verified; selain itu denied (tanpa "unavailable": gagal tertutup). */
export function interpretCredential(stdout, code) {
  const text = String(stdout ?? "").trim().split(/\r?\n/).pop()?.trim();
  return code === 0 && text === "Verified" ? "verified" : "denied";
}

/** Jalankan satu skrip PowerShell; resolve {out, code} atau {error:true}. Hanya 256 karakter pertama stdout yang ditahan. */
function runScript(run, script, env, timeoutMs) {
  return new Promise((resolve) => {
    let out = "";
    let settled = false;
    let timer = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    let child;
    try {
      child = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, ...env },
      });
    } catch {
      return resolve({ error: true });
    }
    timer = setTimeout(() => {
      child.kill();
      done({ timeout: true });
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      out = (out + String(chunk)).slice(0, 256);
    });
    child.on("error", () => done({ error: true }));
    child.on("close", (code) => done({ out, code }));
  });
}

export function createOsConfirm({ platform = process.platform, run = spawn, timeoutMs = 120_000, message = CONSENT_MESSAGE, caption = CONSENT_CAPTION } = {}) {
  const env = { WORKS_CONSENT_MESSAGE: message, WORKS_CONSENT_CAPTION: caption };
  return async () => {
    if (platform !== "win32") return "unavailable";
    const hello = await runScript(run, HELLO_SCRIPT, env, timeoutMs);
    if (hello.timeout) return "denied";
    const helloVerdict = hello.error ? "unavailable" : interpretConsent(hello.out, hello.code);
    if (helloVerdict !== "unavailable") return helloVerdict; // verified atau denied (pengguna batal): tanpa fallback
    const cred = await runScript(run, CRED_SCRIPT, env, timeoutMs);
    if (cred.error) return "unavailable"; // PowerShell tidak bisa dijalankan: tetap tidak membaca apa pun
    return cred.timeout ? "denied" : interpretCredential(cred.out, cred.code);
  };
}
