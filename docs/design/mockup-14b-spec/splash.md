# splash

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Keadaan Loader: 6 bingkai (`data-st="bingkai"`)
- Keadaan Loader: berjalan (`data-st="live"`)
- Keadaan Loader: reduced motion (`data-st="reduced"`)
- Keadaan Splash Electron: mulai (`data-st="splash"`)
- Keadaan Splash Electron: galat (`data-st="galat"`)
- Keadaan Splash ke UI (fade) (`data-st="fade"`)

## CSS

```css
:root{--surface-2:#ffffff;--surface-1:#f2f2f7;--surface-0:#e5e5ea;
--text-primary:#000000;--text-secondary:rgba(60,60,67,.75);--text-muted:rgba(60,60,67,.75);
--border:rgba(60,60,67,.29);--border-strong:rgba(60,60,67,.4);--border-stronger:#8e8e93;
--text-accent:#0062cc;--bg-accent:rgba(0,122,255,.12);--border-accent:#007aff;
--text-danger:#bc1b11;--bg-danger:rgba(215,0,21,.12);--border-danger:#d70015;
--text-success:#187034;--bg-success:rgba(52,199,89,.16);--border-success:#34c759;
--text-warning:#a84b00;--bg-warning:rgba(255,149,0,.16);--border-warning:#ff9500;
--font-sans:"Inter Variable",Inter,system-ui,"Segoe UI",sans-serif;--font-voice:"Source Serif 4",Georgia,"Times New Roman",serif;
--font-mono:"JetBrains Mono",ui-monospace,"Cascadia Code",Consolas,monospace;
--radius:8px;--pad-sm:8px;--pad-md:12px;--pad-lg:16px;--pad-xl:24px;--gap-xs:4px;--gap-sm:8px;--gap-md:12px;--gap-lg:16px;--gap-xl:24px;}
:root{--ease-standard:cubic-bezier(.2,0,0,1)}
@media (prefers-color-scheme: dark){:root:not([data-theme=light]){--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;}}
:root[data-theme=dark]{--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:transparent;color:var(--text-primary);font:14px/1.5 var(--font-sans);-webkit-font-smoothing:antialiased}
h1,h2,h3{font-weight:600;margin:0}
p{margin:0}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
button,input,select,textarea{font:inherit;color:inherit}
button{background:transparent;border:0.5px solid var(--border-strong);border-radius:var(--radius);padding:6px 12px;min-height:32px;cursor:pointer}
button:hover{background:var(--surface-1)}
button:active{transform:scale(.98)}
input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:var(--radius);padding:6px 10px;min-height:36px}
:focus-visible{outline:2px solid var(--border-accent);outline-offset:2px}
@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}
@keyframes wspin{0%{transform:translateY(0) rotateY(0)}50%{transform:translateY(-14px) rotateY(180deg)}100%{transform:translateY(0) rotateY(360deg)}}
@keyframes wshadow{0%,100%{transform:scale(1);opacity:.25}50%{transform:scale(.6);opacity:.12}}
@keyframes wpulse{50%{opacity:.45}}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px;min-height:0}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
.pn{display:none}.pn.on{display:block}
.card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2);padding:16px}
.lbl{font-size:11px;color:var(--text-muted);margin-bottom:6px}
.txt{font-size:13px;color:var(--text-secondary);margin:0 0 12px;max-width:64ch}
.frames{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.fr{text-align:center}
.fr .stg{height:96px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:6px;background:var(--surface-1);border-radius:10px;perspective:240px}
.fr b{display:block;font-size:12px;font-weight:600;margin-top:6px}
.fr span.d{display:block;font-size:11px;color:var(--text-muted)}
.lg{width:44px;height:44px;display:block}
.lg svg{width:100%;height:100%;display:block}
.sh{width:36px;height:6px;border-radius:50%;background:#000;margin-top:4px}
.big{display:flex;flex-direction:column;align-items:center;padding:24px 0 8px;perspective:400px}
.big .lg{width:72px;height:72px;animation:wspin 1.2s var(--ease-standard) infinite}
.big .sh{width:56px;height:8px;margin-top:8px;animation:wshadow 1.2s var(--ease-standard) infinite}
.big .cap{margin-top:14px;font-size:14px;color:var(--text-secondary)}
.fz *{animation-play-state:paused!important;animation-delay:-.45s!important}
.rm{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rm .stg{height:110px;display:flex;align-items:center;justify-content:center;background:var(--surface-1);border-radius:10px}
.rm .lg{width:56px;height:56px}
.win{border:0.5px solid var(--border-strong);border-radius:10px;overflow:hidden;background:var(--surface-2);position:relative;aspect-ratio:8/5}
.win .tb{height:48px;display:flex;align-items:center;justify-content:flex-end;gap:2px;padding:0 6px;color:var(--text-secondary);font-size:14px}
.win .tb i{font-style:normal;width:40px;text-align:center}
.win .ctr{position:absolute;inset:48px 0 0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 24px;perspective:400px}
.win .ctr .lg{width:64px;height:64px;animation:wspin 1.2s var(--ease-standard) infinite}
.win .ctr h1{font-size:17px;margin:16px 0 4px}
.win .ctr p{font-size:13px;color:var(--text-secondary);max-width:340px}
.win.err .ctr .lg{animation:none;opacity:.5}
.ui{position:absolute;inset:0;display:flex}
.ui .sb{width:28%;background:var(--surface-1);border-right:0.5px solid var(--border);padding:12px 10px;display:flex;flex-direction:column;gap:8px}
.ui .sb i{display:block;height:8px;border-radius:4px;background:var(--surface-0)}
.ui .mn{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}
.ui .mn h2{font-size:18px;font-weight:600}.ui .mn .cmp{width:70%;height:34px;border:0.5px solid var(--border-strong);border-radius:12px}
.fade{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.fade .win .ctr{inset:20px 0 0;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.fade .win .ctr .lg{width:30px;height:30px;animation:none}
.fade .ui .sb{padding:6px;gap:4px}.fade .ui .sb i{height:4px}.fade .ui .mn h2{font-size:10px}.fade .ui .mn .cmp{height:16px;border-radius:7px}
.fcap{text-align:center;font-size:12px;margin-top:6px;color:var(--text-secondary)}.fcap b{display:block;color:var(--text-primary);font-weight:600}
.lay{position:absolute;inset:0;background:var(--surface-2)}
.lay .tbs{height:20px}
.fade .win .ctr h1{font-size:11px;margin:8px 0 2px}.fade .win .ctr p{font-size:9px}
@media (prefers-reduced-motion: reduce){.big .lg,.win .ctr .lg{animation:wpulse 1.2s ease-in-out infinite!important}.big .sh{animation:none!important}}
```

