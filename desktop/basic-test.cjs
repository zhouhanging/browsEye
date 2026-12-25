const {app,BrowserWindow}=require('electron')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const visible=process.argv.includes('--show')
if(!visible)process.argv.push('--browseye-test')
require('./main.cjs')
app.whenReady().then(async()=>{
  const shell=BrowserWindow.getAllWindows()[0].webContents
  const js=code=>shell.executeJavaScript(code)
  await wait(1100)
  await js("document.getElementById('basic').click()")
  await wait(1600)
  await js("document.getElementById('execute').click()")
  await wait(400)
  for(let i=0;i<65;i++){
    const status=await js("document.getElementById('status').innerText")
    if(status!=='正在观察…'){
      console.log(status,await js("document.getElementById('events').innerText"))
      if(!visible)app.exit(status==='填写校验通过'?0:1)
      return
    }
    await wait(1000)
  }
  app.exit(1)
})
