# subagen

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Varian A · violet (`id="vA"`)
- Varian B · info (`id="vB"`)
- Putar ulang (`id="replay"`)

## CSS

```css
:root{--surface-2:#ffffff;--surface-1:#f2f2f7;--surface-0:#e5e5ea;
--text-primary:#000000;--text-secondary:rgba(60,60,67,.75);--text-muted:rgba(60,60,67,.75);
--border:rgba(60,60,67,.29);--border-strong:rgba(60,60,67,.4);--border-stronger:#8e8e93;
--text-accent:#0062cc;--bg-accent:rgba(0,122,255,.12);--border-accent:#007aff;
--text-danger:#bc1b11;--bg-danger:rgba(215,0,21,.12);--border-danger:#d70015;
--text-success:#187034;--bg-success:rgba(52,199,89,.16);--border-success:#34c759;
--text-warning:#a84b00;--bg-warning:rgba(255,149,0,.16);--border-warning:#ff9500;--text-pro:#8944ab;--bg-pro:rgba(175,82,222,.14);--border-pro:#af52de;--text-info:#005ab8;--bg-info:rgba(0,122,255,.12);
--font-sans:"Inter Variable",Inter,system-ui,"Segoe UI",sans-serif;--font-voice:"Source Serif 4",Georgia,"Times New Roman",serif;
--font-mono:"JetBrains Mono",ui-monospace,"Cascadia Code",Consolas,monospace;
--radius:8px;--pad-sm:8px;--pad-md:12px;--pad-lg:16px;--pad-xl:24px;--gap-xs:4px;--gap-sm:8px;--gap-md:12px;--gap-lg:16px;--gap-xl:24px;}
@media (prefers-color-scheme: dark){:root:not([data-theme=light]){--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;--text-pro:#da8fff;--bg-pro:rgba(191,90,242,.2);--border-pro:#bf5af2;--text-info:#5aaaff;--bg-info:rgba(10,132,255,.12);}}
:root[data-theme=dark]{--surface-2:#1c1c1e;--surface-1:#2c2c2e;--surface-0:#3a3a3c;
--text-primary:#ffffff;--text-secondary:rgba(235,235,245,.6);--text-muted:rgba(235,235,245,.6);
--border:rgba(84,84,88,.6);--border-strong:rgba(84,84,88,.9);--border-stronger:#8e8e93;
--text-accent:#4da3ff;--bg-accent:rgba(10,132,255,.2);--border-accent:#0a84ff;
--text-danger:#ff7a72;--bg-danger:rgba(255,69,58,.2);--border-danger:#ff453a;
--text-success:#30d158;--bg-success:rgba(48,209,88,.18);--border-success:#30d158;
--text-warning:#ff9f0a;--bg-warning:rgba(255,159,10,.2);--border-warning:#ff9f0a;--text-pro:#da8fff;--bg-pro:rgba(191,90,242,.2);--border-pro:#bf5af2;--text-info:#5aaaff;--bg-info:rgba(10,132,255,.12);}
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
.wrap{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:14px;border:0.5px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-2)}
.chat{font-size:13px;min-width:0}
.um{background:var(--surface-1);padding:8px 12px;border-radius:14px;max-width:85%;margin:0 0 10px auto;width:fit-content}
.row{display:flex;align-items:center;gap:6px;height:24px;font-size:12px;color:var(--text-secondary);cursor:pointer;border-radius:6px;padding:0 6px;margin-left:-6px;width:fit-content}
.row:hover{background:var(--surface-1);color:var(--text-primary)}
.row i{font-size:13px}
.ans{font-family:Georgia,"Source Serif 4",serif;font-size:14px;line-height:1.6;margin:8px 0;color:var(--text-primary)}
.ins{display:flex;flex-direction:column;gap:8px}
.card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2);overflow:hidden;transition:border-color .15s}
.card.hl{border-color:var(--border-accent)}
.ch{display:flex;align-items:center;gap:8px;min-height:40px;padding:0 12px;font-size:13px;cursor:pointer;user-select:none}
.ch:hover{background:var(--surface-1)}
.tri{font-size:11px!important;color:var(--text-muted);transition:transform .15s}
.card.open>.ch .tri{transform:rotate(90deg)}
.sum{margin-left:auto;color:var(--text-muted);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.cb{display:none;padding:0 12px 10px}
.card.open>.cb{display:block}
.li{display:flex;align-items:center;gap:10px;height:28px;font-size:12px;color:var(--text-secondary)}
.li i{font-size:15px}
.av{width:22px;height:22px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.av i{font-size:13px}
.av.res{background:var(--bg-accent);color:var(--text-accent)}
.av.cod{background:var(--bg-pro);color:var(--text-pro)}
.cvar{display:none}
body[data-cod] .cvar{display:grid;grid-template-columns:330px minmax(0,1fr);gap:14px;border:0.5px solid var(--border);border-radius:12px;padding:14px;background:var(--surface-2)}
body[data-cod] .wrap{display:none}
body[data-cod=b] .av.cod{background:var(--bg-info);color:var(--text-info)}
.cvar .ins .ch{cursor:default}
.cvar .cap{font-size:12px;line-height:1.6;color:var(--text-secondary)}
.cvar .cap h3{font-size:13px;color:var(--text-primary);margin:0 0 6px}
.cvar .cap table{border-collapse:collapse;margin:8px 0;font-variant-numeric:tabular-nums}
.cvar .cap td,.cvar .cap th{border:0.5px solid var(--border);padding:4px 10px;text-align:left;font-weight:400}
.cvar .cap th{color:var(--text-primary);font-weight:500}
.cvar .cap code{font-family:var(--font-mono);font-size:11px}
.ctl button[aria-pressed=true]{background:var(--bg-accent);border-color:var(--border-accent);color:var(--text-accent)}
.av.rev{background:var(--bg-warning);color:var(--text-warning)}
.av.wri{background:var(--bg-success);color:var(--text-success)}
.nm{font-weight:500;color:var(--text-primary)}
.task{font-size:12px;color:var(--text-secondary);margin:-2px 0 8px 30px;line-height:1.45}
.meta{display:flex;align-items:center;gap:10px;margin:0 0 6px 30px;font-size:11px;color:var(--text-muted)}
.bar{flex:1;height:3px;border-radius:2px;background:var(--surface-1);overflow:hidden}
.bar span{display:block;height:100%;background:var(--fill-accent);transition:width .25s}
.log{margin-left:30px;border-left:1.5px solid var(--border);padding:2px 0 2px 10px;max-height:150px;overflow-y:auto;font-family:var(--font-mono);font-size:11px;line-height:1.6;color:var(--text-secondary);scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent}
.log div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.log .t{color:var(--text-muted);margin-right:6px}
.log .err{color:var(--text-danger)}
.log .ok{color:var(--text-success)}
.log .new{animation:fi .25s ease-out}@keyframes fi{from{opacity:0;transform:translateY(2px)}}
.acts{display:flex;gap:6px;margin:8px 0 0 30px}
.acts button{font-size:11px;padding:2px 9px}
.stop{width:22px;height:22px;border:0.5px solid var(--border-strong);border-radius:6px;display:inline-flex;align-items:center;justify-content:center;background:none;padding:0;cursor:pointer;flex-shrink:0}
.stop::after{content:"";width:7px;height:7px;border-radius:1.5px;background:var(--text-secondary)}
.stop:hover{background:var(--surface-1)}
.dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.run{background:var(--fill-accent);animation:pl 1.4s ease-in-out infinite}@keyframes pl{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.run,.log .new{animation:none}}
.fin .li{cursor:pointer;border-radius:6px;padding:0 4px;margin:0 -4px}
.fin .li:hover{background:var(--surface-1)}
.ctl{display:flex;gap:6px;margin:0 0 10px;flex-wrap:wrap}
.ctl button{font-size:12px;padding:4px 10px}
```

