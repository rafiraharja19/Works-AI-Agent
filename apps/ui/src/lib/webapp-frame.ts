// Protokol dengan public/webapp-frame.html: dokumen itu mengabari "ready", induk membalas dengan HTML-nya.
export const FRAME_READY_MARKER = "__works_webapp_ready__";
export const FRAME_HTML_MARKER = "__works_webapp_html__";

// Skrip inline dilarang CSP dokumen utama (dan srcdoc mewarisinya), jadi HTML dari model dimuat di dokumen statis ber-CSP khusus.
export function webappFrameSrc(): string {
  return typeof document === "undefined" ? "webapp-frame.html" : new URL("webapp-frame.html", document.baseURI).href;
}
