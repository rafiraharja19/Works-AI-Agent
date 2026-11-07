# chat-stream

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- (tidak ada kontrol .ctl)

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
.app{display:grid;grid-template-columns:168px minmax(0,1fr);height:620px;border:0.5px solid var(--border);border-radius:12px;overflow:hidden;background:var(--surface-2);font-size:13px}
.sb{background:var(--surface-1);display:flex;flex-direction:column;padding:10px 8px;gap:2px;border-right:0.5px solid var(--border)}
.nv{display:flex;align-items:center;gap:8px;height:30px;padding:0 8px;border-radius:var(--radius);color:var(--text-secondary);cursor:pointer}
.nv:hover{background:var(--surface-2);color:var(--text-primary)}.nv.on{background:var(--surface-2);color:var(--text-primary)}
.nv .ti{font-size:16px}.cap{font-size:11px;color:var(--text-muted);padding:10px 8px 4px}
.ib{width:30px;height:30px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--text-secondary);border-radius:var(--radius);position:relative}
.ib:hover{background:var(--surface-1);color:var(--text-primary)}.ib .ti{font-size:16px}
.ans{font-size:14px;line-height:1.7;color:var(--text-primary);padding:4px 0}
.row{display:flex;align-items:center;gap:6px;height:22px;padding:0 6px;margin-left:-6px;border-radius:6px;cursor:pointer;color:var(--text-muted);font-size:12px;user-select:none;width:fit-content;max-width:100%}
.row:hover{background:var(--surface-1);color:var(--text-secondary)}.row .ti{font-size:13px}.row code{font-size:11px}
.chev{transition:transform 150ms ease-out;font-size:11px!important;opacity:.7}.act.open>.row .chev{transform:rotate(90deg)}
.body{overflow:hidden;max-height:0;transition:max-height 250ms ease-out}.act.open>.body{max-height:300px}
.box{margin:2px 0 4px 19px;border-left:1.5px solid var(--border);font-family:var(--font-mono);font-size:11px;padding:2px 0 2px 10px;white-space:pre-wrap;line-height:1.5;color:var(--text-secondary)}
.spin{animation:sp 1s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
.pending{display:none}.shown{animation:in 250ms ease-out}@keyframes in{from{opacity:0;transform:translateY(3px)}}
.rm .shown{animation:none}.rm .chev,.rm .body,.rm .insp{transition:none}
.add{color:var(--text-success)}.del{color:var(--text-danger)}
.insp{width:0;overflow:hidden;transition:width 250ms ease-out}.insp.open{width:212px}
.card{border:0.5px solid var(--border);border-radius:12px;padding:8px 10px;margin-bottom:8px;width:192px;font-size:12px}
.card b{font-weight:500;color:var(--text-primary)}
.sm{height:22px;font-size:11px;padding:0 8px}
```

## HTML

```html
<h2 class="sr-only">Mockup v2 of the Works chat page with smaller, quieter tool activity rows that sit below the size of the answer text.</h2>

<div class="app" id="app">
<aside class="sb">
<div style="display:flex;align-items:center;gap:8px;padding:2px 6px 8px"><div style="width:22px;height:22px;border-radius:6px;background:var(--fill-accent);color:var(--on-accent);display:flex;align-items:center;justify-content:center;font-weight:500;font-size:12px">W</div><span style="font-weight:500;color:var(--text-primary)">Works</span><i class="ti ti-layout-sidebar-left-collapse" style="margin-left:auto;font-size:16px;color:var(--text-secondary)" aria-hidden="true"></i></div>
<div class="nv" style="color:var(--text-primary)"><i class="ti ti-edit" aria-hidden="true"></i>New chat</div>
<div class="nv"><i class="ti ti-search" aria-hidden="true"></i>Search<span style="margin-left:auto;font-size:11px;color:var(--text-muted)">Ctrl K</span></div>
<div class="nv"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox<span style="margin-left:auto;font-size:11px;background:var(--bg-accent);color:var(--text-accent);padding:0 6px;border-radius:999px">3</span></div>
<div class="nv"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div>
<div class="nv"><i class="ti ti-checklist" aria-hidden="true"></i>Tasks</div>
<div class="cap">Today</div>
<div class="nv on"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Ringkasan Q3 + README</span><i class="ti ti-loader-2 spin" id="recspin" style="margin-left:auto;font-size:13px" aria-hidden="true"></i></div>
<div class="nv"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Rencana rilis 1.4.1</span></div>
<div class="cap">Previous 7 days</div>
<div class="nv"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Audit kontras dark mode</span></div>
<div class="nv"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Skrip backup harian</span></div>
<div class="nv" style="margin-top:auto"><i class="ti ti-settings" aria-hidden="true"></i>Settings</div>
</aside>
<main style="display:flex;flex-direction:column;min-width:0">
<div style="display:flex;align-items:center;gap:2px;height:44px;padding:0 10px;border-bottom:0.5px solid var(--border)">
<span style="font-weight:500;color:var(--text-primary);overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Ringkasan Q3 + README</span>
<span style="margin-left:auto"></span>
<button class="ib" aria-label="Web sources"><i class="ti ti-world" aria-hidden="true"></i></button>
<button class="ib" aria-label="Files"><i class="ti ti-folder" aria-hidden="true"></i></button>
<button class="ib" aria-label="Export"><i class="ti ti-share-2" aria-hidden="true"></i></button>
<button class="ib" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button>
<button class="ib" id="itog" aria-label="Toggle inspector" aria-pressed="false"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i><span style="position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--fill-accent)"></span></button>
</div>
<div style="display:flex;flex:1;min-height:0">
<div id="scroll" style="flex:1;overflow-y:auto;padding:16px 18px 8px;min-width:0">
<div style="max-width:440px;margin:0 auto">
<div style="display:flex;justify-content:flex-end;margin-bottom:12px"><div id="umsg" style="background:var(--surface-1);border-radius:12px;padding:8px 12px;max-width:80%;color:var(--text-primary);font-size:14px">Rangkum laporan Q3 di folder Docs, lalu perbaiki typo di README.</div></div>
<div id="th">
<div class="row" style="cursor:default;font-size:11px"><i class="ti ti-loader-2 spin" id="hi" style="font-size:12px" aria-hidden="true"></i><span id="ht">Working… 0s</span></div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-folder-search" aria-hidden="true"></i><span class="lbl" data-run="Listing files…">Listed <code>D:\Docs</code> · 14 items</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box">Q3-report.pdf     2.4 MB
Q3-figures.xlsx   310 KB
README.md         4 KB  … 11 more</div></div></div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-sparkles" aria-hidden="true"></i><span class="lbl" data-run="Loading skill pdf…">Used skill <code>pdf</code></span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box">extract_text · Q3-report.pdf → 18 pages</div></div></div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-file-text" aria-hidden="true"></i><span class="lbl" data-run="Reading 2 files…">Read 2 files</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box">Q3-figures.xlsx  sheet "Summary"
README.md        lines 1–96</div></div></div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-world-search" aria-hidden="true"></i><span class="lbl" data-run="Searching the web…">Searched the web · 5 sources</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box">"retail sector Q3 2026 growth"
bps.go.id · kontan.co.id · reuters.com +2</div></div></div>
<div class="pending txt ans"><p style="margin:4px 0 4px;font-weight:500">Ringkasan Q3</p>Pendapatan naik <b style="font-weight:500">12% QoQ</b> menjadi Rp 4,8 M, didorong ritel (+21%). Margin kotor turun 1,4 poin karena biaya logistik.</div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-terminal-2" aria-hidden="true"></i><span class="lbl" data-run="Running a command…">Ran 3 commands</span><span class="del" style="font-size:11px">· 1 failed</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box">$ git status --short
 M README.md</div><div class="box">$ codespell README.md
:12 recieve ==> receive
:40 enviroment ==> environment</div><div class="box"><span class="del">$ npm run lint:md · exit 1</span>
markdownlint: command not found</div></div></div>
<div class="act pending appr"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-shield-check" aria-hidden="true"></i><span class="lbl" data-run="Waiting for approval…">Approved write to <code>README.md</code> · once</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box" style="font-family:var(--font-sans)">write_file → D:\Docs\README.md · allowed once by you</div></div></div>
<div class="act pending"><div class="row" tabindex="0" role="button" aria-expanded="false"><i class="ti ti-file-pencil" aria-hidden="true"></i><span class="lbl" data-run="Writing README.md…">Edited <code>README.md</code> <span class="add">+2</span> <span class="del">−2</span></span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="body"><div class="box"><span class="del">- You will recieve a token by email.</span>
<span class="add">+ You will receive a token by email.</span>
<span class="del">- Set the enviroment variable.</span>
<span class="add">+ Set the environment variable.</span></div><div style="margin:2px 0 6px 19px;display:flex;gap:6px"><button class="sm"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Roll back</button><button class="sm">Open file</button></div></div></div>
<div class="pending txt ans">Typo di README sudah diperbaiki (2 baris). Lint markdown tidak jalan karena <code>markdownlint</code> belum terpasang. Mau saya pasang?</div>
<div class="pending txt" style="display:flex;gap:2px;margin-left:-8px"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button><button class="ib" aria-label="Good"><i class="ti ti-thumb-up" aria-hidden="true"></i></button></div>
</div></div></div>
<div class="insp" id="insp"><div style="padding:12px 10px 0 10px">
<div class="card"><div style="display:flex;gap:6px;align-items:center"><i class="ti ti-cpu" aria-hidden="true"></i><b>Environment</b></div><div style="color:var(--text-secondary);margin-top:4px">Gemini 2.5 Pro · D:\Docs +2</div></div>
<div class="card"><div style="display:flex;justify-content:space-between"><b>Context</b><span style="color:var(--text-secondary)" id="ctxp">18%</span></div><div style="height:4px;background:var(--surface-1);border-radius:999px;margin-top:6px"><div id="ctxb" style="height:4px;width:18%;background:var(--fill-success);border-radius:999px;transition:width 250ms ease-out"></div></div></div>
<div class="card"><div style="display:flex;justify-content:space-between"><b>Changes</b><span style="color:var(--text-secondary)" id="chg">—</span></div></div>
<div class="card"><div style="display:flex;justify-content:space-between"><b>Background tasks</b><span style="color:var(--text-secondary)">1 running</span></div><div style="display:flex;align-items:center;gap:6px;margin-top:6px;color:var(--text-secondary)"><i class="ti ti-loader-2 spin" aria-hidden="true"></i><span style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:1">Index Knowledge vault</span><span>9m</span></div></div>
</div></div>
</div>
<div style="padding:8px 18px 14px"><div style="max-width:440px;margin:0 auto;border:0.5px solid var(--border-strong);border-radius:16px;padding:8px 10px;background:var(--surface-2)">
<input id="inp" placeholder="Reply to Works…" style="border:none;width:100%;height:30px;background:transparent;box-shadow:none;padding:0 4px" />
<div style="display:flex;align-items:center;gap:2px"><button class="ib" aria-label="Attach"><i class="ti ti-paperclip" aria-hidden="true"></i></button><span style="font-size:11px;color:var(--text-muted);margin-left:4px">Gemini 2.5 Pro</span><span style="margin-left:auto"></span>
<button id="send" aria-label="Stop" style="width:30px;height:30px;padding:0;border-radius:50%;border:none;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center"><i class="ti ti-player-stop" id="sendi" style="font-size:15px" aria-hidden="true"></i></button></div></div></div>
</main>
</div>
<div style="display:flex;gap:8px;margin-top:10px;align-items:center;font-size:13px">
<button id="replay"><i class="ti ti-player-play" aria-hidden="true"></i> Replay</button>
<span style="color:var(--text-secondary)">Type in the composer and press Enter to send a new turn.</span>
<label style="margin-left:auto;color:var(--text-secondary);display:flex;gap:6px;align-items:center"><input type="checkbox" id="rm"> Reduced motion</label>
</div>
```
