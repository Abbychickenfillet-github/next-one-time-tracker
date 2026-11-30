import { successResponse, errorResponse } from '@/lib/utils.js'
import { NextResponse as res } from 'next/server'
import { verifyToken } from '@/lib/jwt-session'
import { cookies } from 'next/headers'
import { getUserById, getFavoritesByUserId } from '@/services/user.service'

export async function GET() {
  try {
    const cookie = (await cookies()).get('ACCESS_TOKEN')?.value
    const session = await verifyToken(cookie)

    if (!session?.payload?.userId) {
      const error = { message: '授權失敗，沒有存取令牌' }
      // 回 HTTP 401 Unauthorized（未授權）：請求沒有帶有效的 Access Token，
      // 原因是沒登入，或 15 分鐘的 Access Token 已過期。
      // 前端收到 401 會先自動呼叫 /api/auth/refresh 換發新 token 再重送；換發也失敗才當作「未登入」。
      // （以前這裡回 200，前端分不出「沒登入」與「成功」，所以無法自動換發）
      return errorResponse(res, error, 401)
    }

    const userId = session?.payload?.userId
    const data1 = await getUserById(userId)

    if (!data1?.payload?.user) {
      return errorResponse(res, { message: '找不到使用者或使用者已被停用' })
    }

    const data2 = await getFavoritesByUserId(userId)

    return successResponse(res, {
      user: data1?.payload?.user,
      favorites: data2?.payload?.favorites,
    })
  } catch (error) {
    console.error('Token 驗證失敗:', error)
    return errorResponse(res, { message: 'Token 驗證失敗' })
  }
}
