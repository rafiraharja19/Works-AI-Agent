// Konfirmasi OS sebelum membaca profil browser (ADR §0): Windows Hello / PIN / kata sandi akun lewat WinRT `UserConsentVerifier`,
// dipanggil dari Windows PowerShell 5.1. Gagal tertutup: selain "Verified" => bukan "verified" (tidak ada fallback tanpa konfirmasi).
// Pesan dikirim lewat variabel lingkungan (bukan disisipkan ke skrip) agar tidak ada injeksi.
import { spawn } from "node:child_process";

const SCRIPT = `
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

export const CONSENT_MESSAGE = "Works ingin membaca data dari profil browser Anda.";

/** Terjemahan keluaran skrip -> "verified" | "denied" | "unavailable". Hanya "Verified" persis yang lolos. */
export function interpretConsent(stdout, code) {
  const text = String(stdout ?? "").trim().split(/\r?\n/).pop()?.trim();
  if (code === 0 && text === "Verified") return "verified";
  if (text === "unavailable" || text === "DeviceNotPresent" || text === "NotConfiguredForUser" || text === "DisabledByPolicy") return "unavailable";
  return "denied";
}

export function createOsConfirm({ platform = process.platform, run = spawn, timeoutMs = 120_000, message = CONSENT_MESSAGE } = {}) {
  return () =>
    new Promise((resolve) => {
      if (platform !== "win32") return resolve("unavailable");
      let out = "";
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      let child;
      try {
        child = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")], {
          windowsHide: true,
          stdio: ["ignore", "pipe", "ignore"],
          env: { ...process.env, WORKS_CONSENT_MESSAGE: message },
        });
      } catch {
        return resolve("unavailable");
      }
      const timer = setTimeout(() => {
        child.kill();
        done("denied");
      }, timeoutMs);
      child.stdout?.on("data", (chunk) => {
        out += String(chunk).slice(0, 256);
      });
      child.on("error", () => done("unavailable"));
      child.on("close", (code) => done(interpretConsent(out, code)));
    });
}
