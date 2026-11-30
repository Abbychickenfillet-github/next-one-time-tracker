// ========================================
// 🔐 本地登入 API 路由 (Local Login API Route)
// ========================================
// 用途：處理用戶的本地登入請求（帳號密碼登入）
// 功能：
// 1. 接收前端傳來的 email 和 password
// 2. 透過 auth.service 驗證用戶憑證
// 3. 登入成功後建立 JWT session 並設置 ACCESS_TOKEN cookie
// 4. 返回用戶資料給前端
//
// 與其他認證路由的關係：
// - /api/auth/check: 檢查現有認證狀態，不進行登入
// - /api/auth/local/logout: 處理登出，清除認證狀態
// - /api/auth/google/login: Google OAuth 登入
// - /api/auth/line/login: LINE OAuth 登入
//
// 補充：.env.local 裡的 VERCEL_OIDC_TOKEN 跟本路由無關（登入簽 token 用的是 JWT_PRIVATE_KEY）
// - 它是什麼：Vercel 發給「這個專案 + 這個環境（development）」的身分證 JWT（OpenID Connect），
//   內容寫著 iss=oidc.vercel.com、sub=owner:團隊:project:專案:environment:development
// - 誰產生：執行 `vercel env pull` 或 `vercel link` 時，Vercel CLI 自動寫進 .env.local（檔頭的 Created by Vercel CLI）
// - 拿來做什麼：讓程式向支援 OIDC 的外部服務（AWS、GCP、Vercel AI Gateway 等）證明「我是這個 Vercel 專案」，
//   不必把長期有效的密鑰存進 .env
// - 有效期限很短（約 12 小時，payload 的 exp），過期就重跑 `vercel env pull` 換新
// - 本專案目前沒有任何原始碼讀它，沒用到 OIDC 服務的話可以不管；它是登入憑證，別貼到對話或 commit
// ========================================

import { NextResponse as res } from 'next/server'
import { cookies } from 'next/headers'

// 導入服務層的類別
import { login } from '@/services/auth.service'
// 導入回應函式
import { errorResponse } from '@/lib/utils.js'
import { startLoginSession } from '@/lib/auth-session'

export async function POST(request) {
  // 取得新增的資料
  const body = await request.json()
  // 如果是開發環境，顯示新增的資料
  // 進行登入(本地端)，驗證帳號密碼
  const data = await login(body)
  // 如果是開發環境，顯示部落格列表

  // API回應
  if (data?.status === 'success') {
    const payload = { userId: data?.payload?.user?.user_id }

    // 同時發 Access Token（JWT，15 分鐘）與 Refresh Token（隨機字串，30 天）
    // Access Token 過期後，前端會自動呼叫 /api/auth/refresh 換新的，不用重新登入
    await startLoginSession(payload.userId, request.headers.get('user-agent'))

    // 直接返回 JSON 響應，不覆蓋 cookie
    return res.json({ status: 'success', data: data.payload }, { status: 200 })
  } else {
    const error = { message: data?.message }
    return errorResponse(res, error)
  }
}
