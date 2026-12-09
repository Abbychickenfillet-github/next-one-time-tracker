// ========================================
// 這個檔案只放「資料格式規則」（schema），是我們自己寫的，裡面用外部套件 zod
// - schema 像一張檢查表：列出要有哪些欄位、每個欄位要長什麼樣
// - 這裡只是「寫好檢查表」，什麼都不會執行；要等 service 呼叫 xxxSchema.safeParse(資料) 才真的檢查
// - 檢查結果：通過 → { success: true, data }；不通過 → { success: false, error }
// - 為什麼後端要檢查：任何程式都能對 API 發請求，不能相信前端一定填對
// ========================================
// 從 zod 套件取出 z，下面所有規則都用 z.xxx() 組出來
import { z } from 'zod'

// 登入用的檢查表（services/auth.service.js 的 login 使用）
export const loginSchema = z.object({
  // z.object：傳進來的必須是物件，大括號裡是各欄位的規則；沒列出的多餘欄位不會出現在結果的 data
  // email 欄位：必須是字串，而且要符合 email 格式；格式錯時訊息是「email格式不正確」
  email: z.string().email({ message: 'email格式不正確' }), // email格式，必要
  // password 欄位：必須是字串，至少 8 個字元（min）、最多 30 個字元（max）
  password: z.string().min(8).max(30), // 8-30個字元，必要
})

// 重設密碼用的檢查表（services/auth.service.js 的 resetPassword 使用）
export const resetPasswordSchema = z.object({
  // 規則跟登入的 email 相同
  email: z.string().email({ message: 'email格式不正確' }), // email格式
  // 新密碼的規則，跟登入的 password 相同
  password: z.string().min(8).max(30), // 8-30個字元，必要
  // token 是寄到信箱的驗證碼：必須是字串，長度剛好 6 個字元（length）
  token: z.string().length(6), // 6個字元，必要
})

// firebase google login providerData sample
//
// "providerData": [
//   {
//     "providerId": "google.com",
//     "uid": "109150685961710971645",
//     "displayName": "SI YI",
//     "email": "yisichoco@gmail.com",
//     "phoneNumber": null,
//     "photoURL": "https://lh3.googleusercontent.com/a/AAcHTtdSXCswzIOoPEuOP_k6qaUT6LtSsf0mR-Gted_nuvwm=s96-c"
//   }
// ]
// 上面註解的範例是 Google 登入拿到的資料；下面是它的檢查表（services/google.service.js 使用）
// 每一行的 min(1) 代表不能是空字串，max(50) 代表最多 50 個字元，url() 代表要是網址格式
export const providerDataSchema = z.object({
  providerId: z.string().min(1).max(50), // 1-50個字元，必要
  displayName: z.string().min(1).max(50), // 1-50個字元，必要
  email: z.string().email({ message: 'email格式不正確' }), // email格式，必要
  uid: z.string().min(1).max(50), // 1-50個字元，必要
  photoURL: z.string().url({ message: 'url格式不正確' }), // url格式，必要
})

// LINE 登入導回網站時帶的兩個參數 code 與 state 的檢查表（services/line-login.service.js 使用）
export const lineLoginSchema = z.object({
  code: z.string().min(1).max(50), // 1-50個字元，必要
  state: z.string().min(1).max(50), // 1-50個字元，必要
})