## HTML

```html
<h2 class="sr-only">Mockup splash Works 14b: Splash: loader logo W, reduced motion, splash Electron, fade ke UI.</h2>

<div class="ctl" role="group" aria-label="Keadaan splash"><span class="meta">Keadaan</span>
<button type="button" data-st="bingkai">Loader: 6 bingkai</button><button type="button" data-st="live">Loader: berjalan</button><button type="button" data-st="reduced">Loader: reduced motion</button><button type="button" data-st="splash">Splash Electron: mulai</button><button type="button" data-st="galat">Splash Electron: galat</button><button type="button" data-st="fade">Splash ke UI (fade)</button></div>

<div class="pn" id="p-bingkai"><div class="card">
<p class="txt">Satu putaran 1200 ms (<code>--ease-standard</code>, berulang): logo berputar 360° pada sumbu Y sambil melompat 14 px; bayangan di bawahnya mengecil saat logo naik. Bingkai diambil tiap 200 ms. Logo = ubin dan huruf W dari <code>apps/desktop/assets/icon.svg</code> (path tidak diubah).</p>
<div class="frames" id="frames"></div></div></div>

<div class="pn" id="p-live"><div class="card"><div class="big"><div class="lg"></div><div class="sh"></div><div class="cap" role="status">Loading…</div></div>
<p class="txt" style="text-align:center;margin:12px auto 0">Hanya untuk muat halaman penuh (L2.10); bagian kecil tetap memakai Spinner (L0.4).</p></div></div>

<div class="pn" id="p-reduced"><div class="card">
<p class="txt">Saat <code>prefers-reduced-motion: reduce</code>: tanpa putar dan lompat; logo tegak diam dan hanya berdenyut (opasitas 100% → 45% → 100%, 1200 ms, pola sama dengan skeleton L0.4).</p>
<div class="rm"><div><div class="lbl">Denyut: terang (0 ms dan 1200 ms)</div><div class="stg"><div class="lg"></div></div></div><div><div class="lbl">Denyut: redup (600 ms)</div><div class="stg"><div class="lg" style="opacity:.45"></div></div></div></div></div></div>

<div class="pn" id="p-splash"><div class="card">
<p class="txt">Jendela Electron saat agent lokal dimulai. Latar jendela dan splash memakai warna yang sama (<code>THEME_COLORS</code>: #ffffff / #1c1c1e), jadi tidak ada kilatan; wilayah drag 48 px dan tombol jendela asli tetap di atas. Judul 17/600, rincian 13 px muted; logo = loader yang sama.</p>
<div class="win"><div class="tb"><i>–</i><i>▢</i><i>✕</i></div><div class="ctr"><div class="lg"></div><h1>Starting Works…</h1><p>Starting the local agent. This can take a few seconds.</p></div></div></div></div>

<div class="pn" id="p-galat"><div class="card">
<p class="txt">Bila agent gagal start, loader berhenti (logo redup, tanpa putar) dan pesan galat tampil sebagai rincian; teks galat di-escape seperti sekarang.</p>
<div class="win err"><div class="tb"><i>–</i><i>▢</i><i>✕</i></div><div class="ctr"><div class="lg"></div><h1>Works could not start</h1><p>The local agent exited with code 1. Close Works and open it again.</p></div></div></div></div>

<div class="pn" id="p-fade"><div class="card">
<p class="txt">Saat UI siap, splash memudar 250 ms (<code>--ease-standard</code>) menjadi UI yang sudah dirender di bawahnya; latar tidak berganti sehingga tidak ada kilatan. Loader dihentikan di awal putaran sebelum memudar.</p>
<div class="fade">
<div><div class="win"><div class="ui"><div class="sb"><i></i><i></i><i></i><i></i></div><div class="mn"><h2>How can I help?</h2><div class="cmp"></div></div></div><div class="lay" style="opacity:1"><div class="tbs"></div><div class="ctr"><div class="lg"></div><h1>Starting Works…</h1><p>Starting the local agent.</p></div></div></div><div class="fcap"><b>0 ms</b>splash penuh</div></div>
<div><div class="win"><div class="ui"><div class="sb"><i></i><i></i><i></i><i></i></div><div class="mn"><h2>How can I help?</h2><div class="cmp"></div></div></div><div class="lay" style="opacity:.5"><div class="tbs"></div><div class="ctr"><div class="lg"></div><h1>Starting Works…</h1><p>Starting the local agent.</p></div></div></div><div class="fcap"><b>125 ms</b>campuran 50%</div></div>
<div><div class="win"><div class="ui"><div class="sb"><i></i><i></i><i></i><i></i></div><div class="mn"><h2>How can I help?</h2><div class="cmp"></div></div></div></div><div class="fcap"><b>250 ms</b>UI penuh</div></div>
</div></div></div>
```

