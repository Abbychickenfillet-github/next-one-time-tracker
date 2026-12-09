import 'server-only' // 只在伺服器端執行 Server-only

import { SignJWT, jwtVerify, importPKCS8, importSPKI } from 'jose'
import { cookies } from 'next/headers'
import { serverConfig } from '@/config/server.config'

// RFC 9864 登記的完整指定名稱（舊名稱 EdDSA 已被標為 Deprecated）
// header 的 alg 與 jwtVerify 的 algorithms 白名單都用這個常數，才不會兩邊拼法不同
const ALG = 'Ed25519'

/**
 * 把 .env 的單行字串還原成多行 PEM
 * @param {String} value 環境變數的值，PEM 的換行被寫成 \n
 * @param {String} name 環境變數名稱，沒設值時拿來組錯誤訊息
 * @returns {String} 多行 PEM 字串
 */
const toPem = (value, name) => {
  // 沒設環境變數時直接丟出看得懂的錯誤，不要等到 undefined.replace 才炸
  if (!value) throw new Error(`缺少環境變數 ${name}`)
  return value.replace(/\\n/g, '\n')
}

// importPKCS8 / importSPKI 回傳 Promise，所以只匯入一次，之後共用同一個 Promise
let privateKeyPromise
let publicKeyPromise

/** 取得簽章用的私鑰（只有簽發 token 的地方用得到） */
const getPrivateKey = () =>
  (privateKeyPromise ??= importPKCS8(
    toPem(serverConfig.jwt.privateKey, 'JWT_PRIVATE_KEY'),
    ALG
  ))

/** 取得驗章用的公鑰（所有驗 token 的地方都用這把） */
const getPublicKey = () =>
  (publicKeyPromise ??= importSPKI(
    toPem(serverConfig.jwt.publicKey, 'JWT_PUBLIC_KEY'),
    ALG
  ))

// 函式順序依登入流程排列：createSession（登入時建立）→ signSession（createSession 內部簽章）
// → verifyToken（之後每個請求驗證）→ updateSession（延長期限）→ deleteSession（登出）

/**
 * 建立JWT Session：簽一張 JWT，並寫進 httpOnly cookie
 * @param {Object} payload 有效負載資料
 * @param {String} exp 有效期限(預設7天，可接受的時間單位有d(天), h(時), m(分), s(秒))
 * @param {String} cookieName Cookie名稱(預設ACCESS_TOKEN)
 *
 * '7d' 和 'ACCESS_TOKEN' 是「呼叫者沒傳（或傳 undefined）時」才用的預設值
 * 登入與換發都有傳 '15m'（lib/auth-session.js），所以 Access Token 是 15 分鐘，不是 7 天
 */
export async function createSession(
  payload,
  exp = '7d',
  cookieName = 'ACCESS_TOKEN'
) {
  // exp 字串最後一個字元是時間單位，前面的數字是數量，例如 '7d' → 單位 d、數量 7
  const timeUnit = exp.slice(-1)
  const timeValue = Number(exp.slice(0, -1))

  // 把有效期限換算成毫秒，cookie 的 expires 要用日期，所以要自己算
  let expValue = 0
  switch (timeUnit) {
    case 'd':
      expValue = timeValue * 24 * 60 * 60 * 1000
      break
    case 'h':
      expValue = timeValue * 60 * 60 * 1000
      break
    case 'm':
      expValue = timeValue * 60 * 1000
      break
    case 's':
      expValue = timeValue * 1000
      break
    default:
      expValue = 7 * 24 * 60 * 60 * 1000
      break
  }
  const expiresAt = new Date(Date.now() + expValue)
  // 把 expiresAt 一起放進 payload 再簽章，前端可以讀到到期時間
  const session = await signSession({ ...payload, expiresAt }, exp)
  const cookieStore = await cookies()

  cookieStore.set(cookieName, session, {
    httpOnly: true, // 前端 JavaScript 讀不到，防止 XSS 偷取 token
    // 網站網址是 https 才加 secure（網址由 NEXT_PUBLIC_BASE_URL 決定），本機 http 不加
    secure: (process.env.NEXT_PUBLIC_BASE_URL || '').startsWith('https://'),
    expires: expiresAt,
    // Lax：跨站請求預設不帶 cookie，只有「使用者點連結進來的頂層導航（GET 等安全方法）」才帶。
    // 跨站的 fetch、<img>、<iframe>、POST 都不帶，所以能擋大部分 CSRF；最鬆的是 None（跨站一律帶，且必須搭配 secure）
    sameSite: 'lax',
    path: '/', // 整個網站的路徑都會帶這個 cookie
  })
}

