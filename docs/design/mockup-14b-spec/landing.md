# landing

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Landing Awal (sapaan + composer tengah) (`data-st="awal"`)
- Landing Setelah pesan pertama (`data-st="pesan"`)
- Landing Tanpa kunci (`data-st="tanpa-kunci"`)
- Landing Halaman #/pair kosong (`data-st="pair"`)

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
:root{--fill-primary:var(--text-primary);--on-primary:var(--surface-2);--chat-column-width:768px;--ease-standard:cubic-bezier(.2,0,0,1)}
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
.sb{width:220px;background:var(--surface-1);border-right:0.5px solid var(--border);padding:12px 8px;display:flex;flex-direction:column;gap:2px}
.sb .lg{display:flex;align-items:center;gap:8px;padding:2px 10px 12px;font-weight:600}
.sb .lg b{width:22px;height:22px;border-radius:6px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.sb .it{display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:8px;font-size:13px;color:var(--text-secondary)}
.sb .it.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.sb .it i{font-size:16px}.sb .gp{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.mn{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.tb{height:44px;flex-shrink:0;display:flex;align-items:center;padding:0 16px;border-bottom:0.5px solid var(--border);font-weight:500;font-size:13px;gap:8px}
.stage{position:relative;flex:1;overflow:hidden}
.pg{position:absolute;inset:0;display:none}.pg.on{display:block}
.gr{position:absolute;left:0;right:0;top:170px;text-align:center;font-size:26px;line-height:1.2;font-weight:600;transition:opacity .25s var(--ease-standard)}
.cmp{position:absolute;left:50%;top:0;width:var(--chat-column-width);max-width:calc(100% - 32px);margin-left:calc(var(--chat-column-width) / -2);border:0.5px solid var(--border-strong);border-radius:20px;padding:10px 12px 8px;background:var(--surface-2);transform:translateY(240px);transition:transform .25s var(--ease-standard)}
.cmp.dn{transform:translateY(510px)}
.cmp .ph{color:var(--text-muted);height:30px;padding:0 4px;display:flex;align-items:center}
.cb{display:flex;align-items:center;gap:4px}
.ib{width:30px;height:30px;padding:0;border:none;background:none;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.pill{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:99px;font-size:12px;color:var(--text-secondary)}
.send{width:32px;height:32px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center}
.nokey .send{opacity:.3}.nokey .cmp .ph{color:var(--text-muted)}
.msgs{position:absolute;left:50%;top:24px;width:var(--chat-column-width);margin-left:calc(var(--chat-column-width) / -2);max-width:calc(100% - 32px);display:none;flex-direction:column;gap:16px}
.after .msgs{display:flex}.after .gr{opacity:0}
.ub{align-self:flex-end;background:var(--surface-1);border-radius:18px;padding:8px 14px;max-width:70%;font-size:15px}
.ab{font-family:var(--font-voice);font-size:16px;line-height:1.6}
.status{position:absolute;left:50%;top:236px;width:var(--chat-column-width);margin-left:calc(var(--chat-column-width) / -2);max-width:calc(100% - 32px);display:none;align-items:center;gap:8px;padding:8px 12px;border:0.5px solid var(--border-warning);border-radius:10px;background:var(--bg-warning);color:var(--text-primary);font-size:13px}
.status button{font-size:12px;padding:3px 10px;margin-left:auto;color:var(--text-primary)}.status i{color:var(--text-warning)}
.nokey .status{display:flex}.nokey .gr{top:150px}.nokey .cmp{transform:translateY(300px)}
.pair{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;max-width:420px;margin:0 auto;padding:0 16px}
.pair h3{font-size:17px}.pair p{font-size:14px;color:var(--text-secondary)}.pair b{color:var(--text-primary);font-weight:500}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
@media (prefers-reduced-motion: reduce){.cmp,.gr{transition:none!important}}
```

## HTML

```html
<h2 class="sr-only">Mockup landing Works 14b: sapaan dan composer di tengah, setelah pesan pertama, tanpa kunci, halaman pair kosong.</h2>

<div class="ctl" role="group" aria-label="Keadaan landing"><span class="meta">Landing</span>
<button type="button" data-st="awal">Awal (sapaan + composer tengah)</button><button type="button" data-st="pesan">Setelah pesan pertama</button><button type="button" data-st="tanpa-kunci">Tanpa kunci</button><button type="button" data-st="pair">Halaman #/pair kosong</button>
</div>
<div class="vp" id="vp"><div class="app" id="app">
<nav class="sb" id="sb" aria-label="Sidebar"><div class="lg"><b>W</b>Works</div>
<div class="it on"><i class="ti ti-plus" aria-hidden="true"></i>New chat</div><div class="it"><i class="ti ti-search" aria-hidden="true"></i>Search</div><div class="it"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox</div><div class="it"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div><div class="it"><i class="ti ti-checklist" aria-hidden="true"></i>Tasks</div>
<div class="gp">Recents</div><div class="it">Plan the week</div><div class="it">Summarize the report</div></nav>
<div class="mn"><div class="tb" id="tb"><span id="tbt">New chat</span></div>
<div class="stage" id="stage">
<div class="pg on" id="pgChat"><div class="gr">Hi there! What can I help with?</div>
<div class="status" role="alert"><i class="ti ti-key" aria-hidden="true"></i><span>No API key is set. Add a key to start chatting.</span><button type="button">Open Models &amp; keys</button></div>
<div class="msgs"><div class="ub">Remind me to pay the bill on Friday</div><div class="ab">Done. I set a reminder for Friday at 09:00. Want it to repeat every month?</div></div>
<div class="cmp" id="cmp"><div class="ph" id="ph">Remind me to pay the bill on Friday...</div>
<div class="cb"><button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button><span class="pill"><i class="ti ti-hand-stop" aria-hidden="true"></i>Manual<i class="ti ti-chevron-down" aria-hidden="true"></i></span><span style="margin-left:auto"></span><span class="pill">Gemini 2.5 Pro<i class="ti ti-chevron-down" aria-hidden="true"></i></span><button class="ib" aria-label="Voice"><i class="ti ti-microphone" aria-hidden="true"></i></button><span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div></div>
<div class="pg" id="pgPair"><div class="pair"><i class="ti ti-device-mobile" style="font-size:30px;color:var(--text-muted)" aria-hidden="true"></i><h3>Pair this device</h3><p>Nothing to pair yet. Open <b>Settings › Remote</b> on your computer, then scan the QR code or open the pairing link.</p><button type="button" id="back"><i class="ti ti-arrow-left" aria-hidden="true"></i> Back</button></div></div>
</div></div></div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(700*s)+'px';}
window.addEventListener('resize',fit);fit();
const ST={awal(){},pesan(){$('stage').classList.add('after');$('cmp').classList.add('dn')
;$('ph').textContent='Reply to Works…'},
'tanpa-kunci'(){$('stage').classList.add('nokey');$('ph').textContent='Add a key to start chatting'},
pair(){$('pgChat').classList.remove('on');$('pgPair').classList.add('on');$('tbt').textContent='Pair this device'}};
function reset(){$('stage').classList.remove('after','nokey');$('cmp').classList.remove('dn');$('ph').textContent='Remind me to pay the bill on Friday...';$('sb').style.display='';$('pgChat').classList.add('on');$('pgPair').classList.remove('on');$('tbt').textContent='New chat'}
function pick(k,animate){const was=document.querySelector('.ctl [data-st].on');if(!(animate&&k==='pesan'&&was&&was.dataset.st==='awal'))reset();ST[k]();document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x.dataset.st===k))}
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>pick(b.dataset.st,true));
$('back').onclick=()=>pick('awal');
pick('awal');
```
