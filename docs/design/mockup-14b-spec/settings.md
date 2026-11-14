# settings

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Appearance Awal (`data-st="appearance-awal"`)
- Appearance Bagian Code (`data-st="appearance-kode"`)
- Appearance Tema terang terbuka (`data-st="appearance-tema-terang"`)
- Appearance Tema gelap terbuka (`data-st="appearance-tema-gelap"`)
- Appearance Interface font terbuka (`data-st="appearance-font-interfaz"`)
- Appearance Response font terbuka (`data-st="appearance-font-respons"`)
- Appearance Code font size terbuka (`data-st="appearance-font-ukuran-kode"`)
- Appearance Code font terbuka (`data-st="appearance-font-kode"`)
- Appearance Sorotan baris (`data-st="appearance-sorotan"`)
- Appearance Pane penuh (`data-st="appearance-penuh"`)
- Notifications Awal (`data-st="notif-awal"`)
- Notifications Jenis (`data-st="notif-jenis"`)
- Notifications Desktop mati (`data-st="notif-mati"`)
- Notifications Jam tenang aktif (`data-st="notif-jam-tenang"`)
- Notifications Tersimpan (toast) (`data-st="notif-tersimpan"`)
- Notifications Pane penuh (`data-st="notif-penuh"`)
- Notifications Desktop mati, penuh (`data-st="notif-mati-penuh"`)
- Notifications Jam tenang, penuh (`data-st="notif-jam-tenang-penuh"`)
- Diagnostics / Developer Diagnostics awal (`data-st="diag-awal"`)
- Diagnostics / Developer Diagnostics penuh (`data-st="diag-penuh"`)
- Diagnostics / Developer Developer nyala (`data-st="dev-nyala"`)
- Diagnostics / Developer Developer penuh (`data-st="dev-penuh"`)
- Diagnostics / Developer Kompresi mati (`data-st="dev-kompresi-mati"`)
- Diagnostics / Developer Kompresi bayangan (`data-st="dev-kompresi-bayangan"`)
- Diagnostics / Developer Kompresi aktif (`data-st="dev-kompresi-aktif"`)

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
:root{--fill-accent:var(--border-accent);--fill-success:var(--border-success);--fill-primary:var(--text-primary);--on-primary:var(--surface-2)}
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
.app{position:absolute;top:0;left:0;width:1100px;height:700px;transform-origin:top left;background:var(--surface-1);font-size:14px;color:var(--text-primary)}
.dim{position:absolute;inset:0;background:rgba(0,0,0,.38);display:flex;align-items:center;justify-content:center}
.mod{width:900px;height:600px;background:var(--surface-2);border-radius:16px;border:0.5px solid var(--border-strong);display:flex;overflow:hidden}
.nav{width:220px;background:var(--surface-1);border-right:0.5px solid var(--border);padding:14px 8px;overflow-y:auto}
.nav h3{font-size:15px;font-weight:500;margin:2px 10px 12px}
.grp{font-size:11px;color:var(--text-muted);padding:10px 10px 4px}
.it{display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:8px;font-size:13px;color:var(--text-secondary);cursor:pointer}
.it:hover{background:var(--surface-0)}.it.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.it i{font-size:16px}.new{margin-left:auto;font-size:10px;padding:0 6px;border-radius:99px;background:var(--bg-accent);color:var(--text-accent)}
.pn{flex:1;display:flex;flex-direction:column;min-width:0}
.ph{height:52px;display:flex;align-items:center;padding:0 20px;border-bottom:0.5px solid var(--border);font-weight:500}
.ph .x{margin-left:auto;width:28px;height:28px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.pb{flex:1;overflow-y:auto;padding:16px 20px}
.pane{display:none}.pane.on{display:block}
.card{border:0.5px solid var(--border);border-radius:12px;margin-bottom:12px}
.ch{padding:10px 14px;font-size:13px;font-weight:500;display:flex;align-items:center;gap:8px}
.ch small{font-weight:400;color:var(--text-muted);font-size:12px}
.r{display:flex;align-items:center;gap:10px;padding:9px 14px;border-top:0.5px solid var(--border);font-size:13px}
.r .s{color:var(--text-secondary);font-size:12px}
.r .rt{margin-left:auto;display:flex;gap:6px;align-items:center}
.r button,.ch button{font-size:12px;padding:3px 10px}
.bd{font-size:11px;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary);border:0.5px solid var(--border)}.bd.g{background:var(--bg-success);color:var(--text-success);border-color:transparent}.bd.w{background:var(--bg-warning);color:var(--text-warning);border-color:transparent}.bd.b{background:var(--bg-danger);color:var(--text-danger);border-color:transparent}.r.wrap{flex-wrap:wrap}.r.wrap .ds{flex-basis:100%;font-size:12px;color:var(--text-secondary)}.r .mono{font-family:var(--font-mono)}.tg{width:32px;height:18px;border-radius:99px;background:var(--border-strong);position:relative;cursor:pointer;flex-shrink:0;transition:background .15s}
.tg::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
.tg.on{background:var(--fill-accent)}.tg.on::after{left:16px}
.chip{font-size:11px;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary);border:0.5px solid var(--border);cursor:pointer}
.chip.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.note{font-size:12px;color:var(--text-secondary);line-height:1.6;padding:0 14px 12px}
.warn{margin:0 14px 12px;padding:8px 10px;border-radius:8px;background:var(--bg-warning);color:var(--text-warning);font-size:12px;line-height:1.5}
.toast{display:none;position:absolute;bottom:24px;left:50%;transform:translateX(-50%);background:var(--fill-primary);color:var(--on-primary);font-size:12px;padding:8px 12px;border-radius:10px;gap:12px;align-items:center}
.toast.on{display:flex}.toast span.u{text-decoration:underline;cursor:pointer}
.bar{height:6px;border-radius:3px;background:var(--surface-1);overflow:hidden;flex:1}.bar span{display:block;height:100%;background:var(--fill-success)}
.pb{position:relative}.card>.r:first-child{border-top:0}.rt.rel{position:relative}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
.sec{font-size:12px;font-weight:500;color:var(--text-muted);padding:2px 4px 6px}
.lb{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.lb .s{line-height:1.45}
.sg{display:inline-flex;border:0.5px solid var(--border-strong);border-radius:8px;overflow:hidden;background:var(--surface-2);flex-shrink:0}
.sg button{border:0;border-left:0.5px solid var(--border);border-radius:0;min-height:28px;padding:3px 11px;font-size:12px;color:var(--text-secondary)}
.sg button:first-child{border-left:0}
.sg button.on{background:var(--bg-accent);color:var(--text-accent)}
.sg.ic button{padding:3px 10px}.sg.ic i{font-size:16px;vertical-align:-3px}
.sel{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;min-width:160px;min-height:30px;padding:3px 8px 3px 10px;border:0.5px solid var(--border-strong);border-radius:8px;background:var(--surface-2);font-size:12px;cursor:pointer}
.sel i{font-size:14px;color:var(--text-muted)}.sel .sw{width:12px;height:12px;border-radius:3px;border:0.5px solid var(--border-strong);flex-shrink:0}
.sel .v{margin-right:auto}
.sel.t{min-width:0;width:76px;font-variant-numeric:tabular-nums}
.fld{width:200px;min-height:30px!important;padding:3px 10px!important;font-size:12px}
.fld.bad{border-color:var(--border-danger)!important;background:var(--bg-danger)!important}
.err{font-size:12px;color:var(--text-danger);line-height:1.5;padding:0 14px 10px;display:none}.err.on{display:block}
.pop{position:absolute;z-index:6;top:calc(100% + 4px);right:0;width:250px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.2);padding:6px;display:none;text-align:left}
.pop.on{display:block}
.pop .q{display:flex;align-items:center;gap:6px;padding:0 8px;height:30px;border-radius:8px;background:var(--surface-1);color:var(--text-muted);font-size:12px;margin-bottom:4px}
.pop .list{max-height:196px;overflow-y:auto}
.pop .op{display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;border-radius:6px;font-size:12px;cursor:pointer;color:var(--text-primary)}
.pop .op:hover{background:var(--surface-1)}
.pop .op i{margin-left:auto;color:var(--text-accent);visibility:hidden;font-size:14px}.pop .op.on i{visibility:visible}
.cp{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 14px 12px}
.cpn{border:0.5px solid var(--border-strong);border-radius:8px;overflow:hidden;font:12px/1.6 var(--font-mono)}
.cpn .cap{display:block;font:11px var(--font-sans);padding:5px 10px;border-bottom:0.5px solid var(--border-strong)}
.cpn .ln{display:flex;white-space:pre;padding-right:8px}.cpn .no{width:34px;text-align:right;padding-right:10px;flex-shrink:0;user-select:none}
.cpn .cd{padding:4px 0}
.cl{background:#ffffff;color:#14181f;--no:#666666;--k:#8100c2;--f:#0051c2;--s:#007900;--p:#b34a00;--c:#666666;--ad:#e7f4e7;--rm:#feeeef;--tad:#cae8ce;--trm:#f7d0d8;--mka:#208635;--mkr:#b7214c}
.cd2{background:#191919;color:#eaecf0;--no:#999999;--k:#d28cf6;--f:#70b8ff;--s:#9be963;--p:#fbad60;--c:#999999;--ad:#253a24;--rm:#2e1f1e;--tad:#28592c;--trm:#772332;--mka:#36ad42;--mkr:#ff707b}
.cpn .p{color:var(--p)}.cpn .tk{border-radius:3px}.cpn .rm .tk{background:var(--trm)}.cpn .ad .tk{background:var(--tad)}
.cpn .ln{position:relative}.cpn .ln.rm::before,.cpn .ln.ad::before{content:'';position:absolute;left:0;top:0;bottom:0;width:6px}
.cpn .ln.rm::before{background:repeating-linear-gradient(135deg,var(--mkr) 0 2px,transparent 2px 4px)}.cpn .ln.ad::before{background:var(--mka)}
.cp2{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px 14px}.cp2 .col{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0}.cp2 .sel{width:100%}.cp2 .pop{right:auto;left:0;width:100%;top:60px}.cpn .s{color:var(--s)}
.cp2 .col>.cn{font-size:12px;color:var(--text-secondary)}
.pop .list{max-height:236px;scrollbar-width:thin}
.pw{position:relative;display:inline-block}.pw .pop{width:100%;min-width:200px}.pw .pop.up{top:auto;bottom:calc(100% + 4px)}.pop .op small{margin-left:6px;font:11px var(--font-sans);color:var(--text-muted)}
.cpn .no{color:var(--no)}.cpn .k{color:var(--k)}.cpn .s2{color:var(--s)}.cpn .f{color:var(--f)}.cpn .c{color:var(--c)}
.cpn .ad{background:var(--ad)}.cpn .rm{background:var(--rm)}
.hlw{display:none}.hlon .hlw{display:block}.hlw .cd2{display:none}
:root[data-theme=dark] .hlw .cl{display:none}:root[data-theme=dark] .hlw .cd2{display:block}
@media (prefers-color-scheme: dark){:root:not([data-theme=light]) .hlw .cl{display:none}:root:not([data-theme=light]) .hlw .cd2{display:block}}
.cl{--hl:rgba(0,98,204,.09);--acc:#007aff}.cd2{--hl:rgba(77,163,255,.16);--acc:#0a84ff}
.cpn .ln.h{background:var(--hl)}.hlw .cpn .ln.h{box-shadow:inset 2px 0 0 var(--acc)}
.hlw .cpn .ln{height:20px;line-height:20px}.hlw .cp2 .col{gap:6px}.hlw .cp2{grid-template-columns:1fr}
.hlcap{font-size:12px;color:var(--text-secondary);padding:12px 14px 0;line-height:1.5}
.dep{transition:opacity .15s}.off .dep{opacity:.4;pointer-events:none}
.times{display:none}.times.on{display:flex}
.gl{font-size:11px;color:var(--text-muted);padding:8px 14px 6px;border-top:0.5px solid var(--border)}
.toast i{font-size:14px}
.full .mod{height:auto}.full .pb{overflow:visible;flex:none}.full .dim{position:relative;padding:40px 0}.full .app{height:auto}
```

## HTML

```html
<h2 class="sr-only">Mockup Settings modal Works 14b: pane ditata ulang, akses di luar folder, preferensi yang diingat, model tanpa JSON, budget di Usage, pane Automations, dan toggle Developer mode.</h2>

<div class="ctl" role="group" aria-label="Keadaan pane Appearance"><span class="meta">Appearance</span>
<button type="button" data-st="appearance-awal">Awal</button><button type="button" data-st="appearance-kode">Bagian Code</button><button type="button" data-st="appearance-tema-terang">Tema terang terbuka</button><button type="button" data-st="appearance-tema-gelap">Tema gelap terbuka</button><button type="button" data-st="appearance-font-interfaz">Interface font terbuka</button><button type="button" data-st="appearance-font-respons">Response font terbuka</button><button type="button" data-st="appearance-font-ukuran-kode">Code font size terbuka</button><button type="button" data-st="appearance-font-kode">Code font terbuka</button><button type="button" data-st="appearance-sorotan">Sorotan baris</button><button type="button" data-st="appearance-penuh">Pane penuh</button></div>
<div class="ctl" role="group" aria-label="Keadaan pane Notifications"><span class="meta">Notifications</span>
<button type="button" data-st="notif-awal">Awal</button><button type="button" data-st="notif-jenis">Jenis</button><button type="button" data-st="notif-mati">Desktop mati</button><button type="button" data-st="notif-jam-tenang">Jam tenang aktif</button><button type="button" data-st="notif-tersimpan">Tersimpan (toast)</button><button type="button" data-st="notif-penuh">Pane penuh</button><button type="button" data-st="notif-mati-penuh">Desktop mati, penuh</button><button type="button" data-st="notif-jam-tenang-penuh">Jam tenang, penuh</button></div>
<div class="vp" id="vp"><div class="app" id="app">
<div style="padding:20px 40px;color:var(--text-muted)">Chat tetap terlihat di belakang modal…</div>
<div class="dim"><div class="mod">
<nav class="nav">
<h3>Settings</h3>
<div class="grp">General</div>
<div class="it" data-p="appearance"><i class="ti ti-palette" aria-hidden="true"></i>Appearance</div>
<div class="it" data-p="notifications"><i class="ti ti-bell" aria-hidden="true"></i>Notifications<span class="new">New</span></div>
<div class="it" data-p="personal"><i class="ti ti-user" aria-hidden="true"></i>Personal</div>
<div class="grp">Models</div>
<div class="it on" data-p="models"><i class="ti ti-cpu" aria-hidden="true"></i>Models &amp; keys</div>
<div class="it" data-p="usage"><i class="ti ti-chart-bar" aria-hidden="true"></i>Usage &amp; budget</div>
<div class="grp">Safety</div>
<div class="it" data-p="approvals"><i class="ti ti-shield-check" aria-hidden="true"></i>Approvals &amp; safety</div>
<div class="it" data-p="access"><i class="ti ti-folder-cog" aria-hidden="true"></i>Access</div>
<div class="grp">Work</div>
<div class="it" data-p="auto"><i class="ti ti-bolt" aria-hidden="true"></i>Automations<span class="new">New</span></div>
<div class="it" data-p="sub"><i class="ti ti-users" aria-hidden="true"></i>Subagents</div>
<div class="it" data-p="ext"><i class="ti ti-robot" aria-hidden="true"></i>Coding agents</div>
<div class="it" data-p="conn"><i class="ti ti-plug-connected" aria-hidden="true"></i>Connectors</div>
<div class="grp">Devices</div>
<div class="it" data-p="browser"><i class="ti ti-browser" aria-hidden="true"></i>Browser &amp; vault</div>
<div class="it" data-p="remote"><i class="ti ti-device-mobile" aria-hidden="true"></i>Remote</div>
<div class="it" data-p="data"><i class="ti ti-database" aria-hidden="true"></i>Data &amp; backups</div>
<div class="it" data-p="diag"><i class="ti ti-stethoscope" aria-hidden="true"></i>Diagnostics</div>
<div class="it" data-p="dev" id="devItem" style="display:none"><i class="ti ti-code" aria-hidden="true"></i>Developer</div>
</nav>
<section class="pn">
<div class="ph"><span id="phT">Models &amp; keys</span><span class="x"><i class="ti ti-x" aria-hidden="true"></i></span></div>
<div class="pb">

<div class="pane on" id="p-models">
<div class="card"><div class="ch">Providers<small>· 3 connected</small><button style="margin-left:auto">Add provider</button></div>
<div class="r"><span class="dot" style="background:var(--text-success)"></span>Google Gemini<span class="s">2 keys · rotates on limit</span><span class="rt"><button>Edit</button></span></div>
<div class="r"><span class="dot" style="background:var(--text-success)"></span>Groq<span class="s">1 key</span><span class="rt"><button>Edit</button></span></div>
<div class="r"><span class="dot" style="background:var(--text-danger)"></span>Anthropic<span class="s" style="color:var(--text-danger)">Key rejected. Replace it to use Claude models.</span><span class="rt"><button>Replace key</button></span></div>
</div>
<div class="card"><div class="ch">Gemini 2.5 Pro<small>· Google</small></div>
<div class="note" style="padding-top:0">What this model can do (was a JSON field). Click to toggle.</div>
<div style="display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 12px">
<span class="chip on">Tools</span><span class="chip on">Vision</span><span class="chip on">Reasoning</span><span class="chip on">Long context · 1M</span><span class="chip">Audio input</span><span class="chip">Image output</span></div></div>
<div class="card"><div class="ch">Roles<small>· which model does what</small></div>
<div class="r">Chat<span class="rt"><span class="chip on">Gemini 2.5 Pro</span></span></div>
<div class="r">Fast tasks and titles<span class="rt"><span class="chip on">Gemini 3.1 Flash</span></span></div>
<div class="r">Risk check (Auto mode)<span class="rt"><span class="chip on">GPT-OSS 120B</span></span></div></div>
</div>

<div class="pane" id="p-usage">
<div class="card"><div class="ch">This month<small>· Oct 2026</small></div>
<div class="r">Spent<span class="rt" style="font-variant-numeric:tabular-nums">$4.12 of $10.00</span></div>
<div class="r"><span class="bar"><span style="width:41%"></span></span></div></div>
<div class="card"><div class="ch">Budget<small>· moved here from Data</small></div>
<div class="r">Per task<span class="s">stop and ask when reached</span><span class="rt"><span class="chip on">50k tokens</span></span></div>
<div class="r">Per month<span class="rt"><span class="chip on">$10.00</span></span></div></div>
<div class="card"><div class="ch">By model</div>
<div class="r">Gemini 2.5 Pro<span class="s">Google</span><span class="rt" style="font-variant-numeric:tabular-nums">812 requests · $3.40</span></div>
<div class="r">Gemini 3.1 Flash<span class="s">Google</span><span class="rt" style="font-variant-numeric:tabular-nums">2,104 requests · $0.61</span></div>
<div class="r">GPT-OSS 120B<span class="s">Groq</span><span class="rt" style="font-variant-numeric:tabular-nums">340 requests · $0.11</span></div></div>
</div>

<div class="pane" id="p-access">
<div class="card"><div class="ch">Allowed folders<button style="margin-left:auto">Add folder</button></div>
<div class="r"><i class="ti ti-folder" aria-hidden="true"></i>Works-AI-Agent<span class="s">D:\VSCode</span><span class="rt"><span class="chip on">Read and write</span></span></div>
<div class="r"><i class="ti ti-folder" aria-hidden="true"></i>Docs<span class="s">D:\</span><span class="rt"><span class="chip">Read only</span></span></div></div>
<div class="card"><div class="ch">Outside allowed folders<span class="new" style="margin-left:0">New</span><span class="tg" id="outTg" style="margin-left:auto"></span></div>
<div class="note">When on, Works can ask to read a file outside your folders. Every request shows a card first. Writing outside your folders is never allowed.</div>
<div class="warn" id="outWarn" style="display:none">On. Each outside read still needs your approval and is logged.</div></div>
</div>

<div class="pane" id="p-personal">
<div class="card"><div class="ch">About you</div><div class="note">Saya developer di Jakarta, lebih suka jawaban singkat berbahasa Indonesia.</div></div>
<div class="card"><div class="ch">What Works remembers<span class="new" style="margin-left:0">New</span><small style="margin-left:auto">5 preferences</small></div>
<div id="prefs">
<div class="r">Jawab dalam bahasa Indonesia, istilah teknis tetap Inggris<span class="s">from chat · Oct 21</span><span class="rt"><button>Edit</button><button class="delp">Forget</button></span></div>
<div class="r">Pakai tabel untuk perbandingan<span class="s">from chat · Oct 24</span><span class="rt"><button>Edit</button><button class="delp">Forget</button></span></div>
<div class="r">Commit dengan nama RAFI RAHARJA<span class="s">from chat · Oct 26</span><span class="rt"><button>Edit</button><button class="delp">Forget</button></span></div>
</div></div>
<div class="card"><div class="ch">Learning<small>· moved here from Approvals</small><span class="tg on" style="margin-left:auto"></span></div><div class="note">Works learns from your feedback in the background. 12 lessons this week.</div></div>
</div>

<div class="pane" id="p-auto">
<div class="note" style="padding:0 0 12px">Everything that runs without you typing, in one place. Scheduled jobs stay in Tasks.</div>
<div class="card"><div class="ch">Webhooks<small>· moved from Subagents</small><button style="margin-left:auto">Add webhook</button></div>
<div class="r"><i class="ti ti-webhook" aria-hidden="true"></i>GitHub push<span class="s">runs in Manual · last 2h ago</span><span class="rt"><span class="tg on"></span></span></div></div>
<div class="card"><div class="ch">Proactive checks<small>· moved from Subagents</small></div>
<div class="r"><i class="ti ti-radar" aria-hidden="true"></i>Morning inbox summary<span class="s">daily 07:00</span><span class="rt"><span class="tg on"></span></span></div></div>
<div class="card"><div class="ch">Tool hooks<small>· moved from Approvals</small></div>
<div class="r"><i class="ti ti-arrow-guide" aria-hidden="true"></i>After file edit, run formatter<span class="s">ruff format</span><span class="rt"><span class="tg on"></span></span></div></div>
</div>

<div class="pane" id="p-diag">
<div class="card"><div class="ch">Status</div>
<div class="r"><span class="dot" style="background:var(--text-success)"></span>Works is running<span class="s">version 1.9.8</span></div>
<div class="r"><span class="dot" style="background:var(--text-success)"></span>3 providers reachable</div></div>
<div class="card"><div class="ch">Developer mode<span class="tg" id="devTg" style="margin-left:auto"></span></div>
<div class="note">Shows tools for building Works itself: tool authoring, MCP server token, audit log, compression preview, and build details. Off by default.</div></div>
<div class="card" id="bkCard"><div class="ch">Backend status</div>
<div class="r"><span class="s" style="min-width:96px">Backend</span>online</div>
<div class="r"><span class="s" style="min-width:96px">Address</span><span style="word-break:break-all">http://127.0.0.1:57661</span></div>
<div class="r"><span class="s" style="min-width:96px">Session token</span>accepted</div>
<div class="r"><span class="s" style="min-width:96px">Build</span>ab55a05</div></div>
<div class="card" id="capCard"><div class="ch">Capabilities</div>
<div class="note" style="padding-top:0">Save a list of your skills, MCP servers and their tools, plugins, tools and subagent profiles to a JSON file, for example to review them or to build subagent profiles. No secret values are included.</div>
<div class="r"><button>Export capabilities…</button></div></div>
<div class="note" style="padding:0 2px">Connection is provided by the desktop app.</div>
</div>

<div class="pane" id="p-dev">
<div class="card" id="mcpCard"><div class="ch">Works as an MCP server</div>
<div class="r"><div class="lb">Turn on the MCP server<span class="s">Lets another app (Claude Code, Hermes, and others) search your Works memory and past conversations. Read-only, off by default, and it only listens on this computer.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Turn on the MCP server"></span></span></div>
<div class="r">Status<span class="rt"><span class="bd g">Running</span></span></div>
<div class="r">Address<span class="s mono" style="word-break:break-all">http://127.0.0.1:8766/mcp</span></div>
<div class="r">Token<span class="s mono">••••••••3f9a</span><span class="rt"><span class="bd g">Created</span><button>Copy</button><button>Replace token</button><button>Delete token</button></span></div></div>
<div class="card"><div class="ch">Tool result compression<small>· preview</small></div><div class="r" id="cmpTxt">Saved 18% of input tokens this week</div></div>
<div class="card"><div class="ch">Build</div><div class="r"><span class="s" style="font-family:var(--font-mono)">commit ab55a05 · v1.9.8</span></div></div>
<div class="card" id="toolsCard"><div class="ch">Tools<span class="rt" style="margin-left:auto;display:flex;gap:6px"><button>Add MCP server</button><button>Create tool</button></span></div>
<div class="note" style="padding-top:0">Everything the assistant can use: built-in tools, tools from MCP servers, and tools created by you or by the assistant. Tools that write, run, or send always ask first.</div>
<div class="r" style="border-top:0"><span class="s">Show</span><span class="sel" role="button" tabindex="0" style="min-width:140px"><span class="v">All tools</span><i class="ti ti-selector" aria-hidden="true"></i></span><span class="s">42 built-in · 6 from MCP servers · 1 created</span></div>
<div class="r wrap"><span class="mono">read_file</span><span class="rt"><span class="bd">Built-in</span><span class="bd g">read</span><span class="bd g">Available</span></span></div>
<div class="r wrap"><span class="mono">write_file</span><span class="rt"><span class="bd">Built-in</span><span class="bd w">write · asks first</span><span class="bd g">Available</span></span></div>
<div class="r wrap"><span class="mono">run_command</span><span class="rt"><span class="bd">Built-in</span><span class="bd b">exec · asks first</span><span class="bd g">Available</span></span></div>
<div class="r wrap"><span class="mono">search_memory</span><span class="rt"><span class="bd">MCP server</span><span class="bd g">read</span><span class="bd g">Active</span></span></div>
<div class="r wrap"><span class="mono">csv_summary</span><span class="rt"><span class="bd">Created</span><span class="bd g">read</span><span class="bd g">Active</span><button>Withdraw</button></span><span class="ds">Summarises a CSV file: columns, row count, and basic statistics.</span></div></div>
</div>

<div class="pane" id="p-appearance">
<div class="sec">General</div>
<div class="card">
<div class="r"><div class="lb">Theme</div><span class="rt"><span class="sg ic" role="group" aria-label="Theme" data-save><button type="button" class="on" aria-label="System" title="System"><i class="ti ti-device-desktop" aria-hidden="true"></i></button><button type="button" class="" aria-label="Light" title="Light"><i class="ti ti-sun" aria-hidden="true"></i></button><button type="button" class="" aria-label="Dark" title="Dark"><i class="ti ti-moon" aria-hidden="true"></i></button></span></span></div>
<div class="r"><div class="lb">Interface font<span class="s">Sidebar, menus, Settings and the composer.</span></div><span class="rt"><span class="pw"><span class="sel" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">Default (Inter)</span><i class="ti ti-selector" aria-hidden="true"></i></span><div class="pop" id="pUF" role="listbox" aria-label="Interface font"><div class="list"><div class="op on" role="option" aria-selected="true" style="font-family:var(--font-sans)">Default (Inter)<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:system-ui,'Segoe UI',sans-serif">System UI<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:var(--font-voice)">Serif<i class="ti ti-check" aria-hidden="true"></i></div></div></div></span></span></div>
<div class="r"><div class="lb">Interface text size<span class="s">Sidebar, toolbar, menus and cards. Chat text has its own setting.</span></div><span class="rt"><span class="sg" role="group" aria-label="Interface text size" data-save><button type="button" class="">Small</button><button type="button" class="on">Default</button><button type="button" class="">Large</button></span></span></div>
<div class="r"><div class="lb">Response font<span class="s">How the assistant’s answers are set.</span></div><span class="rt"><span class="pw"><span class="sel" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">Serif</span><i class="ti ti-selector" aria-hidden="true"></i></span><div class="pop" id="pRF" role="listbox" aria-label="Response font"><div class="list"><div class="op on" role="option" aria-selected="true" style="font-family:var(--font-voice)">Serif<small>Default</small><i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:var(--font-sans)">Match interface<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:var(--font-sans)">Sans<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:system-ui,'Segoe UI',sans-serif">System<i class="ti ti-check" aria-hidden="true"></i></div></div></div></span></span></div>
<div class="r"><div class="lb">Transcript text size<span class="s">Answers, your messages and the composer: 12, 14, 16 or 18 px.</span></div><span class="rt"><span class="sg" role="group" aria-label="Transcript text size" data-save><button type="button" class="">Very small</button><button type="button" class="">Small</button><button type="button" class="on">Medium</button><button type="button" class="">Large</button></span></span></div>
<div class="r"><div class="lb">Transcript width<span class="s">Message column, dock and composer: 672, 768 or 896 px.</span></div><span class="rt"><span class="sg" role="group" aria-label="Transcript width" data-save><button type="button" class="">Narrow</button><button type="button" class="on">Medium</button><button type="button" class="">Wide</button></span></span></div>
<div class="r"><div class="lb">Motion<span class="s">System follows your operating system.</span></div><span class="rt"><span class="sg" role="group" aria-label="Motion" data-save><button type="button" class="on">System</button><button type="button" class="">Reduced</button><button type="button" class="">Full</button></span></span></div>
</div>
<div class="sec">Code</div>
<div class="card" id="codeCard">
<div class="cp2"><div class="col"><span class="cn">Light code theme</span><span class="sel" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">Claude Light</span><i class="ti ti-chevron-down" aria-hidden="true"></i></span><div class="pop" id="pTL" role="listbox" aria-label="Light code themes"><div class="q"><i class="ti ti-search" aria-hidden="true"></i>Search themes</div><div class="list"><div class="op on" role="option" aria-selected="true">Claude Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">GitHub Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">GitHub Light High Contrast<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Pierre Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">VS Code Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">One Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Catppuccin Latte<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Solarized Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Vitesse Light<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Min Light<i class="ti ti-check" aria-hidden="true"></i></div></div></div><div class="cpn cl" id="cpL"><div class="cd">
<div class="ln"><span class="no">1</span><span><span class="k">function</span> <span class="f">greet</span>(<span class="p">name</span>: <span class="p">string</span>) {</span></div>
<div class="ln rm"><span class="no">2</span><span>  <span class="k">return</span> <span class="tk"><span class="s">"</span></span><span class="s">Hello, </span><span class="tk"><span class="s">"</span> +</span> name;</span></div>
<div class="ln ad"><span class="no">2</span><span>  <span class="k">return</span> <span class="tk"><span class="s">`</span></span><span class="s">Hello, </span><span class="tk">${</span>name<span class="tk">}!</span><span class="s">`</span>;</span></div>
<div class="ln"><span class="no">3</span><span>}</span></div></div></div></div><div class="col"><span class="cn">Dark code theme</span><span class="sel" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">Claude Dark</span><i class="ti ti-chevron-down" aria-hidden="true"></i></span><div class="pop" id="pTD" role="listbox" aria-label="Dark code themes"><div class="q"><i class="ti ti-search" aria-hidden="true"></i>Search themes</div><div class="list"><div class="op on" role="option" aria-selected="true">Claude Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">GitHub Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">GitHub Dark Dimmed<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">GitHub Dark High Contrast<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Pierre Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">VS Code Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">One Dark Pro<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Dracula<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Dracula Soft<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Catppuccin Mocha<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Nord<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Solarized Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Vitesse Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Min Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Monokai<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Tokyo Night<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Night Owl<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Rosé Pine<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Ayu Dark<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">Slack Dark<i class="ti ti-check" aria-hidden="true"></i></div></div></div><div class="cpn cd2" id="cpD"><div class="cd">
<div class="ln"><span class="no">1</span><span><span class="k">function</span> <span class="f">greet</span>(<span class="p">name</span>: <span class="p">string</span>) {</span></div>
<div class="ln rm"><span class="no">2</span><span>  <span class="k">return</span> <span class="tk"><span class="s">"</span></span><span class="s">Hello, </span><span class="tk"><span class="s">"</span> +</span> name;</span></div>
<div class="ln ad"><span class="no">2</span><span>  <span class="k">return</span> <span class="tk"><span class="s">`</span></span><span class="s">Hello, </span><span class="tk">${</span>name<span class="tk">}!</span><span class="s">`</span>;</span></div>
<div class="ln"><span class="no">3</span><span>}</span></div></div></div></div></div>
<div class="r"><div class="lb">Show line numbers<span class="s">In code blocks, diffs, files and command output.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Show line numbers" data-save></span></span></div>
<div class="r"><div class="lb">Code font<span class="s">Installed monospace fonts. Default uses JetBrains Mono.</span></div><span class="rt"><span class="pw"><span class="sel" id="cf" role="combobox" tabindex="0" aria-haspopup="listbox" aria-label="Code font"><span class="v">Default (JetBrains Mono)</span><i class="ti ti-selector" aria-hidden="true"></i></span><div class="pop" id="pCF" role="listbox" aria-label="Code font"><div class="q"><i class="ti ti-search" aria-hidden="true"></i>Search fonts…</div><div class="list"><div class="op on" role="option" aria-selected="true" style="font-family:var(--font-mono)">Default (JetBrains Mono)<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:'Cascadia Code',monospace">Cascadia Code<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:'Consolas',monospace">Consolas<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:'Courier New',monospace">Courier New<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false" style="font-family:'Lucida Console',monospace">Lucida Console<i class="ti ti-check" aria-hidden="true"></i></div></div></div></span></span></div>
<div class="r"><div class="lb">Code font size<span class="s">Applies to open files, diffs, code blocks, command output, and the terminal.</span></div><span class="rt"><span class="pw"><span class="sel" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">13 px</span><i class="ti ti-selector" aria-hidden="true"></i></span><div class="pop up" id="pCS" role="listbox" aria-label="Code font size"><div class="list"><div class="op" role="option" aria-selected="false">11 px<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">12 px<i class="ti ti-check" aria-hidden="true"></i></div><div class="op on" role="option" aria-selected="true">13 px<small>Default</small><i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">14 px<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">15 px<i class="ti ti-check" aria-hidden="true"></i></div><div class="op" role="option" aria-selected="false">16 px<i class="ti ti-check" aria-hidden="true"></i></div></div></div></span></span></div>
</div>
<div id="hlWrap" class="hlw"><div class="sec">Line highlight (9.8a)</div><div class="card" id="hlCard"><div class="hlcap">Lines 3–5 are highlighted (range). Line 7 is the focus line, drawn the same way. The highlight colour comes from the code theme: Claude Light or Claude Dark, following the app theme.</div><div class="cp2"><div class="col"><span class="cn">Theme highlight background + 2px accent bar on the left</span><div class="cpn cl"><span class="cap">Claude Light</span><div class="cd"><div class="ln"><span class="no">1</span><span><span class="k">function</span> <span class="f">greet</span>(<span class="p">name</span>: <span class="p">string</span>) {</span></div><div class="ln"><span class="no">2</span><span>  <span class="k">const</span> who = name.<span class="f">trim</span>();</span></div><div class="ln h"><span class="no">3</span><span>  <span class="k">if</span> (!who) {</span></div><div class="ln h"><span class="no">4</span><span>    <span class="k">return</span> <span class="s">"Hello!"</span>;</span></div><div class="ln h"><span class="no">5</span><span>  }</span></div><div class="ln"><span class="no">6</span><span>  <span class="k">return</span> <span class="s">`Hello, ${who}!`</span>;</span></div><div class="ln h"><span class="no">7</span><span>  <span class="f">log</span>(who);</span></div><div class="ln"><span class="no">8</span><span>}</span></div></div></div><div class="cpn cd2"><span class="cap">Claude Dark</span><div class="cd"><div class="ln"><span class="no">1</span><span><span class="k">function</span> <span class="f">greet</span>(<span class="p">name</span>: <span class="p">string</span>) {</span></div><div class="ln"><span class="no">2</span><span>  <span class="k">const</span> who = name.<span class="f">trim</span>();</span></div><div class="ln h"><span class="no">3</span><span>  <span class="k">if</span> (!who) {</span></div><div class="ln h"><span class="no">4</span><span>    <span class="k">return</span> <span class="s">"Hello!"</span>;</span></div><div class="ln h"><span class="no">5</span><span>  }</span></div><div class="ln"><span class="no">6</span><span>  <span class="k">return</span> <span class="s">`Hello, ${who}!`</span>;</span></div><div class="ln h"><span class="no">7</span><span>  <span class="f">log</span>(who);</span></div><div class="ln"><span class="no">8</span><span>}</span></div></div></div></div></div></div></div>
</div>

<div class="pane" id="p-notifications">
<div class="note" style="padding:0 0 12px">Preferences for alerts from the desktop app. Items that need your decision always wait in Inbox.</div>
<div class="card"><div class="ch">Channels</div>
<div class="r"><div class="lb">Desktop notifications<span class="s">Windows notifications from Works.</span></div><span class="rt"><span id="nMaster" class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Desktop notifications" data-save></span></span></div>
<div class="r"><div class="lb">Telegram notifications<span class="s">Turns off every Telegram notification. Each scheduled task still picks its own channels in Tasks.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Telegram notifications" data-save></span></span></div>
</div>
<div class="card dep"><div class="ch">Delivery</div>
<div class="r"><div class="lb">Only when Works is in the background<span class="s">Skip alerts while the window is focused.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Only when Works is in the background" data-save></span></span></div>
<div class="r"><div class="lb">Play sound</div><span class="rt"><span class="tg" role="switch" tabindex="0" aria-checked="false" aria-label="Play sound" data-save></span></span></div>
</div>
<div class="card dep"><div class="ch">Quiet hours</div>
<div class="r"><div class="lb">Pause desktop alerts on a schedule<span class="s">Items that need you still appear in Inbox.</span></div><span class="rt"><span id="qhTg" class="tg" role="switch" tabindex="0" aria-checked="false" aria-label="Quiet hours" data-save></span></span></div>
<div class="r times" id="qh"><div class="lb" style="flex:none">From</div><span class="rt" style="margin-left:0"><span class="sel t" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">22:00</span><i class="ti ti-selector" aria-hidden="true"></i></span></span><div class="lb" style="flex:none;margin-left:12px">To</div><span class="rt" style="margin-left:0"><span class="sel t" role="button" tabindex="0" aria-haspopup="listbox"><span class="v">07:00</span><i class="ti ti-selector" aria-hidden="true"></i></span></span></div>
</div>
<div class="card dep" id="nTypes"><div class="ch">Chat</div><div class="r"><div class="lb">Finished responses<span class="s">Long answers that finish while you are away.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Finished responses" data-save></span></span></div><div class="r"><div class="lb">Needs your answer or approval<span class="s">A question or permission card is waiting.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Needs your answer or approval" data-save></span></span></div><div class="r"><div class="lb">Background tasks<span class="s">Delegated work that finished or failed.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Background tasks" data-save></span></span></div></div>
<div class="card dep"><div class="ch">Scheduled work</div><div class="r"><div class="lb">Task finished</div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Task finished" data-save></span></span></div><div class="r"><div class="lb">Task failed</div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Task failed" data-save></span></span></div><div class="r"><div class="lb">Task needs approval</div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Task needs approval" data-save></span></span></div><div class="r"><div class="lb">Missed run</div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Missed run" data-save></span></span></div><div class="r"><div class="lb">Reminders due</div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Reminders due" data-save></span></span></div></div>
<div class="card dep"><div class="ch">Inbox and app</div><div class="r"><div class="lb">New items in Inbox<span class="s">Skill suggestions and summaries.</span></div><span class="rt"><span class="tg" role="switch" tabindex="0" aria-checked="false" aria-label="New items in Inbox" data-save></span></span></div><div class="r"><div class="lb">Update ready<span class="s">A new version of Works is downloaded.</span></div><span class="rt"><span class="tg on" role="switch" tabindex="0" aria-checked="true" aria-label="Update ready" data-save></span></span></div></div>
</div>

<div class="pane" id="p-other"><div class="note" style="padding:0">This pane keeps its current content. Only its place in the list changes.</div></div>

</div></div></section>
</div></div>
<div class="toast" id="toast2"><i class="ti ti-check" aria-hidden="true"></i>Saved</div>
<div class="toast" id="toast">Forgot preference<span class="u" id="undo">Undo</span></div>
</div>
<div class="ctl" role="group" aria-label="Keadaan pane Diagnostics dan Developer"><span class="meta">Diagnostics / Developer</span>
<button type="button" data-st="diag-awal">Diagnostics awal</button><button type="button" data-st="diag-penuh">Diagnostics penuh</button><button type="button" data-st="dev-nyala">Developer nyala</button><button type="button" data-st="dev-penuh">Developer penuh</button><button type="button" data-st="dev-kompresi-mati">Kompresi mati</button><button type="button" data-st="dev-kompresi-bayangan">Kompresi bayangan</button><button type="button" data-st="dev-kompresi-aktif">Kompresi aktif</button></div>
</div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';const H=document.body.classList.contains('full')?$('app').offsetHeight:700;$('vp').style.height=Math.round(H*s)+'px';}
fit();window.addEventListener('resize',fit);
const known=['models','usage','access','personal','auto','diag','dev','appearance','notifications'];
document.querySelectorAll('.it').forEach(it=>it.onclick=()=>{document.querySelectorAll('.it').forEach(x=>x.classList.toggle('on',x===it));
const p=it.dataset.p;document.querySelectorAll('.pane').forEach(x=>x.classList.toggle('on',x.id==='p-'+(known.includes(p)?p:'other')));
$('phT').textContent=it.textContent.replace('New','').trim();});
$('outTg').onclick=()=>{const o=$('outTg').classList.toggle('on');$('outWarn').style.display=o?'block':'none'};
$('devTg').onclick=()=>{const o=$('devTg').classList.toggle('on');$('devItem').style.display=o?'flex':'none'};
document.querySelectorAll('.chip').forEach(c=>{if(c.closest('#p-models .card:nth-child(2)'))c.onclick=()=>c.classList.toggle('on')});
document.querySelectorAll('.tg:not(#outTg):not(#devTg)').forEach(t=>t.onclick=()=>t.classList.toggle('on'));

let t2;function saved(){$('toast2').classList.add('on');clearTimeout(t2);t2=setTimeout(()=>$('toast2').classList.remove('on'),2000)}
document.querySelectorAll('[data-save]').forEach(e=>e.addEventListener('click',ev=>{if(e.classList.contains('sg')){const b=ev.target.closest('button');if(!b)return;e.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))}saved()}));
$('nMaster').addEventListener('click',()=>$('p-notifications').classList.toggle('off',!$('nMaster').classList.contains('on')));
$('qhTg').addEventListener('click',()=>$('qh').classList.toggle('on',$('qhTg').classList.contains('on')));
document.querySelectorAll('.tg[role=switch]').forEach(t=>t.addEventListener('click',()=>t.setAttribute('aria-checked',t.classList.contains('on'))));
const pops=['pTL','pTD','pUF','pRF','pCS'];
function closePops(){pops.forEach(p=>$(p).classList.remove('on'))}
pops.forEach(p=>{const tr=$(p).parentNode.querySelector('.sel');tr.onclick=()=>{const o=!$(p).classList.contains('on');closePops();$(p).classList.toggle('on',o)};
$(p).querySelectorAll('.op').forEach(o=>o.onclick=()=>{$(p).querySelectorAll('.op').forEach(x=>{x.classList.toggle('on',x===o);x.setAttribute('aria-selected',x===o)});tr.querySelector('.v').textContent=o.firstChild.textContent;closePops();saved()})});
function nav(p){document.querySelector('.it[data-p="'+p+'"]').click();closePops();clearTimeout(t2);$('toast2').classList.remove('on');$('toast').classList.remove('on')}
function at(id){document.querySelector('.pb').scrollTop=id?$(id).offsetTop-12:0}
function full(on){document.body.classList.toggle('full',on);document.querySelector('.pb').scrollTop=0;fit()}
function hl(){document.body.classList.add('hlon');at('hlWrap')}
const CMP={mati:'Measuring is off. Turn it on in Usage & budget.',bayangan:'Would save 18% of input tokens this week',aktif:'Saved 18% of input tokens this week'};function cmp(k){$('cmpTxt').textContent=CMP[k]}
function reset(){cmp('aktif');if($('devTg').classList.contains('on'))$('devTg').click();document.body.classList.remove('hlon');full(false);$('cf').value='';$('cf').dispatchEvent(new Event('input'));if(!$('nMaster').classList.contains('on'))$('nMaster').click();if($('qhTg').classList.contains('on'))$('qhTg').click();clearTimeout(t2);$('toast2').classList.remove('on')}
const ST={'appearance-awal':()=>{nav('appearance');at()},'appearance-kode':()=>{nav('appearance');at('codeCard')},
'appearance-tema-terang':()=>{nav('appearance');at('codeCard');document.querySelector('.pb').scrollTop+=100;$('pTL').classList.add('on')},'appearance-tema-gelap':()=>{nav('appearance');at('codeCard');document.querySelector('.pb').scrollTop+=100;$('pTD').classList.add('on')},
'appearance-font-interfaz':()=>{nav('appearance');at();$('pUF').classList.add('on')},'appearance-font-respons':()=>{nav('appearance');at();$('pRF').classList.add('on')},'appearance-font-ukuran-kode':()=>{nav('appearance');at('codeCard');document.querySelector('.pb').scrollTop+=100;$('pCS').classList.add('on')},
'appearance-font-kode':()=>{nav('appearance');at('codeCard');document.querySelector('.pb').scrollTop+=60;$('pCF').classList.add('on')},
'notif-awal':()=>{nav('notifications');at()},'notif-jenis':()=>{nav('notifications');at('nTypes')},
'notif-mati':()=>{nav('notifications');at();$('nMaster').click();$('toast2').classList.remove('on')},
'notif-jam-tenang':()=>{nav('notifications');at();$('qhTg').click();$('toast2').classList.remove('on')},
'notif-tersimpan':()=>{nav('notifications');at();saved()},
'appearance-sorotan':()=>{nav('appearance');hl()},
'diag-awal':()=>{nav('diag');at()},'diag-penuh':()=>{nav('diag');full(true)},'dev-nyala':()=>{$('devTg').click();nav('dev');at()},'dev-kompresi-mati':()=>{$('devTg').click();nav('dev');cmp('mati');at()},'dev-kompresi-bayangan':()=>{$('devTg').click();nav('dev');cmp('bayangan');at()},'dev-kompresi-aktif':()=>{$('devTg').click();nav('dev');cmp('aktif');at()},'dev-penuh':()=>{$('devTg').click();nav('dev');full(true)},
'appearance-penuh':()=>{nav('appearance');full(true)},'notif-penuh':()=>{nav('notifications');full(true)},
'notif-mati-penuh':()=>{nav('notifications');$('nMaster').click();$('toast2').classList.remove('on');full(true)},
'notif-jam-tenang-penuh':()=>{nav('notifications');$('qhTg').click();$('toast2').classList.remove('on');full(true)}};
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>{reset();ST[b.dataset.st]();document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x===b))});
let last=null,tm;
document.querySelectorAll('.delp').forEach(b=>b.onclick=()=>{const r=b.closest('.r');last={r,next:r.nextSibling};r.remove();$('toast').classList.add('on');clearTimeout(tm);tm=setTimeout(()=>$('toast').classList.remove('on'),5000)});
$('undo').onclick=()=>{if(last){$('prefs').insertBefore(last.r,last.next);last=null}$('toast').classList.remove('on')};
```
