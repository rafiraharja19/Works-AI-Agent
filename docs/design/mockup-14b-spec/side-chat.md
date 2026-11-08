# side-chat

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Mode: Ask (`data-k="mode" data-v="ask"`)
- Mode: Plan (`data-k="mode" data-v="plan"`)
- Mode: Auto (`data-k="mode" data-v="auto"`)
- Menu ⋯: Tertutup (`data-k="menu" data-v="0"`)
- Menu ⋯: Terbuka (`data-k="menu" data-v="1"`)
- Menu ⋯: Terbuka, Keep awake nyala (`data-k="menu" data-v="2"`)
- Git: Terhubung, CI hijau (`data-k="git" data-v="ok"`)
- Git: CI berjalan (`data-k="git" data-v="run"`)
- Git: CI gagal (`data-k="git" data-v="fail"`)
- Git: Tanpa PR (`data-k="git" data-v="nopr"`)
- Git: Worktree (`data-k="git" data-v="wt"`)
- Git: Belum terhubung (`data-k="git" data-v="conn"`)
- Git: Bukan repo (`data-k="git" data-v="none"`)
- Popover Git: Tertutup (`data-k="pop" data-v="0"`)
- Popover Git: Terbuka (`data-k="pop" data-v="1"`)
- Popover Git: Terbuka, galat ganti branch (`data-k="pop" data-v="2"`)
- Rail: Ada aktivitas berjalan (`data-k="act" data-v="1"`)
- Rail: Tanpa aktivitas (`data-k="act" data-v="0"`)
- Lebar layar: 1280 (`data-p="w" data-v="1280"`)
- Lebar layar: 1024 (`data-p="w" data-v="1024"`)
- Side chat: Tertutup (`data-p="side" data-v="0"`)
- Side chat: 380 (`data-p="side" data-v="380"`)
- Side chat: Expand 640 (`data-p="side" data-v="640"`)
- Keadaan 5.7a: A · Menu (`id="bgA1" data-bg="a1"`)
- Keadaan 5.7a: A · Dialog (`id="bgA2" data-bg="a2"`)
- Keadaan 5.7a: A · Sesudah Run (`id="bgA3" data-bg="a3"`)
- Keadaan 5.7a: B · Menu (`id="bgB1" data-bg="b1"`)
- Keadaan 5.7a: B · Sesudah aksi (`id="bgB2" data-bg="b2"`)
- Keadaan 5.7a: B · Tanpa giliran (`id="bgB3" data-bg="b3"`)
- Keadaan 5.7a: Tutup (`id="bg0" data-bg="0"`)
- Keadaan 5.8a: 1280 · Expand (`id="p1b"`)
- Keadaan 5.8a: 1024 · side chat · overlay (`id="p2b"`)
- Keadaan 5.8a: 1024 · tanpa side chat · overlay (`id="p2b0"`)

## CSS

