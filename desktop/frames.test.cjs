const test=require('node:test')
const assert=require('node:assert/strict')
const {Frames}=require('./frames.cjs')
function stream(){
  const page={
    beginFrameSubscription(onlyDirty,callback){this.paint=callback},
    endFrameSubscription(){this.ended=true},
    isDestroyed(){return false}
  }
  const frames=new Frames(page,e=>{throw e})
  const pixels=Buffer.alloc(32*32*4)
  const emit=()=>page.paint({
    isEmpty:()=>false,getScaleFactors:()=>[1],
    getSize:()=>({width:32,height:32}),toBitmap:()=>Buffer.from(pixels)
  })
  const read=()=>new Promise(resolve=>frames.wait(0,(h,b)=>resolve([h,b])))
  return {frames,page,pixels,emit,read}
}
test('coalesces changes, rejects stale actions and ignores duplicate paints',async()=>{
  const {frames,pixels,emit,read}=stream()
  emit()
  const [first,base]=await read()
  assert.deepEqual(base,pixels)
  emit()
  assert.equal(frames.version,first.version)
  assert.ok(frames.beginAction())
  assert.ok(!frames.beginAction())
  const pending=read()
  pixels[4]=1;emit()
  pixels[4*(32+5)]=2;emit()
  const [header,patch]=await pending
  assert.deepEqual(header.rect,{x:1,y:0,width:5,height:2})
  assert.equal(patch.length,40)
  assert.equal(patch[0],1)
  assert.equal(patch[36],2)
  pixels[40]=9;emit()
  assert.ok(!frames.beginAction())
  frames.close()
})
test('a static page cannot authorize a second action, cancellation detaches',async()=>{
  const {frames,page,emit,read}=stream()
  emit();await read()
  assert.ok(frames.beginAction())
  await new Promise(resolve=>frames.wait(0,assert.fail,0,30,resolve))
  frames.wait(0,assert.fail)
  frames.close()
  assert.ok(page.ended)
  emit()
  assert.ok(!frames.beginAction())
})
