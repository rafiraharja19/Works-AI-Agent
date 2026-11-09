# sources

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Terbaru terpilih (`id="stLatest" data-st="latest"`)
- Lama terpilih (`id="stOld" data-st="old"`)
- Tanpa sumber (`id="stNone" data-st="none"`)
- Hover tidak terpilih (`id="stHover" data-st="hover"`)
- Fokus keyboard (`id="stFocus" data-st="focus"`)
- Sorotan sitasi (`id="stHl" data-st="hl"`)

## CSS

```css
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
.app{display:grid;grid-template-columns:minmax(0,1fr) 236px;height:600px;border:0.5px solid var(--border);border-radius:12px;overflow:hidden;background:var(--surface-2);font-size:13px}
.ib{width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--text-secondary);border-radius:var(--radius)}
.ib:hover{background:var(--surface-1);color:var(--text-primary)}.ib .ti{font-size:16px}.ib.on{background:var(--surface-1);color:var(--text-primary)}
.ans{font-size:14px;line-height:1.7;color:var(--text-primary);padding:2px 0}
.row{display:flex;align-items:center;gap:6px;height:22px;padding:0 6px;margin-left:-6px;border-radius:6px;cursor:pointer;color:var(--text-muted);font-size:12px;width:fit-content}
.row:hover{background:var(--surface-1);color:var(--text-secondary)}.row .ti{font-size:13px}
.cite{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;margin:0 1px;border-radius:4px;background:var(--surface-1);color:var(--text-secondary);font-size:10.5px;cursor:pointer;vertical-align:2px;border:0.5px solid var(--border)}
.cite:hover,.cite.hl{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.card{border:0.5px solid var(--border);border-radius:12px;margin-bottom:8px;font-size:12px;overflow:hidden}
.ch{display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;cursor:pointer;user-select:none}
.ch:hover{background:var(--surface-1)}.ch b{font-weight:500;color:var(--text-primary)}.ch .ti{font-size:14px;color:var(--text-secondary)}
.sum{margin-left:auto;color:var(--text-secondary);font-variant-numeric:tabular-nums}
.cv{font-size:12px!important;transition:transform 150ms ease-out}.card.open .cv{transform:rotate(90deg)}
.cb{max-height:0;overflow:hidden;transition:max-height 250ms ease-out}.card.open .cb{max-height:420px}
.src{display:flex;gap:8px;padding:6px 10px;border-top:0.5px solid var(--border);text-decoration:none;color:inherit;transition:background 150ms}
.src:hover{background:var(--surface-1)}.src.hl{background:var(--bg-accent)}
.fav{width:16px;height:16px;border-radius:4px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:500;margin-top:1px}
.t1{color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.t2{color:var(--text-secondary);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.pill{font-size:10px;padding:0 5px;border-radius:999px;background:var(--bg-success);color:var(--text-success);align-self:center}
.msel{cursor:pointer;border-radius:8px;padding:2px 6px;margin:0 -6px;transition:background 150ms}.msel.cur{background:var(--surface-1)}
.msel.cur{box-shadow:inset 0 0 0 0.5px var(--border-strong)}
.msel:hover:not(.cur),.msel.hv:not(.cur){background:color-mix(in srgb,var(--surface-1) 55%,transparent)}
.msel:focus-visible,.msel.kf{outline:2px solid var(--border-accent);outline-offset:2px}
.empty{padding:8px 10px;border-top:0.5px solid var(--border);color:var(--text-muted)}
[hidden]{display:none!important}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}.ctl>span{font-size:12px;color:var(--text-secondary)}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.fcap{font-size:12px;color:var(--text-secondary);margin:-4px 0 10px;max-width:760px}
.task{display:flex;align-items:center;gap:6px;padding:5px 10px;border-top:0.5px solid var(--border);color:var(--text-secondary)}
```

## HTML

