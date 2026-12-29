---
name: mini-app
summary: Small interactive app or game in chat
keywords: [mini game, mini app, game, kalkulator interaktif, aplikasi mini]
max_tokens: 500
---
Mini app
The body is one complete HTML page, client side only, about 100 KB at most.
<artifact type="web-app" title="Tip calculator" display="inline">
<!DOCTYPE html><html><head><style>.card{background:var(--works-card,#f5f5f5);border:1px solid var(--works-border,#dddddd)}</style></head>
<body><div class="card"><label>Bill <input id="b" type="number"></label> <output id="t"></output></div>
<script>document.getElementById("b").oninput=e=>{document.getElementById("t").textContent="Tip: "+(e.target.value*0.1).toFixed(2)}</script></body></html>
</artifact>
- External scripts only from https://cdn.tailwindcss.com or https://cdnjs.cloudflare.com/.
- display="inline" is the default; use "panel" only for large maps or dashboards.
- The page theme follows the app: set no background or text color on body or html. Use var(--works-bg,#ffffff), --works-fg #111111, --works-muted #666666, --works-card #f5f5f5, --works-border #dddddd, --works-accent #c2410c, --works-accent-fg #ffffff. On your own backgrounds set a readable text color.