```css
:root{--fill-accent:var(--border-accent);--on-accent:#ffffff;--fill-primary:var(--text-primary);--on-primary:var(--surface-2);--surface-2:#ffffff;--surface-1:#f2f2f7;--surface-0:#e5e5ea;
--text-primary:#000000;--text-secondary:rgba(60,60,67,.75);--text-muted:rgba(60,60,67,.75);
--border:rgba(60,60,67,.29);--border-strong:rgba(60,60,67,.4);--border-stronger:#8e8e93;
--text-accent:#0062cc;--bg-accent:rgba(0,122,255,.12);--border-accent:#007aff;
--text-danger:#bc1b11;--bg-danger:rgba(215,0,21,.12);--border-danger:#d70015;
--text-success:#187034;--bg-success:rgba(52,199,89,.16);--border-success:#34c759;
--text-warning:#a84b00;--bg-warning:rgba(255,149,0,.16);--border-warning:#ff9500;
--font-sans:"Inter Variable",Inter,system-ui,"Segoe UI",sans-serif;--font-voice:"Source Serif 4",Georgia,"Times New Roman",serif;
--font-mono:"JetBrains Mono",ui-monospace,"Cascadia Code",Consolas,monospace;
--radius:8px;--pad-sm:8px;--pad-md:12px;--pad-lg:16px;--pad-xl:24px;--gap-xs:4px;--gap-sm:8px;--gap-md:12px;--gap-lg:16px;--gap-xl:24px;}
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
.app{position:absolute;top:0;left:0;width:1280px;height:720px;transform-origin:top left;display:flex;font-size:14px;color:var(--text-primary);background:var(--surface-2)}
.thin{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent}
.thin::-webkit-scrollbar{width:8px}
.thin::-webkit-scrollbar-track{background:transparent}
.thin::-webkit-scrollbar-thumb{background:var(--border-strong);border-radius:8px;border:2px solid transparent;background-clip:content-box}
.thin::-webkit-scrollbar-thumb:hover{background-color:var(--text-muted)}
.thin::-webkit-scrollbar-button{display:none;height:0}
.sb{width:210px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);padding:10px 8px;display:flex;flex-direction:column;gap:1px}
.nv{display:flex;align-items:center;gap:10px;height:32px;padding:0 10px;border-radius:8px;color:var(--text-secondary);font-size:13px;white-space:nowrap;overflow:hidden}
.nv.act{background:var(--surface-0);color:var(--text-primary)}.nv i{font-size:17px}
.cap{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.main{flex:1;display:flex;flex-direction:column;min-width:0}
.tb{height:46px;display:flex;align-items:center;gap:2px;padding:0 10px;flex-shrink:0;position:relative}
.ib{width:30px;height:30px;padding:0;border:none;background:none;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary);cursor:pointer;position:relative}
.ib:hover,.ib.on{background:var(--surface-1);color:var(--text-primary)}.ib i{font-size:16px}
.body{flex:1;display:flex;min-height:0}
.area{flex:1;position:relative;min-width:0;--insw:282px}
.area.noins{--insw:0px}
.scroll{position:absolute;inset:0;overflow-y:auto;padding:8px calc(var(--insw) + 24px) 140px 24px;scroll-behavior:smooth;transition:padding .25s cubic-bezier(.2,0,0,1)}
.col{max-width:620px;margin:0 auto}
.um{background:var(--surface-1);padding:9px 14px;border-radius:16px;max-width:80%;margin:18px 0 10px auto;width:fit-content}
.ans{font-family:Georgia,"Source Serif 4",serif;line-height:1.65;font-size:15px;margin:4px 0}
.acts{display:flex;align-items:center;gap:2px;margin:4px 0 6px -8px;opacity:0;transition:opacity .15s}
.msg:hover .acts,.msg.last .acts,.msg:focus-within .acts{opacity:1}
.acts .ib{width:28px;height:28px}.acts .ib i{font-size:15px}
.acts .ib.pinned{color:var(--text-accent)}
.usage{font-size:11px;color:var(--text-muted);margin-left:6px}
.chap{display:none;align-items:center;gap:10px;margin:22px 0 4px;color:var(--text-secondary);font-size:12px}
.chap.on{display:flex}
.chap::before,.chap::after{content:"";flex:1;height:0.5px;background:var(--border-strong)}
.chap span{display:inline-flex;align-items:center;gap:6px;padding:0 4px;color:var(--text-primary)}
.chap input{font:inherit;border:0.5px solid var(--border-strong);border-radius:6px;padding:1px 6px;width:200px;background:var(--surface-2);color:var(--text-primary)}
.toc{position:absolute;right:calc(var(--insw) + 16px);top:10px;display:none;flex-direction:column;align-items:flex-end;z-index:4;transition:right .25s cubic-bezier(.2,0,0,1)}
.toc.on{display:flex}
.tocbtn{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:8px;border:0.5px solid var(--border);background:var(--surface-2);font-size:12px;color:var(--text-secondary);cursor:pointer}
.tocbtn:hover{color:var(--text-primary);background:var(--surface-1)}
.toclist{margin-top:4px;width:200px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:10px;padding:4px;display:none}
.toc.open .toclist{display:block}
.toc.wide .tocbtn{display:none}.toc.wide .toclist{display:block;border-color:transparent;background:transparent;margin-top:0}
.toclist a{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;color:var(--text-secondary);cursor:pointer;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.toclist a:hover{background:var(--surface-1);color:var(--text-primary)}
.toclist a::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--border-strong);flex-shrink:0}
.foot{position:absolute;left:0;bottom:0;right:calc(var(--insw) + 10px);padding:24px 24px 14px;background:linear-gradient(to bottom,transparent,var(--surface-2) 40%);transition:right .25s cubic-bezier(.2,0,0,1)}
.cmp{max-width:640px;margin:0 auto;border:0.5px solid var(--border-strong);border-radius:16px;padding:10px 12px 8px;background:var(--surface-2)}
.cmp .ph{color:var(--text-muted);height:26px;padding:0 4px;font-size:13px}
.cmp .cb{display:flex;align-items:center;gap:4px}
.pill{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:8px;font-size:12px;color:var(--text-secondary)}
.send{width:32px;height:32px;border-radius:8px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center}
.ins{position:absolute;top:4px;right:18px;width:258px;display:flex;flex-direction:column;gap:8px;z-index:3;transition:opacity .25s,transform .25s cubic-bezier(.2,0,0,1)}
.area.noins .ins{opacity:0;transform:translateX(24px);pointer-events:none}
.card{border:0.5px solid var(--border);border-radius:12px;padding:0 12px;background:var(--surface-2)}
.ch{height:38px;display:flex;align-items:center;gap:8px;font-size:13px}
.ch .s{margin-left:auto;color:var(--text-muted);font-size:12px}
.li{display:flex;align-items:center;gap:8px;height:26px;font-size:12px;color:var(--text-secondary)}
.li i{font-size:14px}
.menu{display:none;position:absolute;top:42px;right:46px;width:250px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;z-index:10}
.menu.open{display:block}
.mi{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:8px;font-size:13px;cursor:pointer}
.mi:hover{background:var(--surface-1)}.mi i{font-size:16px;color:var(--text-secondary)}
.mi kbd{margin-left:auto;font-family:var(--font-sans);font-size:11px;color:var(--text-muted)}
.mi .tx{min-width:0;flex:1}.mi small{display:block;font-size:11px;line-height:1.35;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sep{height:0.5px;background:var(--border);margin:4px 2px}
.tg{width:30px;height:17px;border-radius:99px;background:var(--border-strong);position:relative;margin-left:auto;flex-shrink:0;cursor:pointer;transition:background .15s}
.tg::after{content:"";position:absolute;left:2px;top:2px;width:13px;height:13px;border-radius:50%;background:#fff;transition:left .15s}
.tg.on{background:var(--border-accent)}.tg.on::after{left:15px}
.side{width:0;flex-shrink:0;overflow:hidden;border-left:0.5px solid transparent;display:flex;flex-direction:column;background:var(--surface-2);transition:width .25s cubic-bezier(.2,0,0,1)}
.side.open{width:380px;border-left-color:var(--border)}
.side.wide{width:640px}
.side-in{width:380px;min-width:380px;height:100%;display:flex;flex-direction:column;transform:translateX(24px);opacity:0;transition:transform .25s cubic-bezier(.2,0,0,1),opacity .25s}
.side.wide .side-in{width:640px;min-width:640px}
.side.open .side-in{transform:none;opacity:1}
.tabs{height:46px;display:flex;align-items:center;gap:4px;padding:0 6px 0 8px;flex-shrink:0}
.tab{display:flex;align-items:center;gap:6px;height:30px;padding:0 6px 0 10px;border-radius:8px;font-size:12px;color:var(--text-secondary);max-width:150px;cursor:pointer;border:0.5px solid transparent}
.tab span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tab.on{background:var(--surface-1);color:var(--text-primary);border-color:var(--border)}
.tab .x{width:18px;height:18px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.tab .x:hover{background:var(--surface-0)}
.sbody{flex:1;overflow-y:auto;padding:6px 16px}
.ctxn{font-size:11px;color:var(--text-muted);display:flex;align-items:center;gap:6px;margin:4px 0 10px}
.sum{background:var(--surface-1);padding:8px 12px;border-radius:14px;max-width:85%;margin:8px 0 8px auto;width:fit-content;font-size:13px}
.sans{font-family:Georgia,"Source Serif 4",serif;font-size:14px;line-height:1.6;margin:6px 0}
.scmp{margin:8px 12px 12px;border:0.5px solid var(--border-strong);border-radius:14px;padding:8px 10px;display:flex;align-items:center;gap:6px;color:var(--text-muted);font-size:13px}
.hint{font-size:12px;color:var(--text-secondary);margin:8px 0 0}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px;align-items:center}
.ctl .l{font-size:12px;color:var(--text-secondary);width:78px;flex-shrink:0}
.ctl button{font-size:12px;padding:4px 10px;min-height:28px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ttl{font-weight:500;margin-left:6px;white-space:nowrap}
.mode{margin-left:8px;font-size:11px;line-height:1.5;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary)}
.mode.plan{color:var(--text-accent)}.mode.auto{color:var(--text-warning)}
.ib .dot{position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--text-warning)}
.li .nm{color:var(--text-primary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.li .pt{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-muted)}
.lk{margin-left:auto;flex-shrink:0;font-size:12px;color:var(--text-accent);cursor:pointer;background:none;border:0;padding:0;min-height:0;border-radius:4px}
.lk:hover{background:none;text-decoration:underline}
.gw{position:relative}
.git{margin:0 -6px;padding:0 6px;border-radius:8px;cursor:pointer}
.git:hover,.git.on{background:var(--surface-1)}
.git .li{height:24px}
.git .br{color:var(--text-primary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pl{font-size:10px;line-height:16px;padding:0 6px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary);flex-shrink:0}
.git:hover .pl,.git.on .pl{background:var(--surface-0)}
.prn{margin-left:auto;display:inline-flex;align-items:center;gap:5px;flex-shrink:0}
.ci{width:6px;height:6px;border-radius:50%;background:var(--text-success)}
.ci.run{background:var(--text-accent);animation:pulse 1.2s ease-in-out infinite}
.ci.fail{background:var(--text-danger)}
@keyframes pulse{50%{opacity:.3}}
.menu.pop{top:100%;left:-12px;right:auto;margin-top:2px}
.cap2{font-size:11px;color:var(--text-muted);padding:6px 8px 2px}
.perr{font-size:12px;color:var(--text-danger);padding:4px 8px 6px;display:none}
.menu.err .perr{display:block}
/* 5.8a: rail + side chat di lebar sempit */
.na *{transition:none!important}
.cap58{display:none;font-size:12px;line-height:1.5;color:var(--text-secondary);padding:0 2px 8px}
.cap58.on{display:block}.cap58 b{color:var(--text-primary);font-weight:500}
.area.ovl{--insw:0px}
.area.ovl .ins{right:10px;width:274px;padding:8px;background:var(--surface-2);border-radius:14px;z-index:6;box-shadow:0 8px 28px rgba(0,0,0,.22)}
.area.tocb .scroll{padding-top:44px}
.area.nar .scroll{padding-left:12px}
.area.nar .um{max-width:100%;margin-left:0}
.area.nar .ans,.area.nar .um{overflow-wrap:anywhere}
.area.nar .chap::before,.area.nar .chap::after{display:none}
.area.nar .chap span{padding:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.area.nar .acts .usage{display:none}
.area.nar .foot{padding:24px 12px 12px}
.area.nar .cmp{padding:8px}
.area.nar .cmp .ph{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.area.nar .cb>.pill:not(#cmode){display:none}
.area.nar #cmode span{display:none}
.tabs .tl{flex:1;min-width:0;display:flex;align-items:center;gap:4px}
.tabs .tr{display:flex;align-items:center;gap:2px;flex-shrink:0}
.tabs .ib{flex-shrink:0}
.tab{flex:0 1 130px;min-width:44px;max-width:none}
.tab>span:first-child{min-width:0;flex:1}
/* 5.7a: alur Run in background (varian A dialog, varian B tanpa dialog) */
.mi.hl{background:var(--surface-1)}
.mi.dis{opacity:.4;cursor:default}.mi.dis:hover{background:none}
.tip{display:none;position:absolute;right:calc(100% + 8px);width:190px;background:var(--fill-primary);color:var(--on-primary);font-size:12px;line-height:1.4;padding:6px 10px;border-radius:8px;z-index:11}
.tip.on{display:block}
.scrim{display:none;position:absolute;inset:0;background:rgba(0,0,0,.32);z-index:20;align-items:center;justify-content:center}
.scrim.on{display:flex}
.dlg{width:420px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:14px;padding:20px;box-shadow:0 12px 40px rgba(0,0,0,.28)}
.dlg h3{margin:0;font-size:15px;font-weight:500}
.dlg p{margin:6px 0 0;font-size:12px;line-height:1.5;color:var(--text-secondary)}
.dlg label{display:block;margin-top:14px;font-size:12px;color:var(--text-secondary)}
.dlg textarea{display:block;width:100%;margin-top:4px;min-height:84px;resize:vertical;border:0.5px solid var(--border-strong);border-radius:8px;background:var(--surface-2);color:var(--text-primary);padding:8px 10px;font-size:13px;line-height:1.5}
.dlg .ft{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.btnp{background:var(--fill-primary);color:var(--on-primary);border-color:transparent}
.btnp:hover{background:var(--fill-primary);opacity:.88}
.btnp:disabled{opacity:.4;cursor:default}
.toast{display:none;position:absolute;bottom:112px;left:calc(50% + 105px);transform:translateX(-50%);background:var(--fill-primary);color:var(--on-primary);font-size:12px;padding:8px 12px;border-radius:10px;gap:8px;align-items:center;z-index:12;white-space:nowrap}
.toast.on{display:flex}.toast i{font-size:14px}.toast .u{text-decoration:underline;margin-left:4px;cursor:pointer}
.runrow{display:none;align-items:center;gap:8px;margin:6px 0 0;font-size:12px;color:var(--text-secondary)}
.runrow.on{display:flex}.runrow i{font-size:14px}
.runrow .sp{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.bgrows{display:none;padding-bottom:8px}.bgrows.on{display:block}
.bgrows .li.new{background:var(--bg-accent);border-radius:6px;margin:0 -6px;padding:0 6px}
.bgrows .li .pt{text-align:right;flex:0 0 auto}
```

