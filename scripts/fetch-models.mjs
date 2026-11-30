import fs from 'node:fs'
import path from 'node:path'
const dest=path.resolve('public/models/comer')
const files=['encoder_int8.onnx','decoder_int8.onnx','vocab.json']
const bases=['https://github.com/kimseungdae/ink-on/releases/download/v0.1.0','https://github.com/kimseungdae/ink-on/releases/latest/download']
fs.mkdirSync(dest,{recursive:true})
for(const file of files){
 const target=path.join(dest,file)
 if(fs.existsSync(target)&&fs.statSync(target).size>0)continue
 let saved=false,lastError=''
 for(const base of bases){
  try{
   const response=await fetch(base+'/'+file,{redirect:'follow'})
   if(!response.ok){lastError='HTTP '+response.status;continue}
   const bytes=new Uint8Array(await response.arrayBuffer())
   if(!bytes.length){lastError='empty file';continue}
   fs.writeFileSync(target+'.part',bytes);fs.renameSync(target+'.part',target);saved=true
   console.log('[models] '+file+' '+(bytes.length/1048576).toFixed(1)+' MB');break
  }catch(error){lastError=String(error)}
 }
 if(!saved)throw new Error('Could not fetch '+file+': '+lastError)
}
