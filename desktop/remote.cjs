const bank=require('./bank-style.cjs')
const {BrowserWindow}=require('electron')
const {Frames,packet}=require('./frames.cjs')

function atlas(config,copies){
  const rows=[config.label,...(config.dialog||[config.row||'远程搜索']),...Array.from(config.query,(_,i)=>Array.from(config.query).slice(0,i+1).join('')),config.target]
  const recovery=config.recovery
  if(recovery)rows.push(...recovery.messages,recovery.button,recovery.replacement)
  const html=rows.map((s,i)=>{
    const font=config.profile==='bank'?bank.font:config.kind==='validate'?'400 14px system-ui':i===0||i===1&&config.row?'500 14px system-ui':i===1?'500 12px system-ui':'400 14px system-ui'
    const color=config.profile==='bank'?'#111':config.dialog?'#333639':i===0||i===1&&config.row?'#34465c':i===1?'#087c71':'#333639'
    const button=config.profile!=='bank'&&copies>1&&((config.kind==='validate'&&i===0)||(recovery&&i===rows.length-2))
    const bg=config.profile!=='bank'?'':i===0?(config.kind==='validate'?'#d4d0c8':'#dfe6ef'):config.kind==='validate'?'#e8e8e8':'#fffbd3'
    const safe=s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    if(config.profile==='bank'&&i===rows.length-1&&config.kind==='text'){
      return Array.from({length:copies},(_,k)=>'<div style="height:40px;padding-left:'+k/4+'px"><input readonly style="border:0;width:96%;padding:2px 5px;height:29px;box-sizing:border-box;color:#111;font:'+font+';background:'+(k<4?'#fffbd3':'white')+'" value="'+safe.replaceAll('"','&quot;')+'"></div>').join('')
    }
    return Array.from({length:copies},(_,k)=>'<div style="padding-left:'+(8+k/(config.profile==='bank'?4:copies))+'px;font:'+font+';background:'+(bg&&i!==0&&k>=4?'white':bg||'white')+';color:'+(button?'white;background:#007e73':color)+';line-height:40px">'+safe+'</div>').join('')
  }).join('')
  return {count:rows.length,html:'<meta charset=utf-8><style>body{margin:0;background:white}div{height:40px;white-space:pre;padding-left:8px}</style>'+html}
}

function invertButton(source){
  const pixels=Buffer.allocUnsafe(source.length)
  for(let i=0;i<pixels.length;i+=4){
    const v=Math.min(255,Math.round(52+(255-source[i+2])*1.05))
    pixels[i]=pixels[i+1]=pixels[i+2]=v
    pixels[i+3]=255
  }
  return pixels
}

function detector(engine,ref,count,copies){
  const h=ref.height/count,bytes=h*ref.width*4
  for(let row=0;row<count;row++){
    if(ref.pixels[row*bytes+2]<150){
      const slice=ref.pixels.subarray(row*bytes,(row+1)*bytes)
      slice.set(invertButton(slice))
    }
  }
  return async function locate(frame,index,top=0,bottom=frame.height,strips=1){
    strips*=copies
    index*=copies
    const {pixels,width}=frame
    const hits=await engine.locate(pixels.subarray(top*width*4,bottom*width*4),width,bottom-top,
      ref.pixels.subarray(index*bytes,(index+strips)*bytes),ref.width,h*strips,strips)
    return hits.map(hit=>({...hit,y:hit.y+top}))
  }
}

