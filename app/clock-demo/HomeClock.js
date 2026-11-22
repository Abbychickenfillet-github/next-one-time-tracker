'use client'
import { useClockHands } from './use-clock-hands'
import s from './clock-demo.module.css'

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

const FEATURES = [
  { pos: 'top', title: '時間記錄', sub: '精確記錄每一分鐘' },
  { pos: 'right', title: '雲端同步', sub: '資料永不丟失' },
  { pos: 'bottom', title: '數據分析', sub: '洞察時間分配' },
  { pos: 'left', title: 'AI 分析', sub: 'Gemini 智能洞察' },
]

export default function HomeClock({ variant, mode }) {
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
          {variant === 'b' && (
            <text className={s.brand} x="100" y="62" textAnchor="middle">
              TIMELOG
            </text>
          )}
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

      {variant === 'a' &&
        FEATURES.map((f) => (
          <div key={f.pos} className={`${s.feature} ${s[`feature_${f.pos}`]}`}>
            <strong>{f.title}</strong>
            <span>{f.sub}</span>
          </div>
        ))}

      {variant === 'b' && (
        <p ref={readoutRef} className={s.readout} aria-hidden="true">
          --:--:--
        </p>
      )}
    </div>
  )
}
