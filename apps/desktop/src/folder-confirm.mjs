// Penambahan folder izin / folder kerja (termasuk pindah worktree) dikonfirmasi lewat dialog Windows. Proses utama menandatangani bukti dengan rahasia yang hanya
// dimiliki proses ini dan backend (services/agent/folder_gate.py), lalu memanggil backend sendiri: bukti tidak pernah sampai ke renderer.
import { createHmac, randomBytes } from "node:crypto";

const TTL_SECONDS = 60;
const MAX_SHOWN = 600;
const LINE = 70;
const COOLDOWN_MS = 5000;
const MAX_COOLDOWN_MS = 60_000;
const FORGET_MS = 600_000;
const KINDS = ["allowed", "work"];
// Kontrol, bidi, format, spasi non-biasa, dan karakter tak terlihat lain ditampilkan sebagai kode. `<` `>` tidak sah di jalur Windows.
const HIDDEN = /(?! )[\p{Cc}\p{Cf}\p{Cs}\p{Zs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;

export const visiblePath = (path) => path.replace(HIDDEN, (ch) => `<U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}>`);

export function confirmOptions(kind, path, access) {
  const shown = visiblePath(path).match(new RegExp(`.{1,${LINE}}`, "gu")).join("\n");
  return {
    type: "warning",
    noLink: true,
    buttons: ["Cancel", "Allow"],
    defaultId: 0,
    cancelId: 0,
    title: "Works",
    message: kind === "allowed" ? "Allow Works to access this folder?" : "Use this folder as the working folder?",
    detail: `${shown}\n\nAccess: ${access === "readwrite" ? "Read and write" : "Read only"}`,
  };
}

function signProof(secret, { kind, access, subject, conversationId }, nowMs) {
  const nonce = randomBytes(18).toString("base64url");
  const exp = Math.floor(nowMs / 1000) + TTL_SECONDS;
  const mac = createHmac("sha256", secret).update([kind, access, subject, conversationId, String(exp), nonce].join("\n")).digest("hex");
  return { nonce, exp, mac };
}

const failure = (code, message) => ({ error: { code, message } });

function parse(request) {
  const { kind, path, access, conversationId } = request ?? {};
  if (!KINDS.includes(kind) || typeof path !== "string" || !path || path.length > 2000) return null;
  if (kind === "allowed") return access === "read" || access === "readwrite" ? { kind, path, access, conversationId: "" } : null;
  const id = Number.isSafeInteger(conversationId) ? String(conversationId) : conversationId;
  return typeof id === "string" && /^[\w-]{1,64}$/.test(id) ? { kind, path, access: "readwrite", conversationId: id } : null;
}

/** `connect()` = backend yang sedang hidup `{ origin, token, secret }`; `confirm(options)` = indeks tombol dialog (1 = Allow). */
export function createFolderGrant({ assertTrusted, connect, confirm, fetchImpl = fetch, now = Date.now }) {
  let busy = false;
  let declines = 0;
  let declinedAt = 0;

  async function call(method, path, body) {
    const { origin, token } = connect();
    const response = await fetchImpl(`${origin}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    const data = await response.json().catch(() => null);
    if (response.ok) return data;
    throw Object.assign(new Error(data?.detail?.message ?? `Request failed (${response.status}).`), { code: data?.detail?.code ?? "folder_request_failed" });
  }

  async function run({ kind, path, access, conversationId }) {
    const check = { path, access, kind, conversation_id: conversationId || null };
    const first = await call("POST", "/api/permissions/folders/prepare", check);
    let proof;
    if (first.needs_confirmation) {
      if (now() - declinedAt > FORGET_MS) declines = 0;
      if (declines && now() - declinedAt < Math.min(COOLDOWN_MS * 2 ** (declines - 1), MAX_COOLDOWN_MS)) {
        return failure("folder_confirm_cooldown", "You just cancelled a folder request. Wait a moment and try again.");
      }
      if (visiblePath(first.path).length > MAX_SHOWN) return failure("folder_path_too_long", "This path is too long to show in a confirmation dialog.");
      if ((await confirm(confirmOptions(kind, first.path, access))) !== 1) {
        declines += 1;
        declinedAt = now();
        await call("POST", "/api/permissions/folders/declined", { ...check, path: first.path }).catch(() => undefined);
        return { cancelled: true };
      }
      declines = 0;
      // Junction yang ditukar selagi dialog terbuka: jalur permintaan harus masih berujung di tempat yang ditampilkan.
      const again = await call("POST", "/api/permissions/folders/prepare", check);
      if (again.subject !== first.subject) return failure("folder_changed", "The folder changed while the dialog was open. Nothing was added.");
      proof = signProof(connect().secret, { kind, access, subject: first.subject, conversationId }, now());
    }
    const body = { path: first.path, ...(proof && { proof }) };
    const data = kind === "allowed" ? await call("POST", "/api/permissions/folders", { ...body, access }) : await call("PUT", `/api/conversations/${conversationId}/work-folder`, body);
    return { ok: true, data };
  }

  /** IPC `desktop:grant-folder`. Hasil: `{ ok, data }` | `{ cancelled }` | `{ error: { code, message } }`. */
  return async function grant(event, request) {
    assertTrusted(event);
    const parsed = parse(request);
    if (!parsed) return failure("folder_request_invalid", "The folder request is not valid.");
    // Satu permintaan pada satu waktu: permintaan beruntun tidak boleh menumpuk dialog.
    if (busy) return failure("folder_confirm_busy", "Answer the open folder dialog first.");
    busy = true;
    try {
      return await run(parsed);
    } catch (error) {
      return failure(error?.code && typeof error.code === "string" ? error.code : "folder_request_failed", String(error?.message ?? error));
    } finally {
      busy = false;
    }
  };
}
