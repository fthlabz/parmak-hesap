export type StepFn = (ids: readonly number[]) => Promise<ArrayLike<number>>
export interface DecodeOptions {
  sos: number; eos: number; vocabSize: number; beamWidth: number; maxSteps: number
  allowed: ReadonlySet<number> | null
  maxRepeat?: number; shouldStop?: () => boolean; yieldEvery?: () => Promise<void>; lengthPenalty?: number
}
export interface Candidate { ids: number[]; logProb: number; tokenProbs: number[]; score: number }
export const DEFAULT_MAX_REPEAT = 12
export const DEFAULT_LENGTH_PENALTY = 0.6
export function logSoftmax(logits: ArrayLike<number>, size: number): Float64Array {
  let max = -Infinity
  for (let i=0;i<size;i++) if (logits[i] > max) max = logits[i]
  let sum = 0
  for (let i=0;i<size;i++) sum += Math.exp(logits[i]-max)
  const lse = Math.log(sum)+max
  const out = new Float64Array(size)
  for (let i=0;i<size;i++) out[i]=logits[i]-lse
  return out
}
export function maskedLogSoftmax(logits:ArrayLike<number>,size:number,allowed:ReadonlySet<number>|null,eos:number):Float64Array {
  if (!allowed) return logSoftmax(logits,size)
  const ok=(i:number)=>i===eos||allowed.has(i)
  let max=-Infinity
  for(let i=0;i<size;i++) if(ok(i)&&logits[i]>max) max=logits[i]
  let sum=0
  for(let i=0;i<size;i++) if(ok(i)) sum+=Math.exp(logits[i]-max)
  const lse=Math.log(sum)+max
  const out=new Float64Array(size)
  for(let i=0;i<size;i++) out[i]=ok(i)?logits[i]-lse:-Infinity
  return out
}
export function topK(values:Float64Array,k:number):number[] {
  const idx:number[]=[]
  for(let i=0;i<values.length;i++) if(Number.isFinite(values[i])) idx.push(i)
  idx.sort((a,b)=>values[b]-values[a])
  return idx.slice(0,k)
}
interface Beam { ids:number[]; logProb:number; tokenProbs:number[]; finished:boolean }
const lengthNorm=(len:number,alpha:number)=>Math.pow((5+len)/6,alpha)
function trailingRun(ids:readonly number[],token:number):number {
  let n=0
  for(let j=ids.length-1;j>=1&&ids[j]===token;j--) n++
  return n
}
export async function beamSearch(step:StepFn,opts:DecodeOptions):Promise<Candidate[]> {
  const width=Math.max(1,Math.floor(opts.beamWidth))
  const maxRepeat=opts.maxRepeat??DEFAULT_MAX_REPEAT
  const alpha=opts.lengthPenalty??DEFAULT_LENGTH_PENALTY
  const normScore=(b:Beam)=>b.logProb/lengthNorm(b.ids.length-1+(b.finished?1:0),alpha)
  let beams:Beam[]=[{ids:[opts.sos],logProb:0,tokenProbs:[],finished:false}]
  for(let s=0;s<opts.maxSteps;s++){
    if(opts.yieldEvery) await opts.yieldEvery()
    if(opts.shouldStop?.()) return []
    const next:Beam[]=[]
    for(const beam of beams){
      if(beam.finished){next.push(beam);continue}
      const lp=maskedLogSoftmax(await step(beam.ids),opts.vocabSize,opts.allowed,opts.eos)
      for(const tok of topK(lp,width*2)){
        const logProb=beam.logProb+lp[tok]
        const tokenProbs=[...beam.tokenProbs,Math.exp(lp[tok])]
        if(tok===opts.eos) next.push({ids:beam.ids,logProb,tokenProbs,finished:true})
        else if(trailingRun(beam.ids,tok)>=maxRepeat) next.push({ids:beam.ids,logProb,tokenProbs:beam.tokenProbs,finished:true})
        else next.push({ids:[...beam.ids,tok],logProb,tokenProbs,finished:false})
      }
    }
    next.sort((a,b)=>normScore(b)-normScore(a))
    const seen=new Set<string>();beams=[]
    for(const b of next){const key=`${b.finished?'F':'O'}${b.ids.join(',')}`;if(seen.has(key))continue;seen.add(key);beams.push(b);if(beams.length===width)break}
    if(beams.every(b=>b.finished)) break
  }
  const done=beams.filter(b=>b.finished)
  const pool=(done.length?done:beams).slice().sort((a,b)=>normScore(b)-normScore(a))
  return pool.map(b=>({ids:b.ids.slice(1),logProb:b.logProb,tokenProbs:b.tokenProbs,score:normScore(b)}))
}
export function confidenceOf(c:Candidate):number { return c.tokenProbs.length?Math.min(...c.tokenProbs):0 }
