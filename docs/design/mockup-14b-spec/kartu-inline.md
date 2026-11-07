# kartu-inline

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
.st{font-size:13px;padding:4px 10px;border-radius:999px;border:0.5px solid var(--border-strong);background:transparent;color:var(--text-secondary);cursor:pointer}
.st.on{background:var(--surface-2);color:var(--text-primary);border-color:var(--text-secondary)}
.opt{display:flex;gap:10px;align-items:flex-start;padding:9px 10px;border-radius:8px;cursor:pointer;border:0.5px solid var(--border);background:var(--surface-2)}
.opt:hover{background:var(--surface-1);border-color:var(--border-strong)}
.opts{display:flex;flex-direction:column;gap:6px}
.opt.sel{border-color:var(--border-accent);background:var(--bg-accent-muted,var(--bg-accent))}
.num{flex:none;width:20px;height:20px;border-radius:6px;border:0.5px solid var(--border-strong);font-size:11px;display:flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.kbd{font-size:11px;padding:1px 5px;border-radius:4px;border:0.5px solid var(--border-strong);margin-left:6px;opacity:.8}
.muted{color:var(--text-secondary);font-size:13px}
.voice{font-family:var(--font-voice);font-size:15px;line-height:1.65;margin:0 0 10px}
.dim{opacity:.4}
@supports not selector(::-webkit-scrollbar){.thin{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent}}
.thin::-webkit-scrollbar{width:8px;height:8px}
.thin::-webkit-scrollbar-track{background:transparent}
.thin::-webkit-scrollbar-thumb{background:var(--border-strong);border-radius:8px;border:2px solid transparent;background-clip:content-box}
.thin::-webkit-scrollbar-thumb:hover{background-color:var(--text-muted)}
.thin::-webkit-scrollbar-corner{background:transparent}
.thin::-webkit-scrollbar-button{display:none;width:0;height:0}
```

## HTML

```html
<h2 class="sr-only">Mockup kartu pertanyaan Works yang tampil inline di kolom chat, dengan enam keadaan yang bisa dipilih.</h2>

<div style="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px" id="tabs"></div>
<div style="background:var(--surface-1);border-radius:12px;padding:16px">
 <div style="max-width:620px;margin:0 auto">
  <div style="display:flex;justify-content:flex-end;margin-bottom:14px"><div style="background:var(--surface-2);border-radius:16px;padding:8px 14px;font-size:14px;max-width:80%">Rapikan modul laporan dan siapkan PR-nya</div></div>
  <p class="voice">Saya sudah membaca <code>reports/</code>. Ada dua cara merapikannya, dan tes saat ini hijau (412 tes, 0 gagal).</p>
  <div style="font-size:13px;color:var(--text-secondary);margin:0 0 10px"><i class="ti ti-chevron-right" aria-hidden="true"></i> Read 6 files · Ran 1 command</div>
  <div id="card"></div>
  <div id="after"></div>
 </div>
 <div style="max-width:620px;margin:16px auto 0">
  <div id="chip"></div>
  <div style="background:var(--surface-2);border:0.5px solid var(--border);border-radius:16px;padding:10px 12px;display:flex;align-items:center;gap:8px">
   <i class="ti ti-paperclip muted" aria-hidden="true"></i>
   <span id="ph" style="flex:1;font-size:14px;color:var(--text-muted)"></span>
   <span style="width:32px;height:32px;border-radius:8px;background:var(--surface-1);display:flex;align-items:center;justify-content:center"><i class="ti ti-arrow-up" aria-hidden="true"></i></span>
  </div>
 </div>
</div>
```