```html
<h2 class="sr-only">Mockup v2: the Sources card sits as the last card in the inspector stack, directly below Background tasks, linked to inline citations.</h2>

<div class="ctl" role="group" aria-label="Keadaan 6.5a pemilihan jawaban"><span>Keadaan 6.5a:</span><button id="stLatest" data-st="latest" class="on">Terbaru terpilih</button><button id="stOld" data-st="old">Lama terpilih</button><button id="stNone" data-st="none">Tanpa sumber</button><button id="stHover" data-st="hover">Hover tidak terpilih</button><button id="stFocus" data-st="focus">Fokus keyboard</button><button id="stHl" data-st="hl">Sorotan sitasi</button></div>
<div class="fcap" id="fcap" aria-live="polite"></div>
<div class="app">
<main style="display:flex;flex-direction:column;min-width:0">
<div style="display:flex;align-items:center;gap:2px;height:44px;padding:0 10px;border-bottom:0.5px solid var(--border)">
<span style="font-weight:500;color:var(--text-primary)">Tren ritel Q3</span><span style="margin-left:auto"></span>
<button class="ib" id="globe" aria-label="Sources"><i class="ti ti-world" aria-hidden="true"></i></button>
<button class="ib" aria-label="Files"><i class="ti ti-folder" aria-hidden="true"></i></button>
<button class="ib" aria-label="Export"><i class="ti ti-share-2" aria-hidden="true"></i></button>
<button class="ib" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button>
<button class="ib on" aria-label="Toggle inspector" aria-pressed="true"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i></button>
</div>
<div style="flex:1;overflow-y:auto;padding:16px 18px">
<div style="max-width:420px;margin:0 auto">
<div style="display:flex;justify-content:flex-end;margin-bottom:10px"><div style="background:var(--surface-1);border-radius:12px;padding:7px 12px;color:var(--text-primary);font-size:14px">Bagaimana pertumbuhan ritel Indonesia Q3 2026?</div></div>
<div class="msel" data-m="a" role="button" tabindex="0" aria-pressed="false">
<div class="row"><i class="ti ti-circle-check" aria-hidden="true"></i>Worked for 9s · 2 steps</div>
<div class="row"><i class="ti ti-world-search" aria-hidden="true"></i>Searched the web · 3 sources<i class="ti ti-arrow-up-right" style="font-size:11px" aria-hidden="true"></i></div>
<div class="ans">Penjualan ritel tumbuh 4,8% YoY <span class="cite" data-m="a" data-n="1">1</span>, ditopang belanja rumah tangga menjelang akhir tahun <span class="cite" data-m="a" data-n="2">2</span>.</div>
</div>
<div style="display:flex;justify-content:flex-end;margin:12px 0 10px"><div style="background:var(--surface-1);border-radius:12px;padding:7px 12px;color:var(--text-primary);font-size:14px">Bandingkan dengan Vietnam dan Thailand.</div></div>
<div class="msel cur" data-m="b" role="button" tabindex="0" aria-pressed="true">
<div class="row"><i class="ti ti-circle-check" aria-hidden="true"></i>Worked for 14s · 3 steps</div>
<div class="row"><i class="ti ti-world-search" aria-hidden="true"></i>Searched the web · 5 sources<i class="ti ti-arrow-up-right" style="font-size:11px" aria-hidden="true"></i></div>
<div class="ans">Vietnam tumbuh lebih cepat, sekitar 8,1% <span class="cite" data-m="b" data-n="1">1</span>, sementara Thailand melambat ke 2,3% <span class="cite" data-m="b" data-n="2">2</span>. Indonesia berada di tengah <span class="cite" data-m="b" data-n="3">3</span>, dengan risiko dari harga pangan <span class="cite" data-m="b" data-n="4">4</span><span class="cite" data-m="b" data-n="5">5</span>.</div>
<div style="display:flex;gap:2px;margin-left:-8px"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button></div>
</div>
<div id="cw" hidden>
<div style="display:flex;justify-content:flex-end;margin:12px 0 10px"><div style="background:var(--surface-1);border-radius:12px;padding:7px 12px;color:var(--text-primary);font-size:14px">Ringkas dalam satu kalimat.</div></div>
<div class="msel" data-m="c" role="button" tabindex="0" aria-pressed="false">
<div class="ans">Indonesia tumbuh stabil di kisaran 4–5%, di antara Vietnam dan Thailand.</div>
</div>
</div>
</div></div>
<div style="padding:8px 18px 14px"><div style="max-width:420px;margin:0 auto;border:0.5px solid var(--border-strong);border-radius:16px;padding:10px 12px;color:var(--text-muted);display:flex;align-items:center">Reply to Works…<span style="margin-left:auto;width:28px;height:28px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center"><i class="ti ti-arrow-up" style="font-size:14px" aria-hidden="true"></i></span></div></div>
</main>
<aside style="padding:12px 10px;overflow-y:auto;min-height:0">
<div class="card"><div class="ch"><i class="ti ti-cpu" aria-hidden="true"></i><b>Environment</b><span class="sum">Gemini 2.5 Pro</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div><div class="cb"><div class="task">D:\Docs +2 folders</div></div></div>
<div class="card"><div class="ch"><i class="ti ti-gauge" aria-hidden="true"></i><b>Context</b><span class="sum">24%</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div><div style="height:3px;margin:0 10px 8px;background:var(--surface-1);border-radius:999px"><div style="width:24%;height:3px;background:var(--fill-success);border-radius:999px"></div></div></div>
<div class="card"><div class="ch"><i class="ti ti-file-diff" aria-hidden="true"></i><b>Changes</b><span class="sum">1 file</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div><div class="cb"><div class="task">README.md <span style="color:var(--text-success)">+2</span> <span style="color:var(--text-danger)">−2</span></div></div></div>
<div class="card"><div class="ch"><i class="ti ti-clock-play" aria-hidden="true"></i><b>Background tasks</b><span class="sum">1 running</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div><div class="cb"><div class="task"><i class="ti ti-loader-2" aria-hidden="true"></i><span style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Index Knowledge vault</span>9m</div></div></div>
<div class="card open" id="srcCard">
<div class="ch" id="srcHead" role="button" tabindex="0" aria-expanded="true"><i class="ti ti-world" aria-hidden="true"></i><b>Sources</b><span class="sum" id="srcSum">5</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
<div class="cb"><div id="srcFor" style="padding:0 10px 6px;color:var(--text-muted);font-size:11px">For latest answer</div><div id="srcList"></div></div>
</div>
</aside>
</div>
<div style="margin-top:10px;font-size:13px;color:var(--text-secondary)">Hover or click a citation number. Click an answer to switch the card. Open other cards to see Sources move down with the stack.</div>
```

