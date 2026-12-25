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
const SCOPES = ["once", "session"];
// Baris teks yang masih menyisakan tombol di layar 720 px; lebih dari ini ditolak, tidak dipotong.
const MAX_LINES = 30;
// Kontrol, bidi, format, spasi non-biasa, dan karakter tak terlihat lain ditampilkan sebagai kode. `<` `>` tidak sah di jalur Windows.
const HIDDEN = /(?! )[\p{Cc}\p{Cf}\p{Cs}\p{Zs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;

// Spasi beruntun juga jadi kode: deretan spasi bisa mendorong sisa nama ke baris baru yang menyerupai teks dialog.
export const visiblePath = (path) => path.replace(HIDDEN, (ch) => `<U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}>`).replace(/ {2,}/g, (run) => "<U+0020>".repeat(run.length));

// Baris sambungan diberi tanda supaya potongan jalur tidak terbaca sebagai baris tersendiri.
const wrap = (path, first = "", indent = "") => `${first}${visiblePath(path).match(new RegExp(`.{1,${LINE}}`, "gu")).join(`\n${indent}\u21B3 `)}`;
const accessLine = (access) => `Access: ${access === "readwrite" ? "Read and write" : "Read only"}`;
const dialogOptions = (message, detail) => ({ type: "warning", noLink: true, buttons: ["Cancel", "Allow"], defaultId: 0, cancelId: 0, title: "Works", message, detail });

export function confirmOptions(kind, path, access) {
  const message = kind === "allowed" ? "Allow Works to access this folder?" : "Use this folder as the working folder?";
  return dialogOptions(message, `${wrap(path)}\n\n${accessLine(access)}`);
}

/** Satu baris daftar; pasangan pindah ("asal -> tujuan") dipisah supaya tujuan selalu mulai di baris sendiri. */
function entry(text, index) {
  const [from, to] = text.split(" -> ");
  const head = wrap(from, `${index + 1}. `, "   ");
  return to === undefined ? head : `${head}\n${wrap(to, "   -> ", "   ")}`;
}

/** Dialog satu kartu akses di luar folder. `info` dari backend: SEMUA jalur luar (dibatasi backend) dan jumlah jalur di dalam folder. */
function cardOptions(info, scope) {
  const detail = [
    info.action,
    `Outside your allowed folders (${info.outside.length}):\n${info.outside.map(entry).join("\n")}`,
    info.inside > 0 && `Also inside your allowed folders: ${info.inside}`,
    scope === "session" && `For the rest of this conversation, everything in this folder is allowed:\n${wrap(info.folder)}`,
    accessLine(info.access),
  ];
  return dialogOptions("Allow this access outside your allowed folders?", detail.filter(Boolean).join("\n\n"));
}

export function signProof(secret, { kind, access, subject, conversationId }, nowMs) {
  const nonce = randomBytes(18).toString("base64url");
  const exp = Math.floor(nowMs / 1000) + TTL_SECONDS;
  const mac = createHmac("sha256", secret).update([kind, access, subject, conversationId, String(exp), nonce].join("\n")).digest("hex");
  return { nonce, exp, mac };
}

const failure = (code, message) => ({ error: { code, message } });

function parseCard(request) {
  const { pendingId, scope } = request ?? {};
  return typeof pendingId === "string" && /^[\w-]{1,128}$/.test(pendingId) && SCOPES.includes(scope) ? { pendingId, scope } : null;
}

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
    const response = await fetchImpl(`${origin}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    const data = await response.json().catch(() => null);
    if (response.ok) return data;
    throw Object.assign(new Error(data?.detail?.message ?? `Request failed (${response.status}).`), { code: data?.detail?.code ?? "folder_request_failed" });
  }

  function coolingDown() {
    if (now() - declinedAt > FORGET_MS) declines = 0;
    return declines && now() - declinedAt < Math.min(COOLDOWN_MS * 2 ** (declines - 1), MAX_COOLDOWN_MS);
  }

  /** Tampilkan dialog; `false` = dibatalkan (memulai jeda). */
  async function allowed(options) {
    if ((await confirm(options)) !== 1) {
      declines += 1;
      declinedAt = now();
      return false;
    }
    declines = 0;
    return true;
  }

  const cooldown = () => failure("folder_confirm_cooldown", "You just cancelled a confirmation. Wait a moment and try again.");

  async function runCard({ pendingId, scope }) {
    const url = `/api/permissions/cards/${pendingId}`;
    const first = await call("GET", url);
    if (!first.scopes.includes(scope)) return failure("folder_request_invalid", "This card does not offer that choice.");
    if (coolingDown()) return cooldown();
    const options = cardOptions(first, scope);
    if ([...first.outside, first.folder ?? ""].some((path) => visiblePath(path).length > MAX_SHOWN) || options.detail.split("\n").length > MAX_LINES) {
      return failure("folder_path_too_long", "This action is too long to show in a confirmation dialog. Split it into smaller actions.");
    }
    // Batal = tidak ada jawaban sama sekali: kartu tetap menunggu.
    if (!(await allowed(options))) return { cancelled: true };
    const again = await call("GET", url);
    if (again.subject !== first.subject || String(again.outside) !== String(first.outside)) return failure("folder_changed", "The files changed while the dialog was open. Nothing was approved.");
    const proof = signProof(connect().secret, { kind: `card:${scope}`, access: first.access, subject: first.subject, conversationId: pendingId }, now());
    await call("POST", `${url}/confirm`, { scope, proof });
    return { ok: true };
  }

  async function run({ kind, path, access, conversationId }) {
    const check = { path, access, kind, conversation_id: conversationId || null };
    const first = await call("POST", "/api/permissions/folders/prepare", check);
    let proof;
    if (first.needs_confirmation) {
      if (coolingDown()) return cooldown();
      if (visiblePath(first.path).length > MAX_SHOWN) return failure("folder_path_too_long", "This path is too long to show in a confirmation dialog.");
      if (!(await allowed(confirmOptions(kind, first.path, access)))) {
        await call("POST", "/api/permissions/folders/declined", { ...check, path: first.path }).catch(() => undefined);
        return { cancelled: true };
      }
      // Junction yang ditukar selagi dialog terbuka: jalur permintaan harus masih berujung di tempat yang ditampilkan.
      const again = await call("POST", "/api/permissions/folders/prepare", check);
      if (again.subject !== first.subject) return failure("folder_changed", "The folder changed while the dialog was open. Nothing was added.");
      proof = signProof(connect().secret, { kind, access, subject: first.subject, conversationId }, now());
    }
    const body = { path: first.path, ...(proof && { proof }) };
    const data = kind === "allowed" ? await call("POST", "/api/permissions/folders", { ...body, access }) : await call("PUT", `/api/conversations/${conversationId}/work-folder`, body);
    return { ok: true, data };
  }

  const handler = (parseRequest, work) => async (event, request) => {
    assertTrusted(event);
    const parsed = parseRequest(request);
    if (!parsed) return failure("folder_request_invalid", "The request is not valid.");
    // Satu permintaan pada satu waktu (folder dan kartu bersama): permintaan beruntun tidak boleh menumpuk dialog.
    if (busy) return failure("folder_confirm_busy", "Answer the open confirmation dialog first.");
    busy = true;
    try {
      return await work(parsed);
    } catch (error) {
      return failure(error?.code && typeof error.code === "string" ? error.code : "folder_request_failed", String(error?.message ?? error));
    } finally {
      busy = false;
    }
  };

  /** IPC `desktop:grant-folder`. Hasil: `{ ok, data }` | `{ cancelled }` | `{ error: { code, message } }`. */
  const grant = handler(parse, run);
  /** IPC `desktop:approve-card`. Hasil: `{ ok }` | `{ cancelled }` | `{ error }`; jawaban kartunya dikirim renderer sesudah `ok`. */
  grant.card = handler(parseCard, runCard);
  return grant;
}
