# sidebar-kanal

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Banyak kanal (`id="one-0" data-one="0"`)
- Satu kanal · A (rata 10px) (`id="one-a" data-one="a"`)
- Satu kanal · B (menjorok 28px) (`id="one-b" data-one="b"`)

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
.sb{width:280px;background:var(--surface-1);border-radius:12px;padding:12px 8px;display:flex;flex-direction:column;gap:2px;font-size:14px}
.row{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:8px;color:var(--text-primary);cursor:pointer;min-height:32px}
.row:hover{background:var(--surface-0)}
.row i{font-size:16px;color:var(--text-secondary)}
.row .sp{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bd{font-size:11px;min-width:18px;text-align:center;padding:1px 6px;border-radius:999px;background:var(--bg-accent);color:var(--text-accent)}
.sec{font-size:12px;color:var(--text-secondary);padding:10px 10px 4px;display:flex;align-items:center;gap:6px}
.seg{display:flex;gap:2px;padding:2px;margin:2px 6px 6px;background:var(--surface-0);border-radius:8px}
.seg button{flex:1;border:0;font-size:11px;padding:4px 2px;border-radius:6px;min-height:0;background:transparent;color:var(--text-secondary)}
.seg button.on{background:var(--surface-2);color:var(--text-primary)}
.grp{display:flex;align-items:center;gap:8px;padding:6px 10px;font-size:12px;color:var(--text-secondary);cursor:pointer;border-radius:8px}
.grp:hover{background:var(--surface-0)}
.grp .ct{margin-left:auto}
.day{font-size:11px;color:var(--text-muted);padding:4px 10px 2px 28px}
.chat{padding-left:28px}
.dot{width:8px;height:8px;border-radius:50%;flex:none}
.dot.gen{background:var(--text-accent)}
.dot.wait{background:var(--text-warning)}
.dot.unread{background:var(--text-secondary)}
.rail{width:52px;background:var(--surface-1);border-radius:12px;padding:12px 6px;display:flex;flex-direction:column;align-items:center;gap:6px}
.rail .row{padding:0;width:36px;height:36px;justify-content:center;position:relative}
.rail .bd{position:absolute;top:2px;right:0}
.logo{width:24px;height:24px;border-radius:6px;background:var(--text-accent);color:var(--surface-2);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px}
.hide{display:none}
.ctl{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 12px;font-size:12px;color:var(--text-secondary)}
.ctl button{font-size:12px;min-height:28px;padding:3px 10px}.ctl button.on{background:var(--surface-2);border-color:var(--border-accent);color:var(--text-primary)}
.one .day{padding-left:10px}.one .chat{padding-left:10px}.one.v-b .day{padding-left:28px}.one.v-b .chat{padding-left:28px}
.cap{font-size:12px;line-height:1.5;color:var(--text-secondary);max-width:280px;margin:0 0 10px}
```

## HTML

```html
<h2 class="sr-only">Mockup sidebar gabungan Works dengan bagian Starred, filter kanal, dan grup per kanal, dalam keadaan lebar dan rail.</h2>

<div class="ctl"><span>Keadaan 5.3a:</span><button id="one-0" data-one="0" class="on">Banyak kanal</button><button id="one-a" data-one="a">Satu kanal · A (rata 10px)</button><button id="one-b" data-one="b">Satu kanal · B (menjorok 28px)</button></div>
<div class="cap hide" id="oneCap"></div>
<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
 <nav class="sb" id="sbMulti" aria-label="Sidebar, expanded">
  <div style="display:flex;align-items:center;gap:8px;padding:2px 6px 8px"><span class="logo">W</span><span style="font-weight:600">Works</span></div>
  <div class="row"><i class="ti ti-plus" aria-hidden="true"></i><span class="sp">New chat</span></div>
  <div class="row"><i class="ti ti-search" aria-hidden="true"></i><span class="sp">Search</span></div>
  <div class="row"><i class="ti ti-inbox" aria-hidden="true"></i><span class="sp">Inbox</span><span class="bd">3</span></div>
  <div class="row"><i class="ti ti-books" aria-hidden="true"></i><span class="sp">Knowledge</span></div>
  <div class="row"><i class="ti ti-checklist" aria-hidden="true"></i><span class="sp">Tasks</span></div>
  <div class="sec"><i class="ti ti-star" aria-hidden="true" style="font-size:14px"></i>Starred</div>
  <div class="row"><span class="sp">Quarterly report outline</span></div>
  <div class="sec">Recents</div>
  <div class="seg" role="group" aria-label="Filter by channel" id="seg">
   <button class="on" data-f="all">All</button><button data-f="desktop">Desktop</button><button data-f="whatsapp">WhatsApp</button><button data-f="telegram">Telegram</button><button data-f="email">Email</button>
  </div>
  <div data-g="desktop">
   <div class="grp" onclick="tg(this)" aria-expanded="true"><i class="ti ti-chevron-down" aria-hidden="true"></i><i class="ti ti-device-desktop" aria-hidden="true"></i>Desktop<span class="ct">14</span></div>
   <div class="body">
    <div class="day">Today</div>
    <div class="row chat"><span class="sp">Refactor the reports module</span><span class="dot gen" title="Generating"></span></div>
    <div class="row chat"><span class="sp">Migration plan for invoices</span><span class="dot wait" title="Waiting for you"></span></div>
    <div class="day">Yesterday</div>
    <div class="row chat"><span class="sp">Summarize the CI failures</span><span class="dot unread" title="Unread"></span></div>
   </div>
  </div>
  <div data-g="whatsapp">
   <div class="grp" onclick="tg(this)" aria-expanded="false"><i class="ti ti-chevron-right" aria-hidden="true"></i><i class="ti ti-brand-whatsapp" aria-hidden="true"></i>WhatsApp<span class="ct">6</span></div>
   <div class="body hide"><div class="day">Today</div><div class="row chat"><span class="sp">WhatsApp · Rina · 2 Nov</span></div></div>
  </div>
  <div data-g="telegram">
   <div class="grp" onclick="tg(this)" aria-expanded="true"><i class="ti ti-chevron-down" aria-hidden="true"></i><i class="ti ti-brand-telegram" aria-hidden="true"></i>Telegram<span class="ct">2</span></div>
   <div class="body"><div class="day">Yesterday</div><div class="row chat"><span class="sp">Telegram · Dina · 1 Nov</span></div><div class="row chat"><span class="sp">Remind me about the invoice</span></div></div>
  </div>
  <div data-g="email">
   <div class="grp" onclick="tg(this)" aria-expanded="false"><i class="ti ti-chevron-right" aria-hidden="true"></i><i class="ti ti-mail" aria-hidden="true"></i>Email<span class="ct">3</span></div>
   <div class="body hide"><div class="day">Today</div><div class="row chat"><span class="sp">Email · billing@acme.com · 2 Nov</span></div></div>
  </div>
  <div style="flex:1;min-height:12px"></div>
  <div class="row"><i class="ti ti-settings" aria-hidden="true"></i><span class="sp">Settings</span></div>
 </nav>
 <nav class="sb one hide" id="sbOne" aria-label="Sidebar, expanded, satu kanal">
  <div style="display:flex;align-items:center;gap:8px;padding:2px 6px 8px"><span class="logo">W</span><span style="font-weight:600">Works</span></div>
  <div class="row"><i class="ti ti-plus" aria-hidden="true"></i><span class="sp">New chat</span></div>
  <div class="row"><i class="ti ti-search" aria-hidden="true"></i><span class="sp">Search</span></div>
  <div class="row"><i class="ti ti-inbox" aria-hidden="true"></i><span class="sp">Inbox</span><span class="bd">3</span></div>
  <div class="row"><i class="ti ti-books" aria-hidden="true"></i><span class="sp">Knowledge</span></div>
  <div class="row"><i class="ti ti-checklist" aria-hidden="true"></i><span class="sp">Tasks</span></div>
  <div class="sec"><i class="ti ti-star" aria-hidden="true" style="font-size:14px"></i>Starred</div>
  <div class="row"><span class="sp">Quarterly report outline</span></div>
  <div class="sec">Recents</div>
  <div class="day">Today</div>
  <div class="row chat"><span class="sp">Refactor the reports module</span><span class="dot gen" title="Generating"></span></div>
  <div class="row chat"><span class="sp">Migration plan for invoices</span><span class="dot wait" title="Waiting for you"></span></div>
  <div class="day">Yesterday</div>
  <div class="row chat"><span class="sp">Summarize the CI failures</span><span class="dot unread" title="Unread"></span></div>
  <div class="row chat"><span class="sp">Draft the release notes</span></div>
  <div style="flex:1;min-height:12px"></div>
  <div class="row"><i class="ti ti-settings" aria-hidden="true"></i><span class="sp">Settings</span></div>
 </nav>
 <nav class="rail" aria-label="Sidebar, rail">
  <span class="logo" style="margin-bottom:4px">W</span>
  <div class="row" title="New chat"><i class="ti ti-plus" aria-hidden="true"></i></div>
  <div class="row" title="Search"><i class="ti ti-search" aria-hidden="true"></i></div>
  <div class="row" title="Inbox"><i class="ti ti-inbox" aria-hidden="true"></i><span class="bd">3</span></div>
  <div class="row" title="Knowledge"><i class="ti ti-books" aria-hidden="true"></i></div>
  <div class="row" title="Tasks"><i class="ti ti-checklist" aria-hidden="true"></i></div>
  <div style="flex:1;min-height:200px"></div>
  <div class="row" title="Settings"><i class="ti ti-settings" aria-hidden="true"></i></div>
 </nav>
 <div style="flex:1;min-width:200px;font-size:13px;color:var(--text-secondary);line-height:1.6">
  Tiga keadaan: expanded, rail, hidden (Ctrl+\ bersiklus). Judul grup kanal memakai ikon, hitungan, dan lipatan yang diingat. Percakapan remote berjudul "{Channel} · {pengirim} · {tanggal}" bila model judul gagal. Titik status hanya untuk generating, waiting for you, dan unread.
 </div>
</div>
```

## JS

```js
var ONECAP={a:'<b>Varian A · rata 10px</b><br>Hanya satu kanal aktif, jadi judul kanal tidak tampil. Label hari dan baris chat rata 10px, sejajar dengan Starred dan label Recents.',b:'<b>Varian B · menjorok 28px</b><br>Tanpa judul kanal, tetapi label hari dan baris chat tetap menjorok 28px seperti mode banyak kanal. Pola tetap sama, namun ada ruang kosong di kiri.'};
document.querySelector('.ctl').addEventListener('click',function(e){var b=e.target.closest('button[data-one]');if(!b)return;var v=b.dataset.one;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});document.getElementById('sbMulti').classList.toggle('hide',v!=='0');var o=document.getElementById('sbOne');o.classList.toggle('hide',v==='0');o.classList.toggle('v-b',v==='b');var c=document.getElementById('oneCap');c.classList.toggle('hide',v==='0');if(v!=='0')c.innerHTML=ONECAP[v]});
function tg(el){var open=el.getAttribute('aria-expanded')==='true';el.setAttribute('aria-expanded',String(!open));el.nextElementSibling.classList.toggle('hide',open);var c=el.querySelector('i.ti');c.className='ti '+(open?'ti-chevron-right':'ti-chevron-down')}
document.getElementById('seg').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;this.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b)});var f=b.dataset.f;document.querySelectorAll('[data-g]').forEach(function(g){g.classList.toggle('hide',f!=='all'&&g.dataset.g!==f)})});
```
