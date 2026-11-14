# side-chat-tata-letak

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Keadaan Menu tata letak (terbuka) (`data-st="r-menu"`)
- Keadaan Kanan 380 (bawaan) (`data-st="r"`)
- Keadaan Kanan · Expand 640 (`data-st="r-wide"`)
- Keadaan Kiri (`data-st="l"`)
- Keadaan Atas (`data-st="t"`)
- Keadaan Bawah (`data-st="b"`)
- Keadaan Bawah · menu (`data-st="b-menu"`)
- Keadaan Fill (`data-st="fill"`)
- Keadaan Mengapung (`data-st="flt"`)
- Keadaan Open in window (`data-st="win"`)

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
.sb{width:220px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);padding:12px 8px;display:flex;flex-direction:column;gap:2px}
.sb .lg{display:flex;align-items:center;gap:8px;padding:2px 10px 12px;font-weight:600}
.sb .lg b{width:22px;height:22px;border-radius:6px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;font-size:12px}
.sb .it{display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:8px;font-size:13px;color:var(--text-secondary)}
.sb .it.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.sb .it i{font-size:16px}.sb .gp{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.mn{flex:1;min-width:0;display:flex;flex-direction:column;position:relative}
.tb{height:44px;flex-shrink:0;display:flex;align-items:center;padding:0 8px 0 16px;border-bottom:0.5px solid var(--border);font-weight:500;font-size:13px;gap:8px}
.tb .sp{flex:1}
.stg{position:relative;flex:1;min-height:0;overflow:hidden;display:flex}
.stg.r{flex-direction:row}.stg.l{flex-direction:row-reverse}.stg.t{flex-direction:column-reverse}.stg.b{flex-direction:column}
.cw{flex:1;min-width:0;min-height:0;position:relative;overflow:hidden}
.col{position:absolute;left:50%;top:24px;width:var(--chat-column-width);transform:translateX(-50%);max-width:calc(100% - 32px);display:flex;flex-direction:column;gap:16px}
.ub{align-self:flex-end;background:var(--surface-1);border-radius:18px;padding:8px 14px;max-width:70%;font-size:15px}
.ab{font-family:var(--font-voice);font-size:16px;line-height:1.6}
.dock{position:absolute;left:50%;bottom:0;width:var(--chat-column-width);transform:translateX(-50%);max-width:calc(100% - 32px);padding-bottom:16px}
.cmp{border:0.5px solid var(--border-strong);border-radius:20px;padding:10px 12px 8px;background:var(--surface-2)}
.cmp .ph{color:var(--text-muted);height:30px;padding:0 4px;display:flex;align-items:center;white-space:nowrap;overflow:hidden}
.cb{display:flex;align-items:center;gap:4px}
.ib{width:30px;height:30px;padding:0;border:none;background:none;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary);position:relative;min-height:0;flex-shrink:0}
.ib:hover,.ib.on{background:var(--surface-1);color:var(--text-primary)}.ib i{font-size:16px}
.ib[hidden]{display:none}
.pill{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:99px;font-size:12px;color:var(--text-secondary)}
.send{width:32px;height:32px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;margin-left:auto;flex-shrink:0}
/* panel side chat (gaya v3: tab 30 px, panel --surface-2, hairline) */
.side{flex-shrink:0;background:var(--surface-2);display:flex;flex-direction:column;position:relative;min-width:0;min-height:0}
.r .side{width:380px;border-left:0.5px solid var(--border)}.l .side{width:380px;border-right:0.5px solid var(--border)}
.r.wide .side,.l.wide .side{width:640px}
.t .side{height:320px;border-bottom:0.5px solid var(--border)}.b .side{height:320px;border-top:0.5px solid var(--border)}
.fill .side{position:absolute;inset:0;width:auto;height:auto;border:0;z-index:5}
.flt .side{position:absolute;left:48px;top:64px;width:420px;height:480px;border:0.5px solid var(--border-strong);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.22);z-index:5}
.win .side{display:none}
.rsz{display:none;position:absolute;right:4px;bottom:4px;font-size:13px;color:var(--text-muted)}.flt .rsz{display:block}
.tabs{height:46px;display:flex;align-items:center;gap:4px;padding:0 6px 0 8px;flex-shrink:0}
.flt .tabs{cursor:move}
.tabs .tl{flex:1;min-width:0;display:flex;align-items:center;gap:4px}
.tabs .tr{display:flex;align-items:center;gap:2px;flex-shrink:0;position:relative}
.tab{display:flex;align-items:center;gap:6px;height:30px;padding:0 6px 0 10px;border-radius:8px;font-size:12px;color:var(--text-secondary);flex:0 1 130px;min-width:44px;border:0.5px solid transparent}
.tab>span:first-child{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tab.on{background:var(--surface-1);color:var(--text-primary);border-color:var(--border)}
.tab .x{width:18px;height:18px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;font-size:12px}
.sbody{flex:1;min-height:0;overflow:hidden;padding:6px 16px}
.ctxn{font-size:11px;color:var(--text-muted);display:flex;align-items:center;gap:6px;margin:4px 0 10px}
.sum{background:var(--surface-1);padding:8px 12px;border-radius:14px;max-width:85%;margin:8px 0 8px auto;width:fit-content;font-size:13px}
.sans{font-family:var(--font-voice);font-size:14px;line-height:1.6;margin:6px 0}
.sact{display:flex;gap:2px;margin-left:-8px}
.scmp{margin:8px 12px 12px;border:0.5px solid var(--border-strong);border-radius:14px;padding:8px 10px;display:flex;align-items:center;gap:6px;color:var(--text-muted);font-size:13px;flex-shrink:0}
.scmp .sd{margin-left:auto;width:28px;height:28px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
/* menu tata letak (.menu 250 px) */
.menu{display:none;position:absolute;top:36px;right:0;width:250px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;z-index:20;box-shadow:0 8px 28px rgba(0,0,0,.18)}
.menu.open{display:block}.b .menu{top:auto;bottom:36px}
.mi{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;font-size:13px}
.mi:hover{background:var(--surface-1)}.mi i{font-size:16px;color:var(--text-secondary)}
.mi .ck{margin-left:auto;color:var(--text-primary);visibility:hidden}.mi.on .ck{visibility:visible}
.cap2{font-size:11px;color:var(--text-muted);padding:6px 8px 2px}
.sep{height:0.5px;background:var(--border);margin:4px 2px}
/* jendela OS */
.os{display:none;position:absolute;right:48px;top:72px;width:400px;height:540px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:10px;box-shadow:0 16px 48px rgba(0,0,0,.3);flex-direction:column;overflow:hidden;z-index:8}
.win .os{display:flex}
.os .tt{height:36px;background:var(--surface-1);border-bottom:0.5px solid var(--border);display:flex;align-items:center;gap:8px;padding:0 4px 0 10px;font-size:12px;flex-shrink:0}
.os .tt b{width:16px;height:16px;border-radius:4px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center;font-size:9px}
.os .tt .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.os .tt .ib{width:28px;height:28px}.os .tt .ib i{font-size:14px}
.os .tt .ib.on{color:var(--text-accent);background:var(--bg-accent)}
.os .tb2{height:46px;display:flex;align-items:center;gap:4px;padding:0 8px;flex-shrink:0}
.os .sbody{flex:1}
.cap{font-size:12px;color:var(--text-secondary);margin:0 0 8px}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px;min-height:0}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
.shot .ctl,.shot .cap{display:none}
```

## HTML

```html
<h2 class="sr-only">Mockup tata letak side chat Works 14b: menu tata letak, kanan, kiri, atas, bawah, Fill, mengapung, Expand 640, jendela OS.</h2>

<div class="ctl" role="group" aria-label="Tata letak side chat"><span class="meta">Keadaan</span>
<button type="button" data-st="r-menu">Menu tata letak (terbuka)</button><button type="button" data-st="r">Kanan 380 (bawaan)</button><button type="button" data-st="r-wide">Kanan · Expand 640</button><button type="button" data-st="l">Kiri</button><button type="button" data-st="t">Atas</button><button type="button" data-st="b">Bawah</button><button type="button" data-st="b-menu">Bawah · menu</button><button type="button" data-st="fill">Fill</button><button type="button" data-st="flt">Mengapung</button><button type="button" data-st="win">Open in window</button>
</div>
<p class="cap" id="cap"></p>
<div class="vp" id="vp"><div class="app" id="app">
<nav class="sb" aria-label="Sidebar"><div class="lg"><b>W</b>Works</div>
<div class="it"><i class="ti ti-plus" aria-hidden="true"></i>New chat</div><div class="it"><i class="ti ti-search" aria-hidden="true"></i>Search</div><div class="it"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox</div><div class="it"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div><div class="it"><i class="ti ti-checklist" aria-hidden="true"></i>Tasks</div>
<div class="gp">Recents</div><div class="it on">Plan the week</div><div class="it">Summarize the report</div><div class="it">Trip to Bali</div></nav>
<div class="mn"><div class="tb"><span>Plan the week</span><span class="sp"></span><button class="ib" id="sideTg" aria-label="Side chat"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i></button></div>
<div class="stg r" id="stg">
<div class="cw"><div class="col"><div class="ub">Can you summarize the report and draw a chart?</div>
<div class="ab">Here is the summary. Revenue grew 12% quarter over quarter, driven by the new plan. Costs stayed flat.</div></div>
<div class="dock"><div class="cmp"><div class="ph">Reply to Works…</div><div class="cb"><button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button><span class="pill"><i class="ti ti-hand-stop" aria-hidden="true"></i>Ask</span><span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div></div></div>
<aside class="side" aria-label="Side chat">
<div class="tabs"><div class="tl"><div class="tab on"><span>WAL vs journal mode</span><span class="x"><i class="ti ti-x" aria-hidden="true"></i></span></div><div class="tab"><span>Backup cadence</span><span class="x"><i class="ti ti-x" aria-hidden="true"></i></span></div><button class="ib" aria-label="New side chat"><i class="ti ti-plus" aria-hidden="true"></i></button></div>
<div class="tr"><button class="ib" id="lyBtn" aria-label="Side Chat layout" aria-haspopup="menu"><i class="ti ti-arrows-maximize" id="lyIc" aria-hidden="true"></i></button><button class="ib" id="exBtn" aria-label="Expand"><i class="ti ti-arrow-bar-left" id="exIc" aria-hidden="true"></i></button><button class="ib" aria-label="Close Side Chat panel"><i class="ti ti-x" aria-hidden="true"></i></button>
<div class="menu" id="menu" role="menu">
<div class="cap2">Move</div>
<div class="mi" data-m="l" role="menuitemradio"><i class="ti ti-layout-sidebar" aria-hidden="true"></i>Left<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-m="r" role="menuitemradio"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i>Right<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-m="t" role="menuitemradio"><i class="ti ti-layout-navbar" aria-hidden="true"></i>Top<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-m="b" role="menuitemradio"><i class="ti ti-layout-bottombar" aria-hidden="true"></i>Bottom<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="sep"></div><div class="cap2">Fill and arrange</div>
<div class="mi" data-a="fill" role="menuitemradio"><i class="ti ti-arrows-maximize" aria-hidden="true"></i>Fill<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-a="split" role="menuitemradio"><i class="ti ti-layout-columns" aria-hidden="true"></i>Split<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-a="flt" role="menuitemradio"><i class="ti ti-picture-in-picture" aria-hidden="true"></i>Float<i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="sep"></div>
<div class="mi" role="menuitem"><i class="ti ti-app-window" aria-hidden="true"></i>Open in window</div>
</div></div></div>
<div class="sbody"><div class="ctxn"><i class="ti ti-eye" aria-hidden="true"></i>Reads "Plan the week" · nothing here is added to it</div>
<div class="sum">What is the difference between WAL and journal mode in SQLite?</div>
<div class="sans">WAL writes changes to a separate file and merges them later, so readers are not blocked while a write is in progress. Journal mode copies the old pages first and locks the whole database during writes.</div>
<div class="sact"><button class="ib" aria-label="Copy answer"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Send to main chat"><i class="ti ti-corner-up-left" aria-hidden="true"></i></button></div></div>
<div class="scmp">Reply in side chat…<span class="sd"><i class="ti ti-arrow-up" style="font-size:14px" aria-hidden="true"></i></span></div>
<i class="ti ti-chevron-down-right rsz" aria-hidden="true"></i>
</aside>
<div class="os" role="dialog" aria-label="Side Chat window"><div class="tt"><b>W</b><span class="nm">Side Chat · Plan the week</span><button class="ib on" aria-label="Keep on top" aria-pressed="true"><i class="ti ti-pin" aria-hidden="true"></i></button><button class="ib" aria-label="Minimize"><i class="ti ti-minus" aria-hidden="true"></i></button><button class="ib" aria-label="Close and return to panel"><i class="ti ti-x" aria-hidden="true"></i></button></div>
<div class="tb2"><div class="tab on" style="flex:0 1 200px"><span>WAL vs journal mode</span></div></div>
<div class="sbody"><div class="ctxn"><i class="ti ti-eye" aria-hidden="true"></i>Reads "Plan the week" · nothing here is added to it</div>
<div class="sum">What is the difference between WAL and journal mode in SQLite?</div>
<div class="sans">WAL writes changes to a separate file and merges them later, so readers are not blocked while a write is in progress. Journal mode copies the old pages first and locks the whole database during writes.</div>
<div class="sact"><button class="ib" aria-label="Copy answer"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Send to main chat"><i class="ti ti-corner-up-left" aria-hidden="true"></i></button></div></div>
<div class="scmp">Reply in side chat…<span class="sd"><i class="ti ti-arrow-up" style="font-size:14px" aria-hidden="true"></i></span></div></div>
</div></div></div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(700*s)+'px';}
window.addEventListener('resize',fit);fit();
if(location.search.includes('shot'))document.body.classList.add('shot');
if(location.search.includes('shot'))document.documentElement.setAttribute('data-theme',location.search.includes('dark')?'dark':'light');
/* pos: l/r/t/b · mode: split/fill/flt/win · wide: Expand 640 · menu: terbuka */
const ST={
 'r-menu':{pos:'r',mode:'split',menu:1,cap:'Menu tata letak (.menu 250 px) dari tombol di baris tab. Move: Left/Right/Top/Bottom; Fill and arrange: Fill/Split/Float; di bawahnya "Open in window". Centang = pilihan sekarang (Right + Split).'},
 'r':{pos:'r',mode:'split',cap:'Bawaan: panel kanan 380 px, tab 30 px, panel --surface-2, hairline di sisi dalam. Tombol Expand hanya di posisi kiri/kanan.'},
 'r-wide':{pos:'r',mode:'split',wide:1,cap:'Expand: panel 640 px; kolom chat menyempit ke sisa lebar. Ikon berganti ke Collapse.'},
 'l':{pos:'l',mode:'split',cap:'Panel kiri 380 px; hairline di sisi kanan panel. Expand/Collapse tetap ada.'},
 't':{pos:'t',mode:'split',cap:'Panel atas, tinggi 320 px; tanpa tombol Expand. Hairline di bawah panel.'},
 'b':{pos:'b',mode:'split',cap:'Panel bawah, tinggi 320 px; tanpa tombol Expand. Hairline di atas panel.'},
 'b-menu':{pos:'b',mode:'split',menu:1,cap:'Panel bawah: menu membuka ke atas supaya tidak terpotong di tepi bawah jendela.'},
 'fill':{pos:'r',mode:'fill',cap:'Fill: panel menutupi seluruh area chat (chat utama tetap terpasang, tidak aktif). Ikon tombol tata letak berganti ke Minimize.'},
 'flt':{pos:'r',mode:'flt',cap:'Mengapung: jendela 420×480 di dalam aplikasi, radius 14, bayangan; baris tab jadi pegangan geser; sudut kanan bawah untuk ubah ukuran.'},
 'win':{pos:'r',mode:'win',cap:'Open in window: tab pindah ke jendela OS sendiri (Keep on top). Menutup jendela mengembalikan tab ke panel. Composer varian side + Send to main chat.'}
};
function pick(k){const s=ST[k]||ST.r;
 $('stg').className='stg '+s.pos+(s.mode==='fill'?' fill':'')+(s.mode==='flt'?' flt':'')+(s.mode==='win'?' win':'')+(s.wide?' wide':'');
 $('menu').classList.toggle('open',!!s.menu);
 $('exBtn').hidden=!(s.mode==='split'&&(s.pos==='l'||s.pos==='r'));
 $('exBtn').setAttribute('aria-label',s.wide?'Collapse':'Expand');
 $('exIc').className='ti '+(s.wide?'ti-arrow-bar-right':'ti-arrow-bar-left');
 $('lyIc').className='ti '+(s.mode==='fill'?'ti-arrows-minimize':'ti-arrows-maximize');
 document.querySelectorAll('#menu [data-m]').forEach(x=>x.classList.toggle('on',s.mode!=='flt'&&x.dataset.m===s.pos));
 document.querySelectorAll('#menu [data-a]').forEach(x=>x.classList.toggle('on',x.dataset.a===(s.mode==='fill'?'fill':s.mode==='flt'?'flt':'split')));
 $('sideTg').classList.toggle('on',s.mode!=='win');
 $('cap').textContent=s.cap;
 document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x.dataset.st===k))}
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>pick(b.dataset.st));
pick(location.hash.slice(1)||'r-menu');
```
