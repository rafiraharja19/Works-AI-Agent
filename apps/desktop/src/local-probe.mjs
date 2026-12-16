// Probe halaman lokal (Fase 34.7b): satu GET ke loopback untuk judul (<=120) + favicon. Judul/ikon adalah data TIDAK tepercaya: dibersihkan di sini,
// dirender sebagai teks oleh UI, tidak dikirim ke model/agent/log. TLS self-signed diterima HANYA di modul ini, hanya untuk loopback.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";

export const PROBE_TIMEOUT_MS = 1500;
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_ICON_BYTES = 32 * 1024;
export const MAX_TITLE = 120;
const MAX_REDIRECTS = 3;
const ICON_TYPES = /^image\/(png|x-icon|vnd\.microsoft\.icon|jpeg|gif|webp)$/i; // tanpa SVG (bisa memuat skrip/tautan)

const isLoopbackIp = (ip) => ip === "::1" || /^127\./.test(ip) || ip === "::ffff:127.0.0.1";

/** Hanya literal 127.x/::1 atau `localhost` yang me-resolve ke loopback; host lain ditolak. Mengembalikan IP tujuan (koneksi ke IP itu, bukan ke nama). */
export async function resolveLoopback(hostname, lookup = dns.promises.lookup) {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return isLoopbackIp(host) ? host : null;
  if (host.toLowerCase() !== "localhost") return null;
  try {
    const all = await lookup(host, { all: true });
    return all.length > 0 && all.every((a) => isLoopbackIp(a.address)) ? all[0].address : null;
  } catch {
    return null;
  }
}

/** Buang karakter kontrol/format (termasuk bidi), rapatkan spasi, potong 120. Hasil tetap string biasa (UI merender sebagai teks). */
export function cleanTitle(raw) {
  const text = String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|apos);/gi, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" })[e.toLowerCase()])
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...text].slice(0, MAX_TITLE).join("");
}

export function extractMeta(html) {
  const title = /<title[^>]*>([\s\S]{0,2000}?)<\/title>/i.exec(html)?.[1];
  let icon = null;
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/\brel\s*=\s*["']?[^"'>]*\bicon\b/i.test(tag)) continue;
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    icon = href ? (href[1] ?? href[2] ?? href[3]) : null;
    if (icon) break;
  }
  return { title: title ? cleanTitle(title) : "", icon };
}

/** Satu GET (tanpa cookie/kredensial). Redirect hanya same-origin (maks 3); lintas origin = berhenti tanpa hasil. */
async function get(url, { limit, deps }) {
  let current = new URL(url);
  const origin = current.origin;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (current.origin !== origin || !/^https?:$/.test(current.protocol)) return null;
    const ip = await resolveLoopback(current.hostname, deps.lookup);
    if (!ip) return null;
    const reply = await new Promise((resolve) => {
      const lib = current.protocol === "https:" ? https : http;
      const request = lib.request(
        { host: ip, port: current.port || (current.protocol === "https:" ? 443 : 80), path: `${current.pathname}${current.search}`, method: "GET", timeout: PROBE_TIMEOUT_MS, servername: undefined,
          headers: { Host: current.host, Accept: "text/html,image/*;q=0.8", "User-Agent": "Works-LocalProbe", "Accept-Encoding": "identity" }, rejectUnauthorized: false, agent: false },
        (response) => {
          const status = response.statusCode ?? 0;
          if (status >= 300 && status < 400) {
            response.resume();
            resolve({ redirect: response.headers.location ?? null });
            return;
          }
          const chunks = [];
          let size = 0;
          response.on("data", (chunk) => {
            size += chunk.length;
            if (size > limit) {
              response.destroy();
              return;
            }
            chunks.push(chunk);
          });
          const done = () => resolve({ status, type: String(response.headers["content-type"] ?? ""), body: Buffer.concat(chunks) });
          response.on("end", done);
          response.on("close", done);
          response.on("error", () => resolve(null));
        },
      );
      request.on("timeout", () => request.destroy());
      request.on("error", () => resolve(null));
      request.end();
    });
    if (!reply) return null;
    if (reply.redirect !== undefined) {
      if (!reply.redirect) return null;
      try {
        current = new URL(reply.redirect, current);
      } catch {
        return null;
      }
      continue;
    }
    return reply;
  }
  return null;
}

/** @returns {Promise<{ title: string, favicon: string | null }>} nunggal; galat/penolakan = judul kosong */
export async function probePage(url, deps = {}) {
  const blank = { title: "", favicon: null };
  try {
    const page = await get(url, { limit: MAX_BODY_BYTES, deps });
    if (!page || page.status < 200 || page.status >= 300 || !/html/i.test(page.type)) return blank;
    const { title, icon } = extractMeta(page.body.toString("utf8"));
    let favicon = null;
    if (icon && icon.length < 512) {
      let target = null;
      try {
        target = new URL(icon, url);
      } catch {
        /* href rusak */
      }
      if (target && target.origin === new URL(url).origin) {
        const image = await get(target.href, { limit: MAX_ICON_BYTES, deps });
        const type = image?.type.split(";")[0].trim() ?? "";
        if (image && image.status >= 200 && image.status < 300 && ICON_TYPES.test(type) && image.body.length > 0 && image.body.length < MAX_ICON_BYTES) favicon = `data:${type.toLowerCase()};base64,${image.body.toString("base64")}`;
      }
    }
    return { title, favicon };
  } catch {
    return blank;
  }
}
