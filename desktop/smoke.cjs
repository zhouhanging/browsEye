const {app,BrowserWindow,webContents}=require('electron')
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {once}=require('node:events')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(check,label){
  for(let i=0;i<200;i++){
    if(await check())return
    await wait(100)
  }
  throw Error('Timeout: '+label+' '+webContents.getAllWebContents().map(w=>w.getURL()))
}
const server=createServer((req,res)=>{
  res.setHeader('Content-Type','text/html;charset=utf-8')
  if(req.url==='/redirect'){res.writeHead(302,{Location:'/one'});return res.end()}
  res.end('<title>真实页面</title><h1>'+req.url+'</h1><input id="entry"><a href="/two">下一页</a>')
})
async function verify(){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const host='127.0.0.1:'+server.address().port
  const find=prefix=>webContents.getAllWebContents().find(w=>w.getURL().startsWith(prefix))
  await until(()=>find('file:')&&!find('file:').isLoading(),'shell')
  const wc=BrowserWindow.getAllWindows()[0].webContents
  const shell=js=>wc.executeJavaScript(js)
  const click=id=>shell("document.getElementById('"+id+"').click()")
  const address=path=>until(()=>shell("document.getElementById('address').value.endsWith('"+path+"')"),path)
  await shell("document.getElementById('url').value='javascript:alert(1)';document.getElementById('start').requestSubmit()")
  await until(()=>shell("!document.getElementById('notice').hidden"),'reject script')
  await shell("document.getElementById('url').value='"+host+"/redirect';document.getElementById('start').requestSubmit()")
  await address('/one')
  const web=find('http://'+host)
  assert.notEqual(web.session,wc.session)
  assert.equal(await web.executeJavaScript('typeof window.shellAPI'),'undefined')
  await until(()=>!web.isLoading(),'one ready')
  await web.executeJavaScript("document.querySelector('a').click()",true)
  await address('/two')
  await until(()=>!web.isLoading() && web.navigationHistory.canGoBack(),'canGoBack')
  await click('back')
  await address('/one')
  await until(()=>!web.isLoading() && web.navigationHistory.canGoForward(),'canGoForward')
  await click('forward')
  await address('/two')
  await until(()=>!web.isLoading(),'navigation')
  const loaded=once(web,'did-finish-load')
  await click('reload')
  await loaded
  await web.executeJavaScript("document.querySelector('input').focus()")
  await web.insertText('保留内容')
  console.log('URL、跳转、交互、历史和渲染隔离通过')
  if(!process.env.QUICK){
  await click('lab')
  const test=()=>webContents.getAllWebContents().find(w=>w!==web&&w.getURL().startsWith('http://127.0.0.1:'))
  await until(()=>test()&&!test().isLoading(),'lab')
  const lab=test()
  const origin=new URL(lab.getURL()).origin
  await until(()=>lab.executeJavaScript("document.querySelector('#outcome').textContent.includes('实际 SUCCESS')"),'normal')
  await lab.executeJavaScript("document.querySelector('#play').click()")
  await until(()=>lab.executeJavaScript("document.querySelector('#count').textContent.startsWith('2 /')"),'replay')
  await click('lab')
  await address('/two')
  assert.equal(await web.executeJavaScript("document.querySelector('input').value"),'保留内容')
  console.log('测试台回放、切回浏览器通过',origin)
  }
  await click('home')
  // Background Chrome from the lab can still own the macOS foreground.
  if(process.platform==='darwin')app.focus({steal:true})
  wc.getOwnerBrowserWindow().focus()
  await click('demo')
  await until(()=>web.getTitle().includes('Naive UI')&&!web.isLoading(),'demo')
  await wait(500)
  async function inspect(id){
    await click(id)
    await until(()=>shell("!document.querySelector('#cancel').hidden"),'vision starts')
    await until(()=>shell("document.querySelector('#cancel').hidden"),'vision ends')
    const result=await shell("document.querySelector('#status').textContent")
    console.log(result,await shell("document.querySelector('#events').innerText"))
    return result
  }
  assert.equal(await inspect('observe'),'观察完成')
  assert.equal(await inspect('execute'),'填写校验通过')
  await click('observe')
  await until(()=>shell("!document.querySelector('#cancel').hidden"),'vision starts')
  await click('cancel')
  await until(()=>shell("document.querySelector('#status').textContent==='操作已停止'"),'cancel')
  if(process.env.CHECK_HTTPS){
    await shell("document.getElementById('address').value='https://example.com';document.getElementById('locationForm').requestSubmit()")
    await until(()=>web.getTitle()==='Example Domain','HTTPS')
    console.log('HTTPS',web.getURL(),web.getTitle())
  }
}
process.argv.push('--browseye-test')
app.setPath('userData',require('node:fs').mkdtempSync(require('node:path').join(app.getPath('temp'),'browseye-test-')))
require('./main.cjs')
verify().catch(err=>{console.error(err);app.exit(1)}).finally(()=>{server.close();app.quit()})
