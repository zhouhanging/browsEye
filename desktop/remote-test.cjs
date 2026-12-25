const {app,BrowserWindow}=require('electron')
const assert=require('node:assert/strict')
const demo=require('./demo.cjs')
const {remote,plan}=require('./remote.cjs')
const fs=require('node:fs')
assert.equal(plan({active:0},[0,1]),'AMBIGUOUS')
assert.equal(plan({active:-1},[0]),'HOVER')
assert.equal(plan({active:1},[0]),'HOVER')
assert.equal(plan({active:0},[1]),'HOVER')
assert.equal(plan({active:1},[1]),'CLICK')
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:960,height:860,webPreferences:{backgroundThrottling:false}})
 const page=win.webContents
 const pointer=require('./pointer.cjs')(win)
 const url=await demo.open()+'purchase'
 const target='王晨 · 采购部 · 1027'
 async function run(query,value,expected,cancel=false){
   await page.loadURL(url)

   win.focus()
   const events=[]
   const result=await new Promise(resolve=>{
     const start=performance.now()
     const stop=remote(page,{label:'项目负责人',query,target:value,visual:true},e=>{
       if(e.op==='render')return
       events.push({...e,at:Math.round(performance.now()-start)})
       if(e.op==='decision')console.log(e.stage,e.detail)
       if(cancel&&e.stage==='鼠标移动'&&e.view)setImmediate(stop)
       if(e.op==='end')resolve(e.result)
     },()=>{},{bounds:()=>win.getContentBounds(),show:pointer.show})
   })
   console.log(query,result)
   assert.equal(result,expected)
   const keys=events.filter(e=>e.op==='key').map(e=>e.key)
   if(expected==='SUCCESS'){
     assert.deepEqual(keys,[])
     assert.equal(events.filter(e=>e.stage==='鼠标单击').length,3)
     assert.ok(events.some(e=>e.view?.count===4&&e.view.active===1&&e.view.targets[0]===1))
     if(process.env.REMOTE_TRACE)fs.writeFileSync(process.env.REMOTE_TRACE,JSON.stringify(events))
   }else assert.equal(events.filter(e=>e.stage==='鼠标单击').length,1)
 }
 await run('王晨',target,'SUCCESS')
 await run('王晨','王晨 · 采购部 · 9999','NOT_FOUND')
 await run('王晨',target,'STOPPED',true)
 demo.close()
 app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
