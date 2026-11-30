import { useState } from 'react'
import { useStore } from '../store.jsx'
import { addDays, daysBetween, formatDay, formatRange, parseISO, startOfWeek, todayISO } from '../lib/dates.js'
import { periodStats, raceDistance, round1 } from '../lib/stats.js'
import Icon from '../components/Icon.jsx'
import LineChart from '../components/LineChart.jsx'
import SessionRow from '../components/SessionRow.jsx'

// How far back the weekly chart looks. "plan" = from the first plan week.
const RANGES = [
  { value: '4', label: 'Last month' },
  { value: '13', label: 'Last 3 months' },
  { value: '26', label: 'Last 6 months' },
  { value: 'plan', label: 'Whole plan' },
]

// Plan to date: everything so far, or a recent stretch.
const TO_DATE_RANGES = [
  { value: 'plan', label: 'Plan to date' },
  { value: '4', label: 'Last 4 weeks' },
  { value: '13', label: 'Last 3 months' },
  { value: '26', label: 'Last 6 months' },
]

/** Last day of the month "YYYY-MM". */
function monthEnd(month) {
  const [y, m] = month.split('-').map(Number)
  return addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1)
}

/** Every month from the plan's first month up to the current one, newest first, as "YYYY-MM". */
function monthOptions(firstDate, today) {
  const out = []
  let [y, m] = firstDate.slice(0, 7).split('-').map(Number)
  const last = today > firstDate ? today.slice(0, 7) : firstDate.slice(0, 7)
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    out.push(key)
    if (key >= last) break
    if (++m > 12) { m = 1; y++ }
  }
  return out.reverse()
}

