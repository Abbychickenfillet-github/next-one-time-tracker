import { NextResponse as res } from 'next/server'
import { verifyToken } from '@/lib/jwt-session'
import { cookies } from 'next/headers'

// 導入服務層的類別
import { updateProfileByUserId } from '@/services/user.service'
// 導入回應函式
import { successResponse, errorResponse } from '@/lib/utils.js'

// 更新個人資料API: PUT /api/users/me/profile
export async function PUT(request) {
  // 取得新增的資料
  const body = await request.json()
  // 如果是開發環境，顯示新增的資料

  // 從cookie中的ACCESS_TOKEN中取得會員ID
  const cookie = (await cookies()).get('ACCESS_TOKEN')?.value
  const session = await verifyToken(cookie)

  console.log('ACCESS_TOKEN', session)

  if (!session?.payload?.userId) {
    const error = { message: '授權失敗，沒有存取令牌' }
    // 回 HTTP 401 Unauthorized（未授權）：請求沒有帶有效的 Access Token，
    // 原因是沒登入，或 15 分鐘的 Access Token 已過期。
    // 前端收到 401 會先自動呼叫 /api/auth/refresh 換發新 token 再重送；換發也失敗才當作「未登入」。
    // （以前這裡回 200，前端分不出「沒登入」與「成功」，所以無法自動換發）
    return errorResponse(res, error, 401)
  }

  // 取得使用者id，從session.payload.userId取得(透過JWT解碼)
  const userId = session?.payload?.userId

  // 進行登入(本地端)，驗證帳號密碼
  const data = await updateProfileByUserId(userId, body)
  // 如果是開發環境，顯示部落格列表

  // API回應
  if (data?.status === 'success') {
    // 成功回應
    return successResponse(res)
  } else {
    const error = { message: data?.message }
    return errorResponse(res, error)
  }
}
