const {app,BrowserWindow}=require('electron')
const {watchText}=require('./native-watch.cjs')
const demo=require('./demo.cjs')
const assert=require('node:assert/strict')
app.on('window-all-closed',()=>{});app.whenReady().then(async()=>{
  for(const width of [960,1250]){
  const win=new BrowserWindow({opacity:0,width,height:860,webPreferences:{backgroundThrottling:false}})
  win.setIgnoreMouseEvents(true)
  const page=win.webContents
  await page.loadURL(await demo.open()+'purchase')
  for(const [label,count] of [['项目负责人',1],['供应商',2],['远程搜索',5],['项目负责入',0],['项目负责方',0],['缺失字段',0]]){
    const result=await new Promise((resolve,reject)=>{
      const stop=watchText(page,label,msg=>{
        if(msg.op==='matches'){resolve(msg);stop()}
        if(msg.op==='end')reject(Error(msg.result))
      },()=>{})
    })
    console.log(label,result.hits.length,result.ms,result.hits[0])
    assert.equal(result.hits.length,count)
  }
  win.destroy()
  }
  demo.close()
}).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1)})
