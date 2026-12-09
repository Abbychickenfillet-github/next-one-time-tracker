// 分辨方法：路徑以 ./ 或 ../ 開頭（別的檔案也會寫 @/）＝自己寫的；只寫名稱＝外部套件或 Node.js 內建
// 【自己寫的】共用的資料庫連線物件（裡面用的 PrismaClient 是 Prisma 工具產生的程式碼）
import prisma from '../lib/prisma.js'
// 【外部套件】npm 的 bcrypt：比對密碼雜湊、產生新的密碼雜湊
import bcrypt from 'bcrypt'
// 【Node.js 內建】不用安裝：這裡用 randomBytes 產生隨機字串
// （package.json 裡同名的 crypto 套件已棄用，這行拿到的是內建模組，不是它）
import crypto from 'crypto'
// 驗證資料用
// definitions 資料夾放的是「schema」＝資料格式的檢查表，只寫規則，不做任何動作
// 用法一律是 xxxSchema.safeParse(要檢查的物件)，回傳一個結果物件，檢查不過也不會丟錯
// 【自己寫的】emailSchema：只檢查 { email }（下面 generateOtp 用；裡面用外部套件 zod）
import { emailSchema } from './definitions/common'
// 【自己寫的】loginSchema：檢查 { email, password }（下面 login 用）
//            resetPasswordSchema：檢查 { email, password, token }（下面 resetPassword 用）
// 大括號 { } 代表「具名匯入」：名字要跟對方檔案 export 的名字一樣
import { loginSchema, resetPasswordSchema } from './definitions/auth'
// 【自己寫的】產生 OTP 驗證碼（裡面用外部套件 otpauth）
import { generateToken } from '../lib/otp.js'
// 【自己寫的】把 catch 到的錯誤分類成可以回給前端的訊息
import { classifyServiceError } from '../lib/service-error.js'
// 【自己寫的】伺服器端設定（例如 OTP 多久過期）
import { serverConfig } from '../config/server.config.js'
// 【自己寫的】登入失敗的原因代碼（route 依它決定 HTTP 狀態碼，見 lib/login-error.js）
import { LOGIN_ERROR } from '../lib/login-error.js'

// 回傳: { status, message, errors, payload: { data } }
// status: 'success' | 'error'
// code: 只有 login 的失敗回傳會有，值是 LOGIN_ERROR 的其中一個
// message: string
// errors: { field: string, message: string }[]
// payload: { data: { email, password } }

// 會員登入(本地端)
// data = { email, password }（route.js 用 request.json() 讀出來的 body）
/**
 * 檢查帳號密碼。成功或失敗都用回傳物件的 status 表示，不往外丟錯
 * export：讓 route.js 可以 import { login }
 * async：裡面要 await 資料庫與 bcrypt，所以呼叫的人拿到的是 Promise，要用 await 等結果
 * @param {{ email: string, password: string }} data 請求的 body
 * @returns {Promise<object>} { status, message, payload }；失敗時多一個 code
 */