/**
 * 簽發JWT（用私鑰簽章，不是加密）
 * @param {Object} payload 有效負載資料
 * @param {String} exp 有效期限(預設7天，可接受的時間單位有d(天), h(時), m(分), s(秒))
 * @returns {Promise<String>} 簽好的 JWT 字串
 */
export async function signSession(payload, exp = '7d') {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: ALG }) // 屬性名稱必須是小寫 alg，值才是演算法名稱
    .setIssuedAt() // 寫入 iat（簽發時間）
    .setExpirationTime(exp) // 寫入 exp（到期時間）
    .sign(await getPrivateKey())
}

/**
 * 驗證JWT（用公鑰驗章，不是解密）：簽章正確、沒過期才回傳內容
 * @param {String} token JWT 字串（通常來自 ACCESS_TOKEN cookie）
 * @returns {Promise<Object|undefined>} 成功回傳 { payload, protectedHeader }，驗證失敗回傳 undefined
 */
export async function verifyToken(token) {
  try {
    // jwtVerify 返回完整的 JWT 對象，包含 payload、header、signature 等信息
    // 之前只返回 payload，但現在需要完整的 result 對象
    // 因為前端需要訪問 result.payload.userId，而不是直接訪問 payload.userId
    const result = await jwtVerify(token, await getPublicKey(), {
      algorithms: [ALG], // 只接受 Ed25519，避免攻擊者改 header 的 alg
    })
    return result
    // eslint-disable-next-line
  } catch (error) {
    console.log('Failed to verify session')
  }
}

/**
 * 更新JWT Session 時間：重新簽一張新 token，JWT 的 exp 與 cookie 的 expires 一起延長
 * JWT 簽過之後內容不能改（改 exp 簽章就對不上），所以延長 exp 的做法是用私鑰簽一張新的
 * @param {String} cookieName Cookie名稱(預設ACCESS_TOKEN)
 *
 * 目前專案沒有任何地方呼叫這個函式。要啟用的話，下面寫的 '7d' 要先改成跟 ACCESS_TOKEN_TTL 一致
 */
export async function updateSession(cookieName = 'ACCESS_TOKEN') {
  const session = (await cookies()).get(cookieName)?.value
  // verifyToken 回傳完整的 jwtVerify 結果，使用者資料在 result.payload
  const result = await verifyToken(session)

  if (!session || !result) {
    return null
  }

  // 複製舊 payload，拿掉會過期的欄位：iat、exp 由 signSession 重新寫入，expiresAt 由 createSession 重算
  const payload = { ...result.payload }
  delete payload.iat
  delete payload.exp
  delete payload.expiresAt

  // 交給 createSession：簽新 token（新的 exp）並設 cookie（新的 expires）
  // cookie 設定（httpOnly、secure、sameSite）跟登入時完全一致，session 更新不會降低安全性
  // httpOnly：前端 document.cookie 讀不到這個 cookie，可避免 XSS 偷取 token
  await createSession(payload, '7d', cookieName)
}

/**
 * 刪除JWT Session
 * @param {String} cookieName Cookie名稱(預設ACCESS_TOKEN)
 */
export async function deleteSession(cookieName = 'ACCESS_TOKEN') {
  const cookieStore = await cookies()
  cookieStore.delete(cookieName)
}
