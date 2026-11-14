# settings-lanjutan

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Settings lanjutan 1 Search settings (`data-st="search"`)
- Settings lanjutan 1 Putar sorotan 1,5 dtk (`data-st="search-fade"`)
- Settings lanjutan 2 ToolList (`data-st="toollist"`)
- Settings lanjutan 3 Daftar MCP (`data-st="mcp"`)
- Settings lanjutan 3 Filter Needs sign-in (`data-st="mcp-filter"`)
- Settings lanjutan 4 Configure (`data-st="configure"`)
- Settings lanjutan 4 Configure › Advanced (`data-st="configure-adv"`)
- Settings lanjutan 5 Daftar kunci (`data-st="keys"`)
- Settings lanjutan 6 Urutan model (grab) (`data-st="order"`)
- Settings lanjutan 6 Tambah model (`data-st="order-add"`)
- Settings lanjutan 7 Pembuat aturan (`data-st="rules"`)
- Settings lanjutan 8 Belum disimpan (`data-st="unsaved"`)
- Settings lanjutan 8 Leave without saving? (`data-st="leave"`)
- Settings lanjutan 9 Ikon subagen (`data-st="icon"`)
- Settings lanjutan 10 Tool activity: Collapsed (`data-st="act-collapsed"`)
- Settings lanjutan 10 Tool activity: Expanded (`data-st="act-expanded"`)

## CSS

