const {app,BrowserWindow}=require('electron')
const demo=require('./demo.cjs')
const contract=require('./contract.cjs')
app.whenReady().then(async()=>{
 const half=process.argv.includes('--half')
 const win=new BrowserWindow({width:half?1280:1120,height:half?720:900,useContentSize:half,webPreferences:{backgroundThrottling:false}})
 const page=win.webContents
 const pointer=require('./pointer.cjs')(win)
 await page.loadURL(await demo.open()+'order?reverse=1')
 if(half)page.setZoomFactor(0.5)
 win.focus()
 const plan=require('../examples/naive/order.json')
 const events=[]
 contract(page,e=>{
   if(e.op==='decision'){
     events.push(e)
     console.log(e.stage,e.detail)
   }
   if(e.op==='end'){
     const count=stage=>events.filter(event=>event.stage===stage).length
     const detected=events.findIndex(event=>event.stage==='填写中检测到弹框')
     const returned=events.findIndex(event=>event.stage==='鼠标单击'&&event.detail==='返回修改')
     const fixed=events.findIndex(event=>event.stage==='按脚本修正')
     const next=events.findIndex(event=>event.stage==='键盘输入'&&event.detail==='8600')
     const ok=e.result==='SUCCESS'&&count('失焦复核')===12&&count('金额核对通过')===1&&
       count('按脚本修正')===1&&detected>=0&&detected<returned&&returned<fixed&&fixed<next
     console.log(e.result)
     demo.close()
     app.exit(ok?0:1)
   }
 },()=>{},{bounds:()=>win.getContentBounds(),show:pointer.show},false,plan)
}).catch(e=>{console.error(e);app.exit(1)})
