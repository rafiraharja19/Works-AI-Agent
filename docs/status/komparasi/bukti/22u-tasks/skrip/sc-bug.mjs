export default async ({ ev, shot, go, clickBtn, sleep, theme, width, page }) => {
  const metrics = () => ev(`(() => JSON.stringify({ docH: document.scrollingElement.scrollHeight, innerH: window.innerHeight, bodyH: document.body.getBoundingClientRect().height, bodyTop: document.body.getBoundingClientRect().top, scrollers: [...document.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => e.tagName + "." + (e.className||"").toString().slice(0,30) + ":" + e.scrollTop + "/" + e.scrollHeight + "/" + e.clientHeight), main: (() => { const m = document.querySelector("[data-page-scroll]"); return m ? [m.scrollTop, m.scrollHeight, m.clientHeight] : null; })() }))()`);
  const mouse = async (type, x, y) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  await go("#/tasks?tab=scheduled");
  await clickBtn(/^New scheduled task$/);
  await sleep(800);
  for (const n of ["Notification list", "Desktop notification", "Finished", "Failed"]) {
    const r = await ev(`(() => { const l = [...document.querySelectorAll("label")].find((l) => l.textContent.trim() === ${JSON.stringify(n)}); l.scrollIntoView({block:"center"}); const b = l.getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; })()`);
    await sleep(300);
    const r2 = await ev(`(() => { const l = [...document.querySelectorAll("label")].find((l) => l.textContent.trim() === ${JSON.stringify(n)}); const b = l.getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; })()`);
    await shot(`bug-${theme}-${width}-antre-${n.replace(/ /g, "_")}`);
    console.log("before", n, await metrics());
    await mouse("mouseMoved", r2.x, r2.y); await mouse("mousePressed", r2.x, r2.y); await mouse("mouseReleased", r2.x, r2.y);
    await sleep(600);
    console.log("after ", n, await metrics());
    await shot(`bug-${theme}-${width}-sesudah-${n.replace(/ /g, "_")}`);
  }
};
