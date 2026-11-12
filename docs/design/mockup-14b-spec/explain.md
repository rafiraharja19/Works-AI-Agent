# explain

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Keadaan: Seleksi (toolbar) (`data-s="sel"`)
- Keadaan: Memuat (`data-s="load"`)
- Keadaan: Hasil, versi 2 dari 3 (`data-s="ver"`)
- Keadaan: Galat (Retry) (`data-s="err"`)
- Keadaan: Batas penuh (20 catatan) (`data-s="full"`)
- Keadaan: Catatan otomatis (7.9a) (`data-s="auto"`)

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
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.tb button[aria-disabled=true]{opacity:.4;cursor:not-allowed}
.tb button[aria-disabled=true]:hover{background:transparent}
.tip{position:absolute;z-index:4;max-width:260px;font-size:12px;line-height:1.45;color:var(--text-secondary);background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:8px;padding:6px 10px}
.pop .ver{display:flex;align-items:center;gap:2px;color:var(--text-secondary);font-size:12px}
.pop .ver button{border:0;min-height:24px;padding:0 6px;font-size:14px;line-height:1;color:var(--text-secondary)}
.pop .ver button[disabled]{opacity:.35;cursor:default}
.pop .mrow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;color:var(--text-secondary);font-size:12px}
.pop .mrow .meta{margin:0}
.sk{height:9px;border-radius:5px;background:var(--surface-0);margin:7px 0;animation:pulse 1.2s ease-in-out infinite}
@keyframes pulse{50%{opacity:.45}}
.err{display:flex;align-items:center;gap:6px;color:var(--text-danger);font-size:13px}
```

## HTML

```html
<h2 class="sr-only">Mockup popover Explain pada teks terpilih di jawaban, menggantikan gutter Explain; kolom chat tidak bergeser.</h2>

