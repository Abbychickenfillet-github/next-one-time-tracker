'use client'
import { useState } from 'react'
import Link from 'next/link'
import HomeClock from './HomeClock'
import s from './clock-demo.module.css'

// 拋棄式試做頁：比較三種首頁大時鐘版本。確認方向後整個 app/clock-demo 可刪。
const VARIANTS = [
  { id: 'a', label: 'A 玻璃紫' },
  { id: 'b', label: 'B 深色質感' },
  { id: 'c', label: 'C 紙感裁切' },
]
const MODES = [
  { id: 'tick', label: '每秒一格' },
  { id: 'sweep', label: '連續滑動' },
]

export default function ClockDemoPage() {
  const [variant, setVariant] = useState('a')
  const [mode, setMode] = useState('tick')
  const [replay, setReplay] = useState(0)

  return (
    <div className={`${s.stage} ${s[`stage_${variant}`]}`}>
      {variant === 'c' ? (
        <>
          <div className={s.copyC}>
            <h1>
              智能時間
              <br />
              管理
            </h1>
            <p className={s.lead}>從免費開始。無需註冊，立即體驗時間記錄。</p>
            <Link href="/trial" className={s.cta}>
              立即開始記錄
            </Link>
          </div>
          <HomeClock key={`c-${replay}`} variant="c" mode={mode} />
        </>
      ) : (
        <>
          <HomeClock
            key={`${variant}-${replay}`}
            variant={variant}
            mode={mode}
          />
          <div className={s.copy}>
            {variant === 'a' ? (
              <h1>
                智能時間管理 <span>從免費開始</span>
              </h1>
            ) : (
              <p className={s.lead}>智能時間管理，從免費開始</p>
            )}
            <Link href="/trial" className={s.cta}>
              立即開始記錄
            </Link>
          </div>
        </>
      )}

      <div className={s.controls} role="group" aria-label="試做頁控制">
        {VARIANTS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={variant === v.id}
            onClick={() => {
              setVariant(v.id)
              setReplay((n) => n + 1)
            }}
          >
            {v.label}
          </button>
        ))}
        <span className={s.sep} />
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
        <span className={s.sep} />
        <button type="button" onClick={() => setReplay((n) => n + 1)}>
          重播開場
        </button>
      </div>
    </div>
  )
}
