const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const readline = require('node:readline')
const root = path.resolve(__dirname, '..')
const safe = { backgroundThrottling:!process.argv.includes('--browseye-test'), sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true }
let win, browser, lab, service, mode='home', message='', quitting=false
const toolbar = 64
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
  win.webContents.send('state',{mode,message,url:wc.getURL(),title:wc.getTitle(),loading:wc.isLoadingMainFrame(),back:wc.navigationHistory.canGoBack(),forward:wc.navigationHistory.canGoForward()})
}
function resize(){
  const [width,height]=win.getContentSize()
  for(const view of [browser,lab])if(view)view.setBounds({x:0,y:toolbar,width,height:height-toolbar})
}
function show(next){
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
    if(key.key.toLowerCase()==='l'){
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
  win.on('closed',()=>{
    quitting=true
    service?.kill()
    for(const v of [lab,browser])if(v&&!v.webContents.isDestroyed())v.webContents.close()
  })
  win.on('resize',resize)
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
