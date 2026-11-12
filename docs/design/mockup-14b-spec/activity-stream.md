# activity-stream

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
.as summary{list-style:none;cursor:pointer}.as summary::-webkit-details-marker{display:none}
.as details>summary .cv{transition:transform 150ms}.as details[open]>summary .cv{transform:rotate(90deg)}
.as .row{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-secondary);padding:4px 0}
.as .card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2);margin:6px 0 6px 20px;overflow:hidden}
.as .ch{display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:13px}
.as .mono{font-family:var(--font-mono);font-size:12.5px;line-height:1.5}
.as .out{border-top:0.5px solid var(--border);padding:8px 12px;background:var(--surface-1);white-space:pre;overflow-x:auto}
.as .voice{font-family:var(--font-voice);font-size:16px;line-height:1.65;color:var(--text-primary);margin:10px 0}
.as .st{display:none}.as[data-s="done"] .s-done,.as[data-s="run"] .s-run,.as[data-s="wait"] .s-wait,.as[data-s="stop"] .s-stop,.as[data-s="rec"] .s-rec{display:flex}
.as .cur{display:inline-block;width:2px;height:1em;background:var(--text-accent);vertical-align:-2px;animation:bl 1s steps(1) infinite}@keyframes bl{50%{opacity:0}}
.as .spin{display:inline-block;animation:sp 1s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.as .cur,.as .spin{animation:none}}
.as .ib{border:none;background:none;padding:4px;color:var(--text-secondary);cursor:pointer;border-radius:var(--radius)}
```

## HTML

```html
<h2 class="sr-only">Mockup tampilan aktivitas agen Works dengan grup, kartu tool, jejak keputusan, ringkasan giliran, dan lima keadaan stream.</h2>

<div style="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px" id="seg">
<button data-k="done" aria-pressed="true">Selesai</button><button data-k="run">Berjalan</button><button data-k="wait">Menunggu izin</button><button data-k="stop">Dihentikan</button><button data-k="rec">Menyambung ulang</button>
</div>
<div class="as" data-s="done" id="as" style="background:var(--surface-1);border-radius:12px;padding:14px 18px">
<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
<span style="font-size:14px;font-weight:500">Fix failing CI</span>
<span class="st s-run s-wait" style="font-size:12px;color:var(--text-secondary);gap:6px;align-items:center"><i class="ti ti-loader-2 spin" aria-hidden="true"></i><span class="s-run st">Working… 0:23</span><span class="s-wait st" style="color:var(--text-warning)">Waiting for you</span></span>
<span style="flex:1"></span>
<button class="ib" id="col" aria-label="Collapse all"><i class="ti ti-fold" aria-hidden="true"></i></button>
<button class="ib" aria-label="Hide session rail" style="background:var(--surface-2)"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i></button>
</div>

<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><div style="background:var(--surface-2);border-radius:16px;padding:8px 14px;font-size:14px;max-width:80%">Tests are failing on CI. Fix them and open a PR.</div></div>

<details><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i>Thought for 4s</summary><div style="margin-left:20px;font-size:13px;color:var(--text-secondary);line-height:1.6">CI fails on the date parser test. Check the test output first, then the parser.</div></details>
<details><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i><i class="ti ti-brain" aria-hidden="true"></i>Recalled 2 memories</summary><div style="margin-left:20px;font-size:13px;color:var(--text-secondary)">Run tests with npm test · Branch names start with fix-</div></details>

<p class="voice">I'll start by checking which test fails, then look at the parser.</p>

<details><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i><i class="ti ti-world-search" aria-hidden="true"></i>Searched the web<span style="color:var(--text-muted)">· 2 results · 1.8s</span></summary>
<div class="card"><div class="ch"><i class="ti ti-search" aria-hidden="true"></i><span>date-fns parseISO timezone offset</span></div>
<div style="border-top:0.5px solid var(--border);padding:6px 12px;font-size:13px;line-height:1.9"><div>parseISO ignores local offset <span style="color:var(--text-muted)">· github.com</span></div><div>Handling UTC in tests <span style="color:var(--text-muted)">· date-fns.org</span></div></div></div></details>

