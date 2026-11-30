import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { evaluate } from 'mathjs'
import { WorkerRecognizer, type InkStroke, type ModelState } from './recognition/worker-recognizer'
import type { EngineConfig } from './recognition/protocol'

type Point = { x:number; y:number }

function latexToExpression(latex:string):string {
  let value=latex.replace(/\\left|\\right/g,'').replace(/\\times|\\cdot/g,'×').replace(/\\div/g,'÷')
  value=value.replace(/\\frac\s*\{\s*([^{}]+)\s*\}\s*\{\s*([^{}]+)\s*\}/g,'($1)/($2)')
  value=value.replace(/\s+/g,'').replace(/[{}]/g,'').replace(/\\/g,'')
  return value
}

export default function App() {
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const expressionRef=useRef<HTMLDivElement>(null)
  const activeStroke=useRef<Point[]|null>(null)
  const pendingStrokes=useRef<InkStroke[]>([])
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const recognizer=useRef<WorkerRecognizer|null>(null)
  const requestVersion=useRef(0)
  const [expression,setExpression]=useState('')
  const [answer,setAnswer]=useState('')
  const [message,setMessage]=useState('Tanıma motoru hazırlanıyor…')

  const redraw=useCallback(()=>{
    const canvas=canvasRef.current,ctx=canvas?.getContext('2d')
    if(!canvas||!ctx)return
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#e3ebff'
    const draw=(points:Point[])=>{if(!points.length)return;ctx.beginPath();points.forEach((p,i)=>{if(!i)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)});ctx.stroke()}
    pendingStrokes.current.forEach(stroke=>draw(stroke.points as Point[]))
    if(activeStroke.current)draw(activeStroke.current)
  },[])

  useEffect(()=>{
    const canvas=canvasRef.current
    if(!canvas)return
    const resize=()=>{
      const rect=canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2)
      canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr)
      canvas.getContext('2d')?.setTransform(dpr,0,0,dpr,0,0);redraw()
    }
    resize()
    const observer=new ResizeObserver(resize);observer.observe(canvas)
    return()=>observer.disconnect()
  },[redraw])

  useEffect(()=>{
    const base=import.meta.env.BASE_URL
    const asset=(path:string)=>new URL(base+path,document.baseURI).href
    const config:EngineConfig={
      encoderUrl:asset('models/comer/encoder_int8.onnx'),
      decoderUrl:asset('models/comer/decoder_int8.onnx'),
      vocabUrl:asset('models/comer/vocab.json'),
      ortBaseUrl:asset('ort/'),
      beamWidth:2,maxDecodeSteps:64,symbols:'arithmetic',threads:1,lengthPenalty:0.6
    }
    const instance=new WorkerRecognizer(config,(state:ModelState)=>{
      if(state.phase==='loading')setMessage(state.progress===undefined?'Tanıma motoru yükleniyor…':`Tanıma motoru yükleniyor %${Math.round(state.progress*100)}`)
      else if(state.phase==='ready')setMessage('Hazır · El yazısını tanıyabilirim')
      else setMessage('Motor yüklenemedi: '+state.message)
    })
    recognizer.current=instance
    return()=>{recognizer.current=null;instance.dispose()}
  },[])

  useEffect(()=>{
    const display=expressionRef.current
    if(display)display.scrollLeft=display.scrollWidth
    if(!expression.trim()){setAnswer('');return}
    const candidate=expression.replace(/=$/,'')
    if(!candidate.trim()){setAnswer('');return}
    try{
      const value=evaluate(candidate.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-'))
      setAnswer(String(Number.isFinite(Number(value))?Number(Number(value).toFixed(10)):value))
    }catch{setAnswer('')}
  },[expression])

  const recognizeNow=useCallback(async()=>{
    const engine=recognizer.current
    if(!engine||!pendingStrokes.current.length)return
    const version=++requestVersion.current
    const snapshot=pendingStrokes.current.map(stroke=>({points:stroke.points.map(p=>({...p})),lineWidth:stroke.lineWidth}))
    setMessage('Yazı okunuyor…')
    try{
      const result=await engine.recognize(snapshot)
      if(version!==requestVersion.current)return
      const next=latexToExpression(result.latex)
      if(next){setExpression(next);setMessage(result.confidence!==undefined&&result.confidence<0.35?'Tanıma güveni düşük; yazıyı kontrol et.':'')}
      else setMessage('Yazı okunamadı; biraz daha belirgin yazmayı dene.')
    }catch(error){if(version===requestVersion.current)setMessage('Tanıma hatası: '+(error instanceof Error?error.message:String(error)))}
  },[])

  const scheduleRecognition=useCallback(()=>{
    if(timer.current)clearTimeout(timer.current)
    timer.current=setTimeout(()=>{void recognizeNow()},900)
  },[recognizeNow])

  const getPoint=(event:PointerEvent<HTMLCanvasElement>):Point=>{
    const rect=event.currentTarget.getBoundingClientRect()
    return{x:event.clientX-rect.left,y:event.clientY-rect.top}
  }
  const pointerDown=(event:PointerEvent<HTMLCanvasElement>)=>{
    if(timer.current)clearTimeout(timer.current)
    requestVersion.current++
    recognizer.current?.pause(true)
    event.currentTarget.setPointerCapture(event.pointerId)
    activeStroke.current=[getPoint(event)]
    redraw()
  }
  const pointerMove=(event:PointerEvent<HTMLCanvasElement>)=>{
    if(!activeStroke.current)return
    activeStroke.current.push(getPoint(event));redraw()
  }
  const pointerUp=()=>{
    if(!activeStroke.current)return
    pendingStrokes.current.push({points:activeStroke.current,lineWidth:4})
    activeStroke.current=null;redraw()
    recognizer.current?.pause(false)
    scheduleRecognition()
  }

  const undo=()=>{
    if(timer.current)clearTimeout(timer.current)
    if(activeStroke.current)activeStroke.current=null
    else pendingStrokes.current.pop()
    requestVersion.current++;redraw()
    if(pendingStrokes.current.length)scheduleRecognition()
    else{setExpression('');setMessage('')}
  }
  const clearAll=()=>{
    if(timer.current)clearTimeout(timer.current)
    requestVersion.current++;activeStroke.current=null;pendingStrokes.current=[]
    recognizer.current?.cancel();redraw();setExpression('');setAnswer('');setMessage('Hazır')
  }

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">∑</span><span>PARMAK HESAP</span></div>
      <span className="status-dot" />
    </header>
    <section className="display" aria-live="polite">
      <div className="expression" ref={expressionRef} dir="ltr">{expression||<span className="placeholder">0</span>}</div>
      <div className="result-row"><span className="hint">{message}</span><strong>{answer?'= '+answer:''}</strong></div>
    </section>
    <section className="writing-zone" aria-label="Parmakla yazma alanı">
      <div className="canvas-caption"><span>YAZMA ALANI</span><span className="live-indicator">● CANLI</span></div>
      <canvas ref={canvasRef} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp}/>
    </section>
    <footer className="controls">
      <button className="control back" onClick={undo} aria-label="Son çizgiyi geri al">⌫</button>
      <button className="control clear" onClick={clearAll}>C</button>
      <button className="control all" onClick={clearAll}>AC</button>
    </footer>
    <div className="tagline">Parmağınla yaz, anında hesapla.</div>
  </main>
}
