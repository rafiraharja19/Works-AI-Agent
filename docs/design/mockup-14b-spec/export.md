# export

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Keadaan Markdown (bawaan) (`data-st="md"`)
- Keadaan PDF (`data-st="pdf"`)
- Keadaan HTML (`data-st="html"`)
- Keadaan Tanpa chapters (`data-st="nochap"`)
- Keadaan Rentang pesan (`data-st="rentang"`)
- Keadaan Mengekspor (`data-st="busy"`)
- Keadaan Gagal (`data-st="galat"`)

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
.ov{display:none;position:absolute;inset:0;z-index:5;background:rgba(0,0,0,.28);align-items:flex-start;justify-content:center;padding-top:70px}
.ov.on{display:flex}
.dlg{background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.3);width:480px;overflow:hidden}
.dlg h4{margin:0;font-size:15px;font-weight:600;padding:16px 16px 4px}
.dlg .sub{font-size:12px;color:var(--text-secondary);padding:0 16px 12px;line-height:1.5}
.dlg .bd2{padding:0 16px 12px;display:flex;flex-direction:column;gap:14px}
.dlg .ft{padding:12px 16px;display:flex;justify-content:flex-end;gap:8px;border-top:0.5px solid var(--border)}
.dlg .ft button{font-size:13px;min-height:30px;padding:4px 14px}
.dlg .ft .pri{background:var(--fill-primary);color:var(--on-primary);border-color:transparent;display:inline-flex;align-items:center;gap:6px}
.dlg .ft button:disabled{opacity:.5;cursor:default}
.fl{font-size:12px;font-weight:600;color:var(--text-secondary);margin-bottom:6px}
.opt{display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 12px;border:0.5px solid var(--border);border-radius:10px;font-size:13px}
.opt+.opt{margin-top:6px}
.opt .ico{font-size:18px;color:var(--text-muted)}
.opt .nm{flex:1}.opt .nm small{display:block;font-size:12px;color:var(--text-secondary)}
.opt.on{border-color:var(--border-accent);background:var(--bg-accent)}
.rd{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--border-stronger);flex-shrink:0;display:inline-flex;align-items:center;justify-content:center}
.opt.on .rd{border-color:var(--border-accent)}.opt.on .rd::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--border-accent)}
.bd{font-size:11px;line-height:18px;padding:0 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary);border:0.5px solid var(--border);white-space:nowrap}
.ck{display:flex;align-items:flex-start;gap:10px;font-size:13px}
.ck .bx{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border-stronger);flex-shrink:0;margin-top:1px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;color:var(--on-primary)}
.ck.on .bx{background:var(--fill-primary);border-color:var(--fill-primary)}
.ck small{display:block;font-size:12px;color:var(--text-secondary)}
.ck.off{opacity:.5}
.rng{display:flex;align-items:center;gap:8px;margin:8px 0 0 26px;font-size:13px;color:var(--text-secondary)}
.rng .n{width:56px;min-height:30px;padding:4px 10px;border:0.5px solid var(--border-strong);border-radius:8px;background:var(--surface-2);color:var(--text-primary);text-align:center;display:inline-flex;align-items:center;justify-content:center}
.rng[hidden]{display:none}
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px;min-height:0}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.ctl .meta{font-size:12px;color:var(--text-secondary)}
.shot .ctl{display:none}.shot .vp{border:0;border-radius:0}
```

## HTML

```html
<h2 class="sr-only">Mockup dialog Export percakapan Works 14b: format, chapters sebagai heading, rentang pesan.</h2><div class="ctl" role="group" aria-label="Keadaan dialog Export"><span class="meta">Keadaan</span><button type="button" data-st="md">Markdown (bawaan)</button><button type="button" data-st="pdf">PDF</button><button type="button" data-st="html">HTML</button><button type="button" data-st="nochap">Tanpa chapters</button><button type="button" data-st="rentang">Rentang pesan</button><button type="button" data-st="busy">Mengekspor</button><button type="button" data-st="galat">Gagal</button></div>
<div class="vp" id="vp"><div class="app" id="app">
<nav class="sb" aria-label="Sidebar"><div class="lg"><b>W</b>Works</div>
<div class="it"><i class="ti ti-plus" aria-hidden="true"></i>New chat</div><div class="it"><i class="ti ti-search" aria-hidden="true"></i>Search</div><div class="it"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox</div><div class="it"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div><div class="it"><i class="ti ti-checklist" aria-hidden="true"></i>Tasks</div>
<div class="gp">Recents</div><div class="it on">Plan the week</div><div class="it">Summarize the report</div><div class="it">Trip to Bali</div></nav>
<div class="mn"><div class="tb"><span>Plan the week</span><span style="margin-left:auto"></span><button class="ib" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button></div>
<div class="stage"><div class="pg on"><div class="col"><div class="ub">Can you summarize the report and draw a chart?</div>
<div class="ab">Here is the summary. Revenue grew 12% quarter over quarter, driven by the new plan. Costs stayed flat.</div></div>
<div class="dock"><div class="cmp"><div class="ph">Reply to Works…</div><div class="cb"><button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button><span class="pill"><i class="ti ti-hand-stop" aria-hidden="true"></i>Manual<i class="ti ti-chevron-down" aria-hidden="true"></i></span><span style="margin-left:auto"></span><span class="pill">Gemini 2.5 Pro<i class="ti ti-chevron-down" aria-hidden="true"></i></span><button class="ib" aria-label="Voice"><i class="ti ti-microphone" aria-hidden="true"></i></button><span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div></div></div>
<div class="ov on" id="ov"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dt"><h4 id="dt">Export chat</h4><div class="sub">Download “Plan the week” as a file. Nothing leaves your computer.</div>
<div class="bd2">
<div id="werr" hidden><div class="wc" role="alert"><i class="ti ti-circle-x" aria-hidden="true"></i><span class="tx">Couldn't create the file. Try again, or pick another format.</span></div></div>
<div><div class="fl" id="lf">Format</div><div role="radiogroup" aria-labelledby="lf">
<div class="opt" data-f="md"><span class="rd"></span><i class="ti ti-markdown ico" aria-hidden="true"></i><span class="nm">Markdown<small>Plain text with headings, easy to edit</small></span><span class="bd">.md</span></div>
<div class="opt" data-f="pdf"><span class="rd"></span><i class="ti ti-file-type-pdf ico" aria-hidden="true"></i><span class="nm">PDF<small>Fixed layout, good for sharing and printing</small></span><span class="bd">.pdf</span></div>
<div class="opt" data-f="html"><span class="rd"></span><i class="ti ti-file-type-html ico" aria-hidden="true"></i><span class="nm">HTML<small>One page you can open in any browser</small></span><span class="bd">.html</span></div></div></div>
<div class="ck on" id="ck"><span class="bx"><i class="ti ti-check" aria-hidden="true"></i></span><span>Use chapters as headings<small id="cks">Pinned chapters become headings in the file.</small></span></div>
<div><div class="fl" id="lr">Messages</div><div role="radiogroup" aria-labelledby="lr">
<div class="opt" data-r="all" style="min-height:36px"><span class="rd"></span><span class="nm">All messages (12)</span></div>
<div class="opt" data-r="sel" style="min-height:36px"><span class="rd"></span><span class="nm">Selected range</span></div></div>
<div class="rng" id="rng" hidden>From message<span class="n">3</span>to<span class="n">8</span><span>of 12</span></div></div>
</div>
<div class="ft"><button type="button" id="bc">Cancel</button><button type="button" class="pri" id="bd"><i class="ti ti-download" id="bi" aria-hidden="true"></i><span id="bt">Download</span></button></div></div></div>
</div></div></div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(700*s)+'px';}
window.addEventListener('resize',fit);fit();
const ST={md:{f:'md'},pdf:{f:'pdf'},html:{f:'html'},nochap:{f:'md',nc:1},rentang:{f:'pdf',r:'sel'},busy:{f:'pdf',busy:1},galat:{f:'pdf',err:1}};
function pick(k){const s=ST[k]||ST.md;
 document.querySelectorAll('.opt[data-f]').forEach(x=>x.classList.toggle('on',x.dataset.f===s.f));
 document.querySelectorAll('.opt[data-r]').forEach(x=>x.classList.toggle('on',x.dataset.r===(s.r||'all')));
 $('rng').hidden=s.r!=='sel';
 $('ck').classList.toggle('on',!s.nc);$('ck').classList.toggle('off',!!s.nc);
 $('ck').querySelector('.bx').innerHTML=s.nc?'':'<i class="ti ti-check" aria-hidden="true"></i>';
 $('cks').textContent=s.nc?'This chat has no pinned chapters yet.':'Pinned chapters become headings in the file.';
 $('werr').hidden=!s.err;
 $('bd').disabled=$('bc').disabled=!!s.busy;
 $('bt').textContent=s.busy?'Exporting…':'Download';
 $('bi').className=s.busy?'ti ti-loader-2':'ti ti-download';$('bi').style.animation=s.busy?'spin 1s linear infinite':'';
 document.querySelectorAll('.ctl [data-st]').forEach(x=>x.classList.toggle('on',x.dataset.st===k))}
document.querySelectorAll('.ctl [data-st]').forEach(b=>b.onclick=()=>pick(b.dataset.st));
pick(location.hash.slice(1)||'md');
```
