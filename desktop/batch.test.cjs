const {test}=require('node:test')
const assert=require('node:assert/strict')
const {File}=require('node:buffer')
const vm=require('node:vm')
const fs=require('node:fs')
function fixture(){
 let app
 vm.runInNewContext(fs.readFileSync(require.resolve('../examples/batch/batch.js'),'utf8'),{
   Vue:{createApp(a){app=a;return {mount(){}}}},URL,window:{scrollTo(){}}
 })
 const data=Object.assign(app.data(),app.methods,{$nextTick(){},$refs:{message:{showModal(){},close(){}}}})
 for(const [k,get] of Object.entries(app.computed))Object.defineProperty(data,k,{get})
 return data
}
test('batch row editing, reconciliation, copy, deletion and duplicate accounts',()=>{
 const f=fixture()
 assert.equal(f.rows.length,16)
 const old=f.total
 f.rows[12].amount='500000.01'
 f.rows[12].account=f.rows[0].account
 f.validate()
 assert.match(f.errors['r'+f.rows[12].key+'-account'],/重复/)
 assert.ok(f.errors['r'+f.rows[12].key+'-amount'])
 assert.notEqual(f.total,old)
 f.reconcile()
 assert.equal(f.values.amount,(f.total/100).toFixed(2))
 f.picked=[f.rows[0].key];f.duplicate()
 assert.equal(f.rows.length,17);assert.equal(f.rows.at(-1).account,'')
 f.remove();f.accept()
 assert.equal(f.rows.length,16)
})
test('attachment restrictions and reset',async()=>{
 const f=fixture()
 const pdf=new File(['%PDF-1.4'],'测试.pdf')
 await f.attach([pdf,pdf,new File(['wrong'],'a.jpg'),new File([new Uint8Array(10485761)],'b.pdf')])
 assert.equal(f.files.length,1)
 assert.equal(f.dialog.lines.length,3)
 f.detach(f.files[0]);assert.equal(f.files.length,0)
 await f.attach([pdf]);f.requestReset();f.accept()
 assert.equal(f.files.length,0);assert.equal(f.rows.length,1)
})
test('valid batch, then amount mismatch and missing attachments',async()=>{
 const f=fixture()
 for(const field of f.groups.flat()){
   if(field.when||!field.required||f.values[field.id])continue
   const val=field.id==='expires'?'2027-12-31':field.label
   f.values[field.id]=val
   if(field.kind==='search')f.values[field.id+'Selected']=val
 }
 f.checks=[true,true,true]
 f.reconcile()
 for(const kind of f.categories.slice(0,2)){
   f.category=kind
   await f.attach([new File(['%PDF-1.4'],kind+'.pdf')])
 }
 f.validate()
 assert.equal(f.notice,'整单校验通过')
 f.detach(f.files[0]);f.rows[0].amount='11.56';f.validate()
 assert.ok(f.errors.amount&&f.errors.category)
})
