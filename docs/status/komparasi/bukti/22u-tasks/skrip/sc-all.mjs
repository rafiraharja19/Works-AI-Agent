export default async ({ ev, shot, go, clickBtn, sleep, waitFor, page, out }) => {
  const api = (path, method, body) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body ?? null))} === "null" ? undefined : ${JSON.stringify(JSON.stringify(body ?? null))} }); return r.status; })()`);
  await go("#/tasks?tab=scheduled");
  console.log("pre-job"); console.log("job", await api("/api/schedule/jobs", "POST", { name: "Morning summary", instruction: "Summarize my notes", schedule_kind: "daily", schedule_spec: { time: "09:00" }, catch_up: "skip", max_seconds: 600, max_steps: 4, notify: { channels: ["history"], on: ["completed"] }, mode: "manual" }));
  console.log("pre-rem"); await api("/api/reminders", "POST", { title: "Pay rent", detail: null, due_at: null, priority: "high", recurrence: "none" });
  const mouse = (type, x, y) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  const rootScroll = () => ev(`(() => { const r = document.querySelector("div.h-dvh"); return r ? r.scrollTop : -1; })()`);
  const results = [];
  for (const theme of (process.env.THEMES ?? "light,dark").split(",")) {
    console.log("theme", theme); await ev(`(localStorage.setItem("works.theme", "${theme}"), void window.works.desktop.setTheme("${theme}"), 1)`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      const tag = `${theme}-${width}`;
      for (const tab of ["scheduled", "reminders", "workflows", "activity"]) {
        await go(`#/tasks?tab=${tab}`);
        await shot(`${tab}-${tag}`);
      }
      // bug: centang Notify
      await go("#/tasks?tab=scheduled");
      await waitFor(() => clickBtn(/^New scheduled task$/)); await waitFor(() => ev(`!![...document.querySelectorAll("label")].find((l) => l.textContent.trim() === "Failed")`));
      await sleep(600);
      let worst = 0;
      for (const n of ["Notification list", "Desktop notification", "Finished", "Failed"]) {
        await ev(`[...document.querySelectorAll("label")].find((l) => l.textContent.trim() === ${JSON.stringify(n)}).scrollIntoView({block:"center"})`);
        await sleep(250);
        const p = await ev(`(() => { const b = [...document.querySelectorAll("label")].find((l) => l.textContent.trim() === ${JSON.stringify(n)}).getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; })()`);
        await mouse("mouseMoved", p.x, p.y); await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y);
        await sleep(400);
        worst = Math.max(worst, await rootScroll());
      }
      await shot(`notify-sesudah-${tag}`);
      const line = `${tag}: root scrollTop max = ${worst}`;
      results.push(line); console.log(line);
      // menu ⋯ baris
      await go("#/tasks?tab=scheduled");
      await ev(`document.querySelector('button[aria-label^="More actions for"]')?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }))`);
      await sleep(500);
      await shot(`menu-baris-${tag}`);
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
      // New reminder di balik tombol
      await go("#/tasks?tab=reminders");
      await clickBtn(/^New reminder$/); await sleep(500);
      await shot(`reminder-form-${tag}`);
      // URL lama
      if (tag === "light-1280") {
        await go("#/tasks?tab=notifications");
        console.log("notifications ->", await ev("location.hash"));
        await go("#/tasks?tab=audit");
        console.log("audit tanpa dev ->", await ev("location.hash"));
        // pemeriksaan header, badge Inbox, sidebar sesudah muat ulang
        console.log("badge inbox:", await ev("(() => { const a = [...document.querySelectorAll('a')].find((x) => /Inbox/.test(x.textContent)); return a ? a.textContent.trim() : 'none'; })()"));
      }
    }
  }
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${out}/hasil-${process.env.THEMES ?? "semua"}.txt`, results.join("\n") + "\n");
};
