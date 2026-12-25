const {BrowserWindow}=require('electron')

// Separate native window keeps the marker out of the page frame subscription.
module.exports=function trackPointer(parent){
  const size=36
  const ring=new BrowserWindow({
    parent,width:size,height:size,show:false,transparent:true,frame:false,
    focusable:false,hasShadow:false,skipTaskbar:true,resizable:false,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
  })
  ring.setIgnoreMouseEvents(true)
  let virtual=null, enabled=true, timer, lastX, lastY
  function update(){
    if(ring.isDestroyed()||parent.isDestroyed())return
    const bounds=parent.getContentBounds()
    const x=bounds.x+virtual?.x,y=bounds.y+virtual?.y
    if((!virtual||!enabled)||!(parent.isFocused()||parent.contentView.children.some(v=>v.webContents?.isFocused()))||!parent.isVisible()||parent.isMinimized()||
       x<bounds.x||y<bounds.y||x>=bounds.x+bounds.width||y>=bounds.y+bounds.height){
      if(ring.isVisible())ring.hide()
      lastX=lastY=undefined
      return
    }
    if(x!==lastX||y!==lastY){
      ring.setPosition(x-size/2,y-size/2,false)
      lastX=x
      lastY=y
    }
    if(!ring.isVisible())ring.showInactive()
  }
  ring.once('closed',()=>clearInterval(timer))
  parent.once('closed',()=>{if(!ring.isDestroyed())ring.destroy()})
  ring.once('ready-to-show',()=>{timer=setInterval(update,16)})
  ring.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(`<!doctype html>
    <style>body{margin:0}svg{filter:drop-shadow(0 1px 1px #0006)}circle{opacity:0}</style>
    <svg width="36" height="36"><circle cx="18" cy="18" r="6" stroke="#ff5722" fill="#ff572233" stroke-width="2"/>
    <path d="M18 18 L19 33 L23 29 L26 35 L29 33 L26 27 L32 27 Z" fill="#ef441b" stroke="white" stroke-width="1.4"/></svg>
    <script>onhashchange=()=>document.querySelector("circle").animate([{r:"3px",opacity:1},{r:"16px",opacity:0}],450)</script>`))
  const toggle=()=>{enabled=!enabled;update()}
  toggle.show=(point,click)=>{
    virtual=point
    if(click&&!ring.isDestroyed())ring.webContents.loadURL(ring.webContents.getURL().split('#')[0]+'#'+Date.now())
    update()
  }
  return toggle
}