<details open><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i><i class="ti ti-terminal-2" aria-hidden="true"></i>Ran 3 commands<span style="color:var(--text-danger)">· 1 failed</span><span style="color:var(--text-muted)">· 9.4s</span></summary>
<div class="card" style="border-left:3px solid var(--border-danger);border-radius:0 12px 12px 0">
<div class="ch"><i class="ti ti-x" style="color:var(--text-danger)" aria-label="failed"></i><span class="mono">$ npm test -- parser</span><span style="flex:1"></span><span style="font-size:12px;color:var(--text-danger)">exit 1</span><span style="font-size:12px;color:var(--text-muted)">6.1s</span><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button></div>
<div class="out mono">FAIL src/parser.test.ts
  ✕ parses "2026-11-01T08:00" in UTC (12 ms)
    Expected: 08:00  Received: 01:00
Tests: 1 failed, 41 passed</div>
<div style="padding:4px 12px 8px;font-size:12px;color:var(--text-accent);background:var(--surface-1)">Show all 48 lines</div></div>
<div class="card"><div class="ch"><i class="ti ti-check" style="color:var(--text-success)" aria-label="done"></i><span class="mono">$ git status</span><span style="font-size:12px;color:var(--text-muted)">(×2)</span><span style="flex:1"></span><span style="font-size:12px;color:var(--text-muted)">1.2s</span></div></div>
<div class="card"><div class="ch"><i class="ti ti-file-text" aria-hidden="true"></i><span>Read</span><span class="mono" style="color:var(--text-accent)">src/parser.ts</span><span style="color:var(--text-muted);font-size:12px">· lines 1–80</span></div></div>
</details>

<p class="voice">The parser drops the timezone. I'll pass UTC explicitly.</p>

<details open><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i><i class="ti ti-pencil" aria-hidden="true"></i>Edited 1 file<span style="color:var(--text-success)">+4</span><span style="color:var(--text-danger)">−1</span></summary>
<div class="card"><div class="ch"><span class="mono" style="color:var(--text-accent)">src/parser.ts</span><span style="flex:1"></span><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button></div>
<div class="mono" style="border-top:0.5px solid var(--border)">
<div style="background:var(--bg-danger);color:var(--text-danger);padding:0 12px">22 − return parseISO(value)</div>
<div style="background:var(--bg-success);color:var(--text-success);padding:0 12px">22 + return parseISO(value, {</div>
<div style="background:var(--bg-success);color:var(--text-success);padding:0 12px">23 +   in: tz("UTC"),</div>
<div style="background:var(--bg-success);color:var(--text-success);padding:0 12px">24 + })</div></div></div></details>

<div class="row"><i class="ti ti-shield-check" aria-hidden="true"></i>Allowed once<span class="mono" style="color:var(--text-primary)">git push origin fix-parser-utc</span></div>

<details><summary class="row"><i class="ti ti-chevron-right cv" aria-hidden="true"></i><i class="ti ti-plug" aria-hidden="true"></i>GitHub · create_pull_request<span style="color:var(--text-muted)">· 0.9s</span></summary>
<div class="card"><div class="out mono" style="border-top:none">{ "title": "Fix UTC parsing", "base": "main" }</div><div style="padding:8px 12px;font-size:13px">Created pull request #163</div></div></details>

<div class="row"><i class="ti ti-bookmark" aria-hidden="true"></i>Saved preference: run tests before pushing<span style="color:var(--text-accent);cursor:pointer">Undo</span></div>
<div class="row"><i class="ti ti-clock" aria-hidden="true"></i>Finished in background · Lint whole repo<span style="color:var(--text-accent);cursor:pointer">Open result</span></div>

<div class="card" style="margin-left:0;display:flex;align-items:center;gap:10px;padding:10px 12px;max-width:340px"><i class="ti ti-file-description" style="font-size:20px" aria-hidden="true"></i><div style="flex:1"><div style="font-size:13px">ci-report.md</div><div style="font-size:12px;color:var(--text-muted)">Markdown · 4 KB</div></div><button style="font-size:12px;padding:4px 10px">Preview</button></div>

<p class="voice s-done st" style="display:block">Fixed. The parser now pins UTC, all 42 tests pass, and the PR is open: <span style="font-family:var(--font-sans);font-size:13px;background:var(--surface-2);border:0.5px solid var(--border);border-radius:var(--radius);padding:2px 8px"><i class="ti ti-git-pull-request" aria-hidden="true"></i> works#163 · Fix UTC parsing</span></p>
<p class="voice st s-run" style="display:block">I'm opening the PR now<span class="cur"></span></p>

