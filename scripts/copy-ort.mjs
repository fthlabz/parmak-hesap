import fs from 'node:fs'
import path from 'node:path'
const src=path.resolve('node_modules/onnxruntime-web/dist')
const dest=path.resolve('public/ort')
if(!fs.existsSync(src)){console.warn('[copy-ort] onnxruntime-web missing; skipping');process.exit(0)}
fs.mkdirSync(dest,{recursive:true})
const files=fs.readdirSync(src).filter(f=>/^ort-wasm.*\.(wasm|mjs)$/.test(f)&&!/jsep|asyncify|jspi|webgpu/.test(f))
for(const file of files)fs.copyFileSync(path.join(src,file),path.join(dest,file))
if(!files.length)throw new Error('ONNX Runtime WASM files were not found')
console.log('[copy-ort] copied '+files.length+' runtime files')