export default function Progress({ onOpenSession }) {
  const { plan, logs } = useStore()
  const today = todayISO()
  const races = plan.races

  return (
    <>
      <header className="page-head">
        <h1>Progress</h1>
      </header>

      <h3 className="section-title">Races</h3>
      <div className="race-list">
        {races.map((r) => {
          const days = daysBetween(today, r.date)
          const done = !!logs[r.id]?.completed
          const goal = logs[r.id]?.goal || r.goal
          const km = raceDistance(r, logs[r.id])
          return (
            <div key={r.id} className={`card flat race-card prio-${r.priority}`} role="button" tabIndex={0}
              onClick={() => onOpenSession(r.id)}
              onKeyDown={(e) => { if (e.key === 'Enter') onOpenSession(r.id) }}>
              <div className="race-left">
                <span className="prio">{r.priority}</span>
                <div>
                  <div className="race-name">{r.name}</div>
                  <div className="race-meta">
                    {formatDay(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    {r.dateConfirmed === false && ' (TBC)'}
                    {' · '}{km ? `${km} km` : 'Distance TBC'}
                  </div>
                  {goal && <div className="muted small">Goal {goal}</div>}
                </div>
              </div>
              <div className="race-days">
                {done ? <span className="race-done"><Icon name="check" size={18} strokeWidth={3} /> Done</span>
                  : days >= 0 ? <><strong>{days}</strong><span>days</span></>
                  : <span className="muted"><Icon name="flag" size={18} /> Passed</span>}
              </div>
            </div>
          )
        })}
      </div>

      <WeeklySection />
      <PlanToDate onOpenSession={onOpenSession} />
    </>
  )
}

/** "1h 05m" style; "0m" when nothing was logged. */
function formatTime(sec) {
  const m = Math.round(sec / 60)
  const h = Math.floor(m / 60)
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`
}

/** Weekly distance over the chosen range, Strava-style: tap or drag along the line to pick a week. */
function WeeklySection() {
  const { plan, logs } = useStore()
  const today = todayISO()
  const [range, setRange] = useState('4')

  // Monday-start weeks, ending with the current one.
  const thisWeek = startOfWeek(today)
  const count = range === 'plan'
    ? Math.max(1, Math.floor(daysBetween(startOfWeek(plan.firstDate), thisWeek) / 7) + 1)
    : Number(range)
  const weeks = Array.from({ length: count }, (_, i) => {
    const start = addDays(thisWeek, -7 * (count - 1 - i))
    const end = addDays(start, 6)
    return { start, end, ...periodStats(plan, logs, start, end) }
  })

  const [picked, setPicked] = useState(null)
  const active = picked != null && picked < weeks.length ? picked : weeks.length - 1
  const sel = weeks[active]

  return (
    <section className="card flat progress-section">
      <div className="row-between">
        <h3>Weekly distance</h3>
        <label className="select-pill">
          <span className="sr-only">Time range</span>
          <select value={range} onChange={(e) => { setRange(e.target.value); setPicked(null) }}>
            {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <Icon name="down" size={16} />
        </label>
      </div>

      <p className="period-title">{formatRange(sel.start, sel.end)} {sel.end.slice(0, 4)}</p>
      <div className="period-stats four">
        <div><span className="stat-label">Distance</span><strong>{round1(sel.km)} km</strong></div>
        <div><span className="stat-label">Elevation</span><strong>{Math.round(sel.elev)} m</strong></div>
        <div><span className="stat-label">Time</span><strong>{formatTime(sel.sec)}</strong></div>
        <div><span className="stat-label">Sessions</span><strong>{sel.done}<span className="muted"> / {sel.sessions}</span></strong></div>
      </div>

      <LineChart
        points={weeks.map((w) => ({ date: w.start, value: round1(w.km) }))}
        active={active} onSelect={setPicked}
        label="Kilometres run each week" />

      <details className="table-toggle">
        <summary>Show as table</summary>
        <table className="data-table">
          <thead><tr><th>Week of</th><th>Km</th><th>Elev</th><th>Time</th><th>Sessions</th></tr></thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}>
                <td>{formatDay(w.start, { day: 'numeric', month: 'short' })}</td>
                <td>{round1(w.km)}</td><td>{Math.round(w.elev)}</td><td>{formatTime(w.sec)}</td><td>{w.done}/{w.sessions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

/** Summary of the plan for the chosen period (whole plan so far, a recent stretch, or one month), plus weekly km done against planned. */
function PlanToDate({ onOpenSession }) {
  const { plan, logs } = useStore()
  const today = todayISO()
  const [range, setRange] = useState('plan')
  const [month, setMonth] = useState('') // '' = use the range; otherwise "YYYY-MM"
  const months = monthOptions(plan.firstDate, today)

  const planEnd = today < plan.lastDate ? today : plan.lastDate
  let start = plan.firstDate, end = planEnd
  if (month) {
    if (`${month}-01` > start) start = `${month}-01`
    if (monthEnd(month) < end) end = monthEnd(month)
  } else if (range !== 'plan') {
    const from = addDays(startOfWeek(today), -7 * (Number(range) - 1))
    if (from > start) start = from
  }
  const started = today >= plan.firstDate && start <= end
  const totals = started ? periodStats(plan, logs, start, end) : null

  // Missed = before today and not ticked. Today's sessions still have time.
  const missed = Object.values(plan.sessions)
    .filter((s) => s.date < today && s.date >= start && s.date <= end && !logs[s.id]?.completed)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))

  // One point per plan week inside the period (weeks cut off at the period's edges).
  const points = plan.weeks.filter((w) => w.endDate >= start && w.startDate <= end).map((w) => {
    const from = w.startDate > start ? w.startDate : start
    const to = w.endDate < end ? w.endDate : end
    const st = periodStats(plan, logs, from, to)
    return { date: from, value: round1(st.km), compare: round1(st.plannedKm), week: w.weekNumber, end: to }
  })
  const [picked, setPicked] = useState(null)
  const active = picked != null && picked < points.length ? picked : points.length - 1
  const sel = points[active]

  return (
    <section className="card flat progress-section">
      <div className="row-between">
        <h3>{month ? parseISO(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : 'Plan to date'}</h3>
        <div className="select-group">
          <label className="select-pill">
            <span className="sr-only">Time range</span>
            <select value={month ? 'month' : range} onChange={(e) => { setRange(e.target.value); setMonth(''); setPicked(null) }}>
              {month && <option value="month" disabled>Range</option>}
              {TO_DATE_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <Icon name="down" size={16} />
          </label>
          <label className="select-pill">
            <span className="sr-only">Month</span>
            <select value={month} onChange={(e) => { setMonth(e.target.value); setPicked(null) }}>
              <option value="">Month…</option>
              {months.map((m) => (
                <option key={m} value={m}>{parseISO(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</option>
              ))}
            </select>
            <Icon name="down" size={16} />
          </label>
        </div>
      </div>
      {!started
        ? <p className="muted">{today < plan.firstDate
          ? `The plan starts ${formatDay(plan.firstDate, { weekday: 'long', day: 'numeric', month: 'long' })}. Totals appear from then.`
          : 'Nothing in the plan for this period yet.'}</p>
        : (
          <>
            <div className="period-stats four">
              <div><span className="stat-label">Total km</span><strong>{round1(totals.km)}</strong></div>
              <div><span className="stat-label">Elevation</span><strong>{Math.round(totals.elev)} m</strong></div>
              <div><span className="stat-label">Runs</span><strong>{totals.runsDone}</strong></div>
              <div>
                <span className="stat-label">Completed</span>
                <strong>{totals.sessions ? Math.round((totals.done / totals.sessions) * 100) : 0}%</strong>
              </div>
              <div><span className="stat-label">Missed</span><strong>{missed.length}</strong></div>
            </div>

            <div className="chart-legend">
              <span><i className="key line" /> Done</span>
              <span><i className="key dashed" /> Planned</span>
            </div>
            {sel && (
              <div className="week-readout">
                <strong>Week {sel.week}</strong>
                <span className="muted">{formatRange(sel.date, sel.end)}</span>
                <span className="readout-vals">
                  <span><i className="key line" /> {sel.value} km</span>
                  <span><i className="key dashed" /> {sel.compare} km</span>
                </span>
              </div>
            )}
            <LineChart points={points} active={active} onSelect={setPicked}
              label="Kilometres each plan week, done versus planned" />

            {missed.length > 0 && (
              <details className="table-toggle missed">
                <summary>Show missed sessions ({missed.length})</summary>
                {missed.map((s) => (
                  <div key={s.id} className="missed-item">
                    <span className="eyebrow">{formatDay(s.date)}</span>
                    <SessionRow session={s} onOpen={onOpenSession} flat />
                  </div>
                ))}
              </details>
            )}
          </>
        )}
    </section>
  )
}
