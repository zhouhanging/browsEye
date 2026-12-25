const {BrowserWindow}=require('electron')
const {Frames,packet}=require('./frames.cjs')

const fonts=['500 14px system-ui','400 14px sans-serif','600 16px system-ui','400 16px sans-serif','500 12px system-ui']
function reference(text){
  const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  return '<meta charset=utf-8><style>body{margin:0;color:#34465c;background:white}div{height:40px;white-space:pre;padding-left:8px}</style>'+
    fonts.map(font=>'<div style="font:'+font+';color:'+(font.includes('12px')?'#087c71':'#34465c')+';line-height:40px">'+escaped+'</div>').join('')
}

// The target page is only a source of composited pixels. Reference glyphs
// are rendered separately with no scripting, network or page access.
function watchText(page,text,notify,done){
  let engine
  try{engine=require('./native/text.node')}catch(e){
    console.error(e.message)
    notify({op:'end',result:'BUILD_NATIVE'})
    return null
  }
  const zoomFactor=page.getZoomFactor()
  const ref=new BrowserWindow({show:false,focusable:false,width:1200,height:40*zoomFactor*fonts.length,useContentSize:true,
    webPreferences:{zoomFactor,sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,backgroundThrottling:false,partition:'glyphs'}})
  let stream,template,timer,closed=false,busy=false
  const timeout=setTimeout(()=>stop('TIMEOUT'),10000)
  function stop(result='STOPPED'){
    if(closed)return
    closed=true
    clearImmediate(timer)
    clearTimeout(timeout)
    stream?.close()
    if(!ref.isDestroyed())ref.destroy()
    notify({op:'end',result})
    done()
  }
  function fail(e){console.error(e.message);stop('ERROR')}
  function schedule(){
    if(!template||!stream?.frame||closed||timer||busy)return
    timer=setImmediate(async()=>{
      timer=null
      if(closed)return
      try{
        busy=true
        const version=stream.version
        const {pixels,width,height}=stream.frame
        const start=performance.now()
        const hits=await engine.locate(pixels,width,height,template.pixels,template.width,template.height,fonts.length)
        busy=false
        if(closed)return
        if(version!==stream.version)return schedule()
        clearTimeout(timeout)
        notify({op:'matches',hits,version:stream.version,ms:Math.round(performance.now()-start)})
      }catch(e){fail(e)}
    })
  }
  notify({op:'start'})
  stream=new Frames(page,fail,event=>{notify({op:'render',...event});schedule()})
  ref.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(reference(text))).then(()=>{
    if(closed)return
    ref.webContents.beginFrameSubscription(false,image=>{
      if(closed||template||image.isEmpty())return
      try{
        template=packet(image)
        setImmediate(()=>{if(!ref.isDestroyed())ref.destroy()})
        schedule()
      }catch(e){fail(e)}
    })
  }).catch(fail)
  return stop
}
module.exports={watchText}