<div class="st s-stop" style="flex-direction:column;gap:6px;margin:8px 0">
<div class="card" style="margin:0 0 0 20px;opacity:1"><div class="ch" style="color:var(--text-muted)"><i class="ti ti-player-stop" aria-hidden="true"></i><span class="mono">$ npm run e2e</span><span style="flex:1"></span><span style="font-size:12px">Stopped — a running command may still finish</span></div></div>
<div style="border:0.5px solid var(--border-danger);background:var(--bg-danger);color:var(--text-danger);border-radius:var(--radius);padding:8px 12px;font-size:13px;display:flex;align-items:center;gap:8px">You stopped this response.<span style="flex:1"></span><button style="font-size:12px;padding:2px 10px">Retry</button></div></div>

<div class="st s-done" style="flex-direction:column;gap:4px;margin-top:6px">
<div style="font-size:12px;color:var(--text-muted)">Worked for 1m 12s · edited 1 file +4 −1 · read 3 files · ran 4 commands</div>
<div style="font-size:12px;color:var(--text-secondary);display:flex;gap:10px;align-items:center"><i class="ti ti-file-diff" aria-hidden="true"></i>Changed 1 file<span style="color:var(--text-accent)">View changes</span><span style="color:var(--text-accent)">Roll back</span></div>
<div style="display:flex;align-items:center;gap:2px;color:var(--text-secondary)"><button class="ib" aria-label="Copy"><i class="ti ti-copy" aria-hidden="true"></i></button><button class="ib" aria-label="Retry"><i class="ti ti-refresh" aria-hidden="true"></i></button><button class="ib" aria-label="Pin as chapter"><i class="ti ti-bookmark" aria-hidden="true"></i></button><button class="ib" aria-label="Read aloud"><i class="ti ti-volume" aria-hidden="true"></i></button><button class="ib" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button><span style="flex:1"></span><span style="font-size:12px;color:var(--text-muted)">Just now</span></div>
<div style="display:flex;align-items:center;gap:8px;margin:8px 0 0;font-size:12px;color:var(--text-muted)"><span style="flex:1;border-top:0.5px solid var(--border)"></span>Goal · step 3/30 · continue: PR open, waiting for CI<span style="flex:1;border-top:0.5px solid var(--border)"></span></div></div>

<div style="margin-top:14px">
<div class="st s-rec" style="justify-content:center;font-size:12px;color:var(--text-secondary);gap:6px;align-items:center;margin-bottom:6px"><i class="ti ti-loader-2 spin" aria-hidden="true"></i>Reconnecting…</div>
<div class="st s-wait" style="flex-direction:column;border:0.5px solid var(--border-strong);border-radius:12px;background:var(--surface-2);margin-bottom:8px">
<div style="padding:10px 14px;font-size:14px;font-weight:500;display:flex;align-items:center;gap:8px"><i class="ti ti-shield" aria-hidden="true"></i>Run command<span style="flex:1"></span><span style="font-size:12px;font-weight:400;color:var(--text-warning)">Expires in 9:42</span></div>
<div class="out mono" style="border-top:0.5px solid var(--border)">git push origin fix-parser-utc</div>
<div style="padding:6px 14px;font-size:13px;color:var(--text-secondary)">Publishes the branch so the PR can be opened.</div>
<div style="border-top:0.5px solid var(--border);padding:6px 8px;font-size:13px">
<div style="display:flex;gap:10px;padding:6px;border-radius:var(--radius);background:var(--surface-1)"><span style="color:var(--text-muted)">1</span>Allow once</div>
<div style="display:flex;gap:10px;padding:6px"><span style="color:var(--text-muted)">2</span>Allow for this chat</div>
<div style="display:flex;gap:10px;padding:6px"><span style="color:var(--text-muted)">3</span>Deny</div></div></div>
<div class="st s-run" style="margin-bottom:6px"><span style="font-size:12px;border:0.5px solid var(--border);border-radius:var(--radius);padding:2px 8px;color:var(--text-secondary)">Queued: also update the changelog <i class="ti ti-x" aria-label="Remove"></i></span></div>
<div style="border:0.5px solid var(--border);border-radius:16px;background:var(--surface-2);padding:10px 12px;display:flex;align-items:center;gap:8px">
<i class="ti ti-paperclip" style="color:var(--text-secondary)" aria-hidden="true"></i><span style="flex:1;font-size:14px;color:var(--text-muted)" id="ph">Reply to Works</span><span style="font-size:12px;color:var(--text-secondary)">Sonnet</span>
<span id="sb" style="width:32px;height:32px;border-radius:var(--radius);background:var(--text-primary);color:var(--surface-2);display:flex;align-items:center;justify-content:center"><i class="ti ti-arrow-up" id="si" aria-hidden="true"></i></span></div></div>
</div>
```
