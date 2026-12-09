// 'use client'：這個檔案用到 useState、useContext，只能在瀏覽器端的元件執行
'use client'

// 從 react 載入三個 API：
//   useState：存會變動的值；useContext：讀取 Context；
//   createContext：建立 Context
import { useState, useContext, createContext } from 'react'
// next/dynamic：Next.js 的動態載入（需要時才下載該元件的程式碼，減少首頁 bundle）
import dynamic from 'next/dynamic'
// 預設的載入動畫元件（CSS 旋轉圓圈）；providers.js 沒指定 CustomLoader 時才會用到
// ssr: false 代表不在伺服器端渲染，只在瀏覽器端才載入這個元件
const DefaultLoader = dynamic(() => import('./loaders/default-loader'), {
  ssr: false,
})

// 全站的Context狀態
// 建立 Context，初始值 null；沒有被 LoaderProvider 包住時，useContext 會讀到 null
const LoaderContext = createContext(null)
// 定義在react devtool上的名稱
LoaderContext.displayName = 'LoaderContext'

/**
 * 延遲ms秒用，可以回傳值x，手動控制關閉有用
 *
 * 用法：promise.then(delay(3000)) 會等 3 秒，並把上一步的值原封不動傳給下一個 .then
 *
 * @param {number} ms 要等待的毫秒數
 * @returns {(x: any) => Promise<any>} 接收上一步的值 x，等 ms 毫秒後把 x 傳出去
 */
export function delay(ms) {
  // 回傳一個函式，才能直接放進 .then(...) 裡當「做完上一步後要執行的函式」
  return function (x) {
    // new Promise：包成 Promise；setTimeout 等 ms 毫秒後呼叫 resolve(x)，讓 Promise 完成
    return new Promise((resolve) => setTimeout(() => resolve(x), ms))
  }
}

/**
 * 延遲ms秒用，手動控制關閉有用(相當於setTimeout的Promise版)
 *
 * @param {number} ms 要等待的毫秒數
 * @returns {Promise<void>} 等 ms 毫秒後完成的 Promise，沒有帶值
 */
export function timeout(ms) {
  // 直接把 resolve 交給 setTimeout，時間到就完成
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// 全站的Context狀態
// loader是元件，可以放於全站版面上，要用時用showLoader控制
// close 代表幾秒後關閉
/**
 * 全站載入動畫的 Provider，放在 app/providers.js，包住整個網站
 *
 * @param {object} props
 * @param {React.ReactNode} props.children 被包住的整個網站畫面
 * @param {number} [props.close=2] 幾秒後自動關動畫；0 代表不自動關，要自己呼叫 hideLoader()
 * @param {React.ComponentType<{show:boolean}>} [props.CustomLoader] 動畫元件，會收到 show 屬性
 */
export const LoaderProvider = ({
  children,
  close = 2,
  CustomLoader = DefaultLoader,
}) => {
  // show：動畫是否顯示；setShow：改變它。全站只有這一個開關
  const [show, setShow] = useState(false)

  return (
    // value 是所有子元件透過 useLoader() 拿到的內容：四個東西
    <LoaderContext.Provider
      value={{
        // showLoader：開動畫
        showLoader: () => {
          // 先把開關打開，動畫出現
          setShow(true)

          // auto close
          // close 有值（例如 2）時，自動排一個計時器，close 秒後把開關關掉。
          // 注意：每呼叫一次 showLoader 就多排一個計時器，不會取消前一個，
          //       所以 1 秒內連按兩次，第一個計時器仍會在 2 秒時把動畫關掉。
          if (close) {
            timeout(close * 1000).then(() => setShow(false))
          }
        },
        // hideLoader：手動關動畫。內部做的事：
        //   1. 先看 close：! 是「取反」，!close 代表 close 是 0（沒有設定自動關）
        //   2. close 是 0：呼叫 setShow(false)，把開關關掉，動畫消失
        //   3. close 有值（例如 2）：直接回傳 null，什麼都不做，
        //      因為 showLoader 已經排好計時器要自動關，不讓手動關閉跟它互相干擾
        // 所以 hideLoader 只在 <LoaderProvider close={0}> 時才有作用。
        // 寫法是 (條件) ? 條件成立做的事 : 條件不成立做的事 的三元運算子，包在箭頭函式裡
        hideLoader: () => (!close ? setShow(false) : null),
        // loading：目前動畫是否顯示中，頁面可以拿來切換「載入中」文字
        loading: show,
        // delay：上面的延遲工具，讓頁面不用另外 import
        delay,
      }}
    >
      {/* 被包住的整個網站畫面 */}
      {children}
      {/* 動畫元件，永遠渲染在畫面上，由 show 決定要不要顯示（隱藏時用 CSS display:none） */}
      <CustomLoader show={show} />
    </LoaderContext.Provider>
  )
}

/**
 *
 * useLoader是一個hook，用來控制載入動畫的勾子（原註解誤寫成 useAuth）
 *
 * @returns {{showLoader: Function, hideLoader: Function, loading:boolean, delay: Function}}
 */
export const useLoader = () => {
  // 讀取最近一層 LoaderContext.Provider 提供的 value
  const context = useContext(LoaderContext)

  // 讀到 null 代表這個元件沒有被 LoaderProvider 包住，直接丟錯提醒
  if (!context) {
    throw new Error('useLoader must be used within LoadingProvider')
  }

  // 回傳 { showLoader, hideLoader, loading, delay }
  return context
}
