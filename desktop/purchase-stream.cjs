// Integration check on a real multi-column page. No page scripts or selectors.
const {app,BrowserWindow}=require('electron')
const assert=require('node:assert/strict')
const {Frames}=require('./frames.cjs')
const demo=require('./demo.cjs')
app.whenReady().then(async()=>{
  const window=new BrowserWindow({width:1250,height:820,opacity:0,
    webPreferences:{sandbox:true,backgroundThrottling:false}})
  window.setIgnoreMouseEvents(true)
  const wc=window.webContents
  await wc.loadURL(await demo.open()+'purchase')
  wc.focus()
  const frames=new Frames(wc,e=>{throw e})
  const next=()=>new Promise((resolve,reject)=>frames.wait(200,resolve,0,5000,()=>reject(Error('No paint'))))
  try{
    const base=await next()
    assert.equal(base.bytes,base.width*base.height*4)
    assert.ok(frames.beginAction())
    for(const type of ['keyDown','keyUp'])wc.sendInputEvent({type,keyCode:'Tab'})
    const patch=await next()
    assert.ok(patch.version>base.version&&patch.bytes>0&&patch.bytes<base.bytes)
    console.log('Purchase: baseline',base.bytes,'Tab update',patch.bytes)
  }finally{
    frames.close()
    window.destroy()
    demo.close()
  }
}).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1)})
