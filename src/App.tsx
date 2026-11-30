import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { evaluate } from 'mathjs'

type Point = { x: number; y: number }
type Stroke = Point[]

function classify(strokes: Stroke[]): string {
  const points = strokes.flat()
  if (points.length < 3) return strokes.length === 1 ? '.' : ''
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const w = maxX - minX, h = maxY - minY

  if (strokes.length === 3 && w < 32 && h > 16) {
    const travel = strokes.map(stroke => stroke.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - stroke[i].x, point.y - stroke[i].y), 0))
    const dotIndexes = travel.map((distance, i) => ({ distance, i })).filter(item => item.distance < 6)
    const slashIndex = travel.findIndex(distance => distance >= 6)
    if (dotIndexes.length === 2 && slashIndex >= 0) {
      const dots = dotIndexes.map(item => strokes[item.i][0])
      const slash = strokes[slashIndex]
      const centerX = (Math.min(...slash.map(point => point.x)) + Math.max(...slash.map(point => point.x))) / 2
      if (dots.every(dot => Math.abs(dot.x - centerX) < 12) && Math.abs(dots[0].y - dots[1].y) > 8) return '÷'
    }
  }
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

  const sample = document.createElement('canvas')
  sample.width = 28; sample.height = 28
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  if (!ctx) return ''
  const scale = 22 / Math.max(w, h, 1)
  const ox = (28 - w * scale) / 2, oy = (28 - h * scale) / 2
  ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'
  strokes.forEach(stroke => {
    ctx.beginPath()
    stroke.forEach((p, i) => {
      const x = ox + (p.x - minX) * scale, y = oy + (p.y - minY) * scale
      if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    })
    ctx.stroke()
  })
  const ink = ctx.getImageData(0, 0, 28, 28).data
  let best = '', bestScore = Infinity
  for (const font of ['bold 25px Arial', 'bold 25px sans-serif', 'bold 25px monospace']) {
    for (const char of '0123456789().') {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 28, 28)
      ctx.fillStyle = '#fff'; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(char, 14, 14)
      const prototype = ctx.getImageData(0, 0, 28, 28).data
      let difference = 0
      for (let i = 0; i < ink.length; i += 4) {
        difference += Math.abs((ink[i + 3] > 70 ? 1 : 0) - (prototype[i] > 70 ? 1 : 0))
      }
      const score = difference / 784
      if (score < bestScore) { bestScore = score; best = char }
    }
  }
  return bestScore < 0.4 ? best : ''
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const expressionRef = useRef<HTMLDivElement>(null)
  const activeStroke = useRef<Stroke | null>(null)
  const pendingStrokes = useRef<Stroke[]>([])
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
    const draw = (stroke: Stroke) => {
      if (!stroke.length) return
      ctx.beginPath()
      stroke.forEach((p, i) => { if (!i) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) })
      ctx.stroke()
    }
    pendingStrokes.current.forEach(draw)
    if (activeStroke.current) draw(activeStroke.current)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
      canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0)
      redraw()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [redraw])

  useEffect(() => {
    const display = expressionRef.current
    if (display) display.scrollLeft = display.scrollWidth
    if (!expression.trim() || /[+−×÷.]$/.test(expression)) { setAnswer(''); return }
    try {
      const value = evaluate(expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-'))
      setAnswer(String(Number.isFinite(Number(value)) ? Number(Number(value).toFixed(10)) : value))
    } catch { setAnswer('') }
  }, [expression])

  const commitGlyph = useCallback(() => {
    const token = classify(pendingStrokes.current)
    if (token) {
      setExpression(value => value + token)
      setMessage('')
    } else if (pendingStrokes.current.length) setMessage('İşaret algılanamadı')
    pendingStrokes.current = []
    redraw()
  }, [redraw])

  const getPoint = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (timer.current) clearTimeout(timer.current)
    const firstPoint = getPoint(event)
    const previousPoints = pendingStrokes.current.flat()
    if (previousPoints.length) {
      // Segment glyphs in 2D, not only by left-to-right movement.
      // This allows a whole expression to be written diagonally across the canvas.
      const prevMinX = Math.min(...previousPoints.map(point => point.x))
      const prevMaxX = Math.max(...previousPoints.map(point => point.x))
      const prevMinY = Math.min(...previousPoints.map(point => point.y))
      const prevMaxY = Math.max(...previousPoints.map(point => point.y))
      const nextMinX = firstPoint.x
      const nextMinY = firstPoint.y
      const pad = Math.max(10, (prevMaxY - prevMinY) * 0.14)
      const dx = Math.max(0, prevMinX - nextMinX, nextMinX - prevMaxX)
      const dy = Math.max(0, prevMinY - nextMinY, nextMinY - prevMaxY)
      const separated = Math.hypot(dx, dy) > pad
      // A new stroke that begins well outside the previous glyph's bounds
      // is a new character, regardless of whether it is above or below it.
      if (separated) commitGlyph()
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    activeStroke.current = [firstPoint]
    redraw()
  }
  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke.current) return
    activeStroke.current.push(getPoint(event))
    redraw()
  }
  const pointerUp = () => {
    if (!activeStroke.current) return
    pendingStrokes.current.push(activeStroke.current)
    activeStroke.current = null
    redraw()
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(commitGlyph, 650)
  }

  const eraseInk = () => {
    pendingStrokes.current = []
    activeStroke.current = null
    if (timer.current) clearTimeout(timer.current)
    redraw()
  }
  const backspace = () => {
    if (activeStroke.current || pendingStrokes.current.length) eraseInk()
    else setExpression(value => value.slice(0, -1))
    setMessage('')
  }
  const clearEntry = () => {
    setExpression(value => value.replace(/(\d+(?:\.\d*)?|\.)$/, ''))
    setMessage('')
    eraseInk()
  }
  const clearAll = () => {
    setExpression('')
    setAnswer('')
    setMessage('')
    eraseInk()
  }

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">∑</span><span>PARMAK HESAP</span></div>
      <span className="status-dot" />
    </header>
    <section className="display" aria-live="polite">
      <div className="expression" ref={expressionRef} dir="ltr">{expression || <span className="placeholder">0</span>}</div>
      <div className="result-row"><span className="hint">{message}</span><strong>{answer ? '= ' + answer : ''}</strong></div>
    </section>
    <section className="writing-zone" aria-label="Parmakla yazma alanı">
      <div className="canvas-caption"><span>YAZMA ALANI</span><span className="live-indicator">● CANLI</span></div>
      <canvas ref={canvasRef} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} />
    </section>
    <footer className="controls">
      <button className="control back" onClick={backspace} aria-label="Geri sil">⌫</button>
      <button className="control clear" onClick={clearEntry}>C</button>
      <button className="control all" onClick={clearAll}>AC</button>
    </footer>
    <div className="tagline">Parmağınla yaz, anında hesapla.</div>
  </main>
}
