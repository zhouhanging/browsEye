const {app,BrowserWindow}=require('electron')
const demo=require('./demo.cjs')
const contract=require('./contract.cjs')
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:900,webPreferences:{backgroundThrottling:false}})
 const page=win.webContents
 const pointer=require('./pointer.cjs')(win)
 await page.loadURL(await demo.open()+'contract')
 win.focus()
 let verified=0,validated=false
 contract(page,e=>{
   if(e.stage==="失焦复核")verified++
   if(e.stage==="本地校验通过")validated=true
   if(e.op==='decision')console.log(e.stage,e.detail)
   if(e.op==='end'){console.log(e.result);demo.close();app.exit(e.result==='SUCCESS'&&verified===7&&validated?0:1)}
 },()=>{},{bounds:()=>win.getContentBounds(),show:pointer.show},false)
}).catch(e=>{console.error(e);app.exit(1)})
