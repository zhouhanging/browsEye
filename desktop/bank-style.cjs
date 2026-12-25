// Legacy desktop form: a right-aligned caption, recessed white editor
// and a pale yellow editing surface surrounded by a navy focus border.
const font='400 16px SimSun,Songti SC,serif'
function editor(frame,label){
  const {width,height,pixels}=frame
  const u=label.height,mid=Math.round(label.y+u/2)
  const start=label.x+label.width
  const end=Math.min(width,start+5*u)
  const surface=(x,y)=>{
    if(x<0||x>=width||y<0||y>=height)return 0
    const i=(y*width+x)*4
    const b=pixels[i],g=pixels[i+1],r=pixels[i+2]
    if(r>=250&&g>=246)return b>=250?1:b<235?2:0
    return 0
  }
  // Follow the clear padding above or below the text, independent of value.
  for(let d=1;d<2*u;d++){
    for(const y of [mid-d,mid+d]){
      let x=start
      while(x<end){
        const state=surface(x,y)
        if(!state){x++;continue}
        const left=x
        while(x<width&&surface(x,y)===state)x++
        if(x-left<6*u)continue
        const right=x-1
        const sample=left+2
        let top=y,bottom=y
        while(top>0&&surface(sample,top-1)===state)top--
        while(bottom+1<height&&surface(sample,bottom+1)===state)bottom++
        if(top>=mid||bottom<=mid||bottom-top<1.25*u||bottom-top>5*u)continue
        const blue=y=>{
          const i=(y*width+sample)*4
          return pixels[i]-pixels[i+2]>65
        }
        if(state===2&&!(blue(top-1)&&blue(bottom+1)))continue
        // A digit or caret can split the surface. Recover the full width
        // on the empty padding scanlines, without crossing the cell border.
        let l=left,r=right
        for(const band of [top+1,bottom-1]){
          while(surface(l-1,band)===state)l--
          while(surface(r+1,band)===state)r++
        }
        return {x:l,right:r,y:top,end:bottom,h:bottom-top,focus:state===2}
      }
    }
  }
  return null
}
module.exports={font,editor}
