// 這個檔案放「很多地方共用」的資料格式規則，是我們自己寫的，裡面用外部套件 zod
// 規則的讀法與 safeParse 的用法，見同資料夾 auth.js 開頭的說明
import { z } from 'zod'

// 驗証用的schema，id必須為UUID格式（services/user.service.js 使用）
// 第一個 message：id 不是字串時顯示；第二個 message：是字串但不是 UUID 格式時顯示
export const idSchema = z.object({
  id: z
    .string({ message: 'id資料類型必需為字串' })
    .uuid({ message: 'id格式必須為有效的UUID' }),
})

// 驗証email格式（services/auth.service.js 的 generateOtp 使用：寄驗證碼前先檢查信箱）
// 只有一個欄位 email：必須是字串且符合 email 格式
export const emailSchema = z.object({
  email: z.string().email({ message: 'email格式不正確' }),
})
