// 'use client'：元件會被 LoaderProvider 在瀏覽器端渲染
'use client'

// 載入同一份樣式檔（CSS Modules），class 名稱會被轉成唯一字串避免跟別處衝突
import styles from '../loader.module.scss'

// 12 個刻度的角度：0、30、60 … 330（圓一圈 360 度 ÷ 12）
// 放在元件外面，只建立一次，不用每次渲染重算
const TICK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30)

/**
 * 時鐘載入動畫：SVG 畫表盤與刻度，分針與時針用 CSS 一直轉
 * 用法與 ReactLoader 相同：<LoaderProvider CustomLoader={ClockLoader}>
 *
 * @param {object} props
 * @param {boolean} [props.show=false] 是否顯示；由 LoaderProvider 傳進來
 * @returns {JSX.Element} 全螢幕半透明遮罩，中間是旋轉的時鐘
 */
export function ClockLoader({ show = false }) {
  return (
    // 最外層：全螢幕半透明遮罩；show 為 false 時多加 hide 這個 class（display:none）
    // role="status" 與 aria-label 讓讀屏軟體知道這是「載入中」的狀態提示
    <div
      className={`${styles['clock-loader-bg']} ${
        show ? '' : styles['clock-loader--hide']
      }`}
      role="status"
      aria-label="載入中"
    >
      {/* 時鐘本體，用 CSS 置中 */}
      <div className={styles['clock-loader']}>
        {/* viewBox 是 SVG 自己的座標系 0~100，之後放大縮小都不會糊；
            aria-hidden 表示這張圖只是裝飾，讀屏軟體略過 */}
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {/* 表盤：圓心 (50,50)，半徑 44，只描邊不填色 */}
          <circle className={styles['clock-face']} cx="50" cy="50" r="44" />
          {/* 12 個刻度：每條線先畫在 12 點位置（上方短線），再繞圓心 (50,50) 轉到對應角度 */}
          {TICK_ANGLES.map((angle) => (
            <line
              key={angle}
              className={styles['clock-tick']}
              x1="50"
              y1="10"
              x2="50"
              y2="16"
              transform={`rotate(${angle} 50 50)`}
            />
          ))}
          {/* 時針：從圓心往上畫到 y=32（較短），由 CSS 慢轉 */}
          <line
            className={styles['clock-hand-hour']}
            x1="50"
            y1="50"
            x2="50"
            y2="32"
          />
          {/* 分針：從圓心往上畫到 y=22（較長），由 CSS 快轉，轉一圈的時間是時針的 1/12 */}
          <line
            className={styles['clock-hand-minute']}
            x1="50"
            y1="50"
            x2="50"
            y2="22"
          />
          {/* 圓心小圓點，蓋住兩根指針的接合處 */}
          <circle className={styles['clock-pin']} cx="50" cy="50" r="3" />
        </svg>
      </div>
    </div>
  )
}
