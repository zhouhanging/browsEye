const {app,BrowserWindow}=require('electron')
const demo=require('./demo.cjs')
const execute=require('./contract.cjs')
app.whenReady().then(async()=>{
 const half=!process.argv.includes('--full')
 const win=new BrowserWindow({width:1280,height:720,useContentSize:true,webPreferences:{backgroundThrottling:false}})
 const page=win.webContents
 const pointer=require('./pointer.cjs')(win)
 await page.loadURL(await demo.open()+'bank')
 page.setZoomFactor(half?.5:1)
 win.focus()
 const plan=require('../examples/bank/plan.json').map(field=>({kind:'text',...field,profile:process.argv.includes('--baseline')?'naive':'bank'}))
 let checks=0
 execute(page,e=>{
   if(e.stage==='失焦复核')checks++
   if(e.op==='decision')console.log(e.stage,e.detail)
   if(e.op==='end'){console.log(e.result,checks);demo.close();app.exit(e.result==='SUCCESS'&&checks===7?0:1)}
 },()=>{},{bounds:()=>win.getContentBounds(),show:pointer.show},false,plan)
}).catch(e=>{console.error(e);app.exit(1)})
