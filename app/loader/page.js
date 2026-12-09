// ========================================
// 這支檔案是做什麼的（對應網址 /loader）
// ========================================
// 目的：示範並測試全站載入動畫 hooks/use-loader（useLoader）怎麼用。
// 它不是正式功能頁，是「操作範例頁」，示範兩件事：
//   1. 進頁面時用 showLoader() 開動畫（動畫元件由 app/providers.js 的 LoaderProvider 放在全站版面上）
//   2. 等一個非同步動作（這裡用 fetch 假資料模擬）做完，再用 hideLoader() 關動畫
// 頁面裡的 fetch 只是「一個要等一下的動作」，抓到什麼資料不是重點。
// 注意：app/providers.js 目前設定 close={2}（2 秒後自動關），
//       此時 hideLoader() 不會作用，.then(delay(3000)).then(hideLoader) 這串形同無效；
//       要讓它生效，要改成 <LoaderProvider close={0}>（手動控制關閉）。

// 'use client' 宣告這是客戶端元件，因為下面用到 useState、useEffect 與瀏覽器端的互動
'use client'

// 從 react 載入兩個 Hook：useEffect（元件渲染後執行副作用）、useState（存會變動的資料）
import { useEffect, useState } from 'react'
// 載入自訂 Hook useLoader，用來取得「開關載入動畫」的函式（@ 代表專案根目錄）
import { useLoader } from '@/hooks/use-loader'

// ========================================
// 🔧 ESLint 修復注意事項
// ========================================
// 問題：React Hook 錯誤 - 函數名稱不符合 React 元件命名規範
// 原因：trialGlobalPage 以小寫開頭，React 元件必須以大寫開頭
// 修復：重命名為 TrialGlobalPage (首字母大寫)
// 影響：React Hooks (useEffect, useState, useLoader) 只能在 React 元件或自定義 Hook 中使用
// ========================================
// 預設匯出這個頁面元件；Next.js 會把它當成 /loader 這個網址的畫面
export default function TrialGlobalPage() {
  // 自訂控制開關載入動畫
  // 要手動控制關閉，Context要給參數close={0} `<LoaderProvider close={0}>`
  // showLoader是開載入動畫函式，hideLoader為關動畫函式(手動控制關閉才有用)
  // 從 useLoader 解構出四個東西：
  //   showLoader：函式，呼叫後動畫出現（close 有值時，會在 close 秒後自動關）
  //   hideLoader：函式，呼叫後關動畫（只有 close 為 0 時才有作用）
  //   loading：布林值，目前動畫是否顯示中（true 顯示）
  //   delay：工具函式，delay(毫秒) 回傳一個「等 N 毫秒後，把上一步的值傳給下一步」的函式
  const { showLoader, hideLoader, loading, delay } = useLoader()

  // trial data
  // products 存抓回來的商品陣列，初始是空陣列；setProducts 是更新它的函式
  const [products, setProducts] = useState([])

  // 模擬fetch或異步載入
  // 定義非同步函式；加 async 後裡面才能用 await，且函式的回傳值會自動包成 Promise
  async function trialAsyncCall() {
    // 向假資料伺服器發 GET 請求；等回應的標頭回來後，res 是 Response 物件
    const res = await fetch(
      //
      'https://my-json-server.typicode.com/eyesofkids/json-fake-data/products'
    )
    // await 是非同步的等待Promise的結果，會先暫停該async函式往下執行，等結果回來再繼續，不會讓畫面或程式卡死。
    // 把回應本文解析成 JavaScript 陣列；若伺服器掛掉、回的不是 JSON，這行會丟錯
    const data = await res.json()
    // 存進 state，觸發元件重新渲染，下面的畫面才有資料可畫
    setProducts(data)
    // 把資料回傳出去，讓呼叫端的 .then(...) 接得到
    return data
  }

  // didmount-初次渲染
  // useEffect 第二個參數是空陣列 []，代表只在元件第一次出現在畫面時執行一次
  useEffect(() => {
    // 開動畫
    showLoader()
    // 模擬fetch或異步載入
    // 呼叫上面的函式，回傳 Promise，後面用 .then 串接「做完之後」的步驟
    trialAsyncCall()
      .then(delay(3000)) // 延時3秒後再停止載入器，只有手動控制有用，自動關閉會無用
      .then(hideLoader) // 關動畫：close 為 0 時才有作用，目前 close={2} 時什麼都不做
    // eslint-disable-next-line
  }, [])

  // 按鈕測試用
  // 按下按鈕時重跑一次相同流程：開動畫 → 抓資料 → 等 3 秒 → 關動畫
  const start = () => {
    // 開動畫
    showLoader()
    // 沒有把showLoader() 開啟
    // 模擬fetch或異步載入
    trialAsyncCall()
      .then(delay(3000)) // 延時3秒後再停止載入器，只有手動控制有用，自動關閉會無用
      .then(hideLoader) // 關動畫：同上，只在 close 為 0 時有作用
  }

  // 呈現載入的範例資料
  // 把商品陣列轉成一串 <p>；key 讓 React 辨認每一列，這裡用商品 id
  const display = products.map((v) => <p key={v.id}>{v.name}</p>)

  // 如果是狀態初始化值，不呈現任何資料
  // 還沒抓到資料時（陣列長度 0）回傳空片段，整頁空白；fetch 失敗時也會停在這裡
  if (!products.length) {
    return <></>
  }

  // 已有資料才畫下面的畫面
  return (
    <>
      <div>
        {/* loading 為 true 顯示「載入中」，否則顯示按鈕，按下執行 start */}
        {loading ? '載入中' : <button onClick={start}>測試手動載入用</button>}
        <hr />
        {/* 載入中顯示「載入中」，載入結束才列出商品名稱 */}
        {loading ? '載入中' : display}
      </div>
    </>
  )
}
