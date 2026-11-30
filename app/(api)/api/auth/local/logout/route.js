import { NextResponse as res } from 'next/server'

// 導入回應函式
import { successResponse } from '@/lib/utils.js'
import { deleteSession } from '@/lib/jwt-session'
import { revokeRefreshToken } from '@/lib/refresh-token'

export async function POST() {
  // 清除jwt session(Access Token)，登出本地伺服端
  await deleteSession('ACCESS_TOKEN')
  // 作廢 Refresh Token（資料庫標記作廢 + 刪 cookie），否則別人拿到它還能換出新的 Access Token
  await revokeRefreshToken()
  // 成功回應
  return successResponse(res)
}