export const login = async (data) => {
  // 驗證參數是否為正確的資料類型
  // 拿 loginSchema 這張檢查表檢查 data，結果放進 validatedFields：
  //   通過：{ success: true, data: { email, password } }
  //   不通過：{ success: false, error: 錯誤物件 }
  // 注意：下面查資料庫用的是原本的 data，不是 validatedFields.data
  const validatedFields = loginSchema.safeParse(data)

  // 如果任何表單欄位無效，提前返回
  // success 前面的 ! 是「不是」：沒有通過檢查才進來
  if (!validatedFields.success) {
    return {
      status: 'error',
      code: LOGIN_ERROR.INVALID_PARAMS, // 欄位型態不對 → route 回 400
      message: '參數資料類型不正確',
      // flatten().fieldErrors 把錯誤整理成「欄位：訊息陣列」，例如 { email: ['email格式不正確'] }
      // 登入的 route.js 只把上面的 message 回給前端，這份 errors 沒有送出去
      errors: validatedFields.error.flatten().fieldErrors,
      payload: {
        data,
      },
    }
  }
  // 登入檢查帳號密碼是否正確
  // try { }：裡面任何一行丟出錯誤，就跳到下面的 catch，錯誤不會一路丟回 route
  try {
    // 查詢資料庫這帳號的使用者資料(使用email查詢)
    // prisma.user＝user 資料表；findUnique＝用「值不會重複的欄位」找一筆
    // await：等資料庫回覆，回覆前不往下執行
    const user = await prisma.user.findUnique({
      // where 是查詢條件：資料表的 email 欄位等於使用者輸入的 email
      where: { email: data.email },
    })

    // null代表不存在
    // findUnique 找不到時回傳 null；!null 是 true，所以進到 if 裡面
    if (!user) {
      // return 之後函式就結束，下面的密碼比對不會執行
      return {
        status: 'error', // 呼叫的人用這個欄位判斷成敗
        code: LOGIN_ERROR.USER_NOT_FOUND, // 找不到 email → route 回 401
        message: '會員不存在', // 給人看的說明文字
        payload: { data }, // { data } 是 { data: data } 的簡寫；登入的 route.js 不會把它回給前端
      }
    }

    // 比較密碼正確性，isValid=true 代表正確: compareHash(輸入的密碼純字串, 資料庫中的密碼hash)
    // 資料庫存的是雜湊值，不是原本的密碼；compare 的結果是 true 或 false
    const isValid = await bcrypt.compare(data.password, user.password)

    // isValid=false 代表密碼錯誤
    if (!isValid) {
      return {
        status: 'error', // 失敗
        code: LOGIN_ERROR.WRONG_PASSWORD, // 密碼比對失敗 → route 回 401
        message: '密碼錯誤', // 給人看的說明文字
        payload: { data }, // 收到的內容放回回傳物件
      }
    }

    // 不回傳密碼，刪除密碼屬性
    // delete 物件.屬性：把這個屬性從物件上拿掉
    delete user.password
    // 只有記憶體裡那個物件

    // 如果user的屬性中有null值，轉換為空字串
    // 能走到這裡 user 一定有值，這個 if 只是再保護一次
    if (user) {
      // for...in：把物件的屬性名稱一個一個放進 key（例如 'name'、'phone'）
      for (const key in user) {
        // user[key]：用變數裡的名稱去讀那個屬性的值
        if (user[key] === null) {
          user[key] = '' // 改成空字串，前端放進輸入框時不用另外處理 null
        }
      }
    }

    // 驗証完成，回傳會員資料
    return {
      status: 'success', // route.js 用這個值判斷要不要建立登入狀態
      message: '登入成功', // 給人看的說明文字
      payload: { user }, // route.js 從 payload.user.user_id 拿會員編號去簽 token
    }
  } catch (error) {
    // 走到這裡代表不是帳號不存在或密碼錯誤(那兩種上面已經各自回傳)，而是系統錯誤
    // classifyServiceError（lib/service-error.js）把詳細原因寫進伺服器 log，只回傳簡短訊息
    // const { message } 是「解構」：從回傳物件中只拿 message 屬性
    const { message } = classifyServiceError('login', error)

    return {
      status: 'error', // 失敗
      code: LOGIN_ERROR.SYSTEM_ERROR, // 資料庫等意外 → route 回 500
      message, // { message } 是 { message: message } 的簡寫
      payload: { data }, // 收到的內容放回回傳物件
    }
  }
}

// 產生otp，在資料庫建立一筆資料，並回傳otp資料
// data = { email }
// OTP＝One-Time Password，一次性驗證碼（忘記密碼時寄到信箱的那組數字）
/**
 * 幫這個 email 產生驗證碼並存進 otp 資料表（寄信由呼叫它的 otp/generate/route.js 做）
 * @param {{ email: string }} data 請求的 body
 * @returns {Promise<object>} { status, message, payload }；成功時 payload.otp 裡有 token 與 hash
 */
