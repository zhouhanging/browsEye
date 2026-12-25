// Coordinates live only in the actuator. The visual sensor supplies a
// frame-space region, the embedded view supplies its current DIP dimensions.
module.exports=function createMouse(page,surface,show){
  let point,timer,resolveMove
  function map(frame,x,y){
    const {width,height}=surface()
    return {x:Math.round(x*width/frame.width),y:Math.round(y*height/frame.height)}
  }
  function near(dest){
    return point&&Math.abs(point.x-dest.x)<=2&&Math.abs(point.y-dest.y)<=2
  }
  function move(dest,duration){
    if(!point){
      const {width,height}=surface()
      point={x:Math.round(width/2),y:Math.round(height/2)}
    }
    const start=point,at=performance.now()
    return new Promise(resolve=>{
      resolveMove=resolve
      timer=setInterval(()=>{
        const t=Math.min(1,(performance.now()-at)/duration)
        const k=t*t*(3-2*t)
        point={x:Math.round(start.x+(dest.x-start.x)*k),y:Math.round(start.y+(dest.y-start.y)*k)}
        if(page.isDestroyed()||!page.isFocused())return close()
        page.sendInputEvent({type:'mouseMove',...point})
        show(point)
        if(t===1){clearInterval(timer);resolveMove=null;resolve(true)}
      },16)
    })
  }
  function click(dest){
    if(!near(dest)||!page.isFocused())return false
    show(point,true)
    for(const type of ['mouseDown','mouseUp'])page.sendInputEvent({type,...point,button:'left',clickCount:1})
    return true
  }
  function close(){
    clearInterval(timer)
    resolveMove?.(false)
    resolveMove=null
    show(null)
  }
  return {map,near,move,click,close}
}
