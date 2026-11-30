import {isMeaningful,preprocessStrokes} from './preprocess'
import type {EngineConfig,WorkerRequest,WorkerResponse} from './protocol'
import type {PreprocessStroke} from './preprocess'
export interface InkStroke extends PreprocessStroke{}
export interface RecognizerOutput{latex:string;ms:number;confidence?:number;candidates?:Array<{latex:string;confidence:number;score:number;tokenProbs:number[]}>}
export type ModelState={phase:'loading';progress?:number}|{phase:'ready';loadMs:number}|{phase:'failed';message:string}
interface Pending{resolve:(out:RecognizerOutput)=>void;reject:(err:Error)=>void}
export class WorkerRecognizer{
 readonly ready:Promise<void>
 private worker:Worker
 private pending=new Map<number,Pending>()
 private nextId=1
 private current=0
 private offscreen=true
 private disposed=false
 constructor(config:EngineConfig,onModelState:(state:ModelState)=>void){
  this.worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  let settle!:{resolve:()=>void;reject:(e:Error)=>void}
  this.ready=new Promise<void>((resolve,reject)=>{settle={resolve,reject}})
  this.ready.catch(()=>{})
  onModelState({phase:'loading'})
  this.worker.onmessage=(ev:MessageEvent<WorkerResponse>)=>{const msg=ev.data
   if(msg.type==='progress'){onModelState({phase:'loading',progress:msg.total>0?Math.min(1,msg.loaded/msg.total):undefined});return}
   if(msg.type==='ready'){this.offscreen=msg.offscreen;onModelState({phase:'ready',loadMs:msg.ms});settle.resolve();return}
   if(msg.type==='init-error'){onModelState({phase:'failed',message:msg.message});settle.reject(new Error(msg.message));this.failAll(new Error(msg.message));return}
   if(msg.type==='result'){const best=msg.candidates[0];this.settle(msg.id)?.resolve({latex:best?.latex??'',ms:msg.totalMs,confidence:best?.confidence,candidates:msg.candidates});return}
   if(msg.type==='cancelled'){this.settle(msg.id)?.reject(new Error('cancelled'));return}
   if(msg.type==='error')this.settle(msg.id)?.reject(new Error(msg.message))
  }
  this.worker.onerror=ev=>{const error=new Error(ev.message||'Recognition worker crashed');onModelState({phase:'failed',message:error.message});settle.reject(error);this.failAll(error)}
  this.send({type:'init',config})
 }
 async recognize(strokes:readonly InkStroke[]):Promise<RecognizerOutput>{
  await this.ready;if(this.disposed)throw new Error('Recognizer disposed')
  const plain=strokes.map(s=>({points:s.points.map(p=>({x:p.x,y:p.y})),lineWidth:s.lineWidth}))
  if(!isMeaningful(plain))return{latex:'',ms:0,candidates:[]}
  const id=this.nextId++;this.current=id
  return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject})
   try{
    if(this.offscreen)this.send({type:'recognize',id,strokes:plain})
    else{const input=preprocessStrokes(plain,(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}));this.send({type:'recognize',id,input},[input.tensor.buffer,input.mask.buffer])}
   }catch(err){this.pending.delete(id);reject(err instanceof Error?err:new Error(String(err)))}
  })
 }
 pause(on:boolean){if(!this.disposed)this.send({type:'pause',on})}
 cancel(){if(this.current&&this.pending.has(this.current))this.send({type:'cancel',id:this.current})}
 dispose(){this.disposed=true;this.worker.terminate();this.failAll(new Error('Recognizer disposed'))}
 private settle(id:number){const p=this.pending.get(id);this.pending.delete(id);return p}
 private send(msg:WorkerRequest,transfer:Transferable[]=[]){this.worker.postMessage(msg,transfer)}
 private failAll(err:Error){for(const p of this.pending.values())p.reject(err);this.pending.clear()}
}
