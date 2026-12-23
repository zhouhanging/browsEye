const $=id=>document.getElementById(id)
const {listen,command}=window.shellAPI
let state={mode:'home'}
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
listen((type,d)=>{
  if(type==='address')return selectAddress()
  if(type==='invalid'){
    $('notice').textContent=d
    $('notice').hidden=false
    return selectAddress()
  }
  if(type==='failed'){$('url').value=$('address').value=d;return}
  state=d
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
