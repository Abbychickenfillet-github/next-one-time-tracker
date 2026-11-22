/**
 * Base64url 示範腳本
 * 執行方式：node scripts/base64url-demo.js
 *
 * 示範四件事：
 *   1. 用 Buffer 把字串編碼成 Base64url，並和 btoa 的標準 Base64 比較
 *   2. 用 jose 簽一個 JWT，再用 Buffer 把前兩段解回 JSON（證明 payload 不用金鑰就看得到）
 *   3. 竄改 payload 中的 userId，驗章會失敗（證明 MAC 能發現竄改）
 *   4. 中文字串的編碼
 * 這支腳本使用假的 secret，不會讀取專案的 .env，也不會連資料庫。
 */
import { SignJWT, jwtVerify } from 'jose'
import { encodeBase64url, decodeBase64url, peekJwt } from '../lib/base64url.js'

const demoSecret = new TextEncoder().encode('demo-secret-only-for-this-script-32bytes!') // 示範用，正式環境的 secret 要從環境變數讀

/**
 * 印出一個小標題，讓終端機輸出比較好讀
 * @param {string} title 標題文字
 */
function section(title) {
  console.log(`\n=== ${title} ===`)
}

async function main() {
  section('1. Base64url 編碼，和標準 Base64 比較')
  const header = JSON.stringify({ alg: 'HS256', typ: 'JWT' })
  console.log('原始字串      ', header)
  console.log('Base64url    ', encodeBase64url(header)) // 開頭是 eyJ，代表 {" 這兩個字元
  console.log('標準 Base64   ', btoa(header)) // 這個例子剛好沒有 + / =，所以兩者一樣
  const tricky = '??>>' // 這串會產生 + 和 =，用來看出兩者的差別
  console.log('特殊字元標準版', btoa(tricky))
  console.log('特殊字元url版 ', encodeBase64url(tricky))

  section('2. 簽一個 JWT，再用 Buffer 解開前兩段')
  const token = await new SignJWT({ userId: 1 })
    .setProtectedHeader({ alg: 'HS256' }) // 寫進 header：用 HS256 簽章
    .setIssuedAt() // 自動在 payload 加上 iat（簽發時間，單位秒）
    .setExpirationTime('10m') // 自動在 payload 加上 exp（10 分鐘後過期）
    .sign(demoSecret)
  console.log('token', token)
  console.log('解開的結果', peekJwt(token)) // 沒有用到 secret，一樣看得到 userId

  section('3. 竄改 payload：把 userId 改成 2，沿用原本的簽章')
  const [headerPart, payloadPart, signature] = token.split('.')
  const fakePayload = { ...JSON.parse(decodeBase64url(payloadPart)), userId: 2 }
  const tamperedToken = [headerPart, encodeBase64url(JSON.stringify(fakePayload)), signature].join('.')
  try {
    await jwtVerify(tamperedToken, demoSecret, { algorithms: ['HS256'] }) // 伺服器重算 HMAC，跟第 3 段比對
    console.log('驗章通過（不應該發生）')
  } catch (error) {
    console.log('驗章失敗，伺服器拒絕：', error.code) // 預期是 ERR_JWS_SIGNATURE_VERIFICATION_FAILED
  }
  const { payload } = await jwtVerify(token, demoSecret, { algorithms: ['HS256'] })
  console.log('原本的 token 驗章通過，userId =', payload.userId)

  section('4. 中文字串')
  const chinese = '與'
  const encodedChinese = encodeBase64url(chinese)
  console.log(`「${chinese}」的 UTF-8 bytes`, Buffer.from(chinese, 'utf8')) // 3 個 bytes：e8 88 87
  console.log('Base64url', encodedChinese, '→ 解回', decodeBase64url(encodedChinese))
}

main()
