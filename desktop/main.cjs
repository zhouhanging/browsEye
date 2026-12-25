const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const readline = require('node:readline')
const root = path.resolve(__dirname, '..')
const safe = { backgroundThrottling:!process.argv.includes('--browseye-test'), sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true }
let win, browser, lab, service, mode='home', message='', quitting=false
const toolbar = 64
let half=false
function setHalf(enabled){
  stopVision?.()
  half=enabled
  if(half){
    const area=require('electron').screen.getDisplayMatching(win.getBounds()).workArea
    const width=Math.min(area.width,1280+(panel?320:0))
    win.setContentSize(width,toolbar+720)
    win.center()
  }
  browser.webContents.setZoomFactor(half?0.5:1)
  resize()
  send()
}
let togglePointer

const {startVision}=require('./live.cjs')
const demo=require('./demo.cjs')
const tasks=require('../examples/naive/remote-cases.json')
tasks.bank=[{skill:'BankAll',label:'回单补打登记 · 7 项'}]
tasks.order=[{skill:'OrderAll',label:'整单填写 · 3 行明细'}]
tasks.contract.unshift({skill:'ContractAll',label:'整页填写 · 7 个字段'})
tasks.purchase.unshift(require('../examples/naive/purchase-remote.json'))
let panel=false, stopVision=null
function setPanel(open){
  stopVision?.()
  panel=open
  if(half)setHalf(true)
  else resize()
  win.webContents.send('panel',{open,tasks})
}
function urlFor(value){
  let raw=value.trim()
  if(!raw) throw Error('请输入网址')
  if(!/^https?:\/\//i.test(raw)){
    if(/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^[\w.-]+:\d+(?:[/?#]|$)/.test(raw)) throw Error('只支持 HTTP 和 HTTPS 网址')
    raw=(/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(raw)?'http://':'https://')+raw
  }
  const url=new URL(raw)
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password) throw Error('请使用不含账号密码的 HTTP 或 HTTPS 网址')
  return url.href
}
function isWeb(url){
  try{return urlFor(url)===url}catch{return false}
}
function send(){
  if(!win || win.isDestroyed() || !browser)return
  const wc=browser.webContents
  if(wc.isDestroyed())return
  win.webContents.send('state',{mode,half,message,url:wc.getURL(),title:wc.getTitle(),loading:wc.isLoadingMainFrame(),back:wc.navigationHistory.canGoBack(),forward:wc.navigationHistory.canGoForward()})
}
function resize(){
  const [width,height]=win.getContentSize()
  const side=panel?(half?Math.max(220,width-1280):320):0
  if(browser)browser.setBounds({x:0,y:toolbar,width:half?Math.min(width-side,1280):width-side,height:half?Math.min(720,height-toolbar):height-toolbar})
  if(lab)lab.setBounds({x:0,y:toolbar,width,height:height-toolbar})
  win.webContents.send('layout',{side,half})
}
function show(next){
  stopVision?.()
  if(next!=='web'&&panel)setPanel(false)
  mode=next
  message=''
  browser.setVisible(mode==='web')
  lab?.setVisible(mode==='lab')
  resize()
  send()
  if(mode==='web')browser.webContents.focus()
  else if(mode==='lab')lab.webContents.focus()
  else win.webContents.focus()
}
function shortcuts(wc){
  wc.on('before-input-event',(event,key)=>{
    if(key.type!=='keyDown'||!(key.meta||key.control))return
    if(key.shift&&key.key.toLowerCase()==='m'&&togglePointer){
      event.preventDefault()
      if(!key.isAutoRepeat)togglePointer()
    }else if(key.key.toLowerCase()==='l'){
      event.preventDefault()
      win.webContents.focus()
      win.webContents.send('address')
    }else if(key.key.toLowerCase()==='r'&&mode==='web'){
      event.preventDefault()
      browser.webContents.reload()
    }
  })
}
function view(partition){
  const v=new WebContentsView({webPreferences:{...safe,partition}})
  v.setVisible(false)
  win.contentView.addChildView(v)
  shortcuts(v.webContents)
  return v
}
function navigate(raw){
  let url
  try{url=urlFor(raw)}catch(e){
    win.webContents.send('invalid',e instanceof TypeError?'网址格式无效':e.message)
    return
  }
  show('web')
  browser.webContents.loadURL(url).catch(()=>{}) // did-fail-load reports the browser error
}
function launchLab(){
  if(lab)return show('lab')
  show('starting')
  if(service)return
  const python=path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
  const child=spawn(python,['-m','browseye.lab','--desktop'],{cwd:root,stdio:['ignore','pipe','inherit']})
  service=child
  function ended(){
    clearTimeout(timer)
    if(service!==child||quitting)return
    service=null
    if(lab){win.contentView.removeChildView(lab);lab.webContents.close();lab=null}
    if(['lab','starting'].includes(mode)){
      show('home')
      message='测试台未启动，请检查 Python 环境。网页浏览仍可使用。'
      send()
    }
  }
  const timer=setTimeout(()=>child.kill(),25000)
  child.once('error',ended)
  child.once('exit',ended)
  readline.createInterface({input:child.stdout}).on('line',line=>{
    const match=/^browsEye (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)
    if(!match||lab||quitting||service!==child)return
    clearTimeout(timer)
    lab=view('lab')
    lab.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    lab.webContents.on('will-navigate',event=>event.preventDefault())
    lab.webContents.loadURL(match[1]).then(()=>{if(mode==='starting')show('lab')}).catch(()=>child.kill())
  })
}
app.on('window-all-closed',()=>app.quit())
app.whenReady().then(()=>{
  win=new BrowserWindow({opacity:process.argv.includes('--browseye-test')?0:1,title:'browsEye',width:1280,height:880,minWidth:740,minHeight:520,backgroundColor:'#f5f8fa',
    webPreferences:{...safe,preload:path.join(__dirname,'preload.cjs')}})
  if(process.argv.includes('--browseye-test'))win.setIgnoreMouseEvents(true)
  else togglePointer=require('./pointer.cjs')(win)
  win.on('closed',()=>{
    stopVision?.()
    demo.close()
    quitting=true
    service?.kill()
    for(const v of [lab,browser])if(v&&!v.webContents.isDestroyed())v.webContents.close()
  })
  win.on('resize',()=>{stopVision?.();resize()})
  for(const name of ['browseye','lab']){
    const s=session.fromPartition(name)
    s.setPermissionRequestHandler((_,__,reply)=>reply(false))
    s.setPermissionCheckHandler(()=>false)
    s.on('will-download',event=>event.preventDefault())
  }
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  shortcuts(win.webContents)
  browser=view('browseye')
  const wc=browser.webContents
  wc.on('did-finish-load',()=>wc.setZoomFactor(half?0.5:1))
  wc.on('did-start-navigation',(_event,_url,_inPlace,main)=>{if(main)stopVision?.()})
  wc.on('before-input-event',(_,key)=>{if(key.key==='Escape')stopVision?.()})
  wc.setWindowOpenHandler(({url})=>{
    if(isWeb(url))setImmediate(()=>navigate(url))
    return {action:'deny'}
  })
  for(const name of ['will-navigate','will-redirect'])wc.on(name,(e,url)=>{if(!isWeb(url))e.preventDefault()})
  for(const name of ['did-start-loading','did-stop-loading','did-navigate','did-navigate-in-page','page-title-updated'])wc.on(name,send)
  wc.on('did-fail-load',(_,code,desc,url,main)=>{
    if(!main||code===-3||mode!=='web')return
    show('error')
    message='页面加载失败 · '+desc
    send()
    win.webContents.send('failed',url)
  })
  ipcMain.on('command',(event,action,value)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)return
    switch(action){
      case 'half':setHalf(!half);break
      case 'panel':if(mode==='web')setPanel(!panel);break
      case 'basic':navigate('http://127.0.0.1:4173/basic');setPanel(true);break
      case 'batch':
        demo.open().then(url=>{navigate(url+'batch');setPanel(false);setHalf(true)})
        break
      case 'bank':
      case 'order':
      case 'purchase':
        case 'contract':
        case 'stock':demo.open().then(url=>{navigate(url+action);setPanel(true);setHalf(action==='order'||action==='bank')});break
      case 'demo':demo.open().then(url=>{navigate(url);setPanel(true)});break
      case 'stop':stopVision?.();break
      case 'vision':
        if(mode==='web'&&panel&&!stopVision&&isWeb(wc.getURL())){
          stopVision=startVision(win,wc,value,()=>{stopVision=null},{
            bounds:()=>browser.getBounds(),
            show:(point,click)=>togglePointer?.show(point&&{x:point.x,y:point.y+toolbar},click)
          })
        }
        break
      case 'go': if(typeof value==='string')navigate(value);break
      case 'home':show('home');break
      case 'lab':launchLab();break
      case 'resume':if(wc.getURL())show('web');else show('home');break
      case 'back':if(wc.navigationHistory.canGoBack()){show('web');wc.navigationHistory.goBack()}break
      case 'forward':if(wc.navigationHistory.canGoForward()){show('web');wc.navigationHistory.goForward()}break
      case 'reload':if(mode==='web'){if(wc.isLoadingMainFrame())wc.stop();else wc.reload()}break
    }
  })
  win.loadFile(path.join(__dirname,'browser.html'))
})