function border(frame,label,row){
  const {pixels:p,width:w,height}=frame
  const u=label.height
  const x=label.x+u
  const center=row?row.y+row.height/2:0
  const lines=[]
  for(let y=row?Math.max(0,Math.floor(center-2*u)):label.y+u;y<Math.min(height,row?center+3*u:label.y+9*u);y++){
    const i=(y*w+x)*4
    if(p[i+2]>236&&p[i+1]>236)continue
    const same=j=>Math.abs(p[j]-p[i])+Math.abs(p[j+1]-p[i+1])+Math.abs(p[j+2]-p[i+2])<10
    let l=x,r=x
    while(l>0&&same((y*w+l-1)*4))l--
    while(r<w-1&&same((y*w+r+1)*4))r++
    if(r-l>7*u&&Math.abs(l-label.x)<u)lines.push({y,l,r,focus:p[i+1]-p[i+2]>45,error:p[i+2]-p[i+1]>50})
  }
  const a=lines.find(v=>v.focus||v.error)||lines[0],b=lines.find(v=>v.y-a.y>1.9*u&&Math.abs(v.r-a.r)<u)
  if(!b||row&&!(a.y<center&&center<b.y))return null
  return {x:a.l,right:a.r,y:a.y,end:b.y,h:b.y-a.y,focus:a.focus&&b.focus,error:a.error||b.error}
}

function inspectRow(frame,box,hit){
  const {pixels:p,width:w}=frame
  let extra=0
  for(let x=box.x+4;x<box.right-4;x++){
    if(x>=hit.x-2&&x<=hit.x+hit.width+2)continue
    for(let y=hit.y;y<hit.y+hit.height;y++){
      const j=(y*w+x)*4
      if(p[j+1]<155&&p[j+2]<155)extra++
    }
  }
  return {exact:extra<4}
}

// Infer the popup extent from the side shadows, then measure the
// text bands and the highlighted background in that same column.
function panel(frame,box){
  const {width,height,pixels}=frame
  const {x,right,end,h}=box
  const margin=Math.round(h*.23)
  if(x<margin||right+margin>=width)return null
  const green=(x,y)=>pixels[(y*width+x)*4+1]
  let first=0,bottom=0
  for(let y=end+Math.round(.15*h);y<Math.min(height,end+8*h);y++){
    const edge=green(x-margin,y)<250&&green(right+margin,y)<250
    const face=green(right-6,y)>=240&&green(x+4,y)>=240
    if(edge&&face){if(!first)first=y;bottom=y}
    else if(first&&y-bottom>h*.12)break
    if(!first&&y-end>h*.6)return null
  }
  if(!first||bottom-first<h*.55||bottom>=height-1)return null
  const bands=[]
  for(let y=first;y<=bottom;y++){
    let dark=0
    for(let i=x+4;i<right-4;i++)if(green(i,y)<158)dark++
    if(dark<3)continue
    const last=bands.at(-1)
    if(last&&y-last.end<h*.16)last.end=y
    else bands.push({start:y,end:y})
  }
  const rows=bands.filter(b=>b.end-b.start>h*.15).map(b=>Math.round((b.start+b.end)/2))
  const active=rows.map(y=>{
    let gray=0
    for(let i=x+4;i<right-4;i++){
      const g=green(i,y)
      if(g>=240&&g<=247)gray++
    }
    return gray>(right-x)*.5
  })
  return {first,bottom,rows,active:active.filter(Boolean).length===1?active.indexOf(true):-1}
}

function plan(list,targets){
  if(!list)return 'WAIT'
  if(targets.length>1)return 'AMBIGUOUS'
  if(!targets.length)return 'NOT_FOUND'
  return list.active===targets[0]?'CLICK':'HOVER'
}

