# chat-changes

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Selesai (reasoning + tools + biaya) (`data-s="done"`)
- Gagal (status tugas) (`data-s="fail"`)
- Mode Plan (kartu Rencana) (`data-s="plan"`)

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
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;align-items:center}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.vp{position:relative;width:100%;overflow:hidden;border-radius:12px;border:0.5px solid var(--border)}
.app{position:absolute;top:0;left:0;width:1100px;height:720px;transform-origin:top left;display:flex;font-size:14px;color:var(--text-primary);background:var(--surface-2)}
.sb{width:232px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);display:flex;flex-direction:column;padding:10px 8px;gap:1px}
.nv{display:flex;align-items:center;gap:10px;height:32px;padding:0 10px;border-radius:8px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;font-size:13px}
.nv:hover,.nv.act{background:var(--surface-0);color:var(--text-primary)}
.nv i{font-size:17px}
.cap{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.main{flex:1;display:flex;flex-direction:column;min-width:0;position:relative}
.tb{height:46px;display:flex;align-items:center;gap:2px;padding:0 12px;flex-shrink:0}
.ib{width:30px;height:30px;padding:0;border:none;background:none;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary);position:relative;cursor:pointer}
.ib:hover,.ib.on{background:var(--surface-1);color:var(--text-primary)}.ib i{font-size:17px}
.scroll{flex:1;overflow-y:auto;padding:8px 0 12px}
.col{width:640px;margin:0 auto}
.um{background:var(--surface-1);padding:9px 14px;border-radius:16px;max-width:75%;margin:0 0 14px auto;width:fit-content}
.ans{line-height:1.7;margin:6px 0}
.row{display:flex;align-items:center;gap:6px;height:24px;padding:0 6px;margin-left:-6px;border-radius:6px;cursor:pointer;color:var(--text-secondary);font-size:12px;width:fit-content;user-select:none}
.row:hover{background:var(--surface-1);color:var(--text-primary)}.row i{font-size:13px}.row code{font-size:11px}
.chev{font-size:11px!important;transition:transform .15s}.act2.open>.row .chev{transform:rotate(90deg)}
.bd{display:none}.act2.open>.bd{display:block}
.box{margin:2px 0 6px 19px;border-left:1.5px solid var(--border);padding:2px 0 2px 10px;font-family:var(--font-mono);font-size:11px;line-height:1.55;color:var(--text-secondary);white-space:pre-wrap}
.think{font-family:var(--font-sans);font-size:12px;font-style:italic}
.lnk{color:var(--text-accent);cursor:pointer;font-family:var(--font-sans);font-size:11px}
.add{color:var(--text-success)}.del{color:var(--text-danger)}
.acts{display:flex;align-items:center;gap:2px;margin:4px 0 0 -8px;color:var(--text-muted);font-size:11px}
.usage{position:relative;margin-left:6px;padding:2px 6px;border-radius:6px;cursor:default}
.usage:hover{background:var(--surface-1);color:var(--text-secondary)}
.tip{display:none;position:absolute;bottom:26px;left:0;width:210px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:10px;padding:8px 10px;font-size:11px;color:var(--text-secondary);line-height:1.6;z-index:5}
.usage:hover .tip{display:block}
.status{display:flex;align-items:center;gap:8px;margin:10px 0;padding:8px 12px;border:0.5px solid var(--border-danger, var(--border));border-radius:10px;background:var(--bg-danger);color:var(--text-danger);font-size:13px}
.status button{font-size:12px;padding:3px 10px;margin-left:4px}
.plan{border:0.5px solid var(--border-strong);border-radius:12px;padding:12px 14px;margin:10px 0;background:var(--surface-2)}
.plan h4{margin:0 0 8px;font-size:14px;font-weight:500;display:flex;align-items:center;gap:8px}
.plan ol{margin:0 0 10px;padding-left:20px;line-height:1.7;font-size:13px}
.meta{font-size:12px;color:var(--text-secondary);display:grid;grid-template-columns:70px 1fr;gap:4px 8px;margin-bottom:12px}
.meta code{font-size:11px}
.pbtn{display:flex;flex-wrap:wrap;gap:6px}.pbtn button{font-size:12px;padding:5px 12px}
.pri{background:var(--fill-primary)!important;color:var(--on-primary)!important;border-color:transparent!important}
.goal{width:660px;margin:0 auto 6px;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);padding:0 10px}
.prog{width:60px;height:3px;border-radius:2px;background:var(--surface-1);overflow:hidden}.prog span{display:block;height:100%;width:60%;background:var(--fill-success)}
.cmp{width:660px;margin:0 auto 14px;border:0.5px solid var(--border-strong);border-radius:20px;padding:10px 12px 8px;background:var(--surface-2);position:relative}
.ph{color:var(--text-muted);height:30px;padding:0 4px}
.cb{display:flex;align-items:center;gap:4px}
.pill{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:99px;font-size:12px;color:var(--text-secondary);cursor:pointer;border:0.5px solid transparent}
.pill:hover,.pill.on{background:var(--surface-1);color:var(--text-primary)}.pill i{font-size:14px}
.pill.plan-m{color:var(--text-accent)}.pill.auto-m{color:var(--text-warning)}
.send{width:32px;height:32px;border-radius:50%;background:var(--fill-primary);color:var(--on-primary);display:inline-flex;align-items:center;justify-content:center}
.menu{display:none;position:absolute;bottom:44px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;width:250px;z-index:6}
.menu.open{display:block}
.mi{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;font-size:13px;cursor:pointer}
.mi:hover{background:var(--surface-1)}.mi small{display:block;color:var(--text-muted);font-size:11px}
.mi .ck{margin-left:auto;color:var(--text-accent);visibility:hidden}.mi.sel .ck{visibility:visible}
.msep{height:0.5px;background:var(--border);margin:4px 2px}
.more{display:none;position:absolute;top:40px;right:44px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;width:190px;z-index:6}
.more.open{display:block}
.spin{animation:sp 1s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
.scn{display:none}.scn.on{display:block}
```

## HTML

```html
<h2 class="sr-only">Mockup halaman chat Works 14b: sidebar gabungan, blok reasoning, baris tool termasuk delegasi dan output shell lengkap, status gagal, kartu Rencana, biaya per pesan, pemilih mode dan model di composer.</h2>


<div class="ctl">
<span style="font-size:12px;color:var(--text-secondary);margin-right:4px">Skenario:</span>
<button class="on" data-s="done">Selesai (reasoning + tools + biaya)</button>
<button data-s="fail">Gagal (status tugas)</button>
<button data-s="plan">Mode Plan (kartu Rencana)</button>
</div>

<div class="vp" id="vp"><div class="app" id="app">
<aside class="sb">
<div class="nv" style="color:var(--text-primary)"><span style="width:20px;height:20px;border-radius:5px;background:var(--fill-accent);color:var(--on-accent);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:500">W</span><span style="font-weight:500">Works</span><i class="ti ti-layout-sidebar-left-collapse" style="margin-left:auto;font-size:16px" aria-hidden="true"></i></div>
<div style="height:4px"></div>
<div class="nv"><i class="ti ti-edit" aria-hidden="true"></i>New chat</div>
<div class="nv"><i class="ti ti-search" aria-hidden="true"></i>Search<span style="margin-left:auto;font-size:11px;color:var(--text-muted)">Ctrl K</span></div>
<div class="nv"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox<span style="margin-left:auto;font-size:11px;background:var(--bg-accent);color:var(--text-accent);border-radius:99px;padding:0 6px">4</span></div>
<div class="nv"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div>
<div class="nv"><i class="ti ti-list-check" aria-hidden="true"></i>Tasks</div>
<div class="cap">Recents</div>
<div class="nv act"><span style="overflow:hidden;text-overflow:ellipsis">Refactor modul ekspor</span><i class="ti ti-loader-2 spin" style="margin-left:auto;font-size:13px" id="recSpin" aria-hidden="true"></i></div>
<div class="nv">Rapikan folder backup</div>
<div class="nv">Tren ritel Q3</div>
<div class="nv">Skrip backup harian</div>
<div class="nv" style="margin-top:auto"><i class="ti ti-settings" aria-hidden="true"></i>Settings</div>
</aside>

<section class="main">
<div class="tb">
<span style="font-weight:500;margin-left:4px" id="ttl">Refactor modul ekspor</span>
<span id="modeBadge" style="margin-left:8px;font-size:11px;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary)">Manual</span>
<span style="margin-left:auto"></span>
<button class="ib" aria-label="Sources"><i class="ti ti-world" aria-hidden="true"></i></button>
<button class="ib" aria-label="Files"><i class="ti ti-folder" aria-hidden="true"></i></button>
<button class="ib" id="moreBtn" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button>
<button class="ib" aria-label="Inspector"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i></button>
<div class="more" id="more">
<div class="mi"><i class="ti ti-target-arrow" aria-hidden="true"></i>Set goal…</div>
<div class="mi"><i class="ti ti-player-play" aria-hidden="true"></i>Run in background</div>
<div class="mi"><i class="ti ti-arrows-minimize" aria-hidden="true"></i>Compact conversation</div>
<div class="msep"></div>
<div class="mi"><i class="ti ti-download" aria-hidden="true"></i>Export</div>
<div class="mi"><i class="ti ti-pencil" aria-hidden="true"></i>Rename</div>
<div class="mi"><i class="ti ti-archive" aria-hidden="true"></i>Archive</div>
</div>
</div>

<div class="scroll"><div class="col">

<div class="scn on" id="s-done">
<div class="um">Refactor modul ekspor jadi satu fungsi, lalu jalankan test.</div>
<div class="act2"><div class="row"><i class="ti ti-bulb" aria-hidden="true"></i>Thought for 6s<i class="ti ti-chevron-right chev" aria-hidden="true"></i></div>
<div class="bd"><div class="box think">Ada dua jalur ekspor (dokumen dan tabel) yang menduplikasi validasi path. Lebih aman menyatukan validasi dulu, lalu menyerahkan refactor besar ke agent coding dan menjalankan test setelahnya.</div></div></div>
<div class="act2"><div class="row"><i class="ti ti-file-text" aria-hidden="true"></i>Read 3 files<i class="ti ti-chevron-right chev" aria-hidden="true"></i></div>
<div class="bd"><div class="box">routers/export.py        lines 1–212
export/document.py       lines 1–140
export/table.py          lines 1–96</div></div></div>
<div class="act2 open"><div class="row"><i class="ti ti-robot" aria-hidden="true"></i>Delegated to Codex · refactor export<span style="color:var(--text-muted)">· 2m 10s</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div>
<div class="bd"><div class="box" style="font-family:var(--font-sans)">✓ Created worktree export-refactor
✓ Merged validate_path into export/common.py
✓ 4 files changed, tests written
<span class="lnk">Open run in Tasks →</span></div></div></div>
<div class="act2"><div class="row"><i class="ti ti-terminal-2" aria-hidden="true"></i>Ran 2 commands<span class="del" style="font-size:11px">· 1 failed</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div>
<div class="bd"><div class="box">$ ruff check export/
All checks passed</div><div class="box"><span class="del">$ pytest tests/test_export.py · exit 1</span>
FAILED test_table_csv_quotes - AssertionError
... 38 more lines
<span class="lnk" id="fullOut">Show full output</span><span id="fullTxt" style="display:none">
E   assert '"a,b"' == 'a,b'
E     - a,b
E     + "a,b"
tests/test_export.py:88: AssertionError
1 failed, 23 passed in 2.41s</span></div></div></div>
<div class="act2"><div class="row"><i class="ti ti-file-pencil" aria-hidden="true"></i>Edited <code>export/table.py</code> <span class="add">+3</span> <span class="del">−1</span><i class="ti ti-chevron-right chev" aria-hidden="true"></i></div>
<div class="bd"><div class="box"><span class="del">-    return ",".join(cells)</span>
<span class="add">+    writer = csv.writer(buf, quoting=csv.QUOTE_MINIMAL)</span>
<span class="add">+    writer.writerow(cells)</span>
<span class="add">+    return buf.getvalue().strip()</span></div></div></div>
<div class="ans">Modul ekspor sekarang memakai satu fungsi validasi di <code>export/common.py</code>. Test CSV sempat gagal karena tanda kutip; sudah saya perbaiki dan 24 test lulus.</div>
<div class="acts">
<button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button>
<button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button>
<button class="ib" aria-label="Good"><i class="ti ti-thumb-up" aria-hidden="true"></i></button>
<button class="ib" aria-label="Bad"><i class="ti ti-thumb-down" aria-hidden="true"></i></button>
<span class="usage">Gemini 2.5 Pro · 12.4k tokens · $0.018
<span class="tip">Input 10.9k (cached 6.2k)<br>Output 1.5k<br>Reasoning 0.4k<br>Delegated run billed separately</span></span>
</div>
</div>

<div class="scn" id="s-fail">
<div class="um">Ringkas semua PDF di folder Riset lalu buat tabel perbandingan.</div>
<div class="act2"><div class="row"><i class="ti ti-folder-search" aria-hidden="true"></i>Listed <code>D:\Riset</code> · 42 items<i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="bd"><div class="box">38 PDF · 4 other files</div></div></div>
<div class="act2"><div class="row"><i class="ti ti-sparkles" aria-hidden="true"></i>Used skill <code>pdf</code> on 17 files<i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="bd"><div class="box">17 of 38 summarized before stop</div></div></div>
<div class="status"><i class="ti ti-alert-circle" aria-hidden="true"></i><span><b style="font-weight:500">Stopped: token budget reached</b> (50k for this task). 17 of 38 files done.</span><span style="margin-left:auto"></span><button>Continue</button><button>Raise budget</button></div>
<div style="font-size:12px;color:var(--text-muted)">Status lain memakai baris yang sama: Stopped by you · Interrupted (Works restarted) · Failed · Timed out.</div>
</div>

<div class="scn" id="s-plan">
<div class="um">Pindahkan backup lama (lebih dari 90 hari) ke D:\Arsip dan hapus duplikat.</div>
<div class="act2"><div class="row"><i class="ti ti-folder-search" aria-hidden="true"></i>Listed <code>D:\Backup</code> · 214 items<i class="ti ti-chevron-right chev" aria-hidden="true"></i></div><div class="bd"><div class="box">126 files older than 90 days · 9 duplicates (same hash)</div></div></div>
<div class="plan">
<h4><i class="ti ti-list-numbers" aria-hidden="true"></i>Plan · Arsipkan backup lama<span style="margin-left:auto;font-size:11px;font-weight:400;color:var(--text-muted)">Revision 1</span></h4>
<ol><li>Buat checkpoint untuk <code>D:\Backup</code> dan <code>D:\Arsip</code>.</li><li>Pindahkan 126 berkas berumur &gt; 90 hari ke <code>D:\Arsip\2026</code>.</li><li>Hapus 9 duplikat yang hash-nya sama (simpan salinan terbaru).</li><li>Tampilkan ringkasan dan ukuran yang dibebaskan.</li></ol>
<div class="meta"><span>Touches</span><span><code>D:\Backup</code> → <code>D:\Arsip\2026</code> · move_files, delete</span><span>Risk</span><span style="color:var(--text-warning)">Medium · deletes 9 files</span><span>Undo</span><span>Restore checkpoint from Changes</span></div>
<div class="pbtn"><button class="pri">Approve and run</button><button>Run in Auto</button><button>Revise</button><button>Cancel</button></div>
</div>
</div>

</div></div>

<div class="goal" id="goalLine"><i class="ti ti-target-arrow" style="font-size:14px" aria-hidden="true"></i>Goal: semua test ekspor hijau<span class="prog"><span></span></span><span>3 of 5 steps</span><i class="ti ti-chevron-up" style="margin-left:auto;font-size:13px" aria-hidden="true"></i></div>
<div class="cmp">
<div class="ph">Reply to Works…</div>
<div class="cb">
<button class="ib" aria-label="Attach"><i class="ti ti-plus" aria-hidden="true"></i></button>
<span class="pill" id="modePill"><i class="ti ti-hand-stop" id="modeIco" aria-hidden="true"></i><span id="modeTxt">Manual</span><i class="ti ti-chevron-down" aria-hidden="true"></i></span>
<span style="margin-left:auto"></span>
<span class="pill" id="modelPill"><span id="modelTxt">Gemini 2.5 Pro</span><i class="ti ti-chevron-down" aria-hidden="true"></i></span>
<button class="ib" aria-label="Voice"><i class="ti ti-microphone" aria-hidden="true"></i></button>
<span class="send" id="sendBtn"><i class="ti ti-player-stop" id="sendIco" aria-hidden="true"></i></span>
</div>
<div class="menu" id="modeMenu" style="left:40px">
<div class="mi sel" data-m="manual"><i class="ti ti-hand-stop" aria-hidden="true"></i><span>Manual<small>Ask before writing or running</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-m="plan"><i class="ti ti-list-numbers" aria-hidden="true"></i><span>Plan<small>Read and propose a plan only</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-m="auto"><i class="ti ti-bolt" aria-hidden="true"></i><span>Auto<small>Low-risk steps run without asking</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
</div>
<div class="menu" id="modelMenu" style="right:80px">
<div class="mi" data-md="Auto routing"><i class="ti ti-route" aria-hidden="true"></i><span>Auto routing<small>Works picks per task</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="msep"></div>
<div class="mi sel" data-md="Gemini 2.5 Pro"><span>Gemini 2.5 Pro<small>Google · reasoning</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-md="Gemini 3.1 Flash"><span>Gemini 3.1 Flash<small>Google · fast</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-md="Claude Sonnet"><span>Claude Sonnet<small>Anthropic · reasoning</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="mi" data-md="GPT-OSS 120B"><span>GPT-OSS 120B<small>Groq · fast</small></span><i class="ti ti-check ck" aria-hidden="true"></i></div>
<div class="msep"></div>
<div class="mi" style="color:var(--text-secondary)"><i class="ti ti-settings" aria-hidden="true"></i>Manage models…</div>
</div>
</div>
</section>
</div></div>
```

## JS

```js
const $=id=>document.getElementById(id);
function fit(){const s=$('vp').clientWidth/1100;$('app').style.transform='scale('+s+')';$('vp').style.height=Math.round(720*s)+'px';}
fit();window.addEventListener('resize',fit);
document.querySelectorAll('.act2>.row').forEach(r=>r.onclick=()=>r.parentElement.classList.toggle('open'));
$('fullOut').onclick=e=>{e.stopPropagation();const t=$('fullTxt');const o=t.style.display==='none';t.style.display=o?'inline':'none';$('fullOut').textContent=o?'Hide full output':'Show full output'};
const modes={manual:['Manual','ti ti-hand-stop',''],plan:['Plan','ti ti-list-numbers','plan-m'],auto:['Auto','ti ti-bolt','auto-m']};
function setMode(m){const d=modes[m];$('modeTxt').textContent=d[0];$('modeIco').className=d[1];$('modePill').className='pill '+d[2];$('modeBadge').textContent=d[0];
document.querySelectorAll('#modeMenu .mi').forEach(x=>x.classList.toggle('sel',x.dataset.m===m));}
function closeMenus(){['modeMenu','modelMenu','more'].forEach(i=>$(i).classList.remove('open'))}
$('modePill').onclick=e=>{e.stopPropagation();const o=!$('modeMenu').classList.contains('open');closeMenus();if(o)$('modeMenu').classList.add('open')};
$('modelPill').onclick=e=>{e.stopPropagation();const o=!$('modelMenu').classList.contains('open');closeMenus();if(o)$('modelMenu').classList.add('open')};
$('moreBtn').onclick=e=>{e.stopPropagation();const o=!$('more').classList.contains('open');closeMenus();if(o)$('more').classList.add('open')};
document.querySelectorAll('#modeMenu .mi').forEach(x=>x.onclick=()=>{setMode(x.dataset.m);closeMenus()});
document.querySelectorAll('#modelMenu .mi[data-md]').forEach(x=>x.onclick=()=>{$('modelTxt').textContent=x.dataset.md;document.querySelectorAll('#modelMenu .mi').forEach(y=>y.classList.toggle('sel',y===x));closeMenus()});
document.addEventListener('click',closeMenus);
const titles={done:'Refactor modul ekspor',fail:'Ringkas PDF riset',plan:'Rapikan folder backup'};
document.querySelectorAll('.ctl button').forEach(b=>b.onclick=()=>{const s=b.dataset.s;
document.querySelectorAll('.ctl button').forEach(x=>x.classList.toggle('on',x===b));
document.querySelectorAll('.scn').forEach(x=>x.classList.toggle('on',x.id==='s-'+s));
$('ttl').textContent=titles[s];setMode(s==='plan'?'plan':'manual');
$('goalLine').style.display=s==='done'?'flex':'none';
const run=s==='done';$('sendIco').className=run?'ti ti-player-stop':'ti ti-arrow-up';$('recSpin').style.display=run?'':'none';});
```