```css
:root{--surface-2:#ffffff;--surface-1:#f2f2f7;--surface-0:#e5e5ea;
--text-primary:#000000;--text-secondary:rgba(60,60,67,.75);--text-muted:rgba(60,60,67,.75);
--border:rgba(60,60,67,.29);--border-strong:rgba(60,60,67,.4);--border-stronger:#8e8e93;
--text-accent:#0062cc;--bg-accent:rgba(0,122,255,.12);--border-accent:#007aff;
--text-danger:#bc1b11;--bg-danger:rgba(215,0,21,.12);--border-danger:#d70015;
--text-success:#187034;--bg-success:rgba(52,199,89,.16);--border-success:#34c759;
--text-warning:#a84b00;--bg-warning:rgba(255,149,0,.16);--border-warning:#ff9500;--border-pro:#af52de;--bg-pro:rgba(175,82,222,.14);--text-pro:#8944ab;
--font-sans:"Inter Variable",Inter,system-ui,"Segoe UI",sans-serif;--font-voice:"Source Serif 4",Georgia,"Times New Roman",serif;
--font-mono:"JetBrains Mono",ui-monospace,"Cascadia Code",Consolas,monospace;
--radius:8px;--pad-sm:8px;--pad-md:12px;--pad-lg:16px;--pad-xl:24px;--gap-xs:4px;--gap-sm:8px;--gap-md:12px;--gap-lg:16px;--gap-xl:24px;}
:root{--fill-accent:var(--border-accent);--fill-success:var(--border-success);--fill-primary:var(--text-primary);--on-primary:var(--surface-2);--pg:var(--surface-1);--cd:var(--surface-2);--ease-standard:cubic-bezier(.2,0,0,1)}
:root{--t-neutral:var(--text-secondary);--t-accent:var(--border-accent);--t-success:var(--border-success);--t-warning:var(--border-warning);--t-pro:var(--border-pro)}
@media (prefers-color-scheme: dark){:root:not([data-theme=light]){--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;--border-pro:#bf5af2;--bg-pro:rgba(191,90,242,.2);--text-pro:#da8fff;}}
:root[data-theme=dark]{--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;--border-pro:#bf5af2;--bg-pro:rgba(191,90,242,.2);--text-pro:#da8fff;}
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
@media (prefers-color-scheme: dark){:root:not([data-theme=light]){--pg:var(--surface-2);--cd:var(--surface-1)}}
:root[data-theme=dark]{--pg:var(--surface-2);--cd:var(--surface-1)}
[hidden]{display:none!important}
.vp{position:relative;width:100%;overflow:hidden;border-radius:12px;border:0.5px solid var(--border)}
.app{position:absolute;top:0;left:0;width:1100px;transform-origin:top left;background:var(--surface-1);font-size:14px;color:var(--text-primary)}
.dim{position:relative;background:rgba(0,0,0,.38);display:flex;align-items:flex-start;justify-content:center;padding:40px 0}
.mod{position:relative;width:900px;min-height:600px;background:var(--pg);border-radius:16px;border:0.5px solid var(--border-strong);display:flex;overflow:hidden}
.nav{width:220px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);padding:14px 8px}
.nav h3{font-size:15px;font-weight:500;margin:2px 10px 10px}
.sq{display:flex;align-items:center;gap:6px;height:30px;margin:0 2px 6px;padding:0 8px;border-radius:8px;background:var(--surface-2);border:0.5px solid var(--border-strong);font-size:13px;color:var(--text-muted)}
.sq i{font-size:15px}.sq .q{color:var(--text-primary);flex:1;min-width:0}.sq .kb{font-size:11px;border:0.5px solid var(--border);border-radius:4px;padding:0 4px}
.sq.f{border-color:var(--border-accent);box-shadow:0 0 0 2px var(--bg-accent)}
.grp{font-size:11px;color:var(--text-muted);padding:10px 10px 4px}
.it{position:relative;display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:8px;font-size:13px;color:var(--text-secondary);cursor:pointer}
.it:hover{background:var(--surface-0)}.it.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.it i{font-size:16px}.it .ud{margin-left:auto;width:7px;height:7px;border-radius:50%;background:var(--fill-accent)}
.it.rs{height:auto;min-height:44px;padding:5px 10px;align-items:flex-start}.it.rs i{margin-top:2px}.it.rs .t{display:flex;flex-direction:column;line-height:1.35;min-width:0}.it.rs .t small{font-size:11px;color:var(--text-muted)}
.it.rs mark{background:none;color:var(--text-accent);font-weight:600}
.rsl{display:none}.srch .rsl{display:block}.srch .navl{display:none}
.pn{flex:1;display:flex;flex-direction:column;min-width:0}
.ph{height:52px;flex-shrink:0;display:flex;align-items:center;gap:8px;padding:0 20px;border-bottom:0.5px solid var(--border);font-weight:500}
.ph .x{margin-left:auto;width:28px;height:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.ph .un{margin-left:auto;font-size:12px;font-weight:400;color:var(--text-secondary);display:none;align-items:center;gap:6px}.ph .un::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--fill-accent)}
.dirty .ph .un{display:inline-flex}.dirty .ph .x{margin-left:8px}
.pb{flex:1;padding:4px 20px 20px}
.pane{display:none}.pane.on{display:block}
.gh{font-size:14px;font-weight:600;margin:16px 0 8px;display:flex;align-items:center;gap:8px}.gh small{font-weight:400;font-size:12px;color:var(--text-muted)}.gh .rt{margin-left:auto}
.card{position:relative;background:var(--cd);border:0.5px solid var(--border);border-radius:12px;margin-bottom:12px}
.r{display:flex;align-items:center;gap:10px;padding:9px 14px;border-top:0.5px solid var(--border);font-size:13px;min-height:44px}
.card>.r:first-child{border-top:0}
.r .s{color:var(--text-secondary);font-size:12px}.r .rt{margin-left:auto;display:flex;gap:6px;align-items:center}
.lb{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.lb .s{line-height:1.45;font-size:12px;color:var(--text-secondary)}
.r.hit,.hit{background:var(--bg-accent)}
.r.hit{border-radius:0}.card>.r.hit:first-child{border-radius:12px 12px 0 0}.card>.r.hit:last-child{border-radius:0 0 12px 12px}.card>.r.hit:only-child{border-radius:12px}
@keyframes hl{from{background:var(--bg-accent)}to{background:transparent}}
.hit.fade{animation:hl 1.5s var(--ease-standard) forwards}
button{font-size:12px}
.r button,.ft button,.dlg button{font-size:12px;padding:3px 10px;min-height:28px}
button.pr{background:var(--fill-primary);color:var(--on-primary);border-color:transparent}button.pr:hover{background:var(--fill-primary);opacity:.88}
button.dg{color:var(--text-danger)}
button.ic{width:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-color:transparent;color:var(--text-secondary)}button.ic i{font-size:16px}
.bd{font-size:11px;line-height:18px;padding:0 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary);border:0.5px solid var(--border);white-space:nowrap}
.bd.g{background:var(--bg-success);color:var(--text-success);border-color:transparent}.bd.w{background:var(--bg-warning);color:var(--text-warning);border-color:transparent}.bd.b{background:var(--bg-danger);color:var(--text-danger);border-color:transparent}.bd.a{background:var(--bg-accent);color:var(--text-accent);border-color:transparent}
.dot{width:7px;height:7px;border-radius:50%;flex-shrink:0;background:var(--text-muted)}.dot.g{background:var(--border-success)}.dot.w{background:var(--border-warning)}.dot.b{background:var(--border-danger)}
.chip{font-size:12px;line-height:20px;padding:0 10px;border-radius:99px;background:transparent;color:var(--text-secondary);border:0.5px solid var(--border-strong);cursor:pointer;white-space:nowrap}
.chip.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}.chip b{font-weight:400;color:var(--text-muted);margin-left:4px}.chip.on b{color:inherit}
.sg{display:inline-flex;border:0.5px solid var(--border-strong);border-radius:8px;overflow:hidden;background:var(--surface-2);flex-shrink:0}
.sg button{border:0;border-left:0.5px solid var(--border);border-radius:0;min-height:28px;padding:3px 11px;font-size:12px;color:var(--text-secondary)}.sg button:first-child{border-left:0}
.sg button.on{background:var(--bg-accent);color:var(--text-accent)}
.sg button.a-allow.on{background:var(--bg-success);color:var(--text-success)}.sg button.a-deny.on{background:var(--bg-danger);color:var(--text-danger)}.sg button.a-ask.on{background:var(--bg-warning);color:var(--text-warning)}
.sel{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;min-width:150px;min-height:30px;padding:3px 8px 3px 10px;border:0.5px solid var(--border-strong);border-radius:8px;background:var(--surface-2);font-size:12px;cursor:pointer;white-space:nowrap}.sel i{font-size:14px;color:var(--text-muted)}
.fld{display:flex;align-items:center;gap:6px;min-height:30px;padding:3px 10px;border:0.5px solid var(--border-strong);border-radius:8px;background:var(--surface-2);font-size:12px;color:var(--text-primary);min-width:0}
.fld.mono,.mono{font-family:var(--font-mono)}.fld .ph2{color:var(--text-muted)}.fld.f{border-color:var(--border-accent);box-shadow:0 0 0 2px var(--bg-accent)}.fld i{font-size:14px;color:var(--text-muted)}.fld .gr{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cbx{width:16px;height:16px;border-radius:4px;border:0.5px solid var(--border-stronger);background:var(--surface-2);flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;color:var(--on-primary)}
.cbx.on{background:var(--fill-accent);border-color:var(--fill-accent);color:#fff}.cbx.mx{background:var(--fill-accent);border-color:var(--fill-accent);color:#fff}.cbx i{font-size:12px}
.tg{position:relative;width:32px;height:18px;border-radius:99px;background:var(--border-strong);flex-shrink:0}.tg::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff}.tg.on{background:var(--fill-accent)}.tg.on::after{left:16px}
.note{font-size:12px;color:var(--text-secondary);line-height:1.6;padding:0 14px 12px}.cardn{font-size:12px;color:var(--text-secondary);line-height:1.6;padding:10px 14px 0}
.ft{display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:0.5px solid var(--border)}
.menu{position:absolute;z-index:6;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.2);padding:6px;width:200px;font-size:12px}
.menu .op{display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;border-radius:6px;cursor:pointer}.menu .op:hover,.menu .op.k{background:var(--surface-1)}.menu .op i{font-size:14px;color:var(--text-muted)}.menu .op.dg{color:var(--text-danger)}.menu .op.dg i{color:var(--text-danger)}.menu hr{border:0;border-top:0.5px solid var(--border);margin:4px 0}
.tip{position:absolute;z-index:7;background:var(--fill-primary);color:var(--on-primary);font-size:12px;line-height:1.4;padding:5px 8px;border-radius:6px;max-width:300px}
.toast{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);background:var(--fill-primary);color:var(--on-primary);font-size:12px;padding:8px 12px;border-radius:10px;display:flex;gap:12px;align-items:center;z-index:9}
.ov{display:none;position:absolute;inset:0;z-index:5;background:rgba(0,0,0,.28);align-items:flex-start;justify-content:center;padding-top:60px}.ov.on{display:flex}
.dlg{background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.3);width:480px;overflow:hidden}
.dlg.sm{width:400px}
.dlg h4{margin:0;font-size:15px;font-weight:600;padding:16px 16px 4px}.dlg .sub{font-size:12px;color:var(--text-secondary);padding:0 16px 12px;line-height:1.5}
.dlg .bd2{padding:0 16px 12px}.dlg .ft{background:var(--surface-2);padding:12px 16px}
.vr{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:0.5px solid var(--border)}.vr:first-child{border-top:0}
.vr .nm{width:150px;flex-shrink:0;display:flex;flex-direction:column;line-height:1.35;font-size:13px}.vr .nm code{font:11px var(--font-mono);color:var(--text-muted);background:none;padding:0}
.vr .fld{flex:1}
.adv{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text-secondary);padding:8px 0 4px;cursor:pointer}.adv i{font-size:14px}
.tl{margin:0 14px;border:0.5px solid var(--border);border-radius:8px;background:var(--surface-2);max-height:332px;overflow:hidden;position:relative}
.tl .tg1{display:flex;align-items:center;gap:8px;height:34px;padding:0 10px;font-size:13px;font-weight:500;background:var(--surface-1);border-top:0.5px solid var(--border)}.tl .tg1:first-child{border-top:0}
.tl .tg1 i.cv{font-size:14px;color:var(--text-muted)}.tl .tg1 .cn{font-weight:400;font-size:12px;color:var(--text-muted)}.tl .tg1 .rt{margin-left:auto;display:flex;gap:10px;font-size:12px;font-weight:400;color:var(--text-accent)}
.tl .sgh{font-size:11px;color:var(--text-muted);padding:8px 10px 4px 32px;display:flex}.tl .sgh span{margin-left:auto;color:var(--text-accent)}
.tl .tr{display:flex;align-items:center;gap:8px;height:30px;padding:0 10px 0 32px;font-size:12px}.tl .tr .nm{font:12px var(--font-mono);max-width:210px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tl .tr .ds{color:var(--text-muted);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lt{display:flex;align-items:center;gap:8px;padding:10px 14px}.lt .fld{flex:1}.lt .ct{font-size:12px;color:var(--text-muted);white-space:nowrap}
.mc{display:flex;align-items:center;gap:10px;padding:0 14px;min-height:40px;border-top:0.5px solid var(--border);font-size:13px}.mc .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mc .s{font-size:12px;color:var(--text-muted)}
.ky{display:flex;align-items:center;gap:10px;padding:0 14px;min-height:44px;border-top:0.5px solid var(--border);font-size:13px;position:relative}
.ky .pv{width:28px;height:28px;border-radius:7px;background:var(--surface-1);display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}.ky .lb{gap:0}
.ro{display:flex;align-items:center;gap:10px;height:40px;padding:0 10px 0 6px;border-top:0.5px solid var(--border);font-size:13px;position:relative}.ro:first-child{border-top:0}
.ro .gp{width:22px;height:28px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-muted);cursor:grab;border-radius:6px}.ro .gp i{font-size:16px}.ro .n{width:16px;color:var(--text-muted);font-size:12px;text-align:right}
.ro.gb{background:var(--surface-2);border:1.5px solid var(--border-accent);border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.18);z-index:2;margin:2px -4px}.ro.gb .gp{background:var(--bg-accent);color:var(--text-accent)}
.live{padding:8px 14px;font-size:12px;color:var(--text-secondary);border-top:0.5px solid var(--border);display:flex;gap:6px;align-items:center}.live i{font-size:14px}
.cmb{position:absolute;left:14px;right:14px;z-index:6;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.2);padding:8px}
.cmb .fl{display:flex;gap:6px;margin:8px 0 6px;align-items:center}.cmb .op{display:flex;align-items:center;gap:8px;height:30px;padding:0 8px;border-radius:6px;font-size:12px}.cmb .op.k{background:var(--surface-1)}.cmb .op .bd{margin-left:auto}.cmb .op small{font-size:11px;color:var(--text-muted)}
.ru{display:flex;align-items:center;gap:8px;padding:10px 14px;border-top:0.5px solid var(--border);font-size:12px}.ru:first-child{border-top:0}.ru code{font:12px var(--font-mono);background:none;padding:0}.ru .tx{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-secondary)}.ru .tx code{color:var(--text-primary)}
.bld{padding:12px 14px;display:flex;flex-direction:column;gap:10px}.bld .l{display:flex;gap:8px;align-items:center}
.pvw{border:0.5px solid var(--border);border-radius:8px;background:var(--surface-1);font-size:12px}.pvw .t{padding:7px 10px;color:var(--text-secondary);border-bottom:0.5px solid var(--border);display:flex;gap:6px;align-items:center}
.pvw .m{display:flex;align-items:center;gap:8px;padding:5px 10px;font:12px var(--font-mono)}.pvw .m i{font-size:14px}.pvw .m.y i{color:var(--text-success)}.pvw .m.n{color:var(--text-muted)}.pvw .m.n i{color:var(--text-muted)}
.ig{display:grid;grid-template-columns:repeat(10,28px);gap:4px;justify-content:start}
.ig span{width:28px;height:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:17px;color:var(--text-secondary);cursor:pointer}.ig span:hover{background:var(--surface-1)}
.ig span.on{background:var(--tint-bg);color:var(--tint);box-shadow:inset 0 0 0 1.5px var(--tint)}
.tn{display:flex;gap:10px;align-items:center}.tn span{width:24px;height:24px;border-radius:50%;background:var(--tint);box-shadow:0 0 0 2px var(--surface-2);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:#fff}.tn span.on{box-shadow:0 0 0 2px var(--surface-2),0 0 0 4px var(--tint)}.tn span i{font-size:14px}
.tn small{font-size:11px;color:var(--text-muted);margin-left:4px}
.pvc{display:flex;align-items:center;gap:10px;border:0.5px solid var(--border);border-radius:10px;padding:8px 10px;background:var(--surface-1)}.pvc .ib2{width:32px;height:32px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;font-size:18px;background:var(--tint-bg);color:var(--tint)}
.act{margin:0 14px 12px;border:0.5px solid var(--border);border-radius:10px;background:var(--surface-2);font-size:13px;overflow:hidden}.act .h{display:flex;align-items:center;gap:8px;height:34px;padding:0 12px;color:var(--text-secondary)}.act .h i{font-size:14px;color:var(--text-muted)}.act .h .du{margin-left:auto;font-size:12px;color:var(--text-muted)}
.act .i{display:flex;align-items:center;gap:8px;height:28px;padding:0 12px 0 30px;font-size:12px;color:var(--text-secondary);border-top:0.5px solid var(--border)}.act .i code{font:12px var(--font-mono);background:none;padding:0;color:var(--text-primary)}.act .i i{font-size:14px;color:var(--text-success)}
.act .i .du{margin-left:auto;color:var(--text-muted)}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
```

