// ========================================
// 🔄 前端：Access Token 過期時，自動換發一次
// ========================================
// 這個檔案在「瀏覽器」執行（所以沒有 import 'server-only'）。
// 運作方式：
// 1. 某個 API 回 401（Access Token 過期或不存在）
// 2. 呼叫 refreshOnce() → 對 /api/auth/refresh 打一個 POST（瀏覽器會自動帶 Refresh Token cookie）
// 3. 換發成功 → 呼叫者重送剛才失敗的請求，使用者完全無感
//
// 兩個保護：
// - 同一時間只換發一次：頁面同時打 5 個 API 都 401，只會送出 1 個換發請求，
//   因為 Refresh Token 每用一次就作廢，同時用兩次會被當成盜用
// - 失敗冷卻：換發失敗（沒登入或 Refresh Token 過期）後 30 秒內不再重試，
//   否則沒登入的訪客每個 API 都會多打一次換發
// ========================================

import { apiURL } from '@/config/client.config' // API 網址前綴（本機 http://localhost:3001/api，正式站 /api）

// 換發 API 的完整網址
const REFRESH_URL = `${apiURL}/auth/refresh`

// 換發失敗後，幾毫秒內不再嘗試（30 秒）
export const FAIL_COOLDOWN_MS = 30 * 1000

// 目前正在進行的換發（Promise）；沒有人在換時是 null
let inflight = null

// 上一次換發失敗的時間（毫秒時間戳）；0 代表沒失敗過
let failedAt = 0

/**
 * 換發一次 token；多個呼叫者同時呼叫時共用同一個請求
 * @returns {Promise<boolean>} true＝呼叫者應該重送原本的請求
 *   （換發成功，或伺服器回 409：另一個分頁剛換發完，新 cookie 已經在瀏覽器裡）；
 *   false＝換發失敗，不用重送（使用者需要重新登入）
 */
export function refreshOnce() {
  // 已經有人在換了：直接共用那個結果
  if (inflight) return inflight

  // 剛失敗過：冷卻期間不再嘗試，直接回 false
  if (Date.now() - failedAt < FAIL_COOLDOWN_MS) return Promise.resolve(false)

  inflight = fetch(REFRESH_URL, {
    method: 'POST', // 換發會改變伺服器狀態，所以用 POST
    credentials: 'include', // 讓瀏覽器帶上 cookie（包含 REFRESH_TOKEN）
  })
    .then((response) => {
      // HTTP 200 OK＝換發成功；409 Conflict（衝突）＝別的分頁剛換好，新 cookie 已經在瀏覽器裡。
      // 兩者都該重送原請求
      if (response.ok || response.status === 409) return true
      // 401 Unauthorized（沒有或無效的 Refresh Token，需要重新登入）等其他狀態：
      // 記下失敗時間，進入冷卻
      failedAt = Date.now()
      return false
    })
    .catch(() => false) // 網路錯誤：不重送，也不進冷卻（網路恢復後下一個請求還能再試）
    .finally(() => {
      inflight = null // 這一輪結束，下一次 401 可以再換發
    })

  return inflight
}

/**
 * 清掉失敗冷卻（登入成功後呼叫，或測試時使用）
 */
export function resetRefreshState() {
  inflight = null // 放掉進行中的換發
  failedAt = 0 // 清掉失敗記錄
}

// 這些網址自己回 401 時，不要觸發換發：
// - 換發本身失敗了，再換發會無限遞迴
// - 登入失敗是「帳密錯誤」，不是 token 過期
const NO_REFRESH_PATHS = [
  '/auth/refresh',
  '/auth/local/login',
  '/auth/google/login',
]

/**
 * 判斷某個請求網址遇到 401 時，要不要嘗試換發
 * @param {string|undefined} url 請求網址（可以是相對或絕對網址）
 * @returns {boolean} true＝可以嘗試換發
 */
export function shouldTryRefresh(url) {
  if (!url) return false // 沒有網址就不處理
  return !NO_REFRESH_PATHS.some((path) => url.includes(path)) // 網址含有上面任一個就跳過
}