export const generateOtp = async (data) => {
  // 驗證email格式是否正確
  // 用 emailSchema 這張檢查表檢查 { email }
  const validatedEmail = emailSchema.safeParse(data)

  // 如果任何表單欄位無效，提前返回
  if (!validatedEmail.success) {
    return {
      status: 'error', // 失敗
      message: '參數資料類型不正確', // route.js 只把這句回給前端
      errors: validatedEmail.error.flatten().fieldErrors, // 哪個欄位錯在哪
      payload: { data }, // 收到的內容放回回傳物件
    }
  }

  // 產生一筆新的totp
  // TOTP＝Time-based One-Time Password，用「密鑰＋目前時間」算出的驗證碼
  // generateToken（lib/otp.js）回傳 { totp, token, uri }；密鑰由 email 加伺服器的 OTP secret 組成
  const newOtp = generateToken(data.email)
  // 30 秒後會重新改變
  // Date.now() 是目前時間的毫秒數；/ 1000 變秒；Math.floor 去掉小數；% 是取餘數
  // 週期 30 秒減掉「這一輪已經過的秒數」＝這一輪還剩幾秒
  const second =
    newOtp.totp.period - (Math.floor(Date.now() / 1000) % newOtp.totp.period)
  // 預設 10 分鐘過期(10 * 60 * 1000)，毫秒整數值
  // 現在時間加上有效時間長度（設定在 config/server.config.js）
  const exp = Date.now() + serverConfig.otp.expire
  // otp token(6位數字)
  const token = newOtp.token
  // 產生一個隨機hash，用於返回網站時驗証用
  // randomBytes(10) 產生 10 bytes 的隨機資料；toString('hex') 寫成 20 個十六進位字元
  const hash = crypto.randomBytes(10).toString('hex')
  // 過期時間(日期物件)，用於資料庫比對otp是否到期
  const expiredAt = new Date(exp)

  // 下面要讀寫資料庫，可能丟錯，所以包在 try 裡
  try {
    // 用email查詢是否有記錄
    // otp 資料表的 email 欄位不可重複，所以同一個信箱最多一筆
    const existOtp = await prisma.otp.findUnique({
      where: { email: data.email }, // 查詢條件
    })

    // 如果有過期的otp，刪除它
    // &&：左邊成立才看右邊；?.：左邊是 null 時不繼續讀屬性；<= 比較兩個時間的先後
    if (existOtp && existOtp?.expiredAt <= new Date()) {
      await prisma.otp.delete({ where: { id: existOtp.id } }) // 用主鍵 id 刪掉那一筆
    }

    // 如果有未過期的otp，返回錯誤
    // 舊的還沒到期就不發新的，避免連續點擊一直寄信
    if (existOtp && existOtp?.expiredAt >= new Date()) {
      return {
        status: 'error', // 失敗
        message: '有尚未過期的otp', // 說明原因
        payload: {
          data, // 收到的內容放回回傳物件
        },
      }
    }

    // 建立一筆otp在資料表
    const otp = await prisma.otp.create({
      // 這裡的 data: 是 Prisma 規定的參數名稱（要寫入的欄位），不是本函式的參數 data
      data: { email: data.email, token, hash, expiredAt },
    })

    // null代表不存在
    if (!otp) {
      return {
        status: 'error', // 失敗
        message: '產生otp失敗', // 說明原因
        payload: {
          data, // 收到的內容放回回傳物件
        },
      }
    }

    // 驗証完成，回傳OTP資料
    // 這份資料是交給 route.js 用的（存 session、寄信），route.js 回給前端時不帶它
    return {
      status: 'success', // 成功
      message: '產生otp成功', // 說明文字
      payload: {
        otp: {
          email: data.email, // 會員email
          hash: hash, // 產生的特定hash，用於返回網站時驗証用
          token: token, // 產生的 token，注意: 這個值"不要返回給前端"，只是用來驗証比對用
          uri: newOtp.uri, // 產生的 uri，這個uri可以用在Google Authenticator整合用
          changeAt: Date.now() + second * 1000, // 30 秒後會重新改變，注意:這個值是在除錯驗證時用的
          exp: exp, // 過期時間，毫秒值
        },
      },
    }
  } catch (error) {
    // 這裡沒有用到 error，也沒有寫 log，所以失敗原因不會留下紀錄
    return {
      status: 'error', // 失敗
      message: '產生otp失敗', // 回給前端的訊息
      payload: {
        data, // 收到的內容放回回傳物件
      },
    }
  }
}

