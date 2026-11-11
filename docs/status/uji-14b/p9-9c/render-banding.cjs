const {app,BrowserWindow}=require("electron");const fs=require("fs");const path=require("path");
const dir=process.argv[2];
app.whenReady().then(async()=>{const w=new BrowserWindow({show:false,width:1100,height:420});
await w.loadFile(path.join(dir,"banding-kode-sebaris.html"));
for(const t of["light","dark"]){await w.webContents.executeJavaScript(`document.documentElement.dataset.theme="${t}"`);await new Promise(r=>setTimeout(r,600));
const img=await w.webContents.capturePage();fs.writeFileSync(path.join(dir,`banding-kode-sebaris-${t}.png`),img.toPNG());}app.quit();});