## JS

```js
const data={a:[["bps.go.id","Penjualan eceran September 2026","Official","2 days ago",0],["kontan.co.id","Konsumsi rumah tangga jelang akhir tahun","News","1 week ago",1],["katadata.co.id","Indeks keyakinan konsumen Q3","News","5 days ago",2]],
c:[],
b:[["gso.gov.vn","Vietnam retail sales Q3 2026","Official","4 days ago",3],["bot.or.th","Thailand private consumption index","Official","1 week ago",4],["bps.go.id","Penjualan eceran September 2026","Official","2 days ago",0],["reuters.com","Food prices pressure ASEAN shoppers","News","3 days ago",1],["worldbank.org","East Asia Pacific economic update","Research","2 weeks ago",2]]};
const col=[["var(--bg-accent)","var(--text-accent)"],["var(--bg-warning)","var(--text-warning)"],["var(--bg-success)","var(--text-success)"],["var(--bg-danger)","var(--text-danger)"],["var(--bg-pro)","var(--text-pro)"]];
let cur='b';const list=document.getElementById('srcList'),card=document.getElementById('srcCard');
function render(m){cur=m;const s=data[m];document.getElementById('srcSum').textContent=s.length;const ids=[...document.querySelectorAll('.msel')].filter(e=>!e.closest('[hidden]')).map(e=>e.dataset.m);const k=ids.indexOf(m);
document.getElementById('srcFor').textContent=k===ids.length-1?'For latest answer':'Answer '+(k+1)+' of '+ids.length;
list.innerHTML=!s.length?'<div class="empty">No sources for this answer</div>':s.map((x,i)=>`<a class="src" href="#" data-n="${i+1}" onclick="return false"><span class="fav" style="background:${col[x[4]][0]};color:${col[x[4]][1]}">${x[0][0].toUpperCase()}</span><span style="min-width:0;flex:1"><span class="t1">${x[1]}</span><span class="t2">[${i+1}] ${x[0]} · ${x[3]}</span></span>${x[2]==='Official'?'<span class="pill">Official</span>':''}<i class="ti ti-external-link" style="font-size:12px;color:var(--text-muted);align-self:center" aria-hidden="true"></i></a>`).join('');
document.querySelectorAll('.msel').forEach(e=>{e.classList.toggle('cur',e.dataset.m===m);e.setAttribute('aria-pressed',String(e.dataset.m===m))});
list.querySelectorAll('.src').forEach(r=>{r.onmouseenter=()=>hl(r.dataset.n,true);r.onmouseleave=()=>hl(r.dataset.n,false)})}
function hl(n,on){list.querySelectorAll('.src').forEach(r=>r.classList.toggle('hl',on&&r.dataset.n===n));document.querySelectorAll(`.cite[data-m="${cur}"]`).forEach(c=>c.classList.toggle('hl',on&&c.dataset.n===n))}
function openCard(){card.classList.add('open');document.getElementById('srcHead').setAttribute('aria-expanded','true');card.scrollIntoView({block:'nearest',behavior:'smooth'})}
document.querySelectorAll('.cite').forEach(c=>{c.onmouseenter=()=>{if(c.dataset.m!==cur)render(c.dataset.m);hl(c.dataset.n,true)};c.onmouseleave=()=>hl(c.dataset.n,false);c.onclick=e=>{e.stopPropagation();render(c.dataset.m);openCard();hl(c.dataset.n,true)}});
document.querySelectorAll('.msel').forEach(m=>{m.onclick=()=>{render(m.dataset.m);openCard()};m.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target===m){e.preventDefault();render(m.dataset.m);openCard()}}});
const caps={latest:'Bawaan: jawaban terbaru terpilih (latar surface-1). Subjudul "For latest answer"; kartu memuat sumber jawaban itu.',
old:'Jawaban lama terpilih lewat klik atau Enter/Space: subjudul "Answer N of M", kartu memuat sumber jawaban itu.',
none:'Jawaban tanpa sumber terpilih: kartu kosong, hitungan 0, teks keadaan kosong "No sources for this answer" (usulan teks; mockup lama diam).',
hover:'Hover pada jawaban yang tidak terpilih: latar surface-1 setengah tebal tanpa garis tepi; jawaban terpilih tetap latar penuh + garis tepi 0.5px (usulan, agar beda dari hover tanpa mengandalkan warna), kursor pointer.',
focus:'Fokus keyboard: cincin 2px --border-accent offset 2px; Tab menuju jawaban, Enter atau Space memilihnya (role=button, aria-pressed).',
hl:'Sorotan sitasi dua arah tetap: mengarah ke sitasi 3 menyorot baris sumber 3 (bg-accent) dan sebaliknya.'};
function st(k){document.getElementById('cw').hidden=k!=='none';
document.querySelectorAll('.msel').forEach(e=>e.classList.remove('hv','kf'));hl('0',false);
render(k==='old'?'a':k==='none'?'c':'b');
if(k==='hover')document.querySelector('.msel[data-m="a"]').classList.add('hv');
if(k==='focus')document.querySelector('.msel[data-m="a"]').classList.add('kf');
if(k==='hl')hl('3',true);
document.querySelectorAll('.ctl button').forEach(b=>b.classList.toggle('on',b.dataset.st===k));
document.getElementById('fcap').textContent=caps[k]}
document.querySelectorAll('.ctl button').forEach(b=>b.onclick=()=>st(b.dataset.st));
document.getElementById('srcHead').onclick=()=>{card.classList.toggle('open');document.getElementById('srcHead').setAttribute('aria-expanded',card.classList.contains('open'))};
document.querySelectorAll('.card:not(#srcCard) .ch').forEach(h=>h.onclick=()=>h.parentElement.classList.toggle('open'));
document.getElementById('globe').onclick=openCard;
st('latest');
```
