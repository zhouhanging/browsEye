const {app,BrowserWindow}=require('electron')
const demo=require('./demo.cjs')
const {remote}=require('./remote.cjs')
const cases=Object.entries(require('../examples/naive/remote-cases.json'))
  .flatMap(([route,tasks])=>tasks.map(task=>({route,...task})))
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1120,height:900,webPreferences:{backgroundThrottling:false}})
 const page=win.webContents
 const pointer=require('./pointer.cjs')(win)
 const base=await demo.open()
 let errors=0
 for(const {route,label,query,target,expected="SUCCESS"} of cases){
   if(process.env.FIELD&&!process.env.FIELD.includes(label))continue
   console.log('TEST',route,label)
   await page.loadURL(base+route)
   win.focus()
   const events=[]
   const result=await new Promise(resolve=>remote(page,{label,query,target,visual:false},e=>{
      if(e.op==='decision')console.log(e.stage,e.detail)
      events.push(e)
      if(e.op==='end')resolve(e.result)
   },()=>{},{bounds:()=>win.getContentBounds(),show:pointer.show}))
   const clicks=events.filter(e=>e.stage==='鼠标单击').length
   console.log('RESULT',label,result,clicks)
   if(result!==expected||clicks!==3||events.some(e=>e.op==='key')||!events.some(e=>e.stage==='悬停确认'))errors++
 }
 demo.close()
 app.exit(errors?1:0)
}).catch(e=>{console.error(e);app.exit(1)})
