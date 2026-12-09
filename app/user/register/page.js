'use client'

/**
 * RegisterPage：註冊頁（網址 /user/register）的函式型元件，三步驟表單
 *
 * 本篇重點 a–f，共 6 個：
 * a. 'use client'：本檔用到 useState、useEffect 與事件處理，所以在瀏覽器端執行（Next.js 的 server／client 邊界宣告）
 * b. 狀態：全部是元件內的 useState，沒有用 zustand；user 存表單值、errors 存各欄錯誤、currentStep 存目前第幾步（1~3）
 *    （專案有裝 zustand 5，但只用在 stores/ 資料夾的計時器：useLapTimerStore、useTimeLogStore、useTrialTimeLogStore）
 * c. 兩個外部 hook：useUserRegister()（services/rest-client/use-user.js）提供 register()；useAuth()（hooks/use-auth.js，React Context）提供 auth
 * d. 送出流程：handleSubmit → validateForm／validatePassword → register(userData) → response.json() → 成功就跳轉 /user/login
 *    （await register 經過哪些檔案、哪一行：見 handleSubmit 裡「await 鏈」那段註解）
 * e. 網路請求在哪：fetch 寫在 services/rest-client/use-fetcher.js（由 SWR 的 useSWRMutation 呼叫）；axios 在 lib/api-axios.js，本頁沒有用 axios
 * f. 已登入者：useEffect 依 auth.isAuth 把人導去 /dashboard
 *
 * 請求怎麼送出去（e 的完整路線）：
 *   register(userData)                      ← services/rest-client/use-user.js 第 172 行（useUserRegister 回傳的函式）
 *   → trigger({ data })                     ← SWR 的 useSWRMutation（use-fetcher.js 的 useMutation）
 *   → mutateFetcher('POST')                 ← use-fetcher.js：把 data 轉成 JSON 字串當 body
 *   → fetchWithRefresh(url, options)        ← use-fetcher.js 第 13 行：真正呼叫 fetch；遇到 401 先換發 token 再重送一次
 *   axios 則用在登入、登出：hooks/use-auth.js 從 lib/api-axios.js 匯入 axios
 */

import { useState, useEffect } from 'react' // useState：元件自己的狀態；useEffect：render 之後執行的副作用
import { useUserRegister } from '@/services/rest-client/use-user' // 提供 register()，送出註冊請求
// 樣式已移至全域 theme-system.scss
import Swal from 'sweetalert2' // 跳出成功／失敗的對話框；Swal.fire() 回傳 Promise，按下按鈕才完成
import Link from 'next/link' // Next.js 的站內連結：換頁時不重新載入整頁
import { useAuth } from '@/hooks/use-auth' // 讀登入狀態（React Context），本頁用來判斷是否已登入
// import { MdOutlineEmail } from 'react-icons/md'
// import Header from '@/components/layout/default-layout/header'
// import MyFooter from '@/components/layout/default-layout/my-footer'
import { AiOutlineEye, AiOutlineEyeInvisible } from 'react-icons/ai' // 眼睛圖示：睜眼＝目前隱藏、可點擊顯示；斜線眼＝目前顯示
import Head from 'next/head' // 設定 <title>；這支檔案在 app/ 資料夾（App Router）裡

