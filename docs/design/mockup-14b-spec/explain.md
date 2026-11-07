# explain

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
.ans{font-family:var(--font-voice);font-size:16px;line-height:1.65;color:var(--text-primary);margin:0}
.note{border-bottom:1.5px dotted var(--text-accent);cursor:pointer}
.sel{background:var(--bg-accent);border-radius:3px}
.pop{position:absolute;z-index:5;width:300px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:12px 14px;font-family:var(--font-sans);font-size:13px;line-height:1.55;box-shadow:0 0 0 0.5px var(--border)}
.pop h3{font-size:13px;margin:0 0 4px;font-weight:600;display:flex;align-items:center;gap:6px}
.pop .meta{color:var(--text-secondary);font-size:12px;margin-top:8px}
.pop .acts{display:flex;gap:6px;margin-top:10px}
.pop button{font-size:12px;padding:3px 10px;min-height:28px}
.tb{position:absolute;z-index:4;display:flex;gap:2px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:8px;padding:3px}
.tb button{font-size:12px;border:0;background:transparent;padding:3px 8px;min-height:26px;display:flex;align-items:center;gap:4px}
.tb button:hover{background:var(--surface-1)}
.hide{display:none}
```

## HTML

```html
<h2 class="sr-only">Mockup popover Explain pada teks terpilih di jawaban, menggantikan gutter Explain; kolom chat tidak bergeser.</h2>

<div style="background:var(--surface-1);border-radius:12px;padding:20px 16px">
 <div id="col" style="position:relative;max-width:620px;margin:0 auto">
  <div style="display:flex;justify-content:flex-end;margin-bottom:14px"><div style="background:var(--surface-2);border-radius:16px;padding:8px 14px;font-size:14px;max-width:80%">Why did the nightly build start failing?</div></div>
  <p class="ans" id="ans">The build began failing after the dependency bump on Friday. The lockfile now resolves <span class="note" id="n1" tabindex="0" role="button" aria-label="Explanation available: semver range">a newer minor release</span> of the test runner, and its default timeout is shorter, so slow integration tests are killed before they finish. Pinning the version restores the old behaviour, and the real fix is to raise the timeout for <span class="note" id="n2" tabindex="0" role="button" aria-label="Explanation available: integration tests">the integration suite</span> only.</p>
  <div class="tb" id="tb" style="top:92px;left:150px">
   <button><i class="ti ti-sparkles" aria-hidden="true"></i>Explain</button><button><i class="ti ti-copy" aria-hidden="true"></i>Copy</button>
  </div>
  <div class="pop hide" id="pop" role="dialog" aria-label="Explanation" style="top:128px;left:40px">
   <h3><i class="ti ti-sparkles" aria-hidden="true"></i>Explain</h3>
   <div id="pt">A minor release adds features without breaking the public API, but defaults can still change. Your lockfile pins the exact version, so the new default only appears after an update.</div>
   <div class="meta">Explained by Works · 2 min ago</div>
   <div class="acts"><button>Explain again</button><button>Delete note</button></div>
  </div>
 </div>
 <div style="max-width:620px;margin:14px auto 0;font-size:12px;color:var(--text-secondary)">Klik teks bergaris titik untuk membuka catatan. Tidak ada gutter di sisi kolom: kolom chat tidak bergeser, jadi tidak ada umpan balik layout (akar crash #185).</div>
</div>
```
