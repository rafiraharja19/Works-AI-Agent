# inbox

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
.vp{position:relative;width:100%;overflow:hidden;border-radius:12px;border:0.5px solid var(--border)}
.app{position:absolute;top:0;left:0;width:1100px;height:700px;transform-origin:top left;display:flex;font-size:14px;color:var(--text-primary);background:var(--surface-2)}
.sb{width:232px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);display:flex;flex-direction:column;padding:10px 8px;gap:1px}
.nv{display:flex;align-items:center;gap:10px;height:32px;padding:0 10px;border-radius:8px;color:var(--text-secondary);font-size:13px;cursor:pointer;white-space:nowrap}
.nv:hover,.nv.on{background:var(--surface-0);color:var(--text-primary)}.nv i{font-size:17px}
.cap{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.bdg{margin-left:auto;font-size:11px;background:var(--bg-accent);color:var(--text-accent);border-radius:99px;padding:0 6px}
.main{flex:1;display:flex;flex-direction:column;min-width:0}
.tb{height:50px;display:flex;align-items:center;gap:10px;padding:0 24px;flex-shrink:0}
.tb h3{margin:0;font-size:16px;font-weight:500}
.seg{display:flex;gap:2px;background:var(--surface-1);border-radius:9px;padding:2px;margin-left:12px}
.seg span{font-size:12px;padding:4px 12px;border-radius:7px;color:var(--text-secondary);cursor:pointer}
.seg span.on{background:var(--surface-2);color:var(--text-primary);border:0.5px solid var(--border)}
.bd{flex:1;overflow-y:auto;padding:4px 24px 20px}
.w{max-width:760px;margin:0 auto}
.page,.sub{display:none}.page.on,.sub.on{display:block}
.sec{font-size:12px;color:var(--text-muted);margin:14px 0 6px;display:flex;align-items:center;gap:6px}
.item{border:0.5px solid var(--border);border-radius:12px;padding:12px 14px;margin-bottom:8px;display:flex;gap:12px;align-items:flex-start}
.item .ic{width:30px;height:30px;border-radius:8px;background:var(--surface-1);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text-secondary)}
.item .ic i{font-size:16px}
.item .tt{font-size:13px;font-weight:500}
.item .ds{font-size:12px;color:var(--text-secondary);margin-top:2px;line-height:1.5}
.item .src{font-size:11px;color:var(--text-muted);margin-top:4px}
.btns{display:flex;gap:6px;margin-top:8px}.btns button{font-size:12px;padding:4px 11px}
.pri{background:var(--fill-primary)!important;color:var(--on-primary)!important;border-color:transparent!important}
.lst{border:0.5px solid var(--border);border-radius:12px;overflow:hidden}
.ln{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:0.5px solid var(--border);font-size:13px}
.ln:first-child{border-top:none}
.ln .s{font-size:12px;color:var(--text-secondary)}
.ln .rt{margin-left:auto;display:flex;gap:6px;align-items:center;font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums}
.ln button{font-size:12px;padding:3px 10px}
.ln i{font-size:16px;color:var(--text-secondary)}
.pill{font-size:11px;padding:1px 8px;border-radius:99px;background:var(--surface-1);color:var(--text-secondary)}
.ok{background:var(--bg-success);color:var(--text-success)}.bad{background:var(--bg-danger);color:var(--text-danger)}.run{background:var(--bg-accent);color:var(--text-accent)}
.chips{display:flex;gap:6px;margin:6px 0 10px;flex-wrap:wrap}
.chips span{font-size:12px;padding:3px 10px;border-radius:99px;border:0.5px solid var(--border);color:var(--text-secondary);cursor:pointer}
.chips span.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.step{display:flex;gap:10px;align-items:center;padding:10px 14px;border-top:0.5px solid var(--border);font-size:13px}
.step:first-child{border-top:none}
.num{width:22px;height:22px;border-radius:50%;background:var(--surface-1);font-size:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text-secondary)}
.fld{border:0.5px solid var(--border-strong);border-radius:8px;padding:4px 8px;font-size:12px;color:var(--text-primary);background:var(--surface-2)}
.spin{animation:sp 1s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
.gone{opacity:.45}
```

## HTML

```html
<h2 class="sr-only">Mockup halaman Inbox, Knowledge dan Tasks Works 14b: Inbox sebagai satu-satunya tempat keputusan, Skills and tools dengan tab Sources, Activity dengan run subagen dan agent coding, serta editor langkah workflow tanpa JSON.</h2>

<div class="vp" id="vp"><div class="app" id="app">
<aside class="sb">
<div class="nv" style="color:var(--text-primary);cursor:default"><span style="width:20px;height:20px;border-radius:5px;background:var(--fill-accent);color:var(--on-accent);display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:500">W</span><span style="font-weight:500">Works</span></div>
<div style="height:4px"></div>
<div class="nv"><i class="ti ti-edit" aria-hidden="true"></i>New chat</div>
<div class="nv"><i class="ti ti-search" aria-hidden="true"></i>Search</div>
<div class="nv on" data-g="inbox"><i class="ti ti-inbox" aria-hidden="true"></i>Inbox<span class="bdg" id="ibc">4</span></div>
<div class="nv" data-g="knowledge"><i class="ti ti-books" aria-hidden="true"></i>Knowledge</div>
<div class="nv" data-g="tasks"><i class="ti ti-list-check" aria-hidden="true"></i>Tasks</div>
<div class="cap">Recents</div>
<div class="nv">Refactor modul ekspor</div>
<div class="nv">Rapikan folder backup</div>
<div class="nv" style="margin-top:auto"><i class="ti ti-settings" aria-hidden="true"></i>Settings</div>
</aside>
<section class="main">

<div class="page on" id="g-inbox" style="display:none"></div>
<div class="tb" id="tb"><h3 id="pt">Inbox</h3><div class="seg" id="seg"></div></div>
<div class="bd"><div class="w">

<div class="page on" id="p-inbox">
<div class="sec"><i class="ti ti-hand-finger" aria-hidden="true"></i>Needs your decision · one place for every approval</div>
<div class="item dec"><div class="ic"><i class="ti ti-calendar-time" aria-hidden="true"></i></div><div style="flex:1"><div class="tt">Scheduled job wants to write outside its permissions</div><div class="ds">"Nightly backup" tried <code>run_shell robocopy D:\Backup E:\</code>. E:\ is not in the job's approved folders.</div><div class="src">From Tasks › Scheduled · 2 min ago</div><div class="btns"><button class="pri act">Allow once</button><button class="act">Add to job permissions</button><button class="act">Deny</button></div></div></div>
<div class="item dec"><div class="ic"><i class="ti ti-sparkles" aria-hidden="true"></i></div><div style="flex:1"><div class="tt">Supervisor suggests a new skill: <span style="font-weight:400">invoice-extract</span></div><div class="ds">Asked for 6 times this month. Built and passed 14 tests in the sandbox.</div><div class="src">From supervisor · 1 h ago</div><div class="btns"><button class="pri act">Review and install</button><button class="act">Not now</button></div></div></div>
<div class="item dec"><div class="ic"><i class="ti ti-tool" aria-hidden="true"></i></div><div style="flex:1"><div class="tt">New tool waiting: <span style="font-weight:400">csv_diff</span></div><div class="ds">Version 2 after one fix round. Reads files only.</div><div class="src">From Skills &amp; tools · yesterday</div><div class="btns"><button class="pri act">Approve</button><button class="act">View code</button><button class="act">Reject</button></div></div></div>
<div class="item dec"><div class="ic"><i class="ti ti-message-question" aria-hidden="true"></i></div><div style="flex:1"><div class="tt">Chat is waiting for you: Rapikan folder backup</div><div class="ds">A plan is ready to approve.</div><div class="btns"><button class="pri act">Open chat</button></div></div></div>
<div class="sec"><i class="ti ti-bell" aria-hidden="true"></i>Updates · merged from Tasks › Notifications</div>
<div class="lst">
<div class="ln"><i class="ti ti-circle-check" aria-hidden="true"></i>Background task finished: Index Knowledge vault<span class="rt">12 min ago</span></div>
<div class="ln"><i class="ti ti-calendar-check" aria-hidden="true"></i>Morning inbox summary ran<span class="rt">07:00</span></div>
<div class="ln"><i class="ti ti-robot" aria-hidden="true"></i>Codex run finished: refactor export · 4 files<span class="rt">yesterday</span></div>
</div>
</div>

<div class="page" id="p-knowledge">
<div class="sub on" id="k-memory"><div class="lst"><div class="ln"><i class="ti ti-brain" aria-hidden="true"></i>Proyek Works memakai SQLite lokal<span class="rt">Oct 20</span></div><div class="ln"><i class="ti ti-brain" aria-hidden="true"></i>Runner CI self-hosted di laptop<span class="rt">Oct 27</span></div></div></div>
<div class="sub" id="k-skills">
<div class="chips" id="kchips"><span class="on" data-k="inst">Installed · 14</span><span data-k="cat">Catalog</span><span data-k="wait">Waiting · 2</span><span data-k="srcs">Sources · new</span></div>
<div class="sub on" id="kk-inst"><div class="lst">
<div class="ln"><i class="ti ti-file-type-pdf" aria-hidden="true"></i>pdf<span class="s">Skill · read and summarize PDFs</span><span class="rt">used 48× this month</span></div>
<div class="ln"><i class="ti ti-table" aria-hidden="true"></i>xlsx<span class="s">Skill</span><span class="rt">used 12×</span></div>
<div class="ln"><i class="ti ti-tool" aria-hidden="true"></i>web_fetch<span class="s">Tool · network</span><span class="rt">built in</span></div>
<div class="ln"><i class="ti ti-puzzle" aria-hidden="true"></i>GitHub<span class="s">Plugin · 3 commands</span><span class="rt">v1.2</span></div>
</div></div>
<div class="sub" id="kk-cat"><div class="lst"><div class="ln"><i class="ti ti-download" aria-hidden="true"></i>docx<span class="s">Word documents</span><span class="rt"><button>Install</button></span></div><div class="ln"><i class="ti ti-download" aria-hidden="true"></i>pptx<span class="s">Slide decks</span><span class="rt"><button>Install</button></span></div></div></div>
<div class="sub" id="kk-wait"><div class="lst"><div class="ln"><i class="ti ti-hourglass" aria-hidden="true"></i>csv_diff<span class="s">Tool · also in Inbox</span><span class="rt"><button>Review</button></span></div><div class="ln"><i class="ti ti-hourglass" aria-hidden="true"></i>invoice-extract<span class="s">Skill · from supervisor</span><span class="rt"><button>Review</button></span></div></div></div>
<div class="sub" id="kk-srcs"><div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px">Where the catalog gets skills from. Works checks each source before showing its skills.</div><div class="lst">
<div class="ln"><i class="ti ti-brand-github" aria-hidden="true"></i>anthropics/skills<span class="s">GitHub · verified</span><span class="rt"><span class="pill ok">Trusted</span><button>Refresh</button></span></div>
<div class="ln"><i class="ti ti-folder" aria-hidden="true"></i>D:\MySkills<span class="s">Local folder</span><span class="rt"><span class="pill">Ask each time</span><button>Remove</button></span></div>
<div class="ln" style="color:var(--text-accent);cursor:pointer"><i class="ti ti-plus" style="color:inherit" aria-hidden="true"></i>Add source</div></div></div>
</div>
</div>

<div class="page" id="p-tasks">
<div class="sub" id="t-sched"><div class="lst"><div class="ln"><i class="ti ti-calendar-time" aria-hidden="true"></i>Nightly backup<span class="s">daily 23:00 · Manual</span><span class="rt"><span class="pill bad">Needs decision</span></span></div><div class="ln"><i class="ti ti-calendar-time" aria-hidden="true"></i>Morning inbox summary<span class="s">daily 07:00 · Plan</span><span class="rt"><span class="pill ok">Ran 07:00</span></span></div></div></div>
<div class="sub" id="t-flow">
<div style="font-size:13px;font-weight:500;margin:4px 0 8px">Workflow · Weekly report <span style="font-weight:400;font-size:12px;color:var(--text-muted)">(steps were raw JSON)</span></div>
<div class="lst">
<div class="step"><span class="num">1</span>Tool<span class="fld">read_files</span>on<span class="fld">D:\Docs\Weekly</span><i class="ti ti-grip-vertical" style="margin-left:auto;color:var(--text-muted)" aria-hidden="true"></i></div>
<div class="step"><span class="num">2</span>Skill<span class="fld">pdf</span>summarize into<span class="fld">5 bullet points</span><i class="ti ti-grip-vertical" style="margin-left:auto;color:var(--text-muted)" aria-hidden="true"></i></div>
<div class="step"><span class="num">3</span>Send to<span class="fld">Telegram</span><i class="ti ti-grip-vertical" style="margin-left:auto;color:var(--text-muted)" aria-hidden="true"></i></div>
<div class="step" style="color:var(--text-accent);cursor:pointer"><i class="ti ti-plus" aria-hidden="true"></i>Add step</div>
</div></div>
<div class="sub on" id="t-act">
<div class="chips" id="achips"><span class="on" data-f="all">All</span><span data-f="chat">Chats</span><span data-f="job">Jobs</span><span data-f="sub">Subagents · new</span><span data-f="code">Coding agents · moved here</span></div>
<div class="lst" id="alist">
<div class="ln" data-t="chat"><i class="ti ti-loader-2 spin" aria-hidden="true"></i>Refactor modul ekspor<span class="s">Chat · Manual</span><span class="rt"><span class="pill run">Running 2m</span><button>Stop</button></span></div>
<div class="ln" data-t="sub"><i class="ti ti-users" aria-hidden="true"></i>researcher → harga GPU cloud<span class="s">Subagent · 9 steps</span><span class="rt"><span class="pill ok">Done 41s</span><button>Open</button></span></div>
<div class="ln" data-t="code"><i class="ti ti-robot" aria-hidden="true"></i>Codex → refactor export<span class="s">worktree export-refactor · 4 files</span><span class="rt"><span class="pill ok">Done</span><button>View diff</button><button>Merge</button></span></div>
<div class="ln" data-t="job"><i class="ti ti-calendar-time" aria-hidden="true"></i>Nightly backup<span class="s">Job</span><span class="rt"><span class="pill bad">Waiting in Inbox</span></span></div>
<div class="ln" data-t="sub"><i class="ti ti-users" aria-hidden="true"></i>reviewer → audit kontras<span class="s">Subagent</span><span class="rt"><span class="pill bad">Failed: step limit</span><button>Open</button></span></div>
</div></div>
</div>

</div></div>
</section>
</div></div>
```
