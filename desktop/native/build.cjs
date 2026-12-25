const {spawnSync}=require('node:child_process')
const path=require('node:path')
const headers=process.env.NODE_INCLUDE_DIR||path.resolve(path.dirname(process.execPath),'../include/node')
const flags=process.platform==='darwin'?['-bundle','-undefined','dynamic_lookup']:['-shared','-fPIC']
const result=spawnSync(process.env.CXX||'c++',['-std=c++17','-O3',...flags,'-I'+headers,'text.cc','-o','text.node'],{cwd:__dirname,stdio:'inherit'})
if(result.error)throw result.error
process.exitCode=result.status??1
