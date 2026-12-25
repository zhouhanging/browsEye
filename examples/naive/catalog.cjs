const catalog={
  vendor:['杭州云海科技有限公司','杭州云海科技有限公司上海分公司','杭州云海信息技术有限公司','杭州云海科技有限公司北京分公司','上海云海科技有限公司','杭州云海技术服务有限公司','杭州云海科技有限公司（停用）','北京云海网络有限公司','深圳星辰技术有限公司','杭州星辰电子有限公司','广州云海科技有限公司','杭州云端数据有限公司'],
  staff:['王晨 · 研发部 · 1021','王晨 · 采购部 · 1027','王晨阳 · 研发部 · 1052','王晨 · 财务部 · 1088','陈晓 · 采购部 · 1120','陈晓东 · 运营部 · 1160','李明 · 研发部 · 1281','李明 · 产品部 · 1397','赵宁 · 财务部 · 1512'],
  project:['P2601 · 云平台扩容','P2602 · 云平台升级','P2603 · 云平台扩容二期','P2604 · 数据中心迁移','P2605 · 办公网络改造','P2606 · 云安全建设'],
  item:['服务器 · 标准型 S1','服务器 · 标准型 S1 Pro','服务器 · 存储型 S2','服务器 · 计算型 C3','交换机 · 24 口','交换机 · 48 口','云服务 · 年度订阅','技术服务 · 驻场支持']
}
module.exports=function search(url,res){
  const key=url.searchParams.get('type')
  const q=(url.searchParams.get('q')||'').trim().toLowerCase().slice(0,60)
  const rows=Object.hasOwn(catalog,key)?catalog[key]:[]
  const results=rows.map((label,i)=>({label,value:key+i}))
    .filter(row=>q&&q.split(/\s+/).every(term=>row.label.toLowerCase().includes(term)))
  const delay=url.searchParams.has('slow')?2000:q.length%2?650:220
  setTimeout(()=>res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(results)),delay)
}
