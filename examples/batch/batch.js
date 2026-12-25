const field=(id,label,kind='text',required=true,extra={})=>({id,label,kind,required,...extra})
const choice=(id,label,items,kind='select')=>field(id,label,kind,true,{items})
const search=(id,label,source,hint)=>field(id,label,'search',true,{source,hint})
const sections=['受理信息','付款账户','收款明细','费用与凭证','通知与授权','复核声明','附件材料']
const groups=[
 [
  field('title','批次名称','text',true,{wide:true,hint:'例如：研发中心设备采购结算'}),
  choice('type','业务类型',['供应商结算','费用报销','其他付款']),
  choice('priority','处理时效',['普通','加急'],'radio'),
  field('date','申请日期','date'),field('due','预约付款日','date'),
  choice('branch','受理机构',['城东支行','城西支行','滨江支行']),
  search('operator','经办人员','staff','输入王晨、李明或工号'),
  search('project','预算项目','project','输入云平台或项目编号'),
  choice('channel','受理渠道',['柜面','企业网银','银企直联']),
  field('reference','业务流水号','text',false),field('amount','申报总额（元）','text',true,{hint:'可按明细回填'})
 ],
 [
  search('payer','付款单位','vendor','输入云海或星辰'),
  field('account','付款账号','text',true,{hint:'仅使用模拟账号'}),
  choice('accountType','账户性质',['基本户','一般户','专用户']),
  choice('mode','扣款方式',['合并扣款','逐笔扣款'],'radio'),
  field('bank','开户网点'),field('code','联行号','text',false),
  choice('region','结算地区',['浙江省','江苏省','上海市','广东省']),
  choice('currency','币种',['人民币'])
 ],
 [
  choice('fee','手续费承担方',['付款方','收款方','双方分摊']),
  choice('debit','收费账户',['原付款账户','独立结算户']),
  field('feeAccount','独立收费账号','text',true,{when:v=>v.debit==='独立结算户'}),
  choice('invoice','凭证类型',['电子凭证','纸质凭证','电子及纸质']),
  field('receipt','凭证编号'),field('contract','关联合同号'),field('cost','成本中心'),
  field('start','合同生效日','date',false),field('end','合同到期日','date',false),
  field('memo','业务摘要','textarea',true,{all:true,hint:'说明款项用途和对应合同'})
 ],
 [
  field('contact','联系人'),field('phone','联系电话','tel'),field('email','通知邮箱','email',false),
  choice('notify','回执通知',['短信','邮件','不通知'],'radio'),
  search('checker','复核人员','staff','输入姓名或部门'),
  field('auth','授权书编号'),field('expires','授权截止日','date'),
  choice('verify','核验方式',['柜面核验','电话核验','双人核验']),
  field('notes','补充说明','textarea',false,{all:true})
 ]
]
const columns=[
 field('name','收款单位'),field('account','收款账号'),choice('bank','收款银行',['模拟一行','模拟二行','模拟三行']),
 field('branch','开户网点'),field('amount','付款金额（元）'),choice('purpose','款项用途',['货款','服务费','运费','其他']),
 field('invoice','发票号码','text',false),field('due','执行日期','date'),field('memo','附言','text',false)
].map((f,i)=>({...f,width:[320,320,210,260,220,170,230,235,300][i]}))
const categories=['付款申请书','授权委托书','合同及发票','其他证明']
const statements=['已核对付款单位和授权范围','已逐笔复核收款信息与金额','确认本次仅使用模拟数据']
const cents=s=>/^\d{1,10}(\.\d{1,2})?$/.test(String(s))?Math.round(Number(s)*100):0
const money=n=>(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
let sequence=0
function line(n){
 const key=++sequence
 return n?{key,name:'演示供应商 '+String(n).padStart(2,'0'),account:'TEST-8800-'+String(n).padStart(4,'0'),bank:columns[2].items[(n-1)%3],branch:['城东支行','滨江支行','城西支行'][n%3],amount:(1500+n*285.5).toFixed(2),purpose:columns[5].items[n%3],invoice:'INV-'+(3000+n),due:'2027-01-20',memo:'第 '+n+' 批结算'}:{key}
}
const defaults=()=>({date:'2027-01-12',due:'2027-01-20',priority:'普通',type:'供应商结算',branch:'城东支行',channel:'柜面',currency:'人民币',region:'浙江省',mode:'合并扣款',accountType:'基本户',fee:'付款方',debit:'原付款账户',notify:'短信',invoice:'电子凭证',verify:'柜面核验'})
const FieldControl={
 props:{f:Object,values:Object,errors:Object,prefix:{default:''},caption:{default:''}},emits:['edit'],
 data:()=>({results:[],open:false,busy:false,index:0,warning:'',revision:0}),
 computed:{id(){return this.prefix+this.f.id},problem(){return this.errors[this.id]}},
 methods:{
  changed(){this.$emit('edit',this.id)},
  close(){this.open=false;this.revision++},
  async lookup(e){
   this.changed()
   const v=e.target.value,rev=++this.revision
   this.values[this.f.id]=v
   this.values[this.f.id+'Selected']=''
   this.results=[];this.open=true;this.index=0;this.busy=!!v.trim();this.warning=''
   if(!this.busy)return
   try{
    const res=await fetch('/search?type='+this.f.source+'&q='+encodeURIComponent(v))
    if(!res.ok)throw Error()
    const options=await res.json()
    if(rev===this.revision)this.results=options
   }catch{if(rev===this.revision)this.warning='查询失败，请重新输入'}
   finally{if(rev===this.revision)this.busy=false}
  },
  move(n){
   if(!this.results.length)return
   this.index=(this.index+n+this.results.length)%this.results.length
   this.$refs.menu.children[this.index]?.scrollIntoView({block:'nearest'})
  },
  choose(o){
   if(!o)return
   this.values[this.f.id]=this.values[this.f.id+'Selected']=o.label
   this.close();this.changed()
  }
 },
 template:`<div v-if="!f.when||f.when(values)" class="field" :class="{wide:f.wide,all:f.all}">
 <label class="label" :for="id" v-if="!prefix">{{f.label}}<em v-if="f.required"> *</em></label>
 <div v-if="f.kind==='radio'" class="radios"><label v-for="(v,i) in f.items"><input type="radio" :name="id" :id="i?id+i:id" v-model="values[f.id]" :value="v" @change="changed"> {{v}}</label></div>
 <div v-else-if="f.kind==='search'" class="search">
 <input :id="id" :value="values[f.id]" autocomplete="off" role="combobox" :aria-expanded="open" :aria-invalid="!!problem" :placeholder="f.hint" @input="lookup" @blur="close" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="open&&choose(results[index])" @keydown.esc="close">
 <div v-if="open" class="results" ref="menu" role="listbox">
 <p v-if="!results.length">{{busy?'正在查询…':warning||'暂无结果'}}</p>
 <button type="button" tabindex="-1" role="option" v-for="(o,i) in results" :class="{active:i===index}" :aria-selected="i===index" @mouseenter="index=i" @mousedown.prevent @click="choose(o)">{{o.label}}</button></div></div>
 <select v-else-if="f.kind==='select'" :id="id" :aria-label="caption+f.label" :aria-invalid="!!problem" v-model="values[f.id]" @change="changed"><option disabled value="">请选择</option><option v-for="v in f.items">{{v}}</option></select>
 <textarea v-else-if="f.kind==='textarea'" rows="3" maxlength="500" :id="id" v-model="values[f.id]" :aria-invalid="!!problem" :placeholder="f.hint" @input="changed"></textarea>
 <input v-else :id="id" :type="f.kind" :aria-label="caption+f.label" :aria-invalid="!!problem" :placeholder="f.hint||'请输入'" v-model="values[f.id]" @input="changed" maxlength="100">
 <small v-if="problem" class="invalid">{{problem}}</small>
 </div>`
}
const application={
 components:{FieldControl},
 data:()=>({epoch:0,sections,groups,columns,categories,statements,values:defaults(),rows:Array.from({length:16},(_,i)=>line(i+1)),picked:[],checks:[],active:0,category:categories[0],files:[],image:'',over:false,notice:'',errors:{},dialog:{lines:[]}}),
 computed:{
  total(){return this.rows.reduce((s,r)=>s+cents(r.amount),0)},
  summary(){return [['收款笔数',this.rows.length],['申报总额',money(cents(this.values.amount))],['明细合计',money(this.total)],['差额',money(cents(this.values.amount)-this.total)],['已附材料',this.files.length+' 份']]}
 },
 mounted(){
  window.addEventListener('scroll',()=>{
    const pos=sections.map((_,i)=>document.getElementById('s'+i).getBoundingClientRect().top)
    this.active=pos.slice(0,6).findLastIndex(y=>y<150)
    if(this.active<0)this.active=0
    if(window.scrollY+innerHeight>=document.documentElement.scrollHeight-2)this.active=innerWidth<=1200?6:5
  },{passive:true})
 },
 methods:{
  money,
  edit(id){delete this.errors[id];this.notice=''},
  pop(title,lines,action=null,button=''){this.dialog={title,lines,action,button};this.$refs.message.showModal()},
  accept(){this.$refs.message.close();this.dialog.action?.()},
  add(src){
   if(this.rows.length>=200)return this.pop('明细已达上限',['最多录入 200 笔。'])
   const r=line()
   if(src?.key)Object.assign(r,{...src,key:r.key,account:'',invoice:''})
   this.rows.push(r);this.edit('amount')
   this.$nextTick(()=>this.focus('r'+r.key+'-'+(src?.key?'account':'name')))
  },
  duplicate(){this.add(this.rows.find(r=>r.key===this.picked[0]))},
  pickAll(yes){this.picked=yes?this.rows.map(r=>r.key):[]},
  remove(){
   if(this.picked.length===this.rows.length)return this.pop('请保留一笔明细',['至少需要一行收款资料。'])
   this.pop('删除明细',['将删除 '+this.picked.length+' 行，其他明细不变。'],()=>{
    this.rows=this.rows.filter(r=>!this.picked.includes(r.key));this.picked=[];this.edit('amount')
   },'删除')
  },
  reconcile(){this.values.amount=(this.total/100).toFixed(2);this.edit('amount');this.notice='申报金额已更新'},
  has(kind){return this.files.some(f=>f.kind===kind)},
  async attach(list){
   const kind=this.category,errors=[],epoch=this.epoch
   for(const file of Array.from(list)){
    if(epoch!==this.epoch)return
    if(!file.size||file.size>10485760){errors.push(file.name+' · 文件为空或超过 10 MB');continue}
    try{
      const head=new Uint8Array(await file.slice(0,8).arrayBuffer())
      if(epoch!==this.epoch)return
      const pdf=/\.pdf$/i.test(file.name)&&[37,80,68,70,45].every((n,i)=>head[i]===n)
      const png=/\.png$/i.test(file.name)&&[137,80,78,71,13,10,26,10].every((n,i)=>head[i]===n)
      const jpg=/\.jpe?g$/i.test(file.name)&&head[0]===255&&head[1]===216&&head[2]===255
      if(!pdf&&!png&&!jpg){errors.push(file.name+' · 格式不符');continue}
      if(this.files.length>=10){errors.push('最多添加 10 个文件');break}
      if(this.files.some(f=>f.name===file.name&&f.raw.size===file.size)){errors.push(file.name+' · 已经添加');continue}
      const preview=pdf?'':URL.createObjectURL(file.slice(0,file.size,png?'image/png':'image/jpeg'))
      this.files.push({kind,raw:file,preview,key:++sequence,name:file.name,size:Math.ceil(file.size/1024)+' KB'})
      this.edit('category')
    }catch{errors.push(file.name+' · 无法读取')}
   }
   if(errors.length)this.pop('部分文件未添加',errors)
  },
  detach(file){if(file.preview)URL.revokeObjectURL(file.preview);this.files=this.files.filter(f=>f.key!==file.key);this.notice=''},
  requestReset(){this.pop('清空所有录入内容？',['将移除附件并仅保留一行空白明细。'],()=>{
    this.epoch=(this.epoch||0)+1
    this.files.forEach(f=>this.detach(f))
    this.values={};this.rows=[line()];this.picked=[];this.checks=[];this.errors={};this.notice='';this.category=categories[0]
    window.scrollTo(0,0)
   },'清空')},
  focus(id){
    const el=document.getElementById(id)
    el?.scrollIntoView({block:'center',inline:'center'})
    el?.focus({preventScroll:true})
  },
  validate(){
   const v=this.values,errors={},messages=[]
   const issue=(id,text)=>{if(!errors[id]){errors[id]=text;messages.push(text)}}
   for(const f of groups.flat()){
    if(f.when&&!f.when(v))continue
    if(f.required&&!String(v[f.id]||'').trim())issue(f.id,'请填写'+f.label)
    if(f.kind==='search'&&v[f.id]!==v[f.id+'Selected'])issue(f.id,'请从列表选择'+f.label)
   }
   if(v.checker&&v.checker===v.operator)issue('checker','经办与复核人员不能相同')
   if(v.due<v.date)issue('due','预约付款日不能早于申请日期')
   if(v.start&&v.end&&v.end<v.start)issue('end','合同到期日不能早于生效日')
   if(v.expires<v.due)issue('expires','授权有效期未覆盖付款日')
   if((v.email||v.notify==='邮件')&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email||''))issue('email','请填写正确的邮箱')
   if(!cents(v.amount)||cents(v.amount)!==this.total)issue('amount','请核对申报总额与明细合计')
   const seen=new Map()
   this.rows.forEach((r,i)=>{
    const key='r'+r.key+'-',label='第 '+(i+1)+' 行 · '
    for(const c of columns)if(c.required&&!String(r[c.id]||'').trim())issue(key+c.id,label+'请填写'+c.label)
    const account=(r.account||'').trim().toUpperCase()
    if(account&&seen.has(account))issue(key+'account',label+'账号与第 '+seen.get(account)+' 行重复')
    if(account)seen.set(account,i+1)
    if(!cents(r.amount)||cents(r.amount)>50000000)issue(key+'amount',label+'金额须大于零且不超过 50 万元，最多两位小数')
    if(r.due<v.date||r.due>v.expires)issue(key+'due',label+'执行日期不在申请及授权期限内')
   })
   statements.forEach((s,i)=>{if(!this.checks[i])issue('check'+i,'请确认第 '+(i+1)+' 项声明')})
   const missing=categories.slice(0,2).filter(k=>!this.has(k))
   if(missing.length)issue('category','缺少附件：'+missing.join('、'))
   this.errors=errors
   if(messages.length){
    this.notice='待修改 '+messages.length+' 项'
    this.pop('录入校验未通过',messages,()=>this.focus(Object.keys(errors)[0]),'定位第一项')
   }else{
    this.notice='整单校验通过'
    this.pop('整单校验通过',['共 '+this.rows.length+' 笔，合计 '+money(this.total)+' 元。','本地演练结束，没有发起付款。'])
   }
  }
 }
}
Vue.createApp(application).mount('#app')
