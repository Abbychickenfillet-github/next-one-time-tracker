import { NextResponse as res } from 'next/server'

// 導入服務層的類別
import { googleLoginAuth } from '@/services/google.service.js'
// 導入回應函式
import { successResponse, errorResponse } from '@/lib/utils.js'
import { startLoginSession } from '@/lib/auth-session'

export async function POST(request) {
  // 取得新增的資料
  const body = await request.json()
  // 如果是開發環境，顯示新增的資料
  // 進行登入(本地端)，驗證帳號密碼
  const data = await googleLoginAuth(body)
  // 如果是開發環境

  // API回應
  if (data?.status === 'success') {
    // 目前 User 資料表的主鍵是 user_id；舊程式碼用 id，所以兩個都試（?? 左邊是空值才用右邊）
    const userId = data?.payload?.user?.user_id ?? data?.payload?.user?.id
    // 同時發 Access Token（JWT，15 分鐘）與 Refresh Token（隨機字串，30 天）
    await startLoginSession(userId, request.headers.get('user-agent'))
    // 回應成功
    return successResponse(res, data.payload)
  } else {
    const error = { message: data?.message }
    return errorResponse(res, error)
  }
}