function remote(page,config,send,done,pointer){
  const mouse=require('./virtual-mouse.cjs')(page,pointer.bounds,pointer.show)
  const engine=require('./native/text.node')
  const zoomFactor=page.getZoomFactor()
  const copies=config.profile==='bank'?8:zoomFactor===0.5?4:1
  const {html,count}=atlas(config,copies)
  const ref=new BrowserWindow({show:false,focusable:false,width:1080,height:40*zoomFactor*count*copies,useContentSize:true,
    webPreferences:{zoomFactor,sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false,backgroundThrottling:false,partition:'glyphs'}})
  let locate,closed=false,busy=false,timer,phase='seek',typed=0,steps=0,after=0
  const letters=Array.from(config.query)
  const recovery=config.recovery
  let corrected=false
  const originalIndex=recovery?count-6:count-1
  const direct=['text','area','date'].includes(config.kind)
  let pinned,planned,selection,missTimer,arrived=false
  const report=(stage,detail,view)=>{
    send({op:'decision',stage,detail,view,version:stream.version})
  }
  const timeout=setTimeout(()=>stop('TIMEOUT'),18000)
  const debug=(...args)=>{if(process.env.VISION_DEBUG)console.log(...args)}
  function stop(result='STOPPED'){
    if(closed)return
    closed=true
    clearTimeout(timer);clearTimeout(timeout);clearTimeout(planned);clearTimeout(missTimer)
    mouse.close()
    stream.close()
    if(!ref.isDestroyed())ref.destroy()
    send({op:'end',result})
    done()
  }
  const fail=e=>{console.error(e);stop('ERROR')}
  const stream=new Frames(page,fail,e=>{
    clearTimeout(planned)
    clearTimeout(missTimer)
    send({op:'render',...e})
    schedule()
  })
  // Every new render cancels the pending negative observation.
  function defer(result,ms=900){
    clearTimeout(missTimer)
    missTimer=setTimeout(()=>stop(result),ms)
  }
  function schedule(){
    if(closed||busy||!locate||stream.version<=after)return
    clearTimeout(timer)
    timer=setTimeout(run,phase==='type'?(typed?12:140):(['blur','resume'].includes(phase)||recovery&&phase==='verify')?360:phase==='search'?130:85)
  }
  async function aim(frame,x,y,name,view){
    const dest=mouse.map(frame,x,y)
    if(mouse.near(dest))return dest
    if(++steps>8){stop('CHANGED');return}
    report('鼠标移动',name+' · 到达后重新识别',view)
    if(!await mouse.move(dest,config.visual?800:180))return stop('FOCUS_LOST')
    arrived=true
  }
  function click(dest,next,name,view){
    const version=stream.version
    report('等待点击',name+' · 画面变化将取消本次点击',view)
    planned=setTimeout(()=>{
      if(closed||version!==stream.version)return
      if(!mouse.click(dest))return stop('FOCUS_LOST')
      after=version
      phase=next
      report('鼠标单击',name,view)
    },config.visual?500:60)
  }
  async function whiteText(frame,index){
    const pixels=invertButton(frame.pixels)
    return locate({...frame,pixels},index)
  }
  async function run(){
    if(closed||busy)return
    busy=true
    const version=stream.version,frame=stream.frame
    const stale=()=>closed||version!==stream.version
    try{
      if(recovery&&!corrected&&['verify','blur'].includes(phase)){
        const matches=await Promise.all(recovery.messages.map((_,i)=>locate(frame,originalIndex+1+i)))
        if(stale())return
        debug('interrupt',matches)
        if(matches.some(h=>h.length)){
          if(!matches.every(h=>h.length===1))return defer('UNRECOGNIZED')
          const [title,field,reason]=matches.map(h=>h[0])
          if(!(title.y<field.y&&field.y<reason.y&&Math.abs(reason.x-field.x)<field.height))return stop('UNRECOGNIZED')
          const buttons=await whiteText(frame,count-2)
          if(stale())return
          debug('return button',buttons)
          if(buttons.length!==1)return defer('UNRECOGNIZED')
          const b=buttons[0]
          if(b.y<=reason.y||b.y-reason.y>12*b.height||b.x<field.x||b.x-field.x>36*b.height)return stop('UNRECOGNIZED')
          report('填写中检测到弹框',recovery.messages.slice(1).join('，'))
          const dest=await aim(frame,b.x+b.width/2,b.y+b.height/2,recovery.button)
          if(!dest||stale())return
          return click(dest,'resume',recovery.button)
        }
      }
      if(config.kind==='validate'){
        if(phase==='blur'){
          if(config.dialog){
            const checks=await Promise.all(config.dialog.map((_,i)=>locate(frame,i+1)))
            if(stale())return
            debug('validation popup',checks)
            if(checks.every(h=>h.length===1)){
              const [heading,field,reason]=checks.map(h=>h[0])
              if(heading.y<field.y&&field.y<reason.y&&Math.abs(field.x-reason.x)<field.height){
                report('校验失败 · 已停止',config.dialog.slice(1).join('，'))
                return stop('VALIDATION_FAILED')
              }
            }
            if(checks.some(h=>h.length))return defer('UNRECOGNIZED')
          }
          const result=await locate(frame,count-1)
          if(stale())return
          if(result.length!==1)return defer('UNRECOGNIZED')
          report('本地校验通过',config.target)
          return stop('SUCCESS')
        }
        const buttons=config.profile==='bank'?await locate(frame,0):await whiteText(frame,0)
        if(stale())return
        debug('buttons',buttons)
        if(buttons.length!==1)return stop('UNRECOGNIZED')
        const b=buttons[0]
        const caption=config.label
        const dest=await aim(frame,b.x+b.width/2,b.y+b.height/2,caption)
        if(!dest||stale())return
        return click(dest,'blur',caption)
      }
      if(config.kind==='amount'){
        const labels=await locate(frame,0)
        const numbers=await locate(frame,count-1)
        if(stale())return
        if(labels.length!==1||!numbers.some(n=>n.x>labels[0].x+labels[0].width&&Math.abs(n.y-labels[0].y)<labels[0].height/2))return stop('VALUE_MISMATCH')
        report('金额核对通过',config.target+' 元')
        return stop('SUCCESS')
      }
      const rowHits=config.row?await locate(frame,1):[]
      if(stale())return
      if(config.row&&rowHits.length!==1)return stop('UNRECOGNIZED')
      const labels=pinned&&phase==='type'&&!config.row
        ?await locate(frame,0,Math.max(0,pinned.y-2),Math.min(frame.height,pinned.y+pinned.height+2))
        :await locate(frame,0)
      if(stale())return
      const matches=[]
      for(const label of labels){
        const box=config.profile==='bank'?bank.editor(frame,label):border(frame,label,rowHits[0])
        debug('label/box',label,box)
        if(!box)continue
        if(config.kind){matches.push({...box,label:rowHits[0]||label});continue}
        const tags=await locate(frame,1,label.y-5>0?label.y-5:0,box.y)
        debug('tags',tags)
        if(tags.some(t=>t.x>label.x+label.width&&t.x+t.width<box.right))matches.push({...box,label})
      }
      if(stale())return
      debug(phase,version,labels.length,matches[0]?.focus)
      if(matches.length!==1)return stop('UNRECOGNIZED')
      const box=matches[0]
      if(!pinned)report('定位成功',config.row?config.row+' × '+config.label:config.label+(config.profile==='bank'?' · 右侧找到原生输入框':' · 标签下方找到控件'))
      pinned=box.label
      if(box.error)return stop('VALIDATION_FAILED')
      if(phase==='resume'||phase==='replace'){
        const prior=await locate(frame,originalIndex,box.y,box.end)
        if(stale())return
        const hits=prior.filter(t=>t.x>=box.x&&t.x+t.width<box.right)
        if(hits.length!==1||corrected)return defer('VALUE_MISMATCH')
        if(phase==='resume'){
          const dest=await aim(frame,(box.x+box.right)/2,(box.y+box.end)/2,'重新定位原单元格')
          if(!dest||stale())return
          if(!box.focus)return click(dest,'replace','重新聚焦原单元格')
        }
        if(!page.isFocused()||!box.focus)return stop('FOCUS_LOST')
        corrected=true
        phase='verify'
        after=version
        report('按脚本修正',config.row+' · '+config.target+' → '+recovery.replacement)
        page.selectAll()
        await page.insertText(recovery.replacement)
        return
      }
      if(phase==='seek'){
        const dest=await aim(frame,(box.x+box.right)/2,(box.y+box.end)/2,'移入「'+config.label+'」')
        if(!dest||stale())return
        let ink=0
        for(let y=box.y+6;y<box.end-6;y++)for(let x=box.x+5;x<box.right-box.h;x++){
          if(frame.pixels[(frame.width*y+x)*4+1]<155)ink++
        }
        if(ink>box.h*2)return stop('NOT_EMPTY')
        return click(dest,config.kind==='select'?'search':'type','点击「'+config.label+'」')
      }
      if(phase!=='blur'&&phase!=='verify'&&!box.focus)return defer('FOCUS_LOST')
      const inside=t=>t.x>=box.x&&t.x+t.width<box.right&&t.y>box.y&&t.y+t.height<box.end
      if(direct&&phase==='type'){
        if(!page.isFocused())return stop('FOCUS_LOST')
        after=version
        phase='verify'
        report('键盘输入',config.target)
        await page.insertText(config.target)
        return
      }
      if(phase==='type'||phase==='search'){
        if(!typed&&!panel(frame,box))return defer('UNRECOGNIZED')
        if(!typed)report('焦点确认','输入框已聚焦，下拉面板已展开')
        if(typed){
          const query=await locate(frame,1+typed,box.y,box.end)
          if(stale())return
          debug('query',query)
          if(!query.some(inside)){
            missTimer=setTimeout(()=>stop('VALUE_MISMATCH'),600)
            return
          }
        }
        if(typed<letters.length){
          if(!page.isFocused())return stop('FOCUS_LOST')
          after=version
          const text=letters[typed++]
          if(typed===letters.length)phase='search'
          report('输入搜索词',letters.slice(0,typed).join('')+' · '+typed+' / '+letters.length)
          send({op:'input',text})
          await page.insertText(text)
          return
        }
      }
      const hits=await locate(frame,corrected?count-1:originalIndex,box.y,Math.min(frame.height,box.end+8*box.h))
      if(stale())return
      debug('target',hits)
      if(phase==='search'){
        const list=panel(frame,box)
        if(!list)return defer('UNRECOGNIZED')
        const targets=[]
        for(const t of hits){
          if(t.x<box.x||t.x+t.width>=box.right||t.y<=box.end)continue
          const index=list.rows.findIndex(y=>Math.abs(y-t.y-t.height/2)<box.h*.25)
          if(index>=0&&inspectRow(frame,box,t).exact)targets.push(index)
        }
        const decision=plan(list,targets)
        const view={count:list.rows.length,active:list.active,targets,target:config.target}
        debug('list',list,decision)
        if(!list.rows.length||list.active<0&&!targets.length){
          report('等待候选','暂无可辨认的选项',view)
          missTimer=setTimeout(()=>stop('UNRECOGNIZED'),2800)
          return
        }
        report('候选检测',view.count+' 条 · 完整匹配 '+targets.length+' 条',view)
        if(!['CLICK','HOVER'].includes(decision))return stop(decision)
        const row=targets[0]
        const dest=await aim(frame,(box.x+box.right)/2,list.rows[row],'移向第 '+(row+1)+' 条候选',view)
        if(!dest||stale())return
        if(decision!=='CLICK')return stop('NO_HIGHLIGHT')
        selection=view
        report('悬停确认','第 '+(row+1)+' 条高亮且完整匹配',view)
        return click(dest,'verify',config.target,view)
      }
      if(!hits.some(inside)&&!(config.profile==='bank'&&phase==='verify'&&box.focus))return defer('VALUE_MISMATCH')
      if(phase==='verify'&&box.focus){
        const label=box.label
        const dest=await aim(frame,label.x+label.width/2,label.y+label.height/2,config.profile==='bank'?'移出光标，复核原生输入框':'回填匹配，移向静态字段标题',selection)
        if(!dest||stale())return
        return click(dest,'blur','点击标题移出焦点',selection)
      }
      if(!page.isFocused()||box.focus)return stop('FOCUS_LOST')
      report('失焦复核','目标文字仍在原字段，未检测到红色错误边框',selection)
      stop('SUCCESS')
    }catch(e){fail(e)}
    finally{
      busy=false
      if(!closed&&(arrived||version!==stream.version))schedule()
      arrived=false
    }
  }
  send({op:'start'})
  page.focus()
  ref.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html)).then(()=>{
    if(closed)return
    ref.webContents.beginFrameSubscription(false,image=>{
      if(closed||locate||image.isEmpty())return
      locate=detector(engine,packet(image),count*copies,copies)
      setImmediate(()=>{if(!ref.isDestroyed())ref.destroy()})
      schedule()
    })
  }).catch(fail)
  return stop
}
module.exports={remote,plan}
