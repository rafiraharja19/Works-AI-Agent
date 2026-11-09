# sidebar

Dibuat oleh `scripts/mockup-spec.mjs` dari `docs/design/mockup-14b.html`. Jangan edit manual.

## Keadaan (.ctl)

- Inspector (`id="bIns"`)
- Sidebar rail (`id="bRail"`)
- Expanded (`id="bExp"`)
- Rail (`id="bRB"`)
- Rail · 12 (`id="bRB12"`)
- Sekarang (tanpa aksi) (`id="fv0" data-fv="0"`)
- B · diam (`id="fvB" data-fv="B"`)
- B · hover (`id="fvBh" data-fv="Bh"`)
- Sekarang (tanpa aksi) (`id="fl0" data-fl="0"`)
- A · diam (`id="flA" data-fl="A"`)
- A · menu (`id="flAm" data-fl="Am"`)
- B · diam (`id="flB" data-fl="B"`)
- B · hover (`id="flBh" data-fl="Bh"`)
- C · diam (`id="flC" data-fl="C"`)
- C · hover (`id="flCh" data-fl="Ch"`)
- C · menu (`id="flCm" data-fl="Cm"`)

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
.ctl{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.ctl button{font-size:12px;padding:4px 10px}
.ctl button.on{background:var(--bg-accent);color:var(--text-accent);border-color:var(--border-accent)}
.vp{position:relative;width:100%;height:440px;overflow:hidden;border-radius:12px;border:0.5px solid var(--border);background:var(--surface-0)}
.app{position:absolute;top:0;left:0;width:1100px;height:710px;transform-origin:top left;display:flex;font-size:14px;color:var(--text-primary);background:var(--surface-2)}
.sb{width:240px;flex-shrink:0;background:var(--surface-1);border-right:0.5px solid var(--border);display:flex;flex-direction:column;padding:10px 8px;gap:2px;transition:width .25s ease}
.sb.rail{width:56px}.sb.rail .lbl,.sb.rail .rec,.sb.rail .badge{display:none}
.row{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:8px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;cursor:pointer}
.row:hover,.row.act{background:var(--surface-0)}.row.act{color:var(--text-primary)}
.row i{font-size:18px;flex-shrink:0}
.rec .row{height:30px;font-size:13px}
.sec{font-size:11px;color:var(--text-muted);padding:12px 10px 4px}
.badge{margin-left:auto;font-size:11px;background:#0a84ff;color:#fff;border-radius:99px;padding:0 6px}
.main{flex:1;display:flex;flex-direction:column;min-width:0;position:relative}
.tb{height:48px;flex-shrink:0;display:flex;align-items:center;gap:4px;padding:0 12px}
.ib{width:30px;height:30px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary);cursor:pointer;position:relative;border:none;background:none;padding:0}
.ib:hover,.ib.on{background:var(--surface-1)}.ib.on{color:var(--text-primary)}.ib i{font-size:17px}
.dot{position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--text-warning)}
.body{flex:1;display:flex;min-height:0}
.center{flex:1;display:flex;flex-direction:column;min-width:0}
.chat{flex:1;overflow:hidden;padding:16px 0;display:flex;flex-direction:column;align-items:center}
.col{width:600px;max-width:90%}
.um{background:var(--surface-1);padding:10px 14px;border-radius:16px;max-width:70%;margin:0 0 18px auto;width:fit-content}
.am{line-height:1.65;margin-bottom:14px}
.cmp{width:620px;max-width:92%;margin:0 auto 18px;border:0.5px solid var(--border-strong);border-radius:20px;padding:12px 14px 8px;background:var(--surface-2)}
.ph{color:var(--text-muted);min-height:36px}
.cmpb{display:flex;align-items:center;gap:4px}
.send{width:32px;height:32px;border-radius:50%;background:var(--text-primary);color:var(--surface-2);display:flex;align-items:center;justify-content:center}
.ins{width:0;flex-shrink:0;overflow:hidden;transition:width .25s cubic-bezier(.2,.8,.2,1)}
.ins.open{width:296px}
.insi{width:284px;padding:4px 12px 12px 0;display:flex;flex-direction:column;gap:8px}
.card{border:0.5px solid var(--border);border-radius:12px;background:var(--surface-2);overflow:hidden;opacity:0;transform:translateX(24px);transition:opacity .25s ease,transform .25s cubic-bezier(.2,.8,.2,1)}
.ins.open .card{opacity:1;transform:none}
.ins.open .card:nth-child(2){transition-delay:.03s}.ins.open .card:nth-child(3){transition-delay:.06s}.ins.open .card:nth-child(4){transition-delay:.09s}.ins.open .card:nth-child(5){transition-delay:.12s}.ins.open .card:nth-child(6){transition-delay:.15s}
.ch{height:38px;display:flex;align-items:center;gap:8px;padding:0 12px;cursor:pointer;font-size:13px}
.ch:hover{background:var(--surface-1)}
.ch>i:first-child{color:var(--text-secondary);font-size:15px}
.sum{margin-left:auto;color:var(--text-muted);font-size:12px;font-variant-numeric:tabular-nums}
.cv{transition:transform .15s;color:var(--text-muted);font-size:14px}
.card.op .cv{transform:rotate(90deg)}
.cb{display:none;padding:2px 12px 10px;font-size:12px;color:var(--text-secondary)}
.card.op .cb{display:block}
.li{display:flex;align-items:center;gap:8px;height:24px;white-space:nowrap;overflow:hidden}
.li i{font-size:14px;color:var(--text-muted)}
.mut{color:var(--text-muted)}
.bar{height:4px;border-radius:2px;background:var(--surface-0);width:56px;overflow:hidden}
.bar span{display:block;height:100%}
.tg{width:28px;height:16px;border-radius:99px;background:#0a84ff;position:relative;margin-left:auto}
.tg::after{content:"";position:absolute;right:2px;top:2px;width:12px;height:12px;border-radius:50%;background:#fff}
.stop{width:16px;height:16px;border:0.5px solid var(--border-strong);border-radius:4px;display:inline-flex;align-items:center;justify-content:center}
.stop::after{content:"";width:6px;height:6px;background:var(--text-secondary);border-radius:1px}
.sb .colb,.sb .xb{display:none}
.sb .ib:hover{background:var(--surface-0)}
.ib28{width:28px;height:28px;min-height:0;border-radius:6px}
.ib36{width:36px;height:36px;min-height:0;border-radius:8px;align-self:center}
.sb[data-v] .colb{display:inline-flex;margin-left:auto}
.sb[data-v].rail .colb{display:none}
.sb[data-v=B].rail .xb{display:inline-flex}
.sb.rail[data-v] .row{width:36px;height:36px;padding:0;justify-content:center;align-self:center;position:relative}
.sb.rail[data-v] .badge{display:block;position:absolute;top:2px;right:0;margin:0;height:16px;min-width:16px;padding:0 4px;line-height:16px;text-align:center;border-radius:99px;background:#0a84ff;color:#fff}
/* 6.1a: baris folder kerja, aksi ganti folder (varian B terpilih) */
.fr{position:relative;gap:8px;border-radius:6px;overflow:visible}
.fr .nm{color:var(--text-primary);flex:none}
.fr .pt{color:var(--text-muted);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.fr .lk{margin-left:auto;flex:none;min-height:24px;height:24px;padding:0 6px;font-size:12px;border:0;background:transparent;color:var(--text-accent);border-radius:6px}
.fr .lk:hover{background:var(--bg-accent)}
.fr.vb .lk{opacity:0}
.fr.vb:hover .lk,.fr.vb.hv .lk,.fr.vb:focus-within .lk{opacity:1}
.fr.vb:hover,.fr.vb.hv{background:var(--surface-1)}
.fcap{font-size:12px;color:var(--text-secondary);margin:-4px 0 10px;max-width:640px}
/* 6.4a: aksi tambahan baris berkas kartu Files (A menu klik kanan, B ikon hover, C tombol ⋯) */
.card.fm{overflow:visible}
.fm .cb{padding-bottom:6px}
.fm .fl{position:relative;gap:8px;border-radius:6px;overflow:visible;padding:0 4px;margin:0 -4px;cursor:pointer}
.fl .nm{color:var(--text-primary);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.fl .sz{margin-left:auto;flex:none;color:var(--text-muted)}
.fl .ac{display:none;margin-left:auto;flex:none;gap:2px}
.fl .ab{width:20px;height:20px;min-height:0;padding:0;border:0;background:transparent;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-secondary)}
.fl .ab i{font-size:14px;color:inherit}
.fl .ab:hover,.fl .ab.on{background:var(--surface-0);color:var(--text-primary)}
.fm .fl:is(:hover,.hv,:focus-within){background:var(--surface-1)}
.fm:is(.vB,.vC) .fl:is(:hover,.hv,:focus-within) .ac{display:inline-flex}
.fm:is(.vB,.vC) .fl:is(:hover,.hv,:focus-within) .sz{display:none}
.fmenu{display:none;position:absolute;top:26px;right:0;z-index:8;width:180px;background:var(--surface-2);border:0.5px solid var(--border-strong);border-radius:12px;padding:6px;box-shadow:0 4px 16px rgba(0,0,0,.18);color:var(--text-primary);font-size:13px;white-space:normal}
.fmenu.open{display:block}
.fmenu.at{left:56px;right:auto;top:22px}
.fmenu .mi{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:8px;cursor:pointer}
.fmenu .mi:hover,.fmenu .mi.kb{background:var(--surface-1)}
.fmenu .mi i{font-size:14px;color:var(--text-secondary)}
```

## HTML

```html
<h2 class="sr-only">Mockup Works revisi: inspector kartu menyatu dengan kanvas chat, muncul dari kanan tanpa panel atau garis pemisah.</h2>


<div class="ctl">
  <button id="bIns" class="on">Inspector</button>
  <button id="bRail">Sidebar rail</button>
  <button id="bExp">Expanded</button><button id="bRB">Rail</button><button id="bRB12">Rail · 12</button>
</div>
<div class="ctl" role="group" aria-label="Keadaan 6.1a baris folder"><span>Keadaan 6.1a:</span><button id="fv0" data-fv="0" class="on">Sekarang (tanpa aksi)</button><button id="fvB" data-fv="B">B · diam</button><button id="fvBh" data-fv="Bh">B · hover</button></div>
<div class="fcap" id="fcap" aria-live="polite">Sekarang: nama folder + path induk abu, tanpa aksi ganti folder.</div>
<div class="ctl" role="group" aria-label="Keadaan 6.4a aksi baris berkas"><span>Keadaan 6.4a:</span><button id="fl0" data-fl="0" class="on">Sekarang (tanpa aksi)</button><button id="flA" data-fl="A">A · diam</button><button id="flAm" data-fl="Am">A · menu</button><button id="flB" data-fl="B">B · diam</button><button id="flBh" data-fl="Bh">B · hover</button><button id="flC" data-fl="C">C · diam</button><button id="flCh" data-fl="Ch">C · hover</button><button id="flCm" data-fl="Cm">C · menu</button></div>
<div class="fcap" id="lcap" aria-live="polite">Sekarang: baris berkas hanya nama + ukuran. Unduh dan Lompat ke pesan tidak terjangkau dari baris.</div>

<div class="vp" id="vp"><div class="app" id="app">
  <aside class="sb" id="sb">
    <div class="row" style="color:var(--text-primary)"><svg width="20" height="20" viewBox="0 0 1024 1024" style="flex-shrink:0"><rect width="1024" height="1024" rx="230" fill="#0a84ff"/><path d="M250 290 L380 730 L512 440 L644 730 L774 290" fill="none" stroke="#fff" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="lbl" style="font-weight:500">Works</span><button class="ib ib28 colb" id="colb" aria-label="Collapse sidebar" title="Collapse sidebar (Ctrl+\)"><i class="ti ti-layout-sidebar-left-collapse" aria-hidden="true"></i></button></div>
    <button class="ib ib36 xb" id="xb" aria-label="Expand sidebar" title="Expand sidebar (Ctrl+\)"><i class="ti ti-layout-sidebar-left-expand" aria-hidden="true"></i></button>
    <div style="height:6px"></div>
    <div class="row"><i class="ti ti-edit" aria-hidden="true"></i><span class="lbl">New chat</span></div>
    <div class="row"><i class="ti ti-search" aria-hidden="true"></i><span class="lbl">Search</span></div>
    <div class="row"><i class="ti ti-inbox" aria-hidden="true"></i><span class="lbl">Inbox</span><span class="badge" id="bdg">3</span></div>
    <div class="row"><i class="ti ti-books" aria-hidden="true"></i><span class="lbl">Knowledge</span></div>
    <div class="row"><i class="ti ti-list-check" aria-hidden="true"></i><span class="lbl">Tasks</span></div>
    <div class="rec"><div class="sec">Today</div><div class="row act">Rencana rilis 1.3.0</div><div class="row">Debug provider fallback</div><div class="sec">Previous 7 days</div><div class="row">Riset harga GPU cloud</div><div class="row">Ringkasan rapat sprint</div></div>
    <div style="margin-top:auto;border-top:0.5px solid var(--border);padding-top:6px"><div class="row"><i class="ti ti-settings" aria-hidden="true"></i><span class="lbl">Settings</span></div></div>
  </aside>

  <section class="main">
    <div class="tb">
      <span style="font-weight:500;margin-left:4px">Rencana rilis 1.3.0</span>
      <div style="margin-left:auto;display:flex;gap:2px">
        <button class="ib" aria-label="Sumber web"><i class="ti ti-world" aria-hidden="true"></i></button>
        <button class="ib" aria-label="Berkas"><i class="ti ti-folder" aria-hidden="true"></i></button>
        <button class="ib" aria-label="Export"><i class="ti ti-download" aria-hidden="true"></i></button>
        <button class="ib" aria-label="More"><i class="ti ti-dots" aria-hidden="true"></i></button>
        <button class="ib on" id="tIns" aria-label="Inspector"><i class="ti ti-layout-sidebar-right" aria-hidden="true"></i><span class="dot"></span></button>
      </div>
    </div>
    <div class="body">
      <div class="center">
        <div class="chat"><div class="col">
          <div class="um">Buat daftar periksa rilis 1.3.0 dan cek CI terakhir.</div>
          <div class="am">Berikut daftar periksa rilis 1.3.0. Status CI cabang <code>main</code>: semua job hijau.</div>
          <div class="am" style="color:var(--text-secondary);font-size:13px;display:flex;align-items:center;gap:8px"><i class="ti ti-terminal-2" aria-hidden="true"></i> Menjalankan <code>run_offline_tests.py</code> · 9m</div>
          <div class="am">1. Bump versi di <code>package.json</code><br>2. Jalankan gerbang global<br>3. Build <code>win-unpacked</code> dan uji splash</div>
        </div></div>
        <div class="cmp"><div class="ph">Ask Works anything…</div><div class="cmpb">
          <button class="ib" aria-label="Lampirkan"><i class="ti ti-plus" aria-hidden="true"></i></button>
          <span class="mut" style="font-size:12px;margin-left:auto;margin-right:8px">Gemini 3.1 Flash <i class="ti ti-chevron-down" aria-hidden="true"></i></span>
          <span class="send"><i class="ti ti-arrow-up" aria-hidden="true"></i></span></div></div>
      </div>

      <aside class="ins open" id="ins"><div class="insi">
        <div class="card op"><div class="ch"><i class="ti ti-device-laptop" aria-hidden="true"></i>Environment<i class="ti ti-settings" style="margin-left:auto;color:var(--text-muted)" aria-hidden="true"></i><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb">
            <div class="li"><i class="ti ti-cpu" aria-hidden="true"></i><span style="color:var(--text-primary)">Gemini 3.1 Flash</span><span class="mut">· Google</span></div>
            <div class="li" id="fold"><i class="ti ti-folder" aria-hidden="true"></i><span style="color:var(--text-primary)">Works-AI-Agent</span><span class="mut">D:\VSCode</span></div>
            <div class="li"><i class="ti ti-antenna" aria-hidden="true"></i><span style="color:var(--text-primary)">Remote control</span><span class="tg"></span></div>
          </div></div>
        <div class="card"><div class="ch"><i class="ti ti-gauge" aria-hidden="true"></i>Context<span class="sum">81%</span><span class="bar"><span style="width:81%;background:var(--text-warning)"></span></span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb"><div class="li">104.000 / 128.000 tokens</div><button style="font-size:12px;margin-top:4px">Compact</button></div></div>
        <div class="card"><div class="ch"><i class="ti ti-plug-connected" aria-hidden="true"></i>Connectors<span class="sum">3 active · 2 sign-in</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb"><div class="li"><span style="width:6px;height:6px;border-radius:50%;background:var(--text-success)"></span>Playwright</div><div class="li"><span style="width:6px;height:6px;border-radius:50%;background:var(--text-warning)"></span>GitHub<button style="font-size:11px;margin-left:auto;padding:1px 8px">Sign in</button></div></div></div>
        <div class="card"><div class="ch"><i class="ti ti-git-compare" aria-hidden="true"></i>Changes<span class="sum">4 files</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb"><div class="li"><i class="ti ti-file" aria-hidden="true"></i>package.json<span style="margin-left:auto;color:var(--text-success)">+1</span><span style="color:var(--text-danger)">−1</span></div><button style="font-size:12px;margin-top:4px">Rollback turn</button></div></div>
        <div class="card op"><div class="ch"><i class="ti ti-player-play" aria-hidden="true"></i>Background tasks<span class="sum">1 running</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb"><div class="li" title="Menjalankan run_offline_tests.py penuh"><i class="ti ti-loader-2" aria-hidden="true"></i><span style="color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;max-width:140px">Menjalankan run_offline_tests.py penuh</span><span class="mut" style="margin-left:auto">9m</span><span class="stop"></span></div><div class="li mut"><i class="ti ti-check" aria-hidden="true"></i>12 finished</div></div></div>
        <div class="card"><div class="ch"><i class="ti ti-files" aria-hidden="true"></i>Files<span class="sum">6</span><i class="ti ti-chevron-right cv" aria-hidden="true"></i></div>
          <div class="cb" id="flb"><div class="li"><i class="ti ti-file-type-pdf" aria-hidden="true"></i>release-notes.pdf<span class="mut" style="margin-left:auto">84 KB</span></div></div></div>
      </div></aside>
    </div>
  </section>
</div></div>
```