// 重設密碼
// data = { email, password, token }
/**
 * 驗證碼正確就把這個會員的密碼換成新的
 * 呼叫它的是 otp/reset-password-hash/route.js 與 otp/reset-password-token/route.js
 * @param {{ email: string, password: string, token: string }} data password 是新密碼，token 是信裡的驗證碼
 * @returns {Promise<object>} { status, message, payload }；成功時 payload.user 不含密碼
 */
export const resetPassword = async (data) => {
  // 驗證參數是否為正確的資料類型
  // 用 resetPasswordSchema 檢查 { email, password, token }
  const validatedFields = resetPasswordSchema.safeParse(data)

  // 如果任何表單欄位無效，提前返回
  if (!validatedFields.success) {
    return {
      status: 'error', // 失敗
      message: '參數資料類型不正確', // route.js 只把這句回給前端
      errors: validatedFields.error.flatten().fieldErrors, // 哪個欄位錯在哪
      payload: {
        data, // 收到的內容放回回傳物件
      },
    }
  }

  // 下面要讀寫資料庫，可能丟錯，所以包在 try 裡
  try {
    // 驗證是否有這個email的未到期的otp
    // findFirst：找第一筆符合條件的資料
    const otp = await prisma.otp.findFirst({
      where: {
        // AND：陣列裡的三個條件要全部成立
        AND: [
          { email: data.email }, // 是這個信箱的
          { token: data.token }, // 驗證碼相同
          { expiredAt: { gte: new Date() } }, // gte＝大於或等於：到期時間在現在之後，代表還沒過期
        ],
      },
    })

    // 驗證otp是否存在
    // !! 把任何值轉成 true 或 false：查到的物件變 true，null 變 false
    const isValid = !!otp

    // 沒查到：驗證碼打錯或已過期
    if (!isValid) {
      return {
        status: 'error', // 失敗
        message: 'otp驗證失敗', // 回給前端的訊息
        payload: { data }, // 收到的內容放回回傳物件
      }
    }

    // 查詢資料庫這email的使用者資料
    const dbUser = await prisma.user.findUnique({
      where: { email: data.email }, // 查詢條件
    })

    // 找不到會員就沒有密碼可以改
    if (!dbUser) {
      return {
        status: 'error', // 失敗
        message: '會員不存在', // 回給前端的訊息
        payload: { data }, // 收到的內容放回回傳物件
      }
    }

    // 產生新的hash密碼
    // 資料庫不存原本的密碼；10 是 saltRounds，數字越大計算越久
    const passwordHash = await bcrypt.hash(data.password, 10)

    // 更新密碼欄位
    const updateUser = await prisma.user.update({
      where: { user_id: dbUser.user_id }, // 要改哪一筆：User 資料表的主鍵是 user_id
      data: { password: passwordHash }, // 要改的欄位與新值（data: 是 Prisma 的參數名稱）
    }) //更新資料庫的欄位

    // 刪除所有這個email的otp
    // 刪掉後同一組驗證碼就不能再用第二次
    await prisma.otp.deleteMany({ where: { email: data.email } })

    // 不回傳密碼，刪除密碼屬性
    // 只拿掉記憶體裡這個物件的屬性，資料庫裡的密碼雜湊還在
    delete updateUser.password

    // 如果user的屬性中有null值，轉換為空字串
    if (updateUser) {
      // 把屬性名稱一個一個放進 key
      for (const key in updateUser) {
        if (updateUser[key] === null) {
          updateUser[key] = '' // null 改成空字串
        }
      }
    }

    return {
      status: 'success', // 成功
      message: '重設會員密碼成功', // 說明文字
      payload: { user: updateUser }, // route.js 會把這個 payload 回給前端
    }
  } catch (error) {
    // 這裡沒有用到 error，也沒有寫 log，所以失敗原因不會留下紀錄
    return {
      status: 'error', // 失敗
      message: '重設會員密碼失敗', // 回給前端的訊息
      payload: { data }, // 收到的內容放回回傳物件
    }
  }
}
