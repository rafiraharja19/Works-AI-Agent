# keadaan

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Keadaan Peringatan: di bawah jawaban (`data-st="w-jawaban"`)
- Keadaan Peringatan: toast (`data-st="w-toast"`)
- Keadaan Offline: strip di atas composer (`data-st="w-offline-dock"`)
- Keadaan 404 (`data-st="nf"`)
- Keadaan Skeleton riwayat (`data-st="sk-riwayat"`)
- Keadaan Skeleton buka percakapan (`data-st="sk-chat"`)
- Keadaan Spinner (`data-st="spin"`)
- Keadaan EmptyState: Installed kosong (`data-st="es-inst"`)
- Keadaan EmptyState: Reminders kosong (`data-st="es-rem"`)
- Keadaan EmptyState: Catalog gagal sinkron (`data-st="es-cat"`)
- Keadaan EmptyState: dua gaya ikon (`data-st="es-ikon"`)
- Keadaan Gagal gambar (`data-st="gagal-img"`)
- Keadaan Gagal artifact (`data-st="gagal-art"`)
- Keadaan DockHint (`data-st="dockhint"`)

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
:root{--fill-primary:var(--text-primary);--on-primary:var(--surface-2);--chat-column-width:768px}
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
.vp{position:relative;width:100%;overflow:hidden;border-radius:12px;border:0.5px solid var(--border)}
.app{position:absolute;top:0;left:0;width:1100px;height:700px;transform-origin:top left;background:var(--surface-2);font-size:14px;color:var(--text-primary);display:flex}
@keyframes pulse{50%{opacity:.45}}@keyframes spin{to{transform:rotate(360deg)}}
.sb{width:220px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);padding:12px 8px;display:flex;flex-direction:column;gap:2px}
.sb .lg{display:flex;align-items:center;gap:8px;padding:2px 10px 12px;font-weight:600}
.sb .lg b{width:22px;height:22px;border-radius:6px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.sb .it{display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:8px;font-size:13px;color:var(--text-secondary)}
.sb .it.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.sb .it i{font-size:16px}.sb .gp{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.mn{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.tb{height:44px;flex-shrink:0;display:flex;align-items:center;padding:0 16px;border-bottom:0.5px solid var(--border);font-weight:500;font-size:13px;gap:8px}
.stage{position:relative;flex:1;overflow:hidden}
.pg{position:absolute;inset:0;display:none}.pg.on{display:block}
.col{position:absolute;left:50%;top:24px;width:var(--chat-column-width);margin-left:calc(var(--chat-column-width) / -2);max-width:calc(100% - 32px);display:flex;flex-direction:column;gap:16px}
.ub{align-self:flex-end;background:var(--surface-1);border-radius:18px;padding:8px 14px;max-width:70%;font-size:15px}
.ab{font-family:var(--font-voice);font-size:16px;line-height:1.6}
.dock{position:absolute;left:50%;bottom:0;width:var(--chat-column-width);margin-left:calc(var(--chat-column-width) / -2);max-width:calc(100% - 32px);padding-bottom:16px}
.cmp{border:0.5px solid var(--border-strong);border-radius:20px;padding:10px 12px 8px;background:var(--surface-2)}
.cmp .ph{color:var(--text-muted);height:30px;padding:0 4px;display:flex;align-items:center}
.cb{display:flex;align-items:center;gap:4px}
.ib{width:30px;height:30px;padding:0;border:none;background:none;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.pill{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:99px;font-size:12px;color:var(--text-secondary)}
.send{width:32px;height:32px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center}
.wc{display:flex;align-items:flex-start;gap:8px;padding:8px 12px;border:0.5px solid var(--border-danger);border-radius:10px;background:var(--bg-danger);color:var(--text-primary);font-size:13px;line-height:1.45}
.wc>i{font-size:16px;margin-top:1px;color:var(--text-danger)}.wc .tx{flex:1;min-width:0}
.wc button{font-size:12px;padding:3px 10px;min-height:0;margin-left:auto;color:var(--text-primary);flex-shrink:0;align-self:center}
.wc.top{border-radius:0;border-width:0 0 0.5px 0;padding:8px 16px;align-items:center}
.toast{position:absolute;bottom:120px;left:50%;transform:translateX(-50%);background:var(--fill-primary);color:var(--on-primary);font-size:12px;padding:8px 12px;border-radius:10px;display:flex;gap:12px;align-items:center;z-index:9;white-space:nowrap}
.toast[hidden]{display:none}
.toast button{border:none;padding:0;min-height:0;font-size:12px;font-weight:600;color:var(--on-primary);text-decoration:underline}
.mid{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:0 16px}
.mid h3{font-size:17px}.mid p{font-size:14px;color:var(--text-secondary);max-width:340px}
.mid .big{font-size:30px;color:var(--text-muted)}
.mid button{font-size:13px;min-height:30px;padding:4px 12px}
.sk{height:9px;border-radius:5px;background:var(--surface-0);margin:7px 0;animation:pulse 1.2s ease-in-out infinite}
.sb .sk{margin:0 10px}.sb .skr{height:30px;display:flex;align-items:center}
.spin{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--text-secondary)}
.spin i{font-size:16px;animation:spin 1s linear infinite}
.es{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;padding:32px 12px}
.es .ic{width:30px;height:30px;border-radius:8px;background:var(--surface-1);display:inline-flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:17px}
.es p{font-size:13px;color:var(--text-secondary);max-width:320px}
.es button{font-size:13px;min-height:30px;padding:4px 12px;margin-top:2px}
.ph2{max-width:768px;margin:0 auto;padding:24px 0}
.ph2 h3{font-size:20px;margin-bottom:12px}
.seg{display:inline-flex;gap:2px;background:var(--surface-1);border-radius:9px;padding:2px;margin-bottom:16px}
.seg span{padding:4px 12px;border-radius:7px;font-size:13px;color:var(--text-secondary)}.seg .on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2)}
.imgf{width:320px;height:180px;border-radius:12px;background:var(--surface-1);border:0.5px solid var(--border);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:13px;color:var(--text-secondary)}
.imgf i{font-size:22px;color:var(--text-muted)}.imgf button{font-size:12px;min-height:0;padding:3px 10px;margin-top:2px}
.art{border:0.5px solid var(--border);border-radius:12px;overflow:hidden}
.art .ah{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:0.5px solid var(--border);font-size:13px;font-weight:500;background:var(--surface-1)}
.art .ab2{padding:12px}
.hint{display:flex;justify-content:center;padding-bottom:8px}.dnb{padding-bottom:8px}.dnb[hidden]{display:none}
.hint span{display:inline-flex;align-items:center;gap:6px;border:0.5px solid var(--border);border-radius:99px;background:var(--surface-2);padding:4px 10px;font-size:12px}
.hint[hidden]{display:none}
.lbl{font-size:11px;color:var(--text-muted);margin-bottom:6px}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px;min-height:0}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
```

## HTML

```html
<h2 class="sr-only">Mockup keadaan bersama Works 14b: kartu peringatan, 404, skeleton, Spinner, EmptyState, gagal gambar dan artifact, DockHint.</h2>

