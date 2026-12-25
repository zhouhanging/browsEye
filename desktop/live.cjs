const { BrowserWindow } = require('electron')
const {Frames,packet}=require('./frames.cjs')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const python=path.join(root,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
const isText=v=>typeof v==='string'&&v.trim()&&v.length<=60&&!/[\x00-\x1f]/.test(v)

function startVision(win,page,config,done,pointer){
  const send=msg=>{if(!win.isDestroyed())win.webContents.send('vision',msg)}
  if(config?.skill==='NativeText'&&config.execute===false&&isText(config.label)&&!page.isLoadingMainFrame()){
    return require('./native-watch.cjs').watchText(page,config.label,send,done)
  }
  if(config?.skill==='BankAll'&&config.execute===true&&!page.isLoadingMainFrame()&&require('./demo.cjs').isBank(page.getURL())){
    const plan=require('../examples/bank/plan.json').map(field=>({kind:'text',...field,profile:'bank'}))
    return require('./contract.cjs')(page,send,done,pointer,true,plan)
  }
  if(config?.skill==='OrderAll'&&config.execute===true&&!page.isLoadingMainFrame()&&require('./demo.cjs').isOrder(page.getURL())){
    return require('./contract.cjs')(page,send,done,pointer,true,require('../examples/naive/order.json'))
  }
  if(config?.skill==='ContractAll'&&config.execute===true&&!page.isLoadingMainFrame()&&require('./demo.cjs').isContract(page.getURL())){
    return require('./contract.cjs')(page,send,done,pointer)
  }
  if(config?.skill==='NativeRemote'){
    const url=new URL(page.getURL())
    if(url.hostname!=='127.0.0.1'||!['/purchase','/contract','/stock'].includes(url.pathname)||config.execute!==true||
      ![config.query,config.label,config.target].every(isText)||Array.from(config.query).length>12||page.isLoadingMainFrame()){
      send({op:'end',result:'INVALID'})
      return null
    }
    try{
      return require('./remote.cjs').remote(page,config,send,done,pointer)
    }catch(e){
      console.error(e.message)
      send({op:'end',result:'BUILD_NATIVE'})
      return null
    }
  }
  const dense=config?.skill==='ContractBasic'&&page.getURL()==='http://127.0.0.1:4173/basic'
  if(!config||!dense&&(!['naive','element','light','dark'].includes(config.profile)
     ||!['TextInput','RemoteSelect'].includes(config.skill)||typeof config.execute!=='boolean'
     ||!isText(config.target)||!isText(config.label))||typeof config.execute!=='boolean'||page.isLoadingMainFrame()){
    send({op:'end',result:'INVALID'})
    return null
  }
  const url=page.getURL()
  const ref=new BrowserWindow({show:false,focusable:false,width:1500,height:96,useContentSize:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,backgroundThrottling:false,partition:'reference'}})
  const child=spawn(python,['-m','browseye.live'],{cwd:root,stdio:['pipe','pipe','inherit']})
  let stopped=false, frames
  function finish(result='STOPPED'){
    if(stopped)return
    stopped=true
    clearTimeout(timeout)
    frames?.close()
    if(!ref.isDestroyed())ref.destroy()
    child.kill()
    send({op:'end',result})
    done()
  }
  const timeout=setTimeout(()=>finish('TIMEOUT'),60000)
  child.once('exit',()=>finish('ERROR'))
  child.once('error',()=>finish('ERROR'))
  child.stdin.on('error',()=>finish('ERROR'))
  const reply=data=>{if(!stopped)child.stdin.write(JSON.stringify({data})+'\n')}
  function permitted(){
    return !stopped&&!page.isDestroyed()&&page.getURL()===url&&!page.isLoadingMainFrame()
  }
  const write=(header,bytes)=>{
    if(stopped)return
    reply(header)
    if(bytes)child.stdin.write(bytes)
  }
  function fail(error){
    console.error('Vision stream:',error.message)
    finish('ERROR')
  }
  async function handle(line){
    if(!permitted())return finish()
    const msg=JSON.parse(line)
    switch(msg.op){
      case 'reference':{
        await ref.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(msg.html))
        if(stopped)return
        const wc=ref.webContents
        let received=false
        wc.beginFrameSubscription(false,image=>{
          if(received||image.isEmpty())return
          received=true
          setImmediate(()=>{
            if(stopped)return
            wc.endFrameSubscription()
            try{
              const {width,height,pixels}=packet(image)
              write({width,height,bytes:pixels.length},pixels)
            }catch(e){fail(e)}
          })
        })
        return
      }
      case 'frame':
        return frames.wait(msg.quiet,write,msg.after,msg.timeout,()=>finish('TIMEOUT'))
      case 'progress':
      case 'observe':return send(msg)
      case 'end':return finish(msg.result)
      case 'input':
      case 'key':{
        if(!config.execute||!frames.beginAction())return finish('CHANGED')
        if(!page.isFocused())return finish('FOCUS_LOST')
        if(msg.op==='input'&&(msg.text===config.target||dense&&isText(msg.text))){
          page.selectAll()
          await page.insertText(msg.text)
        }else if(msg.op==='key'&&['Enter','ArrowDown','Tab'].includes(msg.key)){
          const keyCode=msg.key==='ArrowDown'?'Down':msg.key
          page.sendInputEvent({type:'keyDown',keyCode})
          page.sendInputEvent({type:'keyUp',keyCode})
        }else return finish('UNRECOGNIZED')
        send(msg)
        return reply(true)
      }
      default:return finish('ERROR')
    }
  }
  createInterface({input:child.stdout}).on('line',line=>handle(line).catch(fail))
  win.focus()
  page.focus()
  const p3=require('electron').screen.getDisplayMatching(win.getBounds()).colorSpace.includes('primaries:P3')
  frames=new Frames(page,fail,data=>send({op:'render',...data}))
  send({op:'start'})
  child.stdin.write(JSON.stringify({...config,p3,width:win.getContentSize()[0]-320})+'\n')
  return finish
}
module.exports={startVision}
