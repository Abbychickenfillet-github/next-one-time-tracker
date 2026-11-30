import { NextResponse as res } from 'next/server'

// 導入服務層的類別
import { lineLoginAuthCallback } from '@/services/line-login.service'
// 導入回應函式
import { successResponse, errorResponse } from '@/lib/utils.js'
import { startLoginSession } from '@/lib/auth-session'

// Line登入回調 GET 方法 /api/auth/line/callback
export async function GET(request) {
  const searchParams = request.nextUrl.searchParams
  const code = searchParams.get('code')
  const state = searchParams.get('state')

  const data = await lineLoginAuthCallback({ code, state })
  // 除錯用
  // API回應
  if (data?.status === 'success') {
    // 目前 User 資料表的主鍵是 user_id；舊程式碼用 id，所以兩個都試（?? 左邊是空值才用右邊）
    const userId = data?.payload?.user?.user_id ?? data?.payload?.user?.id
    // 同時發 Access Token（JWT，15 分鐘）與 Refresh Token（隨機字串，30 天）
    await startLoginSession(userId, request.headers.get('user-agent'))
    // 成功回應
    return successResponse(res, data.payload)
  } else {
    const error = { message: data?.message }
    return errorResponse(res, error)
  }
}
