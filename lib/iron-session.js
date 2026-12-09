import 'server-only' // 只在伺服器端執行 Server-only

import { cookies } from 'next/headers'
import { getIronSession } from 'iron-session'
import { serverConfig } from '@/config/server.config.js'

/**
 * 使用提供的 Cookie 名稱檢索會話物件。
 *
 * iron-session 本身是加密cookie + stateless, 因此每次請求都需要重新檢索會話物件。iron-session會把使用者資料用AES加密整包塞進cookie，
 * 沒有SESSION_ID、沒有伺服器store。
 * 這裡改成只放一個sid,資料搬去redis
 * @async
 * @function getSession
 * @param {string} cookieName - 要檢索會話的 Cookie 名稱。
 * @returns {Promise<Object|null>} 如果成功，返回解析為會話物件的 Promise；如果發生錯誤，則返回 `null`。
 * @throws {Error} 如果在檢索會話期間拋出異常，則在開發模式下記錄錯誤。
 */
export async function getSession(cookieName) {
  try {
    // getIronSession：iron-session 套件的函式，作用是「取得一個綁定到某個 cookie 的 session 物件」
    // 第 1 個參數 await cookies()：Next.js 的 cookie 存取介面，getIronSession 靠它讀寫這個請求的 cookie
    // 第 2 個參數是設定物件：
    //   password：用來加密與解開 cookie 內容的密碼，來自 serverConfig.ironSession.password
    //   cookieName：這個 session 存在哪一個 cookie 名稱底下，不同用途可以用不同名稱
    // 回傳值 session：可以像一般物件一樣讀取欄位（session.xxx）；
    //   改了欄位之後要呼叫 session.save() 才會寫回 cookie，呼叫 session.destroy() 則會清掉這個 cookie
    const session = await getIronSession(await cookies(), {
      password: serverConfig.ironSession.password,
      cookieName: cookieName,
    })

    // 這裡只讀取，所以直接回傳 session 物件，不需要 save()
    return session
  } catch (error) {
    return null
  }
}

/**
 * 設置會話物件的值。
 *
 * @async
 * @function setSession
 * @param {string} cookieName - 要設置的會話的 Cookie 名稱。
 * @param {string} key - 要設置的會話的鍵。
 * @param {any} value - 要設置的會話的值。
 * @returns {Promise<Object|null>} 如果成功，返回解析為會話物件的 Promise；如果發生錯誤，則返回 `null`。
 * @throws {Error} 如果在設置會話期間拋出異常，則在開發模式下記錄錯誤。
 */
export async function setSession(cookieName, key, value) {
  try {
    // 取得綁定到 cookieName 的 session 物件（參數意義見 getSession 內的說明）
    const session = await getIronSession(await cookies(), {
      password: serverConfig.ironSession.password,
      cookieName: cookieName,
    })

    // 把 value 放進 session 的 key 欄位；這時只改了記憶體裡的物件，cookie 還沒變
    session[key] = value

    // save()：把 session 目前的內容寫回 cookie，沒呼叫的話上一行的修改不會留下來
    await session.save()

    return session
  } catch (error) {
    return null
  }
}

/**
 * 刪除會話物件的值。
 *
 * @async
 * @function deleteSession
 * @param {string} cookieName - 要刪除的會話的 Cookie 名稱。
 * @returns {Promise<null>} 如果成功，返回解析為 `null` 的 Promise。
 * @throws {Error} 如果在刪除會話期間拋出異常，則在開發模式下記錄錯誤。
 */
export async function deleteSession(cookieName) {
  try {
    // 取得綁定到 cookieName 的 session 物件（參數意義見 getSession 內的說明）
    const session = await getIronSession(await cookies(), {
      password: serverConfig.ironSession.password,
      cookieName: cookieName,
    })

    // destroy()：清掉這個 session，對應的 cookie 也會被移除
    await session.destroy()

    return null
  } catch (error) {
    return null
  }
}
