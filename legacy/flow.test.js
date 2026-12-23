import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium} from 'playwright-core'

test('browser control and model confirmation',{timeout:30000},async t=>{
 let received=false
 const mock=http.createServer(async(req,res)=>{
   let body=''
   for await(const chunk of req)body+=chunk
   received=JSON.parse(body).messages[1].content[1].image_url.url.startsWith('data:image/png;base64,')
   res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({reason:'输入名字',action:{type:'type',text:'小周'}})}}]}))
 })
 mock.listen(0,'127.0.0.1')
 await once(mock,'listening')
 t.after(()=>mock.close())
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'14317',OPENAI_API_KEY:'mock',OPENAI_BASE_URL:'http://127.0.0.1:'+mock.address().port},stdio:['ignore','pipe','inherit']})
 t.after(()=>child.kill())
 await once(child.stdout,'data')
 const browser=await chromium.launch({channel:'chrome'})
 t.after(()=>browser.close())
 const p=await browser.newPage()
 p.setDefaultTimeout(5000)
 await p.goto('http://127.0.0.1:14317')
 const ready=async()=>{await p.waitForFunction(()=>document.querySelector('#state').textContent.includes('就绪')||document.querySelector('#error').textContent);assert.equal(await p.textContent('#error'),'')}
 await ready()
 const shot=()=>p.getAttribute('#screen','src')
 const box=await p.locator('#screen').boundingBox()
 await p.mouse.click(box.x+box.width*.4,box.y+box.height*.59)
 await ready()
 const focused=await shot()
 await p.fill('#goal','输入小周')
 await p.click('#plan')
 await ready()
 assert.ok(received)
 assert.ok(focused===await shot())
 await p.click('#approve')
 await ready()
 const typed=await shot()
 assert.ok(typed!==focused)
 await p.click('[data-key=Enter]')
 await ready()
 assert.ok(typed!==await shot())
 await p.fill('#words','测试')
 await p.click('#type button')
 await ready()
 assert.equal(await p.inputValue('#words'),'')
})
