const $=id=>document.getElementById(id)
const {listen,command}=window.shellAPI
let state={mode:'home'}
let task,tasks={},route=''
for(const name of ['batch','purchase','contract','stock','order','bank'])$(name).onclick=()=>command(name)
function chooseTask(){
  const item=tasks[route]?.[$('scenario').selectedIndex]
  if(!item)return
  task={skill:'NativeRemote',...item,execute:true,visual:true}
  $('runRemote').textContent=['BankAll','OrderAll','ContractAll'].includes(item.skill)?'填写全部并校验':'开始鼠标选择'
  $('goal').textContent=item.skill==='BankAll'?'本地教学环境 · 填写七项虚构资料并检查录入，不打印。':item.skill==='OrderAll'?'填写中遇到限额提示，按示例脚本将 12 台改为 10 台，再继续填写。':item.skill==='ContractAll'?'填写 7 个字段并执行本地校验，不提交。':'搜索「'+task.query+'」 → '+task.target+(task.expected?'（预期校验拒绝）':'')
  $('runRemote').hidden=false
  $('decision').hidden=true
  $('events').replaceChildren()
  $('status').textContent='等待识别'
}
function configure(url){
  const next=/^http:\/\/127\.0\.0\.1:\d+\/(purchase|stock|contract|order|bank)(?:[?#]|$)/.exec(url)?.[1]||''
  if(route===next)return
  route=next
  $('scenario').replaceChildren(...(tasks[route]||[]).map(t=>new Option(t.label)))
  chooseTask()
}
$('scenario').onchange=chooseTask
$('runRemote').onclick=()=>command('vision',task)
function selectAddress(){ $('address').focus();$('address').select() }
for(const id of ['home','back','forward','reload','resume'])$(id).onclick=()=>command(id)
$('lab').onclick=()=>command(['lab','starting'].includes(state.mode)?'resume':'lab')
for(const [form,id] of [['start','url'],['locationForm','address']]){
  $(form).onsubmit=e=>{
    e.preventDefault()
    $('notice').hidden=true
    const raw=$(id).value.trim()
    $('address').value=raw
    document.activeElement.blur()
    command('go',raw)
  }
}
$('address').onfocus=()=>$('address').select()
$('address').onkeydown=e=>{if(e.key==='Escape'){$('address').value=state.url||'';$('address').blur()}}
$('half').onclick=()=>command('half')
listen((type,d)=>{
  if(type==='layout'){
    $('vision').style.width=(d.side||320)+'px'
    $('vision').classList.toggle('compact',d.side<300)
    return
  }
  if(type==='vision')return visionEvent(d)
  if(type==='panel'){
    tasks=d.tasks
    route=''
    configure(state.url)
    $('decision').hidden=true
    $('runRemote').hidden=false
    d=d.open
    $('vision').hidden=!d
    $('inspect').textContent=d?'关闭识图':'当前页识图'
    $('events').replaceChildren()
    $('render').textContent=''
    $('status').textContent='等待识别'
    $('suggestion').textContent=''
    return
  }
  if(type==='address')return selectAddress()
  if(type==='invalid'){
    $('notice').textContent=d
    $('notice').hidden=false
    return selectAddress()
  }
  if(type==='failed'){$('url').value=$('address').value=d;return}
  if(d.loading)$('runRemote').hidden=false
  configure(d.url)
  const purchase=!!route
  $('remote').hidden=!purchase
  $('legacy').hidden=purchase
  if(d.url!==state.url){
    $('decision').hidden=true
  }
  const basic=d.url==='http://127.0.0.1:4173/basic'
  $('watch').hidden=basic
  $('single').hidden=basic
  $('summary').hidden=!basic
  state=d
  $('half').hidden=d.mode!=='web'
  $('half').textContent=d.half?'2K · 50%':'100%'
  $('half').setAttribute('aria-pressed',String(d.half))
  $('inspect').hidden=d.mode!=='web'
  const testing=['lab','starting'].includes(d.mode)
  $('mode').textContent=testing?'返回浏览器':'测试台'
  $('bar').hidden=!(d.mode==='web'&&d.loading||d.mode==='starting')
  $('back').disabled=!d.back
  $('forward').disabled=!d.forward
  $('reload').disabled=d.mode!=='web'
  $('reload').title=d.loading?'停止加载':'刷新'
  $('resume').hidden=!d.url||d.mode==='error'
  $('hint').textContent=d.message||(d.mode==='starting'?'正在启动本地测试台…':'虚拟浏览器 · 在独立会话中打开网页')
  document.title=(testing?'测试台':d.mode==='web'?d.title||d.url:'虚拟浏览器')+' · browsEye'
  if(document.activeElement!==$('address')&&d.mode!=='error')$('address').value=testing?'':d.url||''
})

$('basic').onclick=()=>command('basic')
const fields=['profile','skill','label','target']
$('demo').onclick=()=>{
  fields.forEach(name=>$(name).value=name==='label'?'所属公司':name==='target'?'杭州研发中心':$(name).options[0].value)
  command('demo')
}
$('inspect').onclick=()=>command('panel')
$('watch').onclick=()=>command('vision',{skill:'NativeText',label:$('label').value,execute:false})
$('cancel').onclick=()=>command('stop')
for(const id of ['observe','execute']){
  $(id).onclick=()=>command('vision',$('single').hidden?{skill:'ContractBasic',execute:id==='execute'}:{...Object.fromEntries(fields.map(name=>[name,$(name).value])),execute:id==='execute'})
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')command('stop')})
const results={AMBIGUOUS:'多个完全匹配项，已停止',BUILD_NATIVE:'请在 desktop 目录运行 npm run build:native',LABEL_MISMATCH:'未能完整定位 10 项，请放大窗口并回到页面顶部',NOT_EMPTY:'已有填写内容，已停止以防覆盖',NO_HIGHLIGHT:'未发现唯一高亮项',NO_CALENDAR:'未发现日期面板',OBSERVED:'观察完成',SUCCESS:'填写校验通过',FOCUS_LOST:'未确认字段焦点',UNRECOGNIZED:'未能可靠识别',VALUE_MISMATCH:'内容不匹配',VALIDATION_FAILED:'页面校验失败',EMPTY_RESULT:'没有候选项',NOT_FOUND:'未找到目标',INCOMPLETE:'候选项发生变化或未遍历完',STOPPED:'操作已停止',TIMEOUT:'等待超时',CHANGED:'画面已变化，停止操作',ERROR:'识别服务异常，请检查 Python 环境',INVALID:'检查输入并等待网页加载'}
function visionEvent(d){
  if(d.op==='decision'){
    $('decision').hidden=false
    renderDecision($('decision'),d)
    const item=document.createElement('li')
    item.textContent=d.stage+' · '+d.detail
    $('events').prepend(item)
    return
  }
  if(d.op==='matches'){
    const n=d.hits.length
    $('status').textContent=n===1?'已定位文字':n?'多处匹配，暂不操作':'当前画面未匹配'
    $('suggestion').textContent='原生匹配 · '+d.ms+' ms · '+n+' 处'
    $('events').replaceChildren(...d.hits.slice(0,8).map(hit=>{
      const item=document.createElement('li')
      item.textContent='像素位置 ('+hit.x+', '+hit.y+') · 匹配分 '+hit.score.toFixed(3)
      return item
    }))
    return
  }
  if(d.op==='render'){
    const {width,height}=d.rect
    $('render').hidden=false
    $('render').textContent='画面更新 '+d.version+' 次 · '+(width===d.width&&height===d.height?'完整画面':'局部变化')+' '+width+' × '+height
    return
  }
  if(d.op==='start'||d.op==='end'){
    const busy=d.op==='start'
    if(busy)$('decision').hidden=true
    $('scenario').disabled=busy
    $('runRemote').hidden=busy
    if(!busy&&d.result==='SUCCESS')$('runRemote').hidden=true
    fields.forEach(name=>$(name).disabled=busy)
    $('buttons').hidden=busy
    $('cancel').hidden=!busy
    $('status').textContent=busy?'正在观察…':results[d.result]||d.result
    if(busy){$('render').textContent='';$('events').replaceChildren();$('suggestion').textContent=''}
    else if(d.result!=='OBSERVED')$('suggestion').textContent=''
    return
  }
  const item=document.createElement('li')
  if(d.op==='progress'){
    item.textContent=d.stage==='layout'?'整页定位 · '+d.rows+' 行 / '+d.count+' 项':d.field+' · '+(d.stage==='checked'?'复查通过 '+d.value:'局部处理完成')
  }else if(d.op==='observe'){
    const match=d.scores.filter(x=>x>=.94).length
    const active=d.active==null?'无高亮':'高亮第 '+(d.active+1)+' 项'
    const status={focus:'已聚焦',unknown:'未定位',accepted:'校验通过',idle:'未聚焦',error:'校验失败'}[d.state]
    item.textContent=status+' · '+(d.panel?d.loading?'正在加载':d.empty?'空列表':active+' · 匹配 '+match+' 项':'目标得分 '+d.value.toFixed(3))
    $('suggestion').textContent=d.state!=='focus'?'请核对风格、字段和焦点':d.loading?'等待结果稳定':d.empty?'请检查关键词':match>1?'存在同名项，请勿确认':d.panel?'先核对当前高亮和目标值':'确认字段后可执行填写'
  }else item.textContent=d.op==='input'?(d.text&&!$('remote').hidden?'键盘输入 · '+d.text:'键盘输入目标值'):'按键 · '+d.key
  $('events').prepend(item)
}
