// Pixel coordinates belong to the perception pipeline only.
function union(a,b){
  if(!a)return b
  const x=Math.min(a.x,b.x), y=Math.min(a.y,b.y)
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y}
}
function difference(a,b,width,height){
  if(!a||a.length!==b.length)return {x:0,y:0,width,height}
  if(a.equals(b))return null
  let left=width,right=-1,top=height,bottom=-1
  const stride=width*4
  for(let y=0;y<height;y++){
    const start=y*stride
    if(a.compare(b,start,start+stride,start,start+stride)===0)continue
    let l=0,r=width-1
    while(l<left&&a.readUInt32LE(start+l*4)===b.readUInt32LE(start+l*4))l++
    while(r>right&&a.readUInt32LE(start+r*4)===b.readUInt32LE(start+r*4))r--
    left=Math.min(left,l);right=Math.max(right,r)
    top=Math.min(top,y);bottom=y
  }
  return {x:left,y:top,width:right-left+1,height:bottom-top+1}
}
function packet(image){
  const scaleFactor=image.getScaleFactors()[0]
  const {width,height}=image.getSize(scaleFactor)
  const pixels=image.toBitmap({scaleFactor})
  if(!width||!height||pixels.length!==width*height*4)throw Error([width,height,pixels.length,scaleFactor].join(","))
  return {width,height,pixels}
}
class Frames{
  constructor(page,fail,onChange){
    this.onChange=onChange
    this.page=page
    this.version=0
    this.after=-1
    page.beginFrameSubscription(false,image=>{
      if(this.closed||image.isEmpty())return
      try{this.push(packet(image))}catch(e){fail(e)}
    })
  }
  push(frame){
    const {width,height,pixels}=frame
    const same=this.frame?.width===width&&this.frame.height===height
    // Compositor damage may include unchanged tiles. Refine it before
    // waking the recognizer, including when a full repaint is reported.
    const rect=difference(same?this.frame.pixels:null,pixels,width,height)
    if(!rect)return
    this.frame=frame
    this.pending=same?union(this.pending,rect):rect
    if(same&&rect.width<=3&&rect.height>=10&&rect.height<=60)return // caret blink
    this.version++
    this.changed=performance.now()
    this.onChange?.({version:this.version,rect,width,height})
    this.schedule()
  }
  schedule(){
    if(!this.waiter||this.version<=this.after||!this.frame)return
    clearTimeout(this.timer)
    const {quiet,deliver}=this.waiter
    this.timer=setTimeout(()=>{
      clearTimeout(this.expiry)
      this.waiter=null
      const {width,height,pixels}=this.frame
      const rect=this.pending
      this.pending=null
      this.observed=this.version
      if(!rect)return deliver({width,height,bytes:0,version:this.version})
      const data=Buffer.allocUnsafe(rect.width*rect.height*4)
      for(let i=0;i<rect.height;i++){
        const offset=((rect.y+i)*width+rect.x)*4
        pixels.copy(data,i*rect.width*4,offset,offset+rect.width*4)
      }
      deliver({width,height,rect,bytes:data.length,version:this.version},data)
    },Math.max(0,this.changed+quiet-performance.now()))
  }
  wait(quiet,deliver,after=0,timeout=0,onTimeout){
    if(this.waiter)throw Error('Concurrent observations')
    this.after=Math.max(this.after,after)
    if(timeout>0)this.expiry=setTimeout(()=>{
      clearTimeout(this.timer)
      this.waiter=null
      onTimeout()
    },timeout)
    this.waiter={quiet,deliver}
    this.schedule()
  }
  beginAction(){
    if(this.closed||!this.observed||this.observed!==this.version)return false
    this.after=this.observed
    this.observed=null
    return true
  }
  close(){
    this.closed=true
    clearTimeout(this.expiry)
    clearTimeout(this.timer)
    this.waiter=null
    if(!this.page.isDestroyed())this.page.endFrameSubscription()
  }
}
module.exports={Frames,packet}
