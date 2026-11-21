'use client'
import { useClockHands } from './use-clock-hands'
import s from './home-clock.module.css'

const TICKS = Array.from({ length: 60 }, (_, i) => {
  const major = i % 5 === 0
  const a = (i * 6 * Math.PI) / 180
  const r1 = 94
  const r2 = major ? 82 : 89
  const pt = (r) => [
    +(100 + Math.sin(a) * r).toFixed(3),
    +(100 - Math.cos(a) * r).toFixed(3),
  ]
  const [x1, y1] = pt(r1)
  const [x2, y2] = pt(r2)
  return { i, major, x1, y1, x2, y2 }
})

/**
 * 首頁大時鐘（深色金屬錶圈）。
 * mode: 'tick' 每秒一格（預設）| 'sweep' 連續滑動
 * 大小用 --size（預設跟著 container-type: size 的祖先走），呼叫端要把它放在容器裡。
 */
export default function HomeClock({ mode = 'tick' }) {
  const { hourRef, minuteRef, secondRef, readoutRef } = useClockHands({ mode })

  return (
    <div className={s.clock}>
      <div className={s.bezel}>
        <svg
          className={s.dial}
          viewBox="0 0 200 200"
          role="img"
          aria-label="即時時鐘"
        >
          <circle className={s.ring} cx="100" cy="100" r="97" />
          {TICKS.map((t) => (
            <line
              key={t.i}
              className={t.major ? s.tickMajor : s.tickMinor}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
            />
          ))}
          <text className={s.brand} x="100" y="62" textAnchor="middle">
            TIMELOG
          </text>
          <g ref={hourRef} className={s.hand}>
            <line className={s.hourHand} x1="100" y1="108" x2="100" y2="58" />
          </g>
          <g ref={minuteRef} className={s.hand}>
            <line className={s.minuteHand} x1="100" y1="110" x2="100" y2="30" />
          </g>
          <g ref={secondRef} className={s.hand}>
            <line className={s.secondHand} x1="100" y1="120" x2="100" y2="14" />
          </g>
          <circle className={s.hub} cx="100" cy="100" r="3.6" />
        </svg>
      </div>
      <p ref={readoutRef} className={s.readout} aria-hidden="true">
        --:--:--
      </p>
    </div>
  )
}