## HTML

```html
<h2 class="sr-only">Mockup kartu subagen di inspector Works: satu kartu per subagen yang berjalan dengan ikon per profil, status dan durasi, log stream langsung yang bisa dibuka, tombol stop, dan kartu ringkas untuk subagen yang selesai.</h2>

<div class="ctl"><button id="vA" aria-pressed="false">Varian A · violet</button><button id="vB" aria-pressed="false">Varian B · info</button><button id="replay"><i class="ti ti-player-play" aria-hidden="true"></i> Putar ulang</button><span style="font-size:12px;color:var(--text-secondary);align-self:center">Klik kepala kartu untuk membuka/menutup log · tombol kotak = stop subagen · klik baris "Agent" di chat untuk menyorot kartunya.</span></div>
<div class="cvar"><div class="ins"><div class="card"><div class="ch"><span class="av res"><i class="ti ti-world-search" aria-hidden="true"></i></span><span class="nm">researcher</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">Running · 12s</span></div></div><div class="card"><div class="ch"><span class="av cod"><i class="ti ti-code" aria-hidden="true"></i></span><span class="nm">coder</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">Running · 8s</span></div></div><div class="card"><div class="ch"><span class="av rev"><i class="ti ti-eye-check" aria-hidden="true"></i></span><span class="nm">reviewer</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">Waiting</span></div></div><div class="card"><div class="ch"><span class="av wri"><i class="ti ti-pencil" aria-hidden="true"></i></span><span class="nm">writer</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">Done</span></div></div></div><div id="capA" hidden><div class="cap"><h3>Varian A · violet (token baru berbasis systemPurple HIG)</h3><p><code>--border-pro</code> #af52de (terang) / #bf5af2 (gelap) = systemPurple. Pola sama dengan <code>--bg-*</code>/<code>--text-*</code> lain. Perlu token baru <code>--status-pro*</code> di Works.</p><table><tr><th>Tema</th><th>Latar avatar <code>cod</code></th><th>Teks/ikon</th><th>Kontras</th></tr><tr><td>Terang</td><td><code>--bg-pro</code> rgba(175,82,222,.14) → #f4e7fa di atas #fff</td><td><code>--text-pro</code> #8944ab</td><td>5.08:1</td></tr><tr><td>Gelap</td><td><code>--bg-pro</code> rgba(191,90,242,.2) → #3d2848 di atas #1c1c1e</td><td><code>--text-pro</code> #da8fff</td><td>5.86:1</td></tr></table></div></div><div id="capB" hidden><div class="cap"><h3>Varian B · token info yang sudah ada (seperti PR 365)</h3><p>Tanpa token baru. Catatan: hampir sama dengan <code>res</code> (aksen biru, latar #e0efff / #18314b), jadi researcher dan coder sulit dibedakan hanya dari warna; ikon yang membedakan.</p><table><tr><th>Tema</th><th>Latar avatar <code>cod</code></th><th>Teks/ikon</th><th>Kontras</th></tr><tr><td>Terang</td><td><code>--status-info-bg</code> rgba(0,122,255,.12) → #e0efff</td><td><code>--status-info-text</code> #005ab8</td><td>5.69:1</td></tr><tr><td>Gelap</td><td><code>--status-info-bg</code> rgba(10,132,255,.12) → #1a2839</td><td><code>--status-info-text</code> #5aaaff</td><td>6.13:1</td></tr></table></div></div></div>
<div class="wrap">
<div class="chat">
<div class="um">Bandingkan harga GPU cloud 3 penyedia, tulis ringkasan, lalu cek ulang angkanya.</div>
<div class="row" data-goto="a1"><i class="ti ti-users" aria-hidden="true"></i>Started 3 subagents<i class="ti ti-chevron-right" style="font-size:11px" aria-hidden="true"></i></div>
<div class="row" data-goto="a1" style="margin-left:12px"><span class="av res" style="width:16px;height:16px;border-radius:4px"><i class="ti ti-world-search" style="font-size:10px" aria-hidden="true"></i></span>researcher · harga GPU</div>
<div class="row" data-goto="a2" style="margin-left:12px"><span class="av wri" style="width:16px;height:16px;border-radius:4px"><i class="ti ti-pencil" style="font-size:10px" aria-hidden="true"></i></span>writer · ringkasan</div>
<div class="row" data-goto="a3" style="margin-left:12px"><span class="av rev" style="width:16px;height:16px;border-radius:4px"><i class="ti ti-eye-check" style="font-size:10px" aria-hidden="true"></i></span>reviewer · cek angka</div>
<div class="ans" id="ansTxt">Tiga subagen sedang bekerja. Kartu di kanan menunjukkan apa yang dilakukan masing-masing; jawaban gabungan muncul di sini setelah semuanya selesai.</div>
</div>

<div class="ins">
<div class="card"><div class="ch"><span>Environment</span><i class="ti ti-caret-down-filled tri" style="transform:none" aria-hidden="true"></i></div>
<div class="cb" style="display:block"><div class="li"><i class="ti ti-device-laptop" aria-hidden="true"></i>This computer</div><div class="li"><i class="ti ti-folder" aria-hidden="true"></i>Works-AI-Agent <span style="color:var(--text-muted)">· D:\VSCode</span></div></div></div>
<div class="card"><div class="ch"><span>Context</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">43%</span></div></div>

<div class="card open" id="a1" data-p="res"><div class="ch"><span class="av res"><i class="ti ti-world-search" aria-hidden="true"></i></span><span class="nm">researcher</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum"><span class="st">Running</span> · <span class="el">0s</span></span><button class="stop" aria-label="Stop researcher"></button></div>
<div class="cb"><div class="task">Kumpulkan harga per jam H100 dan A100 di AWS, GCP, Azure (on-demand, region Asia).</div>
<div class="meta"><span class="steps">Step 0 of 12</span><span class="bar"><span style="width:0%"></span></span></div>
<div class="log"></div>
<div class="acts"><button>Open in Tasks</button><button>Copy log</button></div></div></div>

<div class="card" id="a2" data-p="wri"><div class="ch"><span class="av wri"><i class="ti ti-pencil" aria-hidden="true"></i></span><span class="nm">writer</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum"><span class="st">Waiting for researcher</span> · <span class="el">0s</span></span><button class="stop" aria-label="Stop writer"></button></div>
<div class="cb"><div class="task">Tulis ringkasan 5 poin dari temuan researcher, dengan tabel perbandingan.</div>
<div class="meta"><span class="steps">Step 0 of 6</span><span class="bar"><span style="width:0%"></span></span></div>
<div class="log"></div>
<div class="acts"><button>Open in Tasks</button><button>Copy log</button></div></div></div>

<div class="card" id="a3" data-p="rev"><div class="ch"><span class="av rev"><i class="ti ti-eye-check" aria-hidden="true"></i></span><span class="nm">reviewer</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum"><span class="st">Running</span> · <span class="el">0s</span></span><button class="stop" aria-label="Stop reviewer"></button></div>
<div class="cb"><div class="task">Cocokkan setiap angka dengan halaman harga resmi; tandai yang berbeda lebih dari 5%.</div>
<div class="meta"><span class="steps">Step 0 of 8</span><span class="bar"><span style="width:0%"></span></span></div>
<div class="log"></div>
<div class="acts"><button>Open in Tasks</button><button>Copy log</button></div></div></div>

<div class="card fin" id="fin" style="display:none"><div class="ch"><span class="av" style="background:var(--surface-1);color:var(--text-secondary)"><i class="ti ti-users" aria-hidden="true"></i></span><span>Subagents</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum" id="finSum">0 finished</span></div><div class="cb" id="finList"></div></div>

<div class="card"><div class="ch"><span>Connectors</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">11 to reconnect</span></div></div>
<div class="card"><div class="ch"><span>Changes</span><i class="ti ti-caret-right-filled tri" aria-hidden="true"></i><span class="sum">4 files</span></div></div>
</div>
</div>
```