<div class="ctl" role="group" aria-label="Keadaan bersama"><span class="meta">Keadaan</span>
<button type="button" data-st="w-jawaban">Peringatan: di bawah jawaban</button><button type="button" data-st="w-toast">Peringatan: toast</button><button type="button" data-st="w-offline-dock">Offline: strip di atas composer</button><button type="button" data-st="nf">404</button><button type="button" data-st="sk-riwayat">Skeleton riwayat</button><button type="button" data-st="sk-chat">Skeleton buka percakapan</button><button type="button" data-st="spin">Spinner</button><button type="button" data-st="es-inst">EmptyState: Installed kosong</button><button type="button" data-st="es-rem">EmptyState: Reminders kosong</button><button type="button" data-st="es-cat">EmptyState: Catalog gagal sinkron</button><button type="button" data-st="es-ikon">EmptyState: dua gaya ikon</button><button type="button" data-st="gagal-img">Gagal gambar</button><button type="button" data-st="gagal-art">Gagal artifact</button><button type="button" data-st="dockhint">DockHint</button>
</div>
<div class="vp" id="vp"><div class="app" id="app">
<nav class="sb" id="sb" aria-label="Sidebar"><div class="lg"><b>W</b>Works</div>
<div class="it"><i class="ti ti-plus" aria-hidden="true"></i>New chat</div><div class="it"><i class="ti ti-search" aria-hidden="true"></i>Search</div><div class="it"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox</div><div class="it" id="nvK"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div><div class="it" id="nvT"><i class="ti ti-checklist" aria-hidden="true"></i>Tasks</div>
<div class="gp">Recents</div><div id="recs"><div class="it on" id="r1">Plan the week</div><div class="it">Summarize the report</div><div class="it">Trip to Bali</div></div>
<div id="recsk" hidden><div class="skr"><div class="sk" style="width:70%"></div></div><div class="skr"><div class="sk" style="width:85%"></div></div><div class="skr"><div class="sk" style="width:55%"></div></div><div class="skr"><div class="sk" style="width:78%"></div></div><div class="skr"><div class="sk" style="width:62%"></div></div></div></nav>
<div class="mn"><div class="tb"><span id="tbt">Plan the week</span></div>
<div class="stage" id="stage">

