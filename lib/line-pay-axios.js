import axios from 'axios'
import { apiURL } from '@/config/client.config'
import { refreshOnce, shouldTryRefresh } from '@/lib/auth-refresh' // Access Token 過期時自動換發

// 簡單的 axios 實例
const axiosInstance = axios.create({
  baseURL: apiURL,
  timeout: 30000,
  withCredentials: true,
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