## HTML

```html
<h2 class="sr-only">Mockup Settings lanjutan Works 14b L0.2: Search settings, ToolList, daftar MCP, dialog Configure, daftar kunci, urutan model, pembuat aturan, penanda belum disimpan, pemilih ikon subagen, Tool activity.</h2>

<div class="ctl" role="group" aria-label="Keadaan Settings lanjutan"><span class="meta">Settings lanjutan</span>
<button type="button" data-st="search">1 Search settings</button>
<button type="button" data-st="search-fade">1 Putar sorotan 1,5 dtk</button>
<button type="button" data-st="toollist">2 ToolList</button>
<button type="button" data-st="mcp">3 Daftar MCP</button>
<button type="button" data-st="mcp-filter">3 Filter Needs sign-in</button>
<button type="button" data-st="configure">4 Configure</button>
<button type="button" data-st="configure-adv">4 Configure › Advanced</button>
<button type="button" data-st="keys">5 Daftar kunci</button>
<button type="button" data-st="order">6 Urutan model (grab)</button>
<button type="button" data-st="order-add">6 Tambah model</button>
<button type="button" data-st="rules">7 Pembuat aturan</button>
<button type="button" data-st="unsaved">8 Belum disimpan</button>
<button type="button" data-st="leave">8 Leave without saving?</button>
<button type="button" data-st="icon">9 Ikon subagen</button>
<button type="button" data-st="act-collapsed">10 Tool activity: Collapsed</button>
<button type="button" data-st="act-expanded">10 Tool activity: Expanded</button>
</div>
<div class="vp" id="vp"><div class="app" id="app"><div class="dim" id="dim"><div class="mod" id="mod">
<nav class="nav" id="nav"><h3>Settings</h3>
<div class="sq" id="sq"><i class="ti ti-search" aria-hidden="true"></i><span class="q" id="sqt">Search settings</span><span class="kb" id="sqk">Ctrl K</span></div>
<div class="rsl" id="rsl" role="listbox" aria-label="Search results">
<div class="grp" id="rsh">3 results</div>
<div class="it rs on" data-go="chat" role="option"><i class="ti ti-message" aria-hidden="true"></i><span class="t"><span><mark>Tool</mark> activity</span><small>Chat</small></span></div>
<div class="it rs" role="option"><i class="ti ti-shield-check" aria-hidden="true"></i><span class="t"><span><mark>Tool</mark> permissions</span><small>Approvals &amp; safety</small></span></div>
<div class="it rs" role="option"><i class="ti ti-users" aria-hidden="true"></i><span class="t"><span>Allowed <mark>tools</mark> per profile</span><small>Subagents</small></span></div>
</div>
<div class="navl" id="navl">
<div class="grp">General</div>
<div class="it" data-p="chat"><i class="ti ti-message" aria-hidden="true"></i>Chat</div>
<div class="it" data-p="personal"><i class="ti ti-user" aria-hidden="true"></i>Personal<span class="ud" id="udot" hidden></span></div>
<div class="it" data-p="other"><i class="ti ti-palette" aria-hidden="true"></i>Appearance</div>
<div class="it" data-p="other"><i class="ti ti-bell" aria-hidden="true"></i>Notifications</div>
<div class="grp">Models</div>
<div class="it" data-p="models"><i class="ti ti-cpu" aria-hidden="true"></i>Models &amp; keys</div>
<div class="it" data-p="other"><i class="ti ti-chart-bar" aria-hidden="true"></i>Usage &amp; budget</div>
<div class="grp">Safety</div>
<div class="it" data-p="approvals"><i class="ti ti-shield-check" aria-hidden="true"></i>Approvals &amp; safety</div>
<div class="it" data-p="other"><i class="ti ti-folder-cog" aria-hidden="true"></i>Access</div>
<div class="grp">Work</div>
<div class="it" data-p="other"><i class="ti ti-bolt" aria-hidden="true"></i>Automations</div>
<div class="it" data-p="sub"><i class="ti ti-users" aria-hidden="true"></i>Subagents</div>
<div class="it" data-p="other"><i class="ti ti-robot" aria-hidden="true"></i>Coding agents</div>
<div class="it" data-p="conn"><i class="ti ti-plug-connected" aria-hidden="true"></i>Connectors</div>
<div class="grp">Devices</div>
<div class="it" data-p="other"><i class="ti ti-browser" aria-hidden="true"></i>Browser &amp; vault</div>
<div class="it" data-p="other"><i class="ti ti-device-mobile" aria-hidden="true"></i>Remote</div>
<div class="it" data-p="other"><i class="ti ti-database" aria-hidden="true"></i>Data &amp; backups</div>
</div></nav>
<div class="pn"><div class="ph"><span id="pht">Chat</span><span class="un">Unsaved changes</span><span class="x"><i class="ti ti-x" aria-hidden="true"></i></span></div>
<div class="pb">

<div class="pane" id="p-chat">
<div class="gh">Messages</div>
<div class="card"><div class="r"><div class="lb"><span>Show timestamps</span><span class="s">Time under each message.</span></div><span class="tg"></span></div>
<div class="r hit" id="tgt"><div class="lb"><span>Tool activity</span><span class="s">Whether the activity list under an answer starts open or closed.</span></div><div class="sg" role="group" aria-label="Tool activity"><button class="on" id="aC">Collapsed</button><button id="aE">Expanded</button></div></div>
<div class="r"><div class="lb"><span>Show reasoning</span><span class="s">“Thought for Ns” above the answer.</span></div><span class="tg on"></span></div></div>
<div id="actPv" hidden><div class="gh">Preview <small>Under an answer, after a run</small></div>
<div class="card" style="padding-top:12px"><div class="act" id="actBox"><div class="h"><i class="ti ti-chevron-right" id="actCv" aria-hidden="true"></i>Ran 3 commands<span class="du">4 s</span></div>
<div id="actIt" hidden><div class="i"><i class="ti ti-check" aria-hidden="true"></i><code>git status</code><span class="du">0.2 s</span></div><div class="i"><i class="ti ti-check" aria-hidden="true"></i><code>pytest -q</code><span class="du">3.4 s</span></div><div class="i"><i class="ti ti-check" aria-hidden="true"></i><code>git diff --stat</code><span class="du">0.3 s</span></div></div></div>
<div class="note" id="actNote"></div></div></div>
</div>

<div class="pane" id="p-sub">
<div class="gh">Profile: Researcher <small>Edit</small></div>
<div class="card"><div class="r"><div class="lb"><span>Name</span></div><div class="fld" style="width:240px">Researcher</div></div>
<div class="r"><div class="lb"><span>Icon</span></div><div class="pvc" style="--tint:var(--t-accent);--tint-bg:var(--bg-accent);padding:3px 8px 3px 4px"><span class="ib2" style="width:26px;height:26px;font-size:16px"><i class="ti ti-microscope" aria-hidden="true"></i></span><span style="font-size:12px">Change…</span></div></div></div>
<div class="gh">Tools</div>
<div class="card" style="padding-bottom:12px"><div class="lt"><div class="fld"><i class="ti ti-search" aria-hidden="true"></i><span class="gr ph2">Search tools…</span></div><span class="sel" style="min-width:0">All<i class="ti ti-chevron-down" aria-hidden="true"></i></span><span class="sel" style="min-width:0"><i class="ti ti-arrows-sort" aria-hidden="true" style="color:var(--text-secondary)"></i>Source<i class="ti ti-chevron-down" aria-hidden="true"></i></span></div>
<div class="tl" id="tl">
<div class="tg1"><i class="cv ti ti-chevron-down" aria-hidden="true"></i><span class="cbx mx"><i class="ti ti-minus" aria-hidden="true"></i></span>Built-in<span class="cn">24 tools</span><span class="rt"><span>Select all</span><span style="color:var(--text-muted)">Clear</span></span></div>
<div class="sgh">Read-only tools <span>Select all</span></div>
<div class="tr"><span class="cbx on"><i class="ti ti-check" aria-hidden="true"></i></span><span class="nm">read_file</span><span class="ds">Read a text file from the workspace</span></div>
<div class="tr"><span class="cbx"></span><span class="nm">list_directory</span><span class="ds">List files and folders in a path</span></div>
<div class="tr"><span class="cbx on"><i class="ti ti-check" aria-hidden="true"></i></span><span class="nm">search_files</span><span class="ds">Find files by name or content</span></div>
<div class="tr"><span class="cbx"></span><span class="nm" id="lng">fetch_url_and_extract_readable_article_text_with_metadata_and_links</span><span class="ds">Download a page and return its main text</span></div>
<div class="sgh">Write tools <span>Select all</span></div>
<div class="tr"><span class="cbx"></span><span class="nm">write_file</span><span class="ds">Create or overwrite a file</span></div>
<div class="tr"><span class="cbx"></span><span class="nm">run_shell</span><span class="ds">Run a command in the shell</span></div>
<div class="tg1"><i class="cv ti ti-chevron-right" aria-hidden="true"></i><span class="cbx"></span>GitHub <span class="bd" style="margin-left:2px">MCP</span><span class="cn">41 tools</span></div>
<div class="tg1"><i class="cv ti ti-chevron-right" aria-hidden="true"></i><span class="cbx on"><i class="ti ti-check" aria-hidden="true"></i></span>Filesystem <span class="bd" style="margin-left:2px">MCP</span><span class="cn">14 tools</span></div>
<div class="tg1"><i class="cv ti ti-chevron-right" aria-hidden="true"></i><span class="cbx"></span>Browser <span class="cn">12 tools</span></div>
</div>
<div class="tip" id="tlTip" style="left:238px;top:220px">fetch_url_and_extract_readable_article_text_with_metadata_and_links</div>
<div class="lt" style="padding-bottom:0"><span class="ct">3 of 113 selected</span><span style="margin-left:auto;font-size:12px;color:var(--text-accent)">Clear all</span></div></div>
</div>

<div class="pane" id="p-conn">
<div class="gh">MCP servers <small>9</small><span class="rt"><button><i class="ti ti-plus" aria-hidden="true"></i> Add server…</button></span></div>
<div class="card"><div class="lt"><div class="fld"><i class="ti ti-search" aria-hidden="true"></i><span class="gr ph2">Search servers…</span></div><span class="ct" id="mcCt">9 of 9</span></div>
<div style="display:flex;gap:6px;padding:0 14px 10px;flex-wrap:wrap" id="mcChips"><span class="chip on" data-f="all">All<b>9</b></span><span class="chip" data-f="g">Connected<b>5</b></span><span class="chip" data-f="w">Needs sign-in<b>2</b></span><span class="chip" data-f="b">Error<b>1</b></span><span class="chip" data-f="p">Pending<b>1</b></span></div>
<div id="mcRows">
<div class="mc" data-k="g"><span class="dot g"></span><span class="nm">Filesystem</span><span class="bd g">Connected</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
<div class="mc" data-k="g"><span class="dot g"></span><span class="nm">GitHub</span><span class="bd g">Connected</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
<div class="mc" data-k="w"><span class="dot w"></span><span class="nm" style="display:flex;flex-direction:column;line-height:1.35;padding:6px 0">Google Drive<span class="s">Sign in to let Works read your files.</span></span><span class="bd w">Needs sign-in</span><button>Sign in</button></div>
<div class="mc" data-k="g"><span class="dot g"></span><span class="nm">Postgres (local)</span><span class="bd g">Connected</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
<div class="mc" data-k="b"><span class="dot b"></span><span class="nm" style="display:flex;flex-direction:column;line-height:1.35;padding:6px 0">Brave Search<span class="s">Could not start: BRAVE_API_KEY is missing.</span></span><span class="bd b">Error</span><button>Configure</button></div>
<div class="mc" data-k="w"><span class="dot w"></span><span class="nm" style="display:flex;flex-direction:column;line-height:1.35;padding:6px 0">Notion<span class="s">Sign in to connect your workspace.</span></span><span class="bd w">Needs sign-in</span><button>Sign in</button></div>
<div class="mc" data-k="p"><span class="dot"></span><span class="nm" style="display:flex;flex-direction:column;line-height:1.35;padding:6px 0">Sentry<span class="s">Starting the server…</span></span><span class="bd">Pending</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
<div class="mc" data-k="g"><span class="dot g"></span><span class="nm">Memory</span><span class="bd g">Connected</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
<div class="mc" data-k="g"><span class="dot g"></span><span class="nm">Time</span><span class="bd g">Connected</span><button class="ic" aria-label="Configure"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
</div></div>
<div class="note" style="padding:0">Rows that are not Connected show a short reason under the name. Connected rows stay one line.</div>
</div>

<div class="pane" id="p-models">
<div class="gh">API keys</div>
<div class="card" id="keysCard"><div class="ky"><span class="pv"><i class="ti ti-key" aria-hidden="true"></i></span><div class="lb"><span>OpenRouter</span><span class="s">Added Nov 2</span></div><span class="mono s" style="font-size:12px;color:var(--text-secondary)">…a3f9</span><button class="ic" aria-label="Key actions" id="k1"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="ky"><span class="pv"><i class="ti ti-key" aria-hidden="true"></i></span><div class="lb"><span>Gemini</span><span class="s">Added Oct 18</span></div><span class="mono s" style="font-size:12px;color:var(--text-secondary)">…7c21</span><button class="ic" aria-label="Key actions"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="ky"><span class="pv"><i class="ti ti-key" aria-hidden="true"></i></span><div class="lb"><span>Groq</span><span class="s">Added Oct 18</span></div><span class="mono s" style="font-size:12px;color:var(--text-secondary)">…09be</span><button class="ic" aria-label="Key actions"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="r" style="min-height:40px"><button><i class="ti ti-plus" aria-hidden="true"></i> Add key…</button></div>
<div class="menu" id="kMenu" style="right:14px;top:50px"><div class="op k"><i class="ti ti-refresh" aria-hidden="true"></i>Replace…</div><hr><div class="op dg"><i class="ti ti-trash" aria-hidden="true"></i>Remove</div></div></div>
<div class="note" style="padding:0 0 12px">Only the last four characters are shown. Keys are stored in the OS vault.</div>
<div id="ordWrap">
<div class="gh">Model order <small>Works tries them top to bottom</small></div>
<div class="card" id="ordCard">
<div class="ro"><span class="gp"><i class="ti ti-grip-vertical" aria-hidden="true"></i></span><span class="n">1</span><span style="flex:1">Claude Sonnet 5.5</span><span class="bd">Vision</span><button class="ic" aria-label="Remove"><i class="ti ti-x" aria-hidden="true"></i></button></div>
<div class="ro" id="roG"><span class="gp"><i class="ti ti-grip-vertical" aria-hidden="true"></i></span><span class="n">2</span><span style="flex:1">Gemini 2.5 Pro</span><span class="bd">Vision</span><button class="ic" aria-label="Remove"><i class="ti ti-x" aria-hidden="true"></i></button></div>
<div class="ro"><span class="gp"><i class="ti ti-grip-vertical" aria-hidden="true"></i></span><span class="n">3</span><span style="flex:1">Llama 3.3 70B</span><span class="bd g">Free</span><button class="ic" aria-label="Remove"><i class="ti ti-x" aria-hidden="true"></i></button></div>
<div class="ro"><span class="gp"><i class="ti ti-grip-vertical" aria-hidden="true"></i></span><span class="n">4</span><span style="flex:1">DeepSeek V3</span><span class="bd g">Free</span><button class="ic" aria-label="Remove"><i class="ti ti-x" aria-hidden="true"></i></button></div>
<div class="live" id="live"><i class="ti ti-info-circle" aria-hidden="true"></i><span id="liveT">Drag the handle, or focus it and press Space to pick up.</span></div>
<div class="r" style="min-height:40px;position:relative"><span class="sel" id="addM" style="min-width:200px;color:var(--text-muted)"><span>Add model…</span><i class="ti ti-chevron-down" aria-hidden="true"></i></span></div>
<div class="cmb" id="cmb" style="top:248px" hidden><div class="fld f"><i class="ti ti-search" aria-hidden="true"></i><span class="gr">gem</span></div>
<div class="fl"><span class="chip">Free</span><span class="chip">Paid</span><span class="chip on">Vision</span><span style="margin-left:auto;font-size:11px;color:var(--text-muted)">3 models</span></div>
<div class="op k">Gemini 2.5 Flash <small>OpenRouter</small><span class="bd g">Free</span></div><div class="op">Gemini 2.5 Pro <small>already added</small><span class="bd">Added</span></div><div class="op">Gemini 3 Pro Preview <small>Google</small><span class="bd">Paid</span></div></div>
</div><div id="cmbSp" style="height:170px" hidden></div></div>
</div>

<div class="pane" id="p-approvals">
<div class="gh">Command rules <small>Checked top to bottom; first match wins</small></div>
<div class="card"><div class="ru"><div class="sg"><button class="a-allow on">Allow</button><button class="a-ask">Ask</button><button class="a-deny">Deny</button></div><span class="tx">Command starts with <code>git status</code></span><button class="ic" aria-label="Rule actions"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="ru"><div class="sg"><button class="a-allow">Allow</button><button class="a-ask on">Ask</button><button class="a-deny">Deny</button></div><span class="tx">Command starts with <code>git push</code></span><button class="ic" aria-label="Rule actions"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="ru"><div class="sg"><button class="a-allow">Allow</button><button class="a-ask">Ask</button><button class="a-deny on">Deny</button></div><span class="tx">Command contains <code>rm -rf /</code></span><button class="ic" aria-label="Rule actions"><i class="ti ti-dots" aria-hidden="true"></i></button></div></div>
<div class="gh">New rule</div>
<div class="card"><div class="bld"><div class="l"><div class="sg"><button class="a-allow">Allow</button><button class="a-ask on">Ask</button><button class="a-deny">Deny</button></div><span class="sel" style="min-width:170px">Command starts with<i class="ti ti-chevron-down" aria-hidden="true"></i></span><div class="fld mono f" style="flex:1">npm run<span style="width:1px;height:14px;background:var(--text-primary)"></span></div></div>
<div class="pvw"><div class="t"><i class="ti ti-eye" aria-hidden="true"></i>Would match 3 of your last 50 commands</div>
<div class="m y"><i class="ti ti-check" aria-hidden="true"></i>npm run build</div><div class="m y"><i class="ti ti-check" aria-hidden="true"></i>npm run test -- --watch</div><div class="m y"><i class="ti ti-check" aria-hidden="true"></i>npm run lint</div>
<div class="m n"><i class="ti ti-minus" aria-hidden="true"></i>npm install</div><div class="m n"><i class="ti ti-minus" aria-hidden="true"></i>pnpm run build</div></div></div>
<div class="adv" style="padding:0"><i class="ti ti-chevron-right" aria-hidden="true"></i>Advanced<span style="margin-left:auto;display:flex;gap:6px;align-items:center"><span style="color:var(--text-muted)">Matches as a pattern instead</span><button><i class="ti ti-code" aria-hidden="true"></i> Edit as regex</button></span></div>
<div class="ft"><button>Cancel</button><button class="pr">Add rule</button></div></div>
</div>

<div class="pane" id="p-personal">
<div class="gh">About you</div>
<div class="card"><div class="r"><div class="lb"><span>Name</span><span class="s">Used in greetings.</span></div><div class="fld" id="pName" style="width:220px">Rafi</div></div>
<div class="r"><div class="lb"><span>Response language</span></div><span class="sel">English<i class="ti ti-chevron-down" aria-hidden="true"></i></span></div>
<div class="r" style="align-items:flex-start;flex-direction:column"><div class="lb"><span>Instructions for Works</span><span class="s">Added to every chat.</span></div><div class="fld" style="width:100%;min-height:64px;align-items:flex-start;padding-top:8px;line-height:1.5">Keep answers short. Prefer Indonesian for notes and English for code.</div></div>
<div class="ft" id="pFt"><button>Cancel</button><button class="pr">Save</button></div></div>
</div>

<div class="pane" id="p-other"><div class="note" style="padding:12px 0">This pane keeps its current content.</div></div>
</div></div>

<div class="ov" id="ovConf"><div class="dlg"><h4>Configure GitHub</h4><div class="sub">Works passes these values to the server when it starts. Secrets are stored in the OS vault and never shown again.</div>
<div class="bd2"><div class="vr"><span class="nm">Access token<code>GITHUB_TOKEN</code></span><div class="fld mono"><span class="gr">••••••••••••••••</span><i class="ti ti-eye-off" aria-hidden="true"></i></div><span class="bd g">Set</span></div>
<div class="vr"><span class="nm">Default owner<code>GITHUB_OWNER</code></span><div class="fld"><span class="gr">rafiraharja19</span></div><span class="bd g">Set</span></div>
<div class="vr"><span class="nm">API host<code>GITHUB_HOST</code></span><div class="fld"><span class="gr ph2">https://api.github.com</span></div><span class="bd w">Missing</span></div>
<div id="advWrap"><div class="adv" id="advT"><i class="ti ti-chevron-right" id="advCv" aria-hidden="true"></i>Advanced</div>
<div id="advB" hidden><div class="vr"><span class="nm">Request timeout<code>GITHUB_TIMEOUT_MS</code></span><div class="fld mono"><span class="gr">30000</span></div><span class="bd g">Set</span><button class="dg">Remove</button></div>
<div class="vr"><span class="nm">Custom variable<code>HTTPS_PROXY</code></span><div class="fld mono"><span class="gr">••••••••</span><i class="ti ti-eye-off" aria-hidden="true"></i></div><span class="bd g">Set</span><button class="dg">Remove</button></div>
<div class="vr" style="border-top:0"><button><i class="ti ti-plus" aria-hidden="true"></i> Add variable…</button></div></div></div></div>
<div class="ft"><button>Cancel</button><button class="pr">Save</button></div></div></div>

<div class="ov" id="ovLeave"><div class="dlg sm"><h4>Leave without saving?</h4><div class="sub">You changed Personal. If you leave now, those changes are lost.</div><div class="ft"><button>Keep editing</button><button class="pr dg" style="color:#fff;background:var(--border-danger)">Discard changes</button></div></div></div>

<div class="ov" id="ovIcon"><div class="dlg" style="width:420px"><h4>Choose icon</h4><div class="sub">Shown on the subagent card and in the profile list.</div>
<div class="bd2" id="icBody" style="--tint:var(--t-accent);--tint-bg:var(--bg-accent)"><div class="ig" id="ig"></div>
<div style="font-size:12px;color:var(--text-secondary);margin:14px 0 8px">Tint</div>
<div class="tn" id="tn"><span data-bg="surface-1" style="--tint:var(--t-neutral)" data-bg="surface-1" aria-label="Neutral"></span><span class="on" style="--tint:var(--t-accent)" data-bg="bg-accent" aria-label="Blue"></span><span style="--tint:var(--t-success)" data-bg="bg-success" aria-label="Green"></span><span style="--tint:var(--t-warning)" data-bg="bg-warning" aria-label="Orange"></span><span style="--tint:var(--t-pro)" data-bg="bg-pro" aria-label="Violet"></span></div>
<div class="pvc" style="margin-top:14px"><span class="ib2"><i class="ti ti-microscope" aria-hidden="true" id="icPv"></i></span><div class="lb"><span style="font-size:13px">Researcher</span><span class="s" style="font-size:12px;color:var(--text-secondary)">Preview on the Session rail</span></div></div></div>
<div class="ft"><button>Cancel</button><button class="pr">Done</button></div></div></div>
<div class="toast" id="toast" hidden>Saved<span style="text-decoration:underline">Undo</span></div>
</div></div></div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round($('app').offsetHeight*s)+'px';}
window.addEventListener('resize',fit);
const IC='robot brain bulb code terminal-2 bug search world file-text folder database chart-bar calendar mail message pencil shield-check lock key bolt flask microscope book palette photo music video map-pin compass rocket tool settings cpu cloud package git-branch checklist clock bell star heart flag bookmark user home writing language calculator receipt shopping-cart'.split(' ');
$('ig').innerHTML=IC.map(n=>'<span'+(n==='microscope'?' class="on"':'')+' data-i="'+n+'" aria-label="'+n+'"><i class="ti ti-'+n+'" aria-hidden="true"></i></span>').join('');
$('ig').onclick=e=>{const s=e.target.closest('span');if(!s)return;document.querySelectorAll('#ig .on').forEach(x=>x.classList.remove('on'));s.classList.add('on');$('icPv').className='ti ti-'+s.dataset.i};
$('tn').onclick=e=>{const s=e.target.closest('span');if(!s)return;document.querySelectorAll('#tn .on').forEach(x=>x.classList.remove('on'));s.classList.add('on');const b=$('icBody');b.style.setProperty('--tint',s.style.getPropertyValue('--tint'));b.style.setProperty('--tint-bg','var(--'+s.dataset.bg+')')};
const PANE={chat:'Chat',sub:'Subagents',conn:'Connectors',models:'Models & keys',approvals:'Approvals & safety',personal:'Personal',other:'Appearance'};
function nav(p){document.querySelectorAll('.pane').forEach(x=>x.classList.toggle('on',x.id==='p-'+p));$('pht').textContent=PANE[p];document.querySelectorAll('#navl .it').forEach(x=>x.classList.toggle('on',x.dataset.p===p&&!(p==='other'&&x.textContent.trim()!=='Appearance')))}
function reset(){['ovConf','ovLeave','ovIcon'].forEach(i=>$(i).classList.remove('on'));$('mod').classList.remove('srch','dirty');$('nav').classList.remove('srch');$('sq').classList.remove('f');$('sqt').textContent='Search settings';$('sqt').style.color='';$('sqk').hidden=false;
$('tgt').classList.remove('hit','fade');$('tlTip').hidden=true;$('kMenu').hidden=true;$('cmb').hidden=true;$('cmbSp').hidden=true;$('live').querySelector('span').textContent='Drag the handle, or focus it and press Space to pick up.';$('roG').classList.remove('gb');$('actPv').hidden=true;$('toast').hidden=true;$('udot').hidden=true;$('pName').textContent='Rafi';$('advB').hidden=true;$('advCv').className='ti ti-chevron-right';$('pFt').style.display='';$('ovConf').querySelector('.dlg').style.marginTop=''}
function act(ex){$('aC').classList.toggle('on',!ex);$('aE').classList.toggle('on',ex);$('actPv').hidden=false;$('actIt').hidden=!ex;$('actCv').className='ti ti-chevron-'+(ex?'down':'right');$('actNote').textContent=ex?'Expanded: the list is open as soon as the run finishes.':'Collapsed: only the summary line shows. Click it to open. Errors always stay open.'}
function setMc(f){document.querySelectorAll('#mcChips .chip').forEach(c=>c.classList.toggle('on',c.dataset.f===f));let n=0;document.querySelectorAll('#mcRows .mc').forEach(r=>{const v=f==='all'||r.dataset.k===f;r.hidden=!v;if(v)n++});$('mcCt').textContent=n+' of 9'}
$('mcChips').onclick=e=>{const c=e.target.closest('.chip');if(c)setMc(c.dataset.f)};
$('advT').onclick=()=>{const o=$('advB').hidden;$('advB').hidden=!o;$('advCv').className='ti ti-chevron-'+(o?'down':'right');fit()};
const ST={
search(){$('nav').classList.add('srch');$('sq').classList.add('f');$('sqt').textContent='tool';$('sqk').hidden=true;nav('chat');$('tgt').classList.add('hit')},
'search-fade'(){ST.search();$('tgt').classList.add('fade');$('tgt').classList.remove('hit');void $('tgt').offsetWidth;$('tgt').classList.add('hit','fade')},
toollist(){nav('sub');$('tlTip').hidden=false},
mcp(){nav('conn');setMc('all')},
'mcp-filter'(){nav('conn');setMc('w')},
configure(){nav('conn');$('ovConf').classList.add('on')},
'configure-adv'(){nav('conn');$('ovConf').classList.add('on');$('advB').hidden=false;$('advCv').className='ti ti-chevron-down'},
keys(){nav('models');$('kMenu').hidden=false;$('ordWrap').hidden=false},
order(){nav('models');$('roG').classList.add('gb');$('live').querySelector('span').textContent='Picked up Gemini 2.5 Pro, position 2 of 4. Use ↑ ↓ to move, Space to drop, Esc to cancel.';$('kMenu').hidden=true},
'order-add'(){nav('models');$('kMenu').hidden=true;$('cmb').hidden=false;$('cmbSp').hidden=false},
rules(){nav('approvals')},
unsaved(){nav('personal');$('mod').classList.add('dirty');$('udot').hidden=false;$('pName').textContent='Rafi Raharja'},
leave(){ST.unsaved();$('ovLeave').classList.add('on')},
icon(){nav('sub');$('ovIcon').classList.add('on')},
'act-collapsed'(){nav('chat');act(false)},
'act-expanded'(){nav('chat');act(true)}};
function pick(k){reset();ST[k]();document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x.dataset.st===k));fit();setTimeout(fit,60)}
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>pick(b.dataset.st));
document.querySelectorAll('#navl .it').forEach(i=>i.onclick=()=>{if($('mod').classList.contains('dirty')&&i.dataset.p!=='personal'){$('ovLeave').classList.add('on');return}nav(i.dataset.p)});
$('aC').onclick=()=>act(false);$('aE').onclick=()=>act(true);
pick('search');
```
