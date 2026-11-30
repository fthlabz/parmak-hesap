import { useCallback, useEffect, useRef, useState } from 'react'
import { evaluate } from 'mathjs'

type Point = { x: number; y: number }
type Stroke = Point[]

function classify(strokes: Stroke[]): string {
  const pts = strokes.flat()
  if (pts.length < 3) return ''
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y)
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
  if (h < 12 && w > h * 1.8) return '−'
  if (w < 12 && h > 18 && strokes.length === 1) return '1'
  if (strokes.length >= 2 && w > 12 && h > 12) {
    const slopes = strokes.map(s => {
      const a = s[0], b = s[s.length - 1]
      return Math.abs((b.y - a.y) / ((b.x - a.x) || 0.01))
    })
    if (slopes.some(v => v > 1.5) && slopes.some(v => v < 0.7)) return '+'
    if (slopes.filter(v => v > 0.5).length >= 2) return '×'
  }
  const c = document.createElement('canvas')
  c.width = 28; c.height = 28
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return ''
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const scale = 22 / Math.max(w, h, 1), ox = (28 - w * scale) / 2, oy = (28 - h * scale) / 2
  ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'
  strokes.forEach(s => {
    ctx.beginPath()
    s.forEach((p, i) => { const x = ox + (p.x - minX) * scale, y = oy + (p.y - minY) * scale; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y) })
    ctx.stroke()
  })
  const ink = ctx.getImageData(0, 0, 28, 28).data
  let best = '', bestScore = Infinity
  for (const font of ['bold 25px Arial', 'bold 25px sans-serif', 'bold 25px monospace']) {
    for (const char of '0123456789().') {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 28, 28)
      ctx.fillStyle = '#fff'; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(char, 14, 14)
      const proto = ctx.getImageData(0, 0, 28, 28).data
      let diff = 0
      for (let i = 0; i < ink.length; i += 4) diff += Math.abs((ink[i + 3] > 70 ? 1 : 0) - (proto[i] > 70 ? 1 : 0))
      const score = diff / 784
      if (score < bestScore) { bestScore = score; best = char }
    }
  }
  return bestScore < 0.4 ? best : ''
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const active = useRef<Stroke | null>(null)
  const strokes = useRef<Stroke[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [expression, setExpression] = useState('')
  const [answer, setAnswer] = useState('')
  const [message, setMessage] = useState('')

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#e3ebff'
    const draw = (s: Stroke) => { if (!s.length) return; ctx.beginPath(); s.forEach((p, i) => { if (!i) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) }); ctx.stroke() }
    strokes.current.forEach(draw)
    if (active.current) draw(active.current)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr)
      canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0)
      redraw()
    }
    resize(); window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [redraw])

  const commitGlyph = useCallback(() => {
    const token = classify(strokes.current)
    if (token) { setExpression(v => v + token); setMessage('') }
    else setMessage('İşaret algılanamadı')
    strokes.current = []; redraw()
  }, [redraw])

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (timer.current) clearTimeout(timer.current)
    e.currentTarget.setPointerCapture(e.pointerId)
    active.current = [point(e)]; redraw()
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active.current) return
    active.current.push(point(e)); redraw()
  }
  const up = () => {
    if (!active.current) return
    strokes.current.push(active.current); active.current = null; redraw()
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(commitGlyph, 650)
  }
  const eraseInk = () => { strokes.current = []; active.current = null; redraw() }
  const backspace = () => { if (strokes.current.length) { strokes.current.pop(); redraw() } else setExpression(v => v.slice(0, -1)); setAnswer('') }
  const clear = () => { setExpression(''); setAnswer(''); setMessage(''); eraseInk() }
  const calculate = () => {
    try {
      const result = evaluate(expression.replace(/×/g, '*').replace(/[÷]/g, '/').replace(/[−]/g, '-'))
      setAnswer(String(Number.isFinite(Number(result)) ? Number(Number(result).toFixed(10)) : result))
      setMessage('')
    } catch { setAnswer(''); setMessage('İşlem tamamlanamadı') }
  }

  return <main className="app-shell">
    <header className="topbar"><div className="brand"><span className="brand-mark">∑</span><span>PARMAK HESAP</span></div><span className="status-dot" /></header>
    <section className="display"><div className="expression" dir="ltr">{expression || <span className="placeholder">0</span>}</div><div className="result-row"><span className="hint">{message}</span><strong>{answer ? '= ' + answer : ''}</strong></div></section>
    <section className="writing-zone"><div className="canvas-caption"><span>YAZMA ALANI</span><span className="live-indicator">● CANLI</span></div><canvas ref={canvasRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} /></section>
    <footer className="controls">
      <button className="control back" onClick={backspace} aria-label="Geri sil">⌫</button>
      <button className="control clear" onClick={clear}>C</button>
      <button className="control all" onClick={clear}>AC</button>
      <button className="control equals" onClick={calculate} aria-label="Hesapla">=</button>
    </footer>
    <div className="tagline">Parmağınla yaz, anında hesapla.</div>
  </main>
}
