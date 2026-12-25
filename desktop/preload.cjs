const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('shellAPI',{
  command:(action,value)=>ipcRenderer.send('command',action,value),
  listen:handler=>{
    for(const name of ['layout','state','address','invalid','failed','panel','vision']){
      ipcRenderer.on(name,(_,value)=>handler(name,value))
    }
  }
})
