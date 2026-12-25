const {remote}=require('./remote.cjs')
const defaultPlan=require('../examples/naive/contract.json')
module.exports=function contract(page,send,done,pointer,visual=true,plan=defaultPlan){
  let current,index=0,closed=false
  function finish(result){
    if(closed)return
    closed=true
    send({op:'end',result})
    done()
  }
  function next(){
    if(closed)return
    if(index===plan.length)return finish('SUCCESS')
    const field=plan[index++]
    send({op:'decision',version:'—',stage:index+' / '+plan.length+' · '+[field.row,field.label].filter(Boolean).join(' / '),detail:field.dialog?'检查校验结果，遇到错误弹框停止':field.target})
    try{
      current=remote(page,{query:'',visual,...field},msg=>{
        if(msg.op==='start')return
        if(msg.op!=='end')return send(msg)
        if(msg.result!=='SUCCESS')return finish(msg.result)
        setImmediate(next)
      },()=>{},pointer)
    }catch(e){console.error(e);finish('ERROR')}
  }
  send({op:'start'})
  next()
  return ()=>{current?.();finish('STOPPED')}
}