<div class="pg" id="p-chat"><div class="col" id="chatcol"><div class="ub">Can you summarize the report and draw a chart?</div>
<div class="ab" id="ans">Here is the summary. Revenue grew 12% quarter over quarter, driven by the new plan. Costs stayed flat.</div>
<div id="wbox" hidden><div class="wc" role="alert"><i class="ti ti-circle-x" aria-hidden="true"></i><span class="tx">Your AI provider is rate limiting requests. Wait a moment, then Retry.</span><button type="button">Retry</button></div></div>
<div id="imgbox" hidden><div class="imgf" role="img" aria-label="Image failed to load"><i class="ti ti-photo-off" aria-hidden="true"></i><span>Couldn't load this image.</span><button type="button">Retry</button></div></div>
<div id="artbox" hidden><div class="art"><div class="ah"><i class="ti ti-chart-bar" aria-hidden="true"></i>Revenue by quarter</div><div class="ab2"><div class="wc" role="alert"><i class="ti ti-circle-x" aria-hidden="true"></i><span class="tx">This artifact couldn't be shown. The rest of the answer is fine.</span><button type="button">Retry</button></div></div></div></div>
</div>
<div class="dock"><div id="dh" class="hint" hidden><span><i class="ti ti-check" aria-hidden="true"></i>Link copied</span></div>
<div id="dn" class="dnb" hidden><div class="wc" style="width:100%;align-items:center"><i class="ti ti-wifi-off" aria-hidden="true"></i><span class="tx">Works can't reach its local service. Messages will send when it's back.</span></div></div>
<div class="cmp"><div class="ph">Reply to Works…</div><div class="cb"><button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button><span class="pill"><i class="ti ti-hand-stop" aria-hidden="true"></i>Manual<i class="ti ti-chevron-down" aria-hidden="true"></i></span><span style="margin-left:auto"></span><span class="pill">Gemini 2.5 Pro<i class="ti ti-chevron-down" aria-hidden="true"></i></span><button class="ib" aria-label="Voice"><i class="ti ti-microphone" aria-hidden="true"></i></button><span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div></div>
<div class="toast" id="toast" role="status" hidden><i class="ti ti-circle-x" aria-hidden="true"></i><span>Couldn't rename the chat.</span><button type="button">Retry</button></div>
</div>

<div class="pg" id="p-sk"><div class="col"><div style="align-self:flex-end;width:45%"><div class="sk" style="height:34px;border-radius:18px;margin:0"></div></div>
<div><div class="sk" style="width:92%"></div><div class="sk" style="width:100%"></div><div class="sk" style="width:84%"></div><div class="sk" style="width:60%"></div></div>
<div><div class="sk" style="width:96%"></div><div class="sk" style="width:88%"></div><div class="sk" style="width:45%"></div></div></div></div>

<div class="pg" id="p-nf"><div class="mid"><i class="ti ti-compass-off big" aria-hidden="true"></i><h3>Page not found</h3><p>There is nothing at this address.</p><button type="button">Go to Chat</button></div></div>

<div class="pg" id="p-spin"><div class="mid"><span class="spin" role="status"><i class="ti ti-loader-2" aria-hidden="true"></i>Loading…</span></div></div>

