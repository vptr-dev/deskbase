import { useState } from 'react'
import { Button, Segmented } from '../components/ui'
import { validDay } from '../lib/recurrence'
import { addDays, addMonths, diffDays, longDate, today } from '../lib/util'
import { durationLabel, timeAt, validTime, weekdaysBetween } from '../lib/timeTracking'
import { toast } from '../store'

function yearWallpaper(): void {
  const year = new Date().getFullYear()
  const date = today()
  const total = diffDays(`${year+1}-01-01`, `${year}-01-01`)
  const elapsed = diffDays(date, `${year}-01-01`)
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const gradient = ctx.createLinearGradient(0, 0, 1920, 1080)
  gradient.addColorStop(0, '#101c29')
  gradient.addColorStop(1, '#202332')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1920, 1080)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f3f7ff'
  ctx.font = '600 74px Segoe UI, sans-serif'
  ctx.fillText(String(year), 960, 170)
  ctx.font = '30px Segoe UI, sans-serif'
  ctx.fillStyle = '#c3d3e8'
  ctx.fillText(`${total - elapsed} days left · ${longDate(date)}`, 960, 229)
  const columns = 28
  const gap = 47
  const left = (canvas.width - (columns - 1) * gap) / 2
  for (let index = 0; index < total; index++) {
    ctx.fillStyle = index < elapsed ? '#3d4b62' : index === elapsed ? '#f5f9ff' : '#9bc9ef'
    ctx.beginPath()
    ctx.arc(left + (index % columns) * gap, 329 + Math.floor(index / columns) * gap, index === elapsed ? 11 : 8, 0, Math.PI * 2)
    ctx.fill()
  }
  canvas.toBlob(blob => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `Year-progress-${date}.png`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
    toast('Wallpaper PNG exported')
  }, 'image/png')
}

export function TimeTools(): JSX.Element {
  const [mode, setMode] = useState<'between' | 'offset' | 'duration'>('between')
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(() => addDays(today(), 7))
  const [offset, setOffset] = useState(90)
  const [unit, setUnit] = useState<'days' | 'weeks' | 'months' | 'years'>('days')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const maxOffset = {days:36500,weeks:5200,months:1200,years:100}[unit]
  const shifted = validDay(start) && Number.isInteger(offset) && Math.abs(offset) <= maxOffset ?
    unit==='months' || unit==='years' ? addMonths(start, offset * (unit==='years'?12:1)) : addDays(start, offset * (unit==='weeks'?7:1)) : ''
  const difference = validDay(start) && validDay(end) ? diffDays(end, start) : null
  const days = Math.abs(difference ?? 0)
  const duration = validTime(startTime) && validTime(endTime) ? Math.abs(timeAt(end,endTime) - timeAt(start,startTime)) : NaN
  const output = mode==='duration' ? Number.isFinite(duration) ? durationLabel(duration) : '' :
    mode==='between' ? difference === null ? '' : `${days} ${days===1?'day':'days'}` : validDay(shifted) ? `${longDate(shifted)}, ${shifted.slice(0,4)}` : ''
  return <div className="time-overview">
    <section className="panel glass time-tool-card">
      <div className="row between gap-sm wrap"><h3>Date calculator</h3><Segmented small value={mode} onChange={setMode} options={[{value:'between',label:'Days between'},{value:'offset',label:'Add or subtract'},{value:'duration',label:'Time between'}]} /></div>
      <div className="goal-quantity-grid">
        <label className="goal-quantity-field">Start date<input className="input" type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
        {mode === 'offset' ? <>
          <label className="goal-quantity-field">Amount (negative to subtract)<input className="input" type="number" min={-maxOffset} max={maxOffset} step={1} value={Number.isFinite(offset)?offset:''} onChange={event=>setOffset(event.target.valueAsNumber)} /></label>
          <label className="goal-quantity-field">Unit<select className="input" value={unit} onChange={event=>setUnit(event.target.value as typeof unit)}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></label>
        </> : <label className="goal-quantity-field">End date<input className="input" type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>}
        {mode==='duration' && <>
          <label className="goal-quantity-field">Start time<input type="time" className="input" value={startTime} onChange={event=>setStartTime(event.target.value)} /></label>
          <label className="goal-quantity-field">End time<input type="time" className="input" value={endTime} onChange={event=>setEndTime(event.target.value)} /></label>
        </>}
      </div>
      <output className="time-counter glass-text">{output}</output>
      {mode==='between' && difference!==null && <div className="muted small">{weekdaysBetween(start,end)} weekdays</div>}
    </section>
    <section className="panel glass time-tool-card">
      <div className="row between gap-sm wrap"><h3>Year progress wallpaper</h3><Button small icon="download" onClick={yearWallpaper}>Export PNG</Button></div>
      <div className="muted small">1920 × 1080 · Current year</div>
    </section>
  </div>
}