## JS

```js
var W='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" aria-hidden="true"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a84ff"/><stop offset="1" stop-color="#0066d6"/></linearGradient></defs><rect width="1024" height="1024" rx="230" fill="url(#bg)"/><path d="M250 290 L380 730 L512 440 L644 730 L774 290" fill="none" stroke="#ffffff" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var n=0;function mk(){n++;return W.split('id="bg"').join('id="bg'+n+'"').split('url(#bg)').join('url(#bg'+n+')')}
var f='';for(var k=0;k<6;k++){var t=k/6,h=14*Math.sin(Math.PI*t),a=60*k,s=1-.4*h/14;
 f+='<div class="fr"><div class="stg"><div class="lg" style="transform:translateY(-'+h.toFixed(1)+'px) rotateY('+a+'deg)">'+mk()+'</div><div class="sh" style="transform:scale('+s.toFixed(2)+');opacity:'+(.25-.13*h/14).toFixed(2)+'"></div></div><b>'+(k*200)+' ms</b><span class="d">'+a+'° · naik '+h.toFixed(0)+' px</span></div>'}
document.getElementById('frames').innerHTML=f;
document.querySelectorAll('.lg:empty').forEach(function(e){e.innerHTML=mk()});
if(location.search.indexOf('fz')>-1)document.documentElement.classList.add('fz');
var mt=/t=(light|dark)/.exec(location.search);if(mt)document.documentElement.setAttribute('data-theme',mt[1]);
function pick(k){document.querySelectorAll('.pn').forEach(function(p){p.classList.toggle('on',p.id==='p-'+k)});
 document.querySelectorAll('.ctl [data-st]').forEach(function(x){x.classList.toggle('on',x.dataset.st===k)})}
document.querySelectorAll('.ctl [data-st]').forEach(function(b){b.onclick=function(){pick(b.dataset.st)}});
pick(location.hash.slice(1)||'bingkai');
```
