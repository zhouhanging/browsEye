const http=require('node:http')
const path=require('node:path')
const fs=require('node:fs')
const {once}=require('node:events')
const dir=path.resolve(__dirname,'../examples/naive')
const files=new Map([
  ['/batch',['../batch/index.html','text/html; charset=utf-8']],
  ['/batch.css',['../batch/batch.css','text/css; charset=utf-8']],
  ['/batch.js',['../batch/batch.js','text/javascript; charset=utf-8']],
  ['/bank',['../bank/index.html','text/html; charset=utf-8']],
  ...['/purchase','/contract','/stock','/order'].map(route=>[route,['purchase.html','text/html; charset=utf-8']]),
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/node_modules/vue/dist/vue.global.prod.js',['node_modules/vue/dist/vue.global.prod.js','text/javascript']],
  ['/node_modules/naive-ui/dist/index.prod.js',['node_modules/naive-ui/dist/index.prod.js','text/javascript']]
])
const server=http.createServer((req,res)=>{
  const entry=files.get(req.url.split('?')[0])
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port)return res.writeHead(404).end()
  if(req.url.split('?')[0]==='/search')return require('../examples/naive/catalog.cjs')(new URL(req.url,'http://localhost'),res)
  if(!entry)return res.writeHead(404).end()
  fs.readFile(path.join(dir,entry[0]),(error,data)=>{
    if(error)return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':entry[1]}).end(data)
  })
})
module.exports={
  isBank(url){return server.listening&&url==='http://127.0.0.1:'+server.address().port+'/bank'},
  isOrder(url){return server.listening&&url==='http://127.0.0.1:'+server.address().port+'/order'},
  isContract(url){return server.listening&&url==='http://127.0.0.1:'+server.address().port+'/contract'},
  async open(){
    if(!server.listening){server.listen(0,'127.0.0.1');await once(server,'listening')}
    return 'http://127.0.0.1:'+server.address().port+'/'
  },
  close(){if(server.listening)server.close()}
}

if(require.main===module)server.listen(4174,'127.0.0.1',()=>console.log('http://127.0.0.1:4174/purchase'))
