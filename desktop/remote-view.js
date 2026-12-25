// The side panel consumes observation metadata only. It has no input capability.
function renderDecision(root,event){
  const {stage,detail,view,version}=event
  root.replaceChildren()
  function add(tag,text,cls){
    const el=document.createElement(tag)
    el.textContent=text
    el.className=cls||''
    root.append(el)
    return el
  }
  add('small','视觉事件  '+version)
  add('h3',stage)
  add('p',detail)
  if(!view)return
  for(let i=0;i<view.count;i++){
    const target=view.targets.includes(i),active=view.active===i
    const row=add('div',(i+1)+'　'+(target?view.target:'其他候选'),'option'+(target?' target':'')+(active?' active':''))
    if(active){
      const mark=document.createElement('b')
      mark.textContent='高亮'
      row.append(mark)
    }
  }
  add('small','候选示意 · 绿色边框标记目标')
}
