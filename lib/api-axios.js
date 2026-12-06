import axios from 'axios'
import { apiURL } from '@/config/client.config'
import { refreshOnce, shouldTryRefresh } from '@/lib/auth-refresh' // Access Token 過期時自動換發

// 共用的 axios 實例：連「本專案自己的後端 /api」用的（登入、驗證、訂閱、LINE Pay 結帳頁都用它）
// 注意：這不是呼叫 LINE Pay 官方伺服器的 axios；呼叫 LINE Pay 的程式在 services/line-pay.service.js，
// 它直接 import axios（lib/axios-config.js 的 linePayAxios 目前沒有任何檔案引用）
const axiosInstance = axios.create({
  // 請求網址如果是相對路徑（例如 '/auth/local/login'），axios 會自動加在 baseURL 後面
  // apiURL 在 config/client.config.js：開發環境 http://localhost:3001/api，正式環境 /api
  baseURL: apiURL,
  // timeout 的單位是「毫秒」，不是秒：30000 毫秒 = 30 秒
  // 超過這個時間還沒收到回應，axios 就中止這個請求（error.code 預設是 ECONNABORTED）
  // 預設值是 0，代表不設逾時，會一直等（出處：axios 1.12.2 README 的 Request Config 說明）
  timeout: 30000,
  // 跨網站（cross-site）請求要不要帶上憑證（例如 cookie）；設 true 就會帶
  // 出處：axios 1.12.2 README 的 withCredentials 說明。同源請求是否受影響，README 沒寫，這裡不下結論
  withCredentials: true,
  // 預設的請求標頭：送出的內容是 JSON，也希望伺服器回 JSON
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

// 回應攔截器：API 回 401（Unauthorized，未授權：Access Token 不存在或已過期）時，
// 先換發一次 token，成功就把同一個請求再送一次
axiosInstance.interceptors.response.use(
  // 成功的回應：原樣放行
  (response) => response,
  // 失敗的回應：error.config 是剛剛送出的那個請求的設定，error.response.status 是 HTTP 狀態碼
  async (error) => {
    const original = error.config
    const status = error.response?.status

    // 只有「第一次遇到 401、而且是適合換發的網址」才處理；_retried 標記避免無限重送
    if (
      status === 401 &&
      original &&
      !original._retried &&
      shouldTryRefresh(original.url)
    ) {
      original._retried = true // 標記這個請求已經重送過
      // 換發成功（或別的分頁剛換好）：用新的 cookie 重送原請求
      if (await refreshOnce()) return axiosInstance.request(original)
    }

    // 其他情況：照原本的錯誤往外丟，由呼叫者處理
    return Promise.reject(error)
  }
)

export default axiosInstance