<div class="pg" id="p-es"><div class="ph2" id="esw"></div></div>
</div></div></div></div>
<div id="tpl" hidden>
<div data-k="es-inst"><h3>Knowledge</h3><div class="seg"><span>Memory</span><span class="on">Skills &amp; tools</span></div><br><div class="seg"><span class="on">Installed</span><span>Catalog</span><span>Waiting</span><span>Sources</span></div>
<div class="es card"><span class="ic"><i class="ti ti-puzzle" aria-hidden="true"></i></span><p>No skills or tools installed yet. Browse the catalog to add some.</p><button type="button">Browse catalog</button></div></div>
<div data-k="es-rem"><h3>Tasks</h3><div class="seg"><span>Scheduled</span><span class="on">Reminders</span><span>Workflows</span><span>Activity</span></div>
<div class="es card"><span class="ic"><i class="ti ti-bell" aria-hidden="true"></i></span><p>No reminders yet.</p><button type="button">New reminder</button></div></div>
<div data-k="es-cat"><h3>Knowledge</h3><div class="seg"><span>Memory</span><span class="on">Skills &amp; tools</span></div><br><div class="seg"><span>Installed</span><span class="on">Catalog</span><span>Waiting</span><span>Sources</span></div>
<div class="es card"><span class="ic"><i class="ti ti-cloud-off" aria-hidden="true"></i></span><p>Couldn't sync the catalog. Check your connection, then try again.</p><button type="button">Retry</button></div></div>
<div data-k="es-ikon"><h3>Gaya ikon EmptyState</h3><div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div><div class="lbl">A · ubin 30 px --surface-1 (rencana L0.4)</div><div class="es card"><span class="ic"><i class="ti ti-bell" aria-hidden="true"></i></span><p>No reminders yet.</p><button type="button">New reminder</button></div></div>
<div><div class="lbl">B · ikon 30 px polos, muted (pola L0.1 halaman pair)</div><div class="es card"><i class="ti ti-bell" style="font-size:30px;color:var(--text-muted)" aria-hidden="true"></i><p>No reminders yet.</p><button type="button">New reminder</button></div></div></div></div>
</div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(700*s)+'px';}
window.addEventListener('resize',fit);fit();
const SH=['wbox','imgbox','artbox','dh','dn','toast','recsk'];
function reset(){SH.forEach(i=>$(i).hidden=true);$('recs').hidden=false;['p-chat','p-sk','p-nf','p-spin','p-es'].forEach(i=>$(i).classList.remove('on'));$('tbt').textContent='Plan the week';$('sb').querySelectorAll('.it').forEach(x=>x.classList.remove('on'));$('r1').classList.add('on')}
const CHAT=['w-jawaban','w-toast','w-offline-dock','gagal-img','gagal-art','dockhint'];
const SHOW={'w-jawaban':['wbox'],'w-toast':['toast'],'w-offline-dock':['dn'],'gagal-img':['imgbox'],'gagal-art':['artbox'],'dockhint':['dh']};
function pick(k){reset();
 if(CHAT.includes(k)){$('p-chat').classList.add('on');SHOW[k].forEach(i=>$(i).hidden=false)}
 else if(k==='nf'){$('p-nf').classList.add('on');$('tbt').textContent='Works';$('r1').classList.remove('on')}
 else if(k==='sk-riwayat'){$('recs').hidden=true;$('recsk').hidden=false;$('p-chat').classList.add('on')}
 else if(k==='sk-chat'){$('p-sk').classList.add('on')}
 else if(k==='spin'){$('p-spin').classList.add('on')}
 else if(k.startsWith('es-')){$('p-es').classList.add('on');$('esw').innerHTML=document.querySelector('#tpl [data-k="'+k+'"]').innerHTML;$('r1').classList.remove('on');const nv=k==='es-rem'?'nvT':'nvK';$(nv).classList.add('on');$('tbt').textContent=k==='es-rem'?'Tasks':'Knowledge'}
 $('chatcol').style.visibility=k==='sk-riwayat'?'hidden':'';
 document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x.dataset.st===k))}
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>pick(b.dataset.st));
pick(location.hash.slice(1)||'w-jawaban');
```