// import axios from 'axios' // 已移除，改用 useUserRegister hook
// import { apiBaseUrl } from '@/configs/index.js'
import { Col } from 'react-bootstrap' // Bootstrap 的欄位元件；lg={6} 代表大螢幕佔 12 格中的 6 格
export default function RegisterPage() {
  // register：useUserRegister() 回傳 { register, isMutating, isError } 這個物件，這裡只取 register
  // 物件解構依「屬性名稱」對應，所以這個名字必須和物件的屬性同名（用別名要寫 { register: 別名 }）
  const { register } = useUserRegister()

  // showpassword：密碼欄要不要顯示明文，初始值 false＝不顯示（useState 的參數只在第一次 render 使用，之後被忽略）
  // setShowpassword：它的更新函式，呼叫後 React 重新 render；陣列解構依「位置」對應，兩個名字可以自己取
  // React 官方慣例是 [something, setSomething]，駝峰寫法會是 showPassword／setShowPassword，這裡的拼法也能運作
  const [showpassword, setShowpassword] = useState(false)
  // 確認密碼欄的顯示開關，用法同上
  const [showConfirmpassword, setShowConfirmpassword] = useState(false)

  // auth：useAuth() 回傳物件裡叫 auth 的屬性（hooks/use-auth.js 的 Provider value，Provider 另外也直接給了 isAuth）
  // auth 的內容是 { isAuth, userData, isLoading, hasChecked }；本頁只讀 auth.isAuth
  const { auth } = useAuth()

  // 多步驟表單狀態
  // currentStep：目前第幾步，初始 1；totalSteps：總步數，不會變，所以是一般常數、不用 useState
  const [currentStep, setCurrentStep] = useState(1)
  const totalSteps = 3

  // user：整張表單的欄位值；每個 input 的 value 綁這個物件，onChange 由 handleFieldChange 寫回來
  // agree 是勾選框，所以是布林值；送出前會把 confirmpassword、agree 拿掉再傳給後端
  const [user, setUser] = useState({
    name: '',
    email: '',
    password: '',
    confirmpassword: '',
    phone: '',
    birthdate: '',
    gender: '',
    agree: false,
  })

  // errors：各欄位目前的錯誤訊息，空字串＝沒有錯誤；鍵名與 user 相同（phone、birthdate 沒有驗證，所以沒有）
  const [errors, setErrors] = useState({
    name: '',
    email: '',
    password: '',
    confirmpassword: '',
    gender: '',
    agree: '',
  })

  // submitError：後端回傳失敗時，顯示在表單上方的訊息；空字串＝不顯示
  const [submitError, setSubmitError] = useState('')

  // 步驟導航函數
  /**
   * 前進一步：目前步驟小於總步數才加 1
   */
  const nextStep = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1)
    }
  }

  /**
   * 後退一步：目前步驟大於 1 才減 1
   */
  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1)
    }
  }

  // 步驟驗證函數
  /**
   * 只驗證「目前這一步」的欄位：第 1 步信箱與姓名；第 2 步密碼與確認密碼；第 3 步性別與同意條款
   * @returns {boolean} 全部通過回傳 true；有錯誤時同時用 setErrors 把訊息寫進 errors
   */
  const validateCurrentStep = () => {
    let newErrors = { ...errors }
    let isValid = true

    if (currentStep === 1) {
      // 第一步：基本資訊驗證
      if (!user.email) {
        newErrors.email = '信箱為必填'
        isValid = false
      } else if (!/\S+@\S+\.\S+/.test(user.email)) {
        newErrors.email = '信箱格式不正確'
        isValid = false
      }

      if (user.name && user.name.length > 20) {
        newErrors.name = '姓名不能超過20個字元'
        isValid = false
      }
    } else if (currentStep === 2) {
      // 第二步：密碼驗證
      const passwordErrors = validatePassword(user.password)
      if (passwordErrors.length > 0) {
        newErrors.password = passwordErrors[0]
        isValid = false
      }

      if (!user.confirmpassword) {
        newErrors.confirmpassword = '請再次輸入密碼'
        isValid = false
      } else if (user.confirmpassword !== user.password) {
        newErrors.confirmpassword = '兩次輸入的密碼不一致'
        isValid = false
      }
    } else if (currentStep === 3) {
      // 第三步：其他資訊驗證
      if (
        user.gender &&
        !['female', 'male', 'undisclosed'].includes(user.gender)
      ) {
        newErrors.gender = '請選擇有效的性別'
        isValid = false
      }

      if (!user.agree) {
        newErrors.agree = '請同意網站會員註冊條款'
        isValid = false
      }
    }

    setErrors(newErrors)
    return isValid
  }

  /**
   * 「下一步」按鈕的 onClick：目前步驟驗證通過才呼叫 nextStep
   */
  const handleNext = () => {
    if (validateCurrentStep()) {
      nextStep()
    }
  }

  // 確保密碼符合規則的函式
  /**
   * 檢查密碼有沒有符合 5 條規則：至少 8 字元、大寫、小寫、數字、特殊符號
   * @param {string} password 使用者輸入的密碼
   * @returns {string[]} 沒通過的規則訊息；空陣列＝全部通過
   */
  const validatePassword = (password) => {
    //函式內宣告2個變數
    const rules = {
      minLength: password.length >= 8,
      hasUpperCase: /[A-Z]/.test(password),
      hasLowerCase: /[a-z]/.test(password),
      hasNumber: /\d/.test(password),
      hasSpecialChar: /[!@#$%^&*(),.?":{}|<>]/.test(password),
    }

    const messages = {
      minLength: '密碼至少需要8個字元',
      hasUpperCase: '需要包含大寫字母',
      hasLowerCase: '需要包含小寫字母',
      hasNumber: '需要包含數字',
      hasSpecialChar: '需要包含特殊符號',
    }

    // 函式的返回值
    //  Object.entries() 是產生新的陣列，不會影響到原物件
    return (
      Object.entries(rules)
        .filter(([, valid]) => !valid)
        // !valid 意思是找出值是 false 的規則，也就是找出錯誤沒有依照規則填寫密碼的牴觸項目對嗎
        .map(([rule]) => messages[rule])
    )
    // 用 rule 當作 key 去 messages 物件找對應的訊息
  }

  /**
   * 所有 input、select、checkbox 共用的 onChange：依 name 屬性把值寫進 user 對應的鍵
   * @param {React.ChangeEvent} e 事件物件；e.target 是被改動的那個欄位元素
   * 1. 解構取出該欄位的 name、value、type、checked
   * 2. setUser 裡 [name]: 用變數 name 的值當鍵；checkbox 存 checked（布林），其他欄位存 value
   * 3. 該欄位若有舊的錯誤訊息，使用者一改就清空
   */
  const handleFieldChange = (e) => {
    const { name, value, type, checked } = e.target
    setUser((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))

    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: '',
      }))
    }
  }

  /**
   * 送出前整張表單再驗一次：email 必填且格式正確、密碼 8 字元以上、確認密碼相符、必須勾選同意；name 選填但最多 20 字
   * @returns {boolean} 沒有任何錯誤回傳 true
   */
  const validateForm = () => {
    const newErrors = {}

    // name 欄位為可選填，但如果填寫了需要符合長度限制
    if (user.name && user.name.length > 20) {
      newErrors.name = '姓名不能超過20個字元'
    }

    if (!user.email) {
      newErrors.email = 'Email為必填'
    } else if (!/\S+@\S+\.\S+/.test(user.email)) {
      newErrors.email = '請輸入有效的Email格式'
    }

    if (!user.password) {
      newErrors.password = '密碼為必填'
    } else if (user.password.length < 8) {
      newErrors.password = '密碼長度至少8個字元'
    }

    if (!user.confirmpassword) {
      newErrors.confirmpassword = '確認密碼為必填'
    } else if (user.password !== user.confirmpassword) {
      newErrors.confirmpassword = '密碼與確認密碼不相符'
    }

    if (!user.agree) {
      newErrors.agree = '請先同意會員註冊條款'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  /**
   * 表單 onSubmit 的處理函式（async：裡面有 await）
   * @param {React.FormEvent} e submit 事件；e.preventDefault() 阻止瀏覽器預設的整頁送出
   * 1. validateForm、validatePassword 沒通過就 return，不送請求
   * 2. { confirmpassword, agree, ...userData } = user：把前端專用的兩欄拿掉，其餘欄位收集成 userData
   * 3. register(userData)：用 fetch 以 POST 送到 apiURL + '/users'，回傳 fetch 的 Response；再 await response.json() 取出內容
   * 4. resData.status === 'success'：清空表單、跳出 SweetAlert，再用 window.location.href 導向 /user/login；否則顯示 resData.message
   * 5. catch：網路錯誤或回應不是 JSON 時，顯示 error.message
   */
  const handleSubmit = async (e) => {
    e.preventDefault()

    try {
      setSubmitError('')

      if (!validateForm()) {
        return
      }
      const passwordErrors = validatePassword(user.password)
      if (passwordErrors.length > 0) {
        setErrors((prev) => ({
          ...prev,
          password: passwordErrors[0],
        }))
        return
      }

      // 過濾掉不需要發送到後端的欄位
      // userData 在這一行定義：物件解構把 user 的 confirmpassword、agree 兩個鍵拿出來（不用），
      //   ...userData（其餘屬性）把剩下的 name、email、password、phone、birthdate、gender 收集成一個新物件
      // eslint-disable-next-line no-unused-vars
      const { confirmpassword, agree, ...userData } = user

      // ============================================================
      // await 鏈：下面這一行怎麼一路連到其他檔案（行號查證於 2026-12-09，swr 2.3.6）
      // ============================================================
      // 【往下：呼叫】每一層同步跑到自己的第一個 await 就暫停，並立刻把自己的 Promise 交回上一層
      //  ① 本檔 handleSubmit：await register(userData)
      //     register 是誰：本檔第 42 行 const { register } = useUserRegister() 取出來的函式
      //       useUserRegister 是 services/rest-client/use-user.js 第 149 行 export 的 hook
      //       它回傳 { register, isMutating, isError }，register 是寫在 useUserRegister 裡面的 async 函式（第 172 行）
      //     → handleSubmit 等 register 回傳的 Promise，在這裡暫停；只有 handleSubmit 停，畫面與其他事件照常運作
      //  ② services/rest-client/use-user.js 第 172～176 行，useUserRegister 裡的 register
      //     register = async (data) => await trigger({ data })；data 就是①傳進來的 userData
      //     → 把 userData 包成 { data } 交給 SWR 的 trigger 且執行定義的mutation請求。
      //  ③ node_modules/swr/dist/mutation/index.mjs 原始第 90 行的 trigger（async 函式）
      //     （本機那個檔案已加中文註解，行號變成 trigger 第 114 行、mutate 第 155 行、return data 第 172 行；npm install 後會變回原始行號）
      //     原始第 111 行 await mutate(key, fetcherRef.current(key, { arg }))
      //     → fetcherRef.current 就是 use-fetcher.js 第 121 行的 mutateFetcher('POST')
      //     trigger 從哪來：元件 render 時，use-fetcher.js 第 117 行的 useMutation 已經呼叫 useSWRMutation(url, fetcher)，
      //       把網址和 fetcher 存好、回傳 trigger；那時只是「設定」，沒有送請求。按下「完成註冊」才呼叫 trigger「執行」
      //
      //  ③→④→⑤ 是同一瞬間連續發生的「一層呼叫下一層」，中間沒有等待：
      //     trigger 呼叫 mutateFetcher → mutateFetcher 做好 body、呼叫 fetchWithRefresh → fetchWithRefresh 呼叫 fetch()，請求在這一刻送出
      //     fetch() 立刻回傳 pending 的 Promise，這個 Promise 再一路被交回 ③
      //     Promise 像號碼牌：代表「Response 之後會到」，交回去的時候裡面還是空的，所以上層要用 await 等它
      //  ④ services/rest-client/use-fetcher.js 第 40～96 行 mutateFetcher（這一層沒有 await）
      //     用 JSON.stringify(arg.data) 做出 body，加上 credentials: 'include'
      //     第 89 行 return fetchWithRefresh(...)：直接把 Promise 往上交
      //  ⑤ services/rest-client/use-fetcher.js 第 13～21 行 fetchWithRefresh（async 函式）
      //     第 14 行 await fetch(url, options)：真正送出 HTTP 請求
      //     url＝apiURL + '/users'（use-user.js 第 151 行；apiURL 在 config/client.config.js：開發 http://localhost:3001/api）
      //     如果回 401：await refreshOnce()（lib/auth-refresh.js）換發 token，再送一次 fetch
      //
      // 【伺服器端：同一個 Next.js 專案的 API 路由】
      //  ⑥ app/(api)/api/users/route.js 的 POST
      //     第 11 行 await request.json()：讀出前端送來的 body
      //     第 14 行 await createUser(body)
      //  ⑦ services/user.service.js 第 175 行 createUser
      //     第 218 行 await prisma.user.findFirst：查 email 有沒有重複；重複就回 { status: 'error', message: '會員資料重覆' }
      //     第 236 行 await bcrypt.hash(password, 10)：把密碼雜湊
      //     第 238 行 await prisma.user.create：寫進資料庫
      //     route.js 再用 successResponse／errorResponse 回傳 JSON
      //
      // 【往上：醒來】
      //  「醒來」的白話：某個 async 函式本來停在 await 那一行等待，等到的 Promise 完成後，這個函式從那一行繼續往下執行
      //  伺服器的回應回到瀏覽器後，四個函式由下往上一個接一個繼續執行，每個函式把自己拿到的結果交給上一個函式
      //  順序是 ⑤③②①，也就是「各層 await 拿到結果」的順序：
      //   ⑤ fetchWithRefresh 離 fetch 最近，所以它最先拿到結果；越上層的函式，等的 Promise 越晚完成
      //   ④ mutateFetcher 沒有寫 await，它在送出請求時就已經 return 結束了，沒有停在任何一行，所以之後也不用「繼續執行」
      //   ⑥⑦ route.js 和 user.service.js 在伺服器上執行；它們做完後送回 HTTP 回應，回應到達瀏覽器，⑤ 的 fetch 才算完成
      //  ⑤ fetch 完成，值是 Response → fetchWithRefresh 從第 14 行繼續執行，回傳 Response
      //  ③ mutate 完成，data＝Response → trigger 從原始第 111 行繼續執行，在原始第 126 行 return data
      //     白話：SWR 的 mutate 一直在等 fetcher 的 Promise；Promise 完成後，mutate 把同一個 Response 交回來，trigger 存好狀態再把它回傳
      //  ② trigger 完成 → register 從 await trigger(...) 那一行繼續執行，回傳 Response
      //  ① handleSubmit 從本行繼續執行，response＝Response（還不是 JSON，只有 status、ok、headers 等）
      //
      // 【本檔接下來的兩個 await】
      //  · await response.json()：Response 的內容另外讀完、解析成物件，這是另一個新的 Promise
      //  · await Swal.fire(...)：等使用者按下對話框的按鈕，才繼續跳轉頁面
      //  任何一層的 Promise 若 rejected，await 就在原地丟出錯誤，由下方的 catch 接住
      // ============================================================
      const response = await register(userData)
      // 透過services/rest-client/use-user.js:172-176呼叫一個useUserRegister裡面的register（本檔第 25 行 import useUserRegister、第 42 行解構出 register），此時會傳入userData
      const resData = await response.json()

      if (resData.status === 'success') {
        setUser({
          name: '',
          email: '',
          password: '',
          confirmpassword: '',
          phone: '',
          birthdate: '',
          gender: '',
          agree: false,
        })

        setErrors({})
        setSubmitError('')

        await Swal.fire({
          title: '註冊成功！',
          text: '歡迎加入我們！',
          icon: 'success',
          confirmButtonText: '前往登入',
          confirmButtonColor: '#3085d6',
        })

        // 使用 window.location 進行頁面跳轉到登入頁面
        window.location.href = '/user/login'
      } else {
        await Swal.fire({
          title: '註冊失敗',
          text: resData.message,
          icon: 'error',
          confirmButtonText: '確定',
          confirmButtonColor: '#3085d6',
        })
        setSubmitError(resData.message)
      }
    } catch (error) {
      console.error('註冊請求失敗:', error)
      const errorMessage = error.message || '註冊過程中發生錯誤'

      await Swal.fire({
        title: '註冊失敗',
        text: errorMessage,
        icon: 'error',
        confirmButtonText: '確定',
        confirmButtonColor: '#3085d6',
      })

      setSubmitError(errorMessage)
    }
  }
  // 渲染步驟內容
  /**
   * 依 currentStep 回傳這一步要顯示的欄位（switch 1／2／3）
   * 1 基本資訊（姓名、信箱）；2 密碼設定（密碼、確認密碼，各有顯示／隱藏按鈕）；3 個人資料（手機、生日、性別、同意條款）
   * @returns {JSX.Element|null} 該步驟的 JSX；不在 1~3 回傳 null
   */
  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <>
            {/* 姓名輸入 */}
            <div className="mb-3">
              <label htmlFor="name" className="text-white fw-semibold">
                姓名<span className="text-white-50">(選填)</span>
              </label>
              <input
                type="text"
                id="name"
                name="name"
                className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                value={user.name}
                onChange={handleFieldChange}
                placeholder="請輸入您的姓名 (可選填)"
                maxLength={20}
                style={{
                  backdropFilter: 'blur(10px)',
                  color: 'white',
                }}
              />
              {errors.name && (
                <div className="alert alert-danger py-2 mt-2" role="alert">
                  {errors.name}
                </div>
              )}
            </div>

            <div className="mb-3">
              <label htmlFor="email" className="text-white fw-semibold">
                帳號(信箱)
              </label>
              <input
                type="email"
                id="email"
                name="email"
                className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                value={user.email}
                onChange={handleFieldChange}
                placeholder="請輸入您的信箱"
                required
                style={{
                  backdropFilter: 'blur(10px)',
                  color: 'white',
                }}
              />
              {errors.email && (
                <div className="alert alert-danger py-2 mt-2" role="alert">
                  {errors.email}
                </div>
              )}
            </div>
          </>
        )

      case 2:
        return (
          <>
            {/* 密碼輸入 */}
            <div className="mb-4">
              <label
                htmlFor="password"
                className="form-label text-white fw-semibold"
              >
                密碼
              </label>
              <div className="position-relative">
                {/* type 依 showpassword 切換：true → 'text' 顯示明文；false（初始值）→ 'password' 顯示成圓點 */}
                <input
                  type={showpassword ? 'text' : 'password'}
                  id="password"
                  name="password"
                  value={user.password}
                  onChange={handleFieldChange}
                  className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                  placeholder="請輸入您的密碼"
                  required
                  maxLength={62}
                  style={{
                    backdropFilter: 'blur(10px)',
                    color: 'white',
                  }}
                />
                {/* type="button"：避免在 form 裡被當成送出按鈕；點一下用 setShowpassword 把 showpassword 反過來（false ↔ true） */}
                <button
                  type="button"
                  className="btn position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                  onClick={() => setShowpassword(!showpassword)}
                  style={{ background: 'none', border: 'none' }}
                >
                  {showpassword ? (
                    <AiOutlineEyeInvisible size={20} className="eye-icon" />
                  ) : (
                    <AiOutlineEye size={20} className="eye-icon" />
                  )}
                </button>
              </div>
              {errors.password && (
                <div className="alert alert-danger py-2 mt-2" role="alert">
                  {errors.password}
                </div>
              )}
            </div>

            <div className="mb-3">
              <label htmlFor="confirmpassword" className="text-white">
                確認密碼
              </label>
              <div className="position-relative">
                <input
                  type={showConfirmpassword ? 'text' : 'password'}
                  id="confirmpassword"
                  name="confirmpassword"
                  className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                  value={user.confirmpassword}
                  onChange={handleFieldChange}
                  placeholder="請再次輸入您的密碼"
                  required
                  style={{
                    backdropFilter: 'blur(10px)',
                    color: 'white',
                  }}
                />
                <button
                  type="button"
                  className="btn position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                  onClick={() => setShowConfirmpassword(!showConfirmpassword)}
                  style={{ background: 'none', border: 'none' }}
                  aria-label={
                    showConfirmpassword ? '隱藏確認密碼' : '顯示確認密碼'
                  }
                >
                  {showConfirmpassword ? (
                    <AiOutlineEyeInvisible size={20} className="eye-icon" />
                  ) : (
                    <AiOutlineEye size={20} className="eye-icon" />
                  )}
                </button>
              </div>
              {errors.confirmpassword && (
                <div className="alert alert-danger py-2 mt-2" role="alert">
                  {errors.confirmpassword}
                </div>
              )}
            </div>
          </>
        )

      case 3:
        return (
          <>
            <div className="mb-3">
              <label htmlFor="phone" className="text-white fw-semibold">
                手機<span className="text-white-50">(選填)</span>
              </label>
              <input
                type="tel"
                id="phone"
                name="phone"
                className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                value={user.phone}
                onChange={handleFieldChange}
                placeholder="請輸入您的手機號碼"
                style={{
                  backdropFilter: 'blur(10px)',
                  color: 'white',
                }}
              />
            </div>

            <div className="mb-3">
              <label htmlFor="birthdate" className="text-white fw-semibold">
                生日 <span className="text-white-50">(選填)</span>
              </label>
              <div className="">
                <input
                  type="date"
                  id="birthdate"
                  name="birthdate"
                  className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                  value={user.birthdate}
                  onChange={handleFieldChange}
                  style={{
                    backdropFilter: 'blur(10px)',
                    color: 'white',
                  }}
                />
              </div>
            </div>

            <div className="mb-3">
              <label htmlFor="gender" className="text-white fw-semibold">
                性別 <span className="text-white-50">(選填)</span>
              </label>
              <select
                id="gender"
                name="gender"
                className="form-select form-select-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                value={user.gender}
                onChange={handleFieldChange}
                style={{
                  backdropFilter: 'blur(10px)',
                  color: 'white',
                }}
              >
                <option value="">請選擇性別 (選填)</option>
                <option value="female">女</option>
                <option value="male">男</option>
                <option value="undisclosed">不透漏</option>
              </select>
            </div>

            <div className="mb-3">
              <div className="form-check">
                <input
                  type="checkbox"
                  id="agree"
                  name="agree"
                  checked={user.agree}
                  onChange={handleFieldChange}
                  className="form-check-input"
                />
                <label htmlFor="agree" className="text-white form-check-label">
                  我同意{' '}
                  <a
                    href="/terms"
                    target="_blank"
                    className="text-info text-decoration-underline"
                  >
                    服務條款
                  </a>
                  、{' '}
                  <a
                    href="/return-policy"
                    target="_blank"
                    className="text-info text-decoration-underline"
                  >
                    退換貨政策
                  </a>
                  、{' '}
                  <a
                    href="/privacy-policy"
                    target="_blank"
                    className="text-info text-decoration-underline"
                  >
                    隱私權政策
                  </a>
                </label>
              </div>
              {errors.agree && (
                <div className="alert alert-danger py-2 mt-2" role="alert">
                  {errors.agree}
                </div>
              )}
            </div>
          </>
        )

      default:
        return null
    }
  }

  // 副作用：auth.isAuth 變成 true（已登入）就導向 /dashboard
  // 依賴陣列 [auth.isAuth]：React 用 Object.is 比較每個依賴與上次的值，變了才重新執行（react.dev useEffect）
  useEffect(() => {
    // 如果用戶已登入，重定向到儀表板
    if (auth.isAuth) {
      window.location.href = '/dashboard'
    }
  }, [auth.isAuth])
  return (
    <>
      <Head>
        <title>註冊</title>
      </Head>

      {/* <Header /> */}
      {/* 我想要做一個按鈕來切換主題顏色 */}

      <div className="gradient-bg geometricShape">
        {/* 雲海效果 - 根據當前主題顯示 */}
        <div className="cloud-effect"></div>

        <div className="container-fluid position-relative">
          <div className="row mt-5 align-items-center justify-content-center">
            {/* 左側歡迎區域 */}
            <Col
              lg={6}
              md={12}
              sm={12}
              className="d-flex align-items-center justify-content-center mb-4 mb-lg-0"
            >
              <div
                className="text-center text-lg-start px-4 px-lg-5"
                style={{ zIndex: 100 }}
              >
                <div className="mb-4">
                  <h1
                    className="display-4 fw-bold text-white mb-4"
                    style={{
                      textShadow: '2px 2px 4px rgba(0,0,0,0.3)',
                    }}
                  >
                    歡迎加入我們
                  </h1>
                  <div
                    className="bg-white bg-opacity-10 backdrop-blur-sm rounded-4 p-4 p-md-5 border border-white border-opacity-25"
                    style={{
                      boxShadow: '0 8px 32px rgba(0,0,0,0.1)',
                    }}
                  >
                    <div className="mb-3">
                      <h3 className="text-white fw-semibold mb-3">
                        <span className="d-inline-block me-2">💭</span>
                        就算是I人
                      </h3>
                      <p
                        className="text-white fs-5 lh-lg mb-0"
                        style={{ opacity: 0.95 }}
                      >
                        這邊也能接納您所有的心情活動狀態，
                        <br />
                        並給予您想聽到的回饋
                      </p>
                    </div>
                    <div className="mt-4 pt-3 border-top border-white border-opacity-25">
                      <p className="text-white-50 small mb-0">
                        ✨ any time, any thought, sharing everything you want
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Col>

            {/* 右側註冊表單 */}
            <Col
              lg={6}
              md={9}
              sm={10}
              className="d-flex align-items-center justify-content-center"
            >
              <div
                className="bg-transparent backdrop-blur-sm rounded-4 p-4 p-md-5 border border-white border-opacity-25 w-75"
                style={{ zIndex: 100 }}
              >
                {/* 頁籤切換 */}
                <div className="d-flex justify-content-center mb-4">
                  <div className="btn-group" role="group">
                    <Link
                      href="/user/login"
                      className="btn btn-outline-light px-4 py-2"
                    >
                      登入
                    </Link>
                    <Link
                      href="/user/register"
                      className="btn btn-outline-light active px-4 py-2"
                    >
                      註冊
                    </Link>
                  </div>
                </div>

                {/* 步驟指示器：[1, 2, 3].map 畫出三個圓圈；currentStep >= step 的圓圈用主色（已到過），其餘灰色；圓圈之間的短線在 currentStep > step 時變主色 */}
                <div className="d-flex justify-content-center mb-4">
                  <div className="d-flex align-items-center">
                    {[1, 2, 3].map((step) => (
                      <div key={step} className="d-flex align-items-center">
                        <div
                          className={`rounded-circle d-flex align-items-center justify-content-center ${
                            currentStep >= step
                              ? 'bg-primary text-white'
                              : 'bg-secondary text-white'
                          }`}
                          style={{
                            width: '30px',
                            height: '30px',
                            fontSize: '14px',
                          }}
                        >
                          {step}
                        </div>
                        {step < 3 && (
                          <div
                            className={`mx-2 ${
                              currentStep > step
                                ? 'text-primary'
                                : 'text-secondary'
                            }`}
                            style={{ width: '30px', height: '2px' }}
                          >
                            <div
                              className={`h-100 ${
                                currentStep > step
                                  ? 'bg-primary'
                                  : 'bg-secondary'
                              }`}
                            ></div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* 步驟標題 */}
                <div className="text-center mb-4">
                  <h5 className="text-white">
                    {currentStep === 1 && '基本資訊'}
                    {currentStep === 2 && '密碼設定'}
                    {currentStep === 3 && '個人資料'}
                  </h5>
                </div>

                {/* 錯誤訊息 */}
                {submitError && (
                  <div className="alert alert-danger py-2 mb-4" role="alert">
                    <i className="bi bi-exclamation-triangle me-2"></i>
                    {submitError}
                  </div>
                )}

                {/* 註冊表單：onSubmit 交給 handleSubmit；noValidate 關掉瀏覽器內建的欄位檢查，改用本檔的 validateForm 顯示中文錯誤 */}
                <form
                  onSubmit={handleSubmit}
                  className="needs-validation"
                  noValidate
                >
                  {/* 步驟內容 */}
                  {renderStepContent()}

                  {/* 步驟導航按鈕：第 1 步把「上一步」設成 invisible（隱藏但保留位置，右邊按鈕不會跑位）；
                      還沒到最後一步時顯示 type="button" 的「下一步」，最後一步才換成 type="submit" 的「完成註冊」，按下才觸發 onSubmit */}
                  <div className="d-flex justify-content-between mt-4">
                    <button
                      type="button"
                      className={`btn btn-outline-light px-4 py-2 ${
                        currentStep === 1 ? 'invisible' : ''
                      }`}
                      onClick={prevStep}
                    >
                      上一步
                    </button>

                    {currentStep < totalSteps ? (
                      <button
                        type="button"
                        className="btn theme-button px-4 py-2"
                        onClick={handleNext}
                        style={{
                          borderRadius: '12px',
                        }}
                      >
                        下一步
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="btn theme-button px-4 py-2"
                        style={{
                          borderRadius: '12px',
                        }}
                      >
                        完成註冊
                      </button>
                    )}
                  </div>
                </form>

                {/* 登入提示 */}
                <div className="text-center mt-4">
                  <span className="text-white-50">已經有帳號？</span>
                  <Link
                    href="/user/login"
                    className="text-white text-decoration-none ms-1 fw-semibold"
                  >
                    立即登入
                  </Link>
                </div>
              </div>
            </Col>
          </div>
        </div>
      </div>

      {/* <MyFooter /> */}

      {/* styled-jsx：反引號裡是一般 CSS 字串，只作用在這個元件；字串裡的註解要用 CSS 的斜線星號寫法，不能再包一層 JSX 的大括號 */}
      <style jsx>{`
        .hover-text-white:hover {
          color: white !important;
        }

        .form-control:focus {
          background-color: rgba(255, 255, 255, 0.15) !important;
          border-color: #e0b0ff !important;
          box-shadow: 0 0 0 0.2rem rgba(224, 176, 255, 0.25) !important;
        }

        /* Placeholder styling fix - CSS selector specificity was not high enough */
        /* The global styles in globals.scss were overriding the placeholder color */
        /* Using ID selectors and type selectors to increase CSS specificity */
        /* 最強制的 placeholder 樣式 - 使用更高優先級 */
        #name.form-control::placeholder,
        #email.form-control::placeholder,
        #password.form-control::placeholder,
        #confirmpassword.form-control::placeholder,
        #phone.form-control::placeholder,
        #birthdate.form-control::placeholder,
        input#name.form-control::placeholder,
        input#email.form-control::placeholder,
        input#password.form-control::placeholder,
        input#confirmpassword.form-control::placeholder,
        input#phone.form-control::placeholder,
        input#birthdate.form-control::placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        /* webkit 瀏覽器（Chrome、Safari 舊版）的 placeholder 前綴寫法 */
        #name.form-control::-webkit-input-placeholder,
        #email.form-control::-webkit-input-placeholder,
        #password.form-control::-webkit-input-placeholder,
        #confirmpassword.form-control::-webkit-input-placeholder,
        #phone.form-control::-webkit-input-placeholder,
        #birthdate.form-control::-webkit-input-placeholder,
        input#name.form-control::-webkit-input-placeholder,
        input#email.form-control::-webkit-input-placeholder,
        input#password.form-control::-webkit-input-placeholder,
        input#confirmpassword.form-control::-webkit-input-placeholder,
        input#phone.form-control::-webkit-input-placeholder,
        input#birthdate.form-control::-webkit-input-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        #name.form-control::-moz-placeholder,
        #email.form-control::-moz-placeholder,
        #password.form-control::-moz-placeholder,
        #confirmpassword.form-control::-moz-placeholder,
        #phone.form-control::-moz-placeholder,
        #birthdate.form-control::-moz-placeholder,
        input#name.form-control::-moz-placeholder,
        input#email.form-control::-moz-placeholder,
        input#password.form-control::-moz-placeholder,
        input#confirmpassword.form-control::-moz-placeholder,
        input#phone.form-control::-moz-placeholder,
        input#birthdate.form-control::-moz-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        /* 通用 placeholder 樣式 */
        input.form-control::placeholder,
        input.form-control::-webkit-input-placeholder,
        input.form-control::-moz-placeholder,
        input.form-control:-ms-input-placeholder,
        input.form-control:-moz-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        input[type='text'].form-control::placeholder,
        input[type='email'].form-control::placeholder,
        input[type='password'].form-control::placeholder,
        input[type='tel'].form-control::placeholder,
        input[type='date'].form-control::placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        input[type='text'].form-control::-webkit-input-placeholder,
        input[type='email'].form-control::-webkit-input-placeholder,
        input[type='password'].form-control::-webkit-input-placeholder,
        input[type='tel'].form-control::-webkit-input-placeholder,
        input[type='date'].form-control::-webkit-input-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        input[type='text'].form-control::-moz-placeholder,
        input[type='email'].form-control::-moz-placeholder,
        input[type='password'].form-control::-moz-placeholder,
        input[type='tel'].form-control::-moz-placeholder,
        input[type='date'].form-control::-moz-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }

        .btn-outline-light.active {
          background-color: rgba(255, 255, 255, 0.2) !important;
          border-color: rgba(255, 255, 255, 0.5) !important;
        }

        .btn-outline-light:hover {
          background-color: rgba(255, 255, 255, 0.1) !important;
          border-color: rgba(255, 255, 255, 0.3) !important;
        }

        @media (max-width: 768px) {
          .display-4 {
            font-size: 2rem !important;
          }
          .display-3 {
            font-size: 2.5rem !important;
          }
        }
      `}</style>
    </>
  )
}