<div class="ctl" role="group" aria-label="Keadaan Explain">
<span class="meta" style="font-size:12px;color:var(--text-secondary);margin-right:4px">Keadaan:</span>
<button class="on" data-s="sel">Seleksi (toolbar)</button>
<button data-s="load">Memuat</button>
<button data-s="ver">Hasil, versi 2 dari 3</button>
<button data-s="err">Galat (Retry)</button>
<button data-s="full">Batas penuh (20 catatan)</button>
<button data-s="auto">Catatan otomatis (7.9a)</button>
</div>
<div style="background:var(--surface-1);border-radius:12px;padding:20px 16px">
 <div id="col" style="position:relative;max-width:620px;margin:0 auto;padding-bottom:190px">
  <div style="display:flex;justify-content:flex-end;margin-bottom:14px"><div style="background:var(--surface-2);border-radius:16px;padding:8px 14px;font-size:14px;max-width:80%">Why did the nightly build start failing?</div></div>
  <p class="ans" id="ans">The build began failing after the dependency bump on Friday. The lockfile now resolves <span class="note" id="n1" tabindex="0" role="button" aria-label="Explanation available: semver range">a newer minor release</span> of the test runner, and its default timeout is shorter, so slow integration tests are killed before they finish. Pinning the version restores the old behaviour, and the real fix is to raise the timeout for <span class="note" id="n2" tabindex="0" role="button" aria-label="Explanation available: integration tests">the integration suite</span> only. Until then, a <span class="sel" id="sl">slow integration test</span> will keep failing for the same reason.</p>
  <div class="tb hide" id="tb" role="toolbar" aria-label="Selection actions" style="top:92px;left:150px">
   <button id="bx"><i class="ti ti-sparkles" aria-hidden="true"></i>Explain</button><button><i class="ti ti-copy" aria-hidden="true"></i>Copy</button>
  </div>
  <div class="tip hide" id="tip" role="status"><i class="ti ti-info-circle" aria-hidden="true"></i> Limit reached: 20 notes per answer. Delete a note to explain another passage.</div>
  <div class="pop hide" id="pop" role="dialog" aria-label="Explanation" aria-live="polite" style="top:128px;left:40px">
   <h3><i class="ti ti-sparkles" aria-hidden="true"></i>Explain</h3>
   <div id="pb"></div>
  </div>
  </div>
 <div style="max-width:620px;margin:14px auto 0;font-size:12px;color:var(--text-secondary)">Pilih keadaan di atas; klik teks bergaris titik untuk membuka catatan. Tidak ada gutter di sisi kolom: kolom chat tidak bergeser, jadi tidak ada umpan balik layout (akar crash #185).</div>
</div>
```

## JS

```js
var pop=document.getElementById('pop'),tb=document.getElementById('tb'),tip=document.getElementById('tip'),pb=document.getElementById('pb'),col=document.getElementById('col'),sl=document.getElementById('sl'),bx=document.getElementById('bx');
var T1='A minor release adds features without breaking the public API, but defaults can still change. Your lockfile pins the exact version, so the new default only appears after an update.';
var T2='The integration suite talks to a real database and takes about 40 seconds per file, so it needs a longer timeout than unit tests.';
var V=['A test that runs longer than the runner allows is stopped and counted as failed, even when its assertions would have passed.','A test that needs more time than the runner default is cut off and reported as a failure, although nothing in it is wrong.','Integration tests use real services, so they are slower than unit tests. If one runs past the timeout, the runner kills it and marks it failed.'];
var acts='<div class="acts"><button>Explain again</button><button>Delete note</button></div>';
function at(x,el){var r=el.getBoundingClientRect(),c=col.getBoundingClientRect();x.style.top=(r.bottom-c.top+8)+'px';x.style.left=Math.max(0,Math.min(r.left-c.left,c.width-300))+'px'}
function body(i,n){return '<div>'+V[i-1]+'</div><div class="mrow"><span class="ver"><button aria-label="Previous version"'+(i===1?' disabled':'')+'>\u2039</button><span>'+i+' of '+n+'</span><button aria-label="Next version"'+(i===n?' disabled':'')+'>\u203a</button></span><span class="meta">Explained by Works \u00b7 just now</span></div>'+acts}
function auto(t,el){pb.innerHTML='<div>'+t+'</div><div class="meta">Explained by Works \u00b7 2 min ago</div>'+acts;at(pop,el);pop.classList.remove('hide')}
function set(s){
 tb.classList.add('hide');tip.classList.add('hide');pop.classList.add('hide');bx.removeAttribute('aria-disabled');bx.removeAttribute('aria-describedby');
 document.querySelectorAll('.ctl button').forEach(function(b){b.classList.toggle('on',b.dataset.s===s)});
 var isSel=(s==='sel'||s==='full'||s==='err');sl.className=(s==='load'||s==='ver')?'note':(isSel?'sel':'');
 var r=sl.getBoundingClientRect(),c=col.getBoundingClientRect(),ty=(r.top-c.top-38)+'px',tx=Math.max(0,r.left-c.left)+'px';
 if(s==='sel'||s==='full'){tb.style.top=ty;tb.style.left=tx;tb.classList.remove('hide')}
 if(s==='full'){bx.setAttribute('aria-disabled','true');bx.setAttribute('aria-describedby','tip');tip.style.top=ty;tip.style.left=Math.min(c.width-260,r.left-c.left+170)+'px';tip.classList.remove('hide')}
 if(s==='load'){pb.innerHTML='<div class="sk" style="width:100%"></div><div class="sk" style="width:92%"></div><div class="sk" style="width:60%"></div><div class="mrow"><span class="meta">Explaining\u2026</span><button>Cancel</button></div>';at(pop,sl);pop.classList.remove('hide')}
 if(s==='ver'){pb.innerHTML=body(2,3);at(pop,sl);pop.classList.remove('hide')}
 if(s==='err'){pb.innerHTML='<div class="err" role="alert"><i class="ti ti-alert-circle" aria-hidden="true"></i>Couldn\u2019t explain this. Try again.</div><div class="acts"><button>Retry</button></div>';at(pop,sl);pop.classList.remove('hide')}
 if(s==='auto'){tb.style.top='92px';tb.style.left='150px';tb.classList.remove('hide');auto(T1,document.getElementById('n1'))}
}
document.querySelectorAll('.ctl button').forEach(function(b){b.onclick=function(){set(b.dataset.s)}});
document.getElementById('n1').onclick=function(){auto(T1,this)};
document.getElementById('n2').onclick=function(){auto(T2,this)};
document.addEventListener('keydown',function(e){if(e.key==='Escape')pop.classList.add('hide')});
document.querySelectorAll('.note').forEach(function(n){n.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();n.click()}})});
window.addEventListener('load',function(){set('sel')});
```