## HTML

```html
<h2 class="sr-only">Mockup Works v3: scrollbar percakapan tipis di tepi paling kanan viewport, inspector melayang di atas kanvas chat, side chat bertab dengan scrollbar tipisnya sendiri, dan daftar Chapters.</h2>


<div style="font-size:12px;color:var(--text-secondary);margin:0 0 8px">Revisi v3: scrollbar percakapan tipis (8 px, tanpa panah) di tepi paling kanan, dan inspector melayang di atas kanvas. Saat side chat terbuka, panel itu punya scrollbar tipisnya sendiri di tepi kanan. Sub-fase 0.3: toolbar (judul + badge Mode, Globe, Folder, Terminal, ⋯, toggle rail), menu ⋯ (K13), kartu Environment dengan baris folder dan baris Git (K16).</div>
<div class="ctl"><span class="l">Mode:</span><button data-k="mode" data-v="ask" class="on">Ask</button><button data-k="mode" data-v="plan">Plan</button><button data-k="mode" data-v="auto">Auto</button></div>
<div class="ctl"><span class="l">Menu ⋯:</span><button data-k="menu" data-v="0" class="on">Tertutup</button><button data-k="menu" data-v="1">Terbuka</button><button data-k="menu" data-v="2">Terbuka, Keep awake nyala</button></div>
<div class="ctl"><span class="l">Git:</span><button data-k="git" data-v="ok" class="on">Terhubung, CI hijau</button><button data-k="git" data-v="run">CI berjalan</button><button data-k="git" data-v="fail">CI gagal</button><button data-k="git" data-v="nopr">Tanpa PR</button><button data-k="git" data-v="wt">Worktree</button><button data-k="git" data-v="conn">Belum terhubung</button><button data-k="git" data-v="none">Bukan repo</button></div>
<div class="ctl"><span class="l">Popover Git:</span><button data-k="pop" data-v="0" class="on">Tertutup</button><button data-k="pop" data-v="1">Terbuka</button><button data-k="pop" data-v="2">Terbuka, galat ganti branch</button></div>
<div class="ctl"><span class="l">Rail:</span><button data-k="act" data-v="1" class="on">Ada aktivitas berjalan</button><button data-k="act" data-v="0">Tanpa aktivitas</button></div>
<div class="ctl"><span class="l">Lebar layar:</span><button data-p="w" data-v="1280" class="on">1280</button><button data-p="w" data-v="1024">1024</button></div>
<div class="ctl"><span class="l">Side chat:</span><button data-p="side" data-v="0" class="on">Tertutup</button><button data-p="side" data-v="380">380</button><button data-p="side" data-v="640">Expand 640</button></div>
<div class="ctl"><span class="l">Keadaan 5.7a:</span><button id="bgA1" data-bg="a1">A · Menu</button><button id="bgA2" data-bg="a2">A · Dialog</button><button id="bgA3" data-bg="a3">A · Sesudah Run</button><button id="bgB1" data-bg="b1">B · Menu</button><button id="bgB2" data-bg="b2">B · Sesudah aksi</button><button id="bgB3" data-bg="b3">B · Tanpa giliran</button><button id="bg0" data-bg="0" class="on">Tutup</button></div>
<div class="ctl"><span class="l">Keadaan 5.8a:</span><button id="p1b">1280 · Expand</button><button id="p2b">1024 · side chat · overlay</button><button id="p2b0">1024 · tanpa side chat · overlay</button></div>
<div id="shot"><div class="cap58" id="cap58"></div><div class="cap58" id="capBg"></div><div class="vp" id="vp"><div class="app" id="app">
<aside class="sb">
<div class="nv" style="color:var(--text-primary)"><span style="width:20px;height:20px;border-radius:5px;background:var(--fill-accent);color:var(--on-accent);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:500">W</span><span style="font-weight:500">Works</span></div>
<div class="nv"><i class="ti ti-edit" aria-hidden="true"></i>New chat</div>
<div class="nv"><i class="ti ti-search" aria-hidden="true"></i>Search</div>
<div class="nv"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox</div>
<div class="nv"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div>
<div class="nv"><i class="ti ti-list-check" aria-hidden="true"></i>Tasks</div>
<div class="cap">Recents</div>
<div class="nv act">Migrasi data ke SQLite</div>
<div class="nv">Rapikan folder backup</div>
<div class="nv" style="margin-top:auto"><i class="ti ti-settings" aria-hidden="true"></i>Settings</div>
</aside>

<section class="main">
<div class="tb">
<span class="ttl">Migrasi data ke SQLite</span><span class="mode" id="mode">Ask</span>
<span style="margin-left:auto"></span>
<button class="ib" aria-label="Show browser" title="Show browser"><i class="ti ti-world" aria-hidden="true"></i></button>
<button class="ib" aria-label="Open work folder" title="Open work folder"><i class="ti ti-folder" aria-hidden="true"></i></button>
<button class="ib" aria-label="Open terminal" title="Open terminal"><i class="ti ti-terminal-2" aria-hidden="true"></i></button>
<button class="ib" id="moreBtn" aria-label="More" title="More"><i class="ti ti-dots" aria-hidden="true"></i></button>
<button class="ib on" id="insBtn" aria-label="Toggle session rail" title="Toggle session rail"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i><span class="dot" id="actDot"></span></button>
<div class="menu" id="menu">
<div class="mi" id="openSide"><i class="ti ti-message-2" aria-hidden="true"></i>Side chat<kbd>Ctrl ;</kbd></div>
<div class="mi"><i class="ti ti-player-play" aria-hidden="true"></i>Background tasks</div>
<div class="mi"><i class="ti ti-list-check" aria-hidden="true"></i>Plan</div>
<div class="mi" id="menuChap"><i class="ti ti-bookmark" aria-hidden="true"></i>Chapters</div>
<div class="mi"><i class="ti ti-target" aria-hidden="true"></i>Set goal</div>
<div class="mi" id="runBg"><i class="ti ti-arrow-bar-to-down" aria-hidden="true"></i>Run in background</div>
<div class="mi"><i class="ti ti-arrows-minimize" aria-hidden="true"></i>Compact</div>
<div class="mi" id="awakeRow"><i class="ti ti-coffee" aria-hidden="true"></i><span class="tx">Keep computer awake<small>Only while this chat runs</small></span><span class="tg" id="awake" role="switch" aria-checked="false" aria-label="Keep computer awake"></span></div>
<div class="sep"></div>
<div class="mi"><i class="ti ti-download" aria-hidden="true"></i>Export</div>
<div class="mi"><i class="ti ti-pencil" aria-hidden="true"></i>Rename</div>
<div class="mi"><i class="ti ti-git-fork" aria-hidden="true"></i>Fork</div>
<div class="mi"><i class="ti ti-archive" aria-hidden="true"></i>Archive</div>
<div class="mi"><i class="ti ti-spy" aria-hidden="true"></i>New incognito chat</div>
<div class="tip" id="tip" role="tooltip">Only available while a reply is running in this chat.</div>
</div>
</div>

<div class="body">
<div class="area" id="area">
<div class="scroll thin" id="scroll"><div class="col">
<div class="chap" id="c1"><span><i class="ti ti-bookmark" aria-hidden="true"></i><b class="ct" style="font-weight:500">Skema awal</b></span></div>
<div class="um">Buat skema SQLite untuk percakapan dan pesan.</div>
<div class="msg" data-id="1"><div class="ans">Dua tabel inti: <code>conversations</code> (id, judul, mode, waktu) dan <code>messages</code> (id, conversation_id, peran, isi). Indeks pada <code>conversation_id, created_at</code> supaya riwayat cepat dimuat.</div>
<div class="acts"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button><button class="ib pin" aria-label="Pin as chapter"><i class="ti ti-bookmark" aria-hidden="true"></i></button><span class="usage">3.1k tokens · $0.004</span></div></div>
<div class="chap" id="c2"><span><i class="ti ti-bookmark" aria-hidden="true"></i><b class="ct" style="font-weight:500">Rencana migrasi</b></span></div>
<div class="um">Bagaimana memindahkan data lama dari Supabase tanpa kehilangan pesan?</div>
<div class="msg" data-id="2"><div class="ans">Ekspor per tabel ke JSONL, impor dalam satu transaksi per percakapan, lalu bandingkan jumlah baris dan <code>integrity_check</code>. Bila selisih, transaksi dibatalkan dan percakapan itu dicatat untuk diulang. Setelah semua percakapan lolos, indeks FTS dibangun ulang sekali, lalu ukuran berkas dan jumlah pesan per percakapan dibandingkan dengan sumber.</div>
<div class="acts"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button><button class="ib pin" aria-label="Pin as chapter"><i class="ti ti-bookmark" aria-hidden="true"></i></button><span class="usage">4.8k tokens · $0.006</span></div></div>
<div class="chap" id="c3"><span><i class="ti ti-bookmark" aria-hidden="true"></i><b class="ct" style="font-weight:500">Uji migrasi</b></span></div>
<div class="um">Tulis test untuk migrasinya.</div>
<div class="msg last" data-id="3"><div class="ans">Saya menambahkan enam test dengan SQLite <code>:memory:</code>: skema lama ke baru, jumlah baris sama, pesan bercabang tetap utuh, dan pembatalan saat data rusak. Semua lulus. Test ketujuh memeriksa bahwa migrasi bisa dijalankan dua kali tanpa menggandakan data, karena pengguna mungkin mengulang setelah listrik padam.</div>
<div class="acts"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button><button class="ib pin" aria-label="Pin as chapter"><i class="ti ti-bookmark" aria-hidden="true"></i></button><span class="usage">6.2k tokens · $0.009</span></div></div>
<div class="runrow" id="runrow" aria-live="polite"><i class="ti ti-loader-2 sp" id="runic" aria-hidden="true"></i><span id="runtx">Running integration tests… 0:42</span></div>
</div></div>

<div class="toc" id="toc"><button class="tocbtn" id="tocBtn"><i class="ti ti-bookmark" aria-hidden="true"></i>Chapters · <span id="tocN">0</span><i class="ti ti-chevron-down" aria-hidden="true"></i></button><div class="toclist" id="tocList"></div></div>

<aside class="ins" id="ins">
<div class="card"><div class="ch"><i class="ti ti-device-laptop" aria-hidden="true"></i>Environment</div>
<div class="li"><i class="ti ti-folder" aria-hidden="true"></i><span class="nm" id="fnm">Works-AI-Agent</span><span class="pt" id="fpt">D:\VSCode\Works-AI-Agent</span><button class="lk" id="chg">Change…</button></div>
<div class="gw" id="gw">
<div class="git" id="gitBtn" role="button" tabindex="0" aria-haspopup="menu" aria-label="Branch and worktree">
<div class="li"><i class="ti ti-git-branch" aria-hidden="true"></i><span class="br" id="gbr">fase-14b-p0-3-mockup-shell</span><span class="pl" id="gpl">worktree</span><span class="prn" id="gpr"><span id="gprn">#299</span><span class="ci" id="gci"></span></span></div>
<div class="li" id="grepo"><i class="ti ti-brand-github" aria-hidden="true"></i><span class="pt" style="flex:1">rafiraharja19/Works-AI-Agent</span></div>
</div>
<div class="li" id="gconn" style="height:24px"><i class="ti ti-brand-github" aria-hidden="true"></i><button class="lk" style="margin-left:0">Connect GitHub</button></div>
<div class="menu pop" id="pop" role="menu">
<div class="cap2">Branches</div>
<div class="mi" role="menuitem"><i class="ti ti-check" aria-hidden="true"></i><span class="tx" id="pbr">fase-14b-p0-3-mockup-shell</span></div>
<div class="mi" role="menuitem"><i class="ti ti-check" style="visibility:hidden" aria-hidden="true"></i><span class="tx">main</span></div>
<div class="mi" role="menuitem"><i class="ti ti-check" style="visibility:hidden" aria-hidden="true"></i><span class="tx">fase-14b-p1-2-gerbang-mockup</span></div>
<div class="perr" id="perr">Can't switch branch: uncommitted changes. Commit or stash them first.</div>
<div class="sep"></div>
<div class="cap2">Worktrees</div>
<div class="mi" role="menuitem"><i class="ti ti-folders" aria-hidden="true"></i><span class="tx">fase-14b-p0-3-mockup-shell<small>D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-p0-3-mockup-shell-397da2</small></span></div>
<div class="mi" role="menuitem"><i class="ti ti-folders" aria-hidden="true"></i><span class="tx">fase-14b-p2-4-mode-env<small>D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-p2-4-mode-env-5e0d45</small></span></div>
</div>
</div>
<div class="li" style="margin-bottom:8px"><i class="ti ti-cpu" aria-hidden="true"></i>Gemini 2.5 Pro</div></div>
<div class="card"><div class="ch"><i class="ti ti-gauge" aria-hidden="true"></i>Context<span class="s">32%</span></div></div>
<div class="card"><div class="ch"><i class="ti ti-plug-connected" aria-hidden="true"></i>Connectors<span class="s">3 active</span></div></div>
<div class="card"><div class="ch"><i class="ti ti-git-compare" aria-hidden="true"></i>Changes<span class="s">2 files</span></div></div>
<div class="card" id="bgCard"><div class="ch"><i class="ti ti-player-play" aria-hidden="true"></i>Background tasks<span class="s" id="bgN">1 running</span></div>
<div class="bgrows" id="bgRows"><div class="li"><span class="ci run" aria-hidden="true"></span><span class="nm">Ringkas log CI</span><span class="pt">0:48</span></div><div class="li new" id="bgNew"><span class="ci run" aria-hidden="true"></span><span class="nm" id="bgNewT">Rapikan folder backup lama</span><span class="pt">0:03</span></div></div></div>
</aside>

<div class="foot" id="foot"><div class="cmp"><div class="ph">Reply to Works…</div><div class="cb"><button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button><span class="pill" id="cmode"><i class="ti ti-hand-stop" id="cmi" aria-hidden="true"></i><span id="cmt">Ask</span></span><span style="margin-left:auto"></span><span class="pill">Gemini 2.5 Pro <i class="ti ti-chevron-down" aria-hidden="true"></i></span><span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div></div>
</div>

<aside class="side" id="side"><div class="side-in">
<div class="tabs" id="tabs"></div>
<div class="sbody thin" id="sbody"></div>
<div class="scmp">Reply in side chat…<span style="margin-left:auto;width:28px;height:28px;border-radius:8px;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center"><i class="ti ti-arrow-up" style="font-size:14px" aria-hidden="true"></i></span></div>
</div></aside>
</div>
</section>
<div class="scrim" id="scrim"><div class="dlg" id="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgT"><h3 id="dlgT">Run in background</h3><p>Runs as a new chat, so this one isn't interrupted. The result arrives in Inbox.</p><label for="dlgTask">Task</label><textarea id="dlgTask" rows="4"></textarea><div class="ft"><button type="button" id="dlgCancel">Cancel</button><button type="button" class="btnp" id="dlgRun">Run</button></div></div></div>
<div class="toast" id="toastBg" role="status"><i class="ti ti-check" aria-hidden="true"></i><span id="toastTx"></span><span class="u" id="toastLk"></span></div>
</div></div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
var P;function fit(){const w=(P&&P.w)||1280,s=$('vp').clientWidth/w;$('app').style.width=w+'px';$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(720*s)+'px';}
fit();window.addEventListener('resize',fit);
const S={mode:'ask',menu:'0',git:'ok',pop:'0',act:'1',bg:'0'};
const BGCAP={a1:'<b>Varian A · menu</b><br>Item Run in background disorot. Klik membuka dialog "Run in background" (komponen PromptDialog, isian Task multi-baris).',a2:'<b>Varian A · dialog</b><br>Modal kecil: judul, keterangan (percakapan baru, hasil ke Inbox), isian Task, Cancel / Run. Run nonaktif bila isian kosong; Esc atau Cancel menutup tanpa efek.',a3:'<b>Varian A · sesudah Run</b><br>Toast singkat; chat ini tidak berubah. Kartu Background tasks di rail memuat tugas baru (percakapan baru, 2 running).',b1:'<b>Varian B · menu, ada giliran berjalan</b><br>Tanpa dialog: klik langsung meneruskan giliran yang sedang berjalan di chat ini ke latar. Butuh endpoint baru di backend (lihat catatan PR).',b2:'<b>Varian B · sesudah aksi</b><br>Baris giliran berubah menjadi penanda "running in background", composer bebas, kartu Background tasks memuat chat ini (2 running), toast singkat.',b3:'<b>Varian B · tanpa giliran berjalan</b><br>Item nonaktif; tooltip menjelaskan syaratnya.'};
function bgView(){const b=S.bg;
$('runBg').classList.toggle('hl',b==='a1'||b==='b1');$('runBg').classList.toggle('dis',b==='b3');$('runBg').setAttribute('aria-disabled',b==='b3');
$('tip').classList.toggle('on',b==='b3');if(b==='b3')$('tip').style.top=($('runBg').offsetTop-2)+'px';
$('scrim').classList.toggle('on',b==='a2');
if(b==='a2'){$('dlgTask').value='Rapikan folder backup lama: hapus yang lebih dari 90 hari dan tulis ringkasan ukurannya.';$('dlgRun').disabled=false}
$('runrow').classList.toggle('on',b==='b1'||b==='b2');if(b==='b1'||b==='b2')$('scroll').scrollTop=1e5;
$('runic').className='ti '+(b==='b2'?'ti-arrow-bar-to-down':'ti-loader-2 sp');
$('runtx').innerHTML=b==='b2'?'Running in background · <button class="lk" style="margin-left:0">Background tasks</button>':'Running integration tests… 0:42';
const rows=b==='a3'||b==='b2';$('bgRows').classList.toggle('on',rows);$('bgN').textContent=rows?'2 running':'1 running';
$('bgNewT').textContent=b==='b2'?'Migrasi data ke SQLite':'Rapikan folder backup lama';
$('toastBg').classList.toggle('on',b==='a3'||b==='b2');
$('toastTx').textContent=b==='b2'?'Moved to background':'Started in background';$('toastLk').textContent=b==='b2'?'View task':'View in Inbox';
$('capBg').classList.toggle('on',b!=='0');if(b!=='0')$('capBg').innerHTML=BGCAP[b];
document.querySelectorAll('.ctl button[data-bg]').forEach(x=>x.classList.toggle('on',x.dataset.bg===b));}
function setBg(v){S.bg=v;S.menu=(v==='a1'||v==='b1'||v==='b3')?'1':'0';apply()}
const MODES={ask:['Ask','ti-hand-stop'],plan:['Plan','ti-list-numbers'],auto:['Auto','ti-bolt']};
const WT='D:\\VSCode\\Works-AI-Agent\\.claude\\worktrees\\fase-14b-p2-4-mode-env-5e0d45';
const G={ok:{pr:'#299',ci:''},run:{pr:'#299',ci:'run'},fail:{pr:'#299',ci:'fail'},nopr:{},wt:{pr:'#301',ci:'',wt:1,br:'fase-14b-p2-4-mode-env',nm:'fase-14b-p2-4-mode-env-5e0d45',pt:WT},conn:{conn:1},none:{none:1}};
function apply(){
const m=MODES[S.mode];$('mode').textContent=m[0];$('mode').className='mode '+S.mode;$('cmt').textContent=m[0];$('cmi').className='ti '+m[1];
const g=G[S.git];$('fnm').textContent=g.nm||'Works-AI-Agent';$('fpt').textContent=g.pt||'D:\\VSCode\\Works-AI-Agent';
$('gbr').textContent=$('pbr').textContent=g.br||'fase-14b-p0-3-mockup-shell';
$('gw').style.display=g.none?'none':'';$('gpl').style.display=g.wt?'':'none';
$('gpr').style.display=g.pr?'':'none';if(g.pr){$('gprn').textContent=g.pr;$('gci').className='ci '+g.ci}
$('grepo').style.display=g.conn?'none':'';$('gconn').style.display=g.conn?'':'none';
const pop=!g.none&&S.pop!=='0';$('pop').classList.toggle('open',pop);$('pop').classList.toggle('err',pop&&S.pop==='2');$('gitBtn').classList.toggle('on',pop);
const mo=S.menu!=='0';$('menu').classList.toggle('open',mo);$('moreBtn').classList.toggle('on',mo);
$('awake').classList.toggle('on',S.menu==='2');$('awake').setAttribute('aria-checked',S.menu==='2');
$('actDot').style.display=S.act==='1'?'':'none';
document.querySelectorAll('.ctl button[data-k]').forEach(b=>b.classList.toggle('on',S[b.dataset.k]===b.dataset.v));
if((S.bg==='a1'||S.bg==='b1'||S.bg==='b3')&&S.menu==='0')S.bg='0';
bgView();}
document.querySelectorAll('.ctl button[data-bg]').forEach(b=>b.onclick=e=>{e.stopPropagation();setBg(b.dataset.bg)});
$('runBg').onclick=e=>{e.stopPropagation();if(S.bg==='a1')setBg('a2');else if(S.bg==='b1')setBg('b2')};
$('dlg').onclick=e=>e.stopPropagation();$('scrim').onclick=()=>setBg('0');
$('dlgCancel').onclick=()=>setBg('0');$('dlgRun').onclick=()=>{if($('dlgTask').value.trim())setBg('a3')};
$('dlgTask').oninput=()=>{$('dlgRun').disabled=!$('dlgTask').value.trim()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.bg==='a2')setBg('0')});
$('toastLk').onclick=e=>e.stopPropagation();
document.querySelectorAll('.ctl button[data-k]').forEach(b=>b.onclick=e=>{e.stopPropagation();S[b.dataset.k]=b.dataset.v;apply()});
$('moreBtn').onclick=e=>{e.stopPropagation();S.menu=S.menu==='0'?'1':'0';apply()};
$('menu').onclick=e=>e.stopPropagation();
$('awake').onclick=e=>{e.stopPropagation();S.menu=S.menu==='2'?'1':'2';apply()};
$('gitBtn').onclick=e=>{e.stopPropagation();S.pop=S.pop==='0'?'1':'0';apply()};
$('pop').onclick=e=>e.stopPropagation();
document.addEventListener('click',()=>{S.menu='0';S.pop='0';apply();$('toc').classList.remove('open')});
apply();
function layoutToc(now){const f=()=>{const c=$('area').classList,ins=c.contains('noins')||c.contains('ovl')?0:282;const w=$('area').clientWidth-ins;$('toc').classList.toggle('wide',w>=860);$('toc').classList.remove('open');meas()};if(now)f();else setTimeout(f,260)}
$('insBtn').onclick=()=>{$('area').classList.toggle('noins');P.auto=0;sync58()};
let tabs=[{t:'Apa beda WAL dan journal?',q:'Apa beda WAL dan journal mode di SQLite?',a:'WAL menulis perubahan ke berkas terpisah lalu menggabungkannya, jadi pembaca tidak terblokir saat ada penulis. Journal (rollback) mengunci seluruh berkas saat menulis.'},
{t:'Perlu VACUUM rutin?',q:'Perlu VACUUM rutin tidak?',a:'Tidak wajib. Jalankan saat ukuran berkas jauh lebih besar dari datanya, misalnya setelah banyak penghapusan.'}];
let cur=0,n=3;
function render(){
$('tabs').innerHTML='<div class="tl">'+tabs.map((x,i)=>'<div class="tab'+(i===cur?' on':'')+'" data-i="'+i+'"><span>'+x.t+'</span><span class="x" data-x="'+i+'" aria-label="Close tab"><i class="ti ti-x" style="font-size:12px" aria-hidden="true"></i></span></div>').join('')+
'<button class="ib" id="newTab" aria-label="New side chat"><i class="ti ti-plus" aria-hidden="true"></i></button></div><div class="tr"><button class="ib" id="wideBtn" aria-label="Expand"><i class="ti ti-arrows-diagonal" aria-hidden="true"></i></button><button class="ib" id="closeSide" aria-label="Close side chat"><i class="ti ti-x" aria-hidden="true"></i></button></div>';
const x=tabs[cur];
$('sbody').innerHTML=x?('<div class="ctxn"><i class="ti ti-eye" aria-hidden="true"></i>Reads "Migrasi data ke SQLite" · nothing here is added to it</div>'+(x.q?'<div class="sum">'+x.q+'</div><div class="sans">'+x.a+'</div><div style="display:flex;gap:2px;margin-left:-8px"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Send to main chat"><i class="ti ti-corner-up-left" aria-hidden="true"></i></button></div>':'<div class="hint">Ask a quick question about this chat. The main chat keeps going and is not changed.</div>')):'';
document.querySelectorAll('.tab').forEach(el=>el.onclick=()=>{cur=+el.dataset.i;render()});
document.querySelectorAll('.tab .x').forEach(el=>el.onclick=e=>{e.stopPropagation();tabs.splice(+el.dataset.x,1);if(!tabs.length){closeSide();return}cur=Math.min(cur,tabs.length-1);render()});
$('newTab').onclick=()=>{tabs.push({t:'New side chat '+(n++)});cur=tabs.length-1;render()};
$('wideBtn').onclick=()=>{$('side').classList.toggle('wide');sync58()};
$('closeSide').onclick=closeSide;}
function openSide(){if(!tabs.length){tabs.push({t:'New side chat'});cur=0}render();$('side').classList.add('open');sync58()}
function closeSide(){$('side').classList.remove('open','wide');sync58()}
$('openSide').onclick=openSide;
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key===';'){e.preventDefault();openSide()}});
$('tocBtn').onclick=e=>{e.stopPropagation();$('toc').classList.toggle('open')};
$('menuChap').onclick=e=>{e.stopPropagation();S.menu='0';apply();if(pinned.size){$('toc').classList.add('open')}};
const pinned=new Set();
function toc(){const items=[...pinned].sort();$('toc').classList.toggle('on',items.length>0);$('tocN').textContent=items.length;
$('tocList').innerHTML=items.map(id=>'<a data-c="'+id+'">'+$('c'+id).querySelector('.ct').textContent+'</a>').join('');
document.querySelectorAll('#tocList a').forEach(a=>a.onclick=e=>{e.stopPropagation();$('c'+a.dataset.c).scrollIntoView({block:'start'});$('toc').classList.remove('open')});}
document.querySelectorAll('.msg').forEach(m=>{const b=m.querySelector('.pin');const id=m.dataset.id;
b.onclick=()=>{const c=$('c'+id);if(pinned.has(id)){pinned.delete(id);c.classList.remove('on');b.classList.remove('pinned');b.setAttribute('aria-label','Pin as chapter')}else{pinned.add(id);c.classList.add('on');b.classList.add('pinned');b.setAttribute('aria-label','Unpin chapter')}toc();};});
document.querySelectorAll('.chap .ct').forEach(t=>t.ondblclick=()=>{const i=document.createElement('input');i.value=t.textContent;t.replaceWith(i);i.focus();i.select();const done=()=>{t.textContent=i.value.trim()||t.textContent;i.replaceWith(t);toc()};i.onblur=done;i.onkeydown=e=>{if(e.key==='Enter')i.blur()}});
['1','2','3'].forEach(id=>document.querySelector('.msg[data-id="'+id+'"] .pin').click());
P={w:1280,rv:'B',auto:0,show:0};
/* 5.8a: rail + side chat di lebar sempit. 1280: A rail tetap terbuka, B rail menutup otomatis saat Expand dibuka bila kolom < 620.
   1024: A rail tetap mengambang, B rail jadi panel overlay (Esc / klik luar menutup). */
function sideW(){const s=$('side').classList;return s.contains('open')?(s.contains('wide')?640:380):0}
function setSide(v){const s=$('side').classList;s.toggle('open',v>0);s.toggle('wide',v===640)}
function cap58(){
  const a=$('area').classList,sd=sideW(),open=!a.contains('noins'),ov=a.contains('ovl');
  const col=$('scroll').querySelector('.col').offsetWidth;
  const rail=open?(ov?'overlay':'mengambang'):(P.auto?'tertutup otomatis':'tertutup');
  const note=P.w===1024?'Layar < 1280: rail menjadi panel overlay di atas kolom chat (kolom tidak bergeser). Esc atau klik di luar rail menutupnya; tombol toggle rail membukanya lagi.':('Saat Expand 640 dibuka dan kolom chat < 620 px (diukur dengan rail terbuka), rail menutup otomatis; tombol toggle rail tetap bisa membukanya (kolom menyempit lagi). Expand ditutup → rail dipulihkan bila tadi ditutup otomatis.');
  const nar=col<320?' Batas minimal kolom (±320 px) tidak terpenuhi: tata letak dipadatkan, tidak layak dipakai.':'';
  $('cap58').innerHTML='<b>'+P.w+' px · rail '+rail+' · side chat '+(sd?(sd===640?'Expand 640':sd):'tertutup')+' → kolom chat '+col+' px</b><br>'+note+nar;
}
function meas(){const a=$('area').classList,col=$('scroll').querySelector('.col').offsetWidth;a.toggle('nar',col<320);const t=$('toc').classList;a.toggle('tocb',t.contains('on')&&!t.contains('wide'))}
function sync58(now){
  const a=$('area').classList,B=P.rv==='B',sd=sideW();
  if(B&&P.w===1280){
    if(sd===640&&P.prev!==640&&!a.contains('noins')&&P.w-210-640-282-24-24<620){a.add('noins');P.auto=1}
    else if(sd!==640&&P.auto){a.remove('noins');P.auto=0}
  }else if(P.auto){a.remove('noins');P.auto=0}
  P.prev=sd;a.toggle('ovl',P.w===1024);
  $('insBtn').classList.toggle('on',!a.contains('noins'));
  document.querySelectorAll('.ctl button[data-p]').forEach(b=>{const v=b.dataset.p==='side'?sd:P[b.dataset.p];b.classList.toggle('on',String(v)===b.dataset.v)});
  fit();layoutToc(now);meas();
  if(P.show){$('cap58').classList.add('on');cap58();if(!now)setTimeout(()=>{meas();cap58()},320)}
}
function inst(fn){document.body.classList.add('na');fn();void document.body.offsetWidth;sync58(true);setTimeout(()=>document.body.classList.remove('na'),80)}
document.querySelectorAll('.ctl button[data-p]').forEach(b=>b.onclick=e=>{e.stopPropagation();P.show=1;const k=b.dataset.p,v=b.dataset.v;
  if(k==='side'){if(+v&&!tabs.length){tabs.push({t:'New side chat'});cur=0}render();setSide(+v);sync58()}
  else{P[k]=k==='w'?+v:v;sync58()}});
const PRE={p1b:[1280,'B',640,1],p2b:[1024,'B',380,1],p2b0:[1024,'B',0,1]};
Object.keys(PRE).forEach(id=>$(id).onclick=e=>{e.stopPropagation();const [w,rv,sd,r]=PRE[id];P.show=1;P.auto=0;P.prev=-1;P.w=w;P.rv=rv;
  inst(()=>{render();setSide(sd);$('area').classList.toggle('noins',!r)})});
document.addEventListener('click',e=>{const a=$('area').classList;if(a.contains('ovl')&&!a.contains('noins')&&!e.target.closest('#ins,#insBtn')){a.add('noins');sync58()}});
document.addEventListener('keydown',e=>{const a=$('area').classList;if(e.key==='Escape'&&a.contains('ovl')&&!a.contains('noins')){a.add('noins');sync58()}});
layoutToc();
```
