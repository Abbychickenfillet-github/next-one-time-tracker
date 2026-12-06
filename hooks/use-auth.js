import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react'
import { useRouter, usePathname } from 'next/navigation'
import axios from '@/lib/api-axios'
import { getApiErrorMessage } from '@/lib/api-error' // 從 axios 錯誤取出後端回的 message
import { useTimeLogStore } from '@/stores/useTimeLogStore'
import { useTrialTimeLogStore } from '@/stores/useTrialTimeLogStore'
// 這邊引入是為了清空TimeLog相關狀態，避免下一個用戶看到上一個用戶的數據
// import { getFavs } from '@/services/user'

// ========================================
// 🔐 認證上下文 (Authentication Context)
// ========================================
// 這個 Context 用於在整個應用中共享用戶的認證狀態
// 包括：是否已登入、用戶數據、登入/登出函數等
const AuthContext = createContext()

// ========================================
// 🎯 初始用戶數據結構
// ========================================
// 定義用戶數據的默認值，確保數據結構一致
const initUserData = {
  user_id: 0, // 用戶ID，0表示未登入
  name: '', // 用戶姓名
  password: '', // 密碼（前端不存儲明文密碼）
  gender: '', // 性別
  birthdate: '', // 生日
  phone: '', // 手機號碼
  email: '', // 郵箱地址
  country: '', // 國家
  city: '', // 城市
  district: '', // 區域
  road_name: '', // 道路名稱
  detailed_address: '', // 詳細地址
  image_pathname: '', // 頭像路徑
  remarks: '', // 備註
  level: 0, // 用戶等級
  google_uid: null, // Google登入ID
  line_uid: null, // Line登入ID
  photo_url: '', // 照片URL
  iat: '', // 令牌簽發時間
  exp: '', // 令牌過期時間
}

// ========================================
// 🏠 主組件：AuthProvider
// ========================================
// 這個組件包裝整個應用，提供認證相關的狀態和函數
export const AuthProvider = ({ children }) => {
  // ========================================
  // 📊 狀態管理
  // ========================================
  // auth: 存儲用戶的認證狀態和用戶數據
  // isLoading: 表示是否正在檢查認證狀態
  const [auth, setAuth] = useState({
    isAuth: false, // 是否已認證（登入）
    userData: initUserData, // 用戶數據
    isLoading: true, // 是否正在加載（檢查認證狀態）
    hasChecked: false, // 新增：標記是否已經檢查過認證
  })

  // ========================================
  // 🚀 路由相關
  // ========================================
  const router = useRouter()
  const pathname = usePathname()

  // 登入頁面路由
  const loginRoute = '/user/login'

  // 受保護的路由（需要登入才能訪問）
  const protectedRoutes = useMemo(
    () => ['/dashboard', '/coupon/coupon-user'],
    []
  )

  // 已登入用戶不能訪問的路由（需要先登出）
  const loggedInBlockedRoutes = useMemo(
    () => ['/user/login', '/user/register'],
    []
  )

  // ========================================
  // 🔑 登入函數
  // ========================================
  // 功能：處理用戶登入
  // 參數：email（郵箱）、password（密碼）
  // useCallback：把函式「記憶」起來，deps(這裡是 [router])沒變就回傳同一個函式參考(same reference)。
  // 意義：此函式會透過 Context value 傳給一堆子組件，參考穩定可減少不必要的 re-render；
  // 對下面的 handleCheckAuth 更關鍵——它被放進 useEffect 的 deps，參考不穩就會每次 render 都重跑 → 無限迴圈。
  const login = useCallback(
    async (email, password) => {
      try {
        console.log('🚀 前端開始登入請求...')
        console.log('📧 登入 email:', email)
        console.log('🔑 登入 password:', password ? '[已隱藏]' : '未提供')

        // 向後端發送登入請求，axios是2014年Matt Zabriskie 發布的promise-based HTTP client (瀏覽器跟NodeJS都可以跑)
        const response = await axios.post('/auth/local/login', {
          email,
          password,
        })

        console.log('Response status:', response.status)
        console.log('Response data:', response.data)

        // 解析響應數據
        const result = response.data
        console.log('API 回應結果:', result)
        console.log('Response headers:', response.headers)

        // 檢查登入是否成功
        if (result.status === 'success') {
          console.log('✅ 前端登入成功，設定狀態...')

          // 登入成功後，直接設置認證狀態
          // prev是React傳進來的最新state, 你return新的state
          // 「沒看到 return」是因為箭頭函式 (prev) => ({ ... }) 用「小括號包大括號」= 隱式 return 這個物件，
          // 那個物件就是回傳的新 state；跟第 318 行那個 return（提早結束函式的 early return）無關。
          setAuth((prev) => ({
            ...prev,
            isAuth: true,
            userData: result.data?.user || prev.userData,
            isLoading: false,
            hasChecked: true,
          }))

          console.log('🔄 登入成功，跳轉到 dashboard...')
          router.replace('/dashboard') // 跳轉到儀表板
        } else {
          // 登入失敗時拋出錯誤，讓上層 catch 可以處理並顯示 Swal
          const errorMessage = result.message || '登入失敗，請檢查帳號密碼'
          console.error('登入失敗:', errorMessage)
          throw new Error(errorMessage)
        }
      } catch (error) {
        console.error('登入錯誤：', error)
        // axios 遇到 401／400／500 會 reject，error.message 只是英文的
        // 「Request failed with status code 401」；使用者要看的「密碼錯誤」在 error.response.data.message
        const message = getApiErrorMessage(error, '登入失敗，請檢查帳號密碼')
        console.error('錯誤詳情:', message)
        // 重新拋出錯誤（message 換成後端給的字，cause 保留原始 axios 錯誤供除錯），讓上層可以處理
        throw new Error(message, { cause: error })
      }
    },
    [router]
  ) // 依賴 router

  // ========================================
  // 🧹 清除認證狀態函數
  // ========================================
  // 功能：將認證狀態重置為未登入狀態
  const clearAuthState = useCallback(() => {
    setAuth({
      isAuth: false, // 設置為未登入
      userData: initUserData, // 重置用戶數據為初始值
      isLoading: false, // 設置加載狀態為false
      hasChecked: true, // 標記已檢查
    })
  }, []) // 空依賴數組

  // ========================================
  // 🚪 登出函數
  // ========================================
  // 功能：處理用戶登出
  const logout = useCallback(async () => {
    try {
      console.log('🚪 開始登出流程...')

      // 先清除本地認證狀態
      clearAuthState()

      // 清除與 TimeLog 相關的 localStorage（避免帳號切換資料殘留）
      try {
        // 活動/步驟（正式版）
        localStorage.removeItem('timelog-storage')
        // 活動/步驟（試用版）
        localStorage.removeItem('trial-timelog-storage')
        // 立即清空記憶體內的 Zustand store，避免在單頁導覽時殘留舊狀態
        try {
          const timeLogState = useTimeLogStore.getState()
          const trialState = useTrialTimeLogStore.getState()
          timeLogState.reset && timeLogState.reset()
          trialState.reset && trialState.reset()
        } catch (err) {
          console.warn('Zustand timelog reset failed, ignore.', err)
        }
        // eslint-disable-next-line no-unused-vars
      } catch (e) {
        // 在隱私模式或禁用 storage 時可能拋錯，忽略即可
        console.warn('清除 timelog localStorage 失敗或無權限，已忽略。')
      }

      // 注意：這裡不能用 document.cookie 清除 ACCESS_TOKEN／REFRESH_TOKEN。
      // 兩顆都是 httpOnly cookie，JavaScript 讀不到也刪不掉（瀏覽器會忽略這類寫入，issue #20）。
      // 清除由後端負責：下面的 /auth/local/logout 會用 Set-Cookie 刪掉它們，
      // 並在資料庫把 Refresh Token 標記為作廢。

      // 向後端發送登出請求
      const response = await axios.post('/auth/local/logout')

      console.log('📡 後端登出回應:', response.status)

      // 如果後端成功，顯示成功訊息
      if (response.status === 200) {
        const result = response.data
        if (result.status === 'success') {
          console.log('✅ 登出成功')
        }
      }
    } catch (error) {
      console.error('登出錯誤:', error)
    } finally {
      // finally確保無論成功或失敗，資料庫連線都會被正確關閉，避免記憶體洩漏與連線池耗盡
      // 無論如何都跳轉到登入頁面（只跳轉一次）
      console.log('🔄 跳轉到登入頁面...')
      router.replace('/user/login')
    }
  }, [clearAuthState, router]) // 依賴 clearAuthState 和 router

  // ========================================
  // ⏳ 等待認證狀態更新函數
  // ========================================
  // 功能：等待認證狀態更新完成 (未使用)
  // const _waitForAuthUpdate = useCallback(() => {
  //   return new Promise((resolve) => {
  //     const checkAuth = () => {
  //       if (auth.hasChecked) {
  //         resolve()
  //       } else {
  //         setTimeout(checkAuth, 50)
  //       }
  //     }
  //     checkAuth()
  //   })
  // }, [auth.hasChecked])

  // ========================================
  // 🔍 檢查認證狀態函數 (使用 useCallback 避免無限循環)
  // ========================================
  // 功能：檢查用戶是否仍然保持登入狀態
  // 每次重新訪問網站或刷新頁面時都會執行

  // ========================================
  // 📍 handleCheckAuth 使用情況分析
  // ========================================
  //
  // 🎯 1. 在 use-auth.js 內部使用：
  //    - 第292行：在 AuthContext.Provider 中提供給子組件
  //    - 作為 Context 值的一部分，供外部組件調用
  //
  // 🌐 2. 在外部檔案中的使用情況：
  //    - 目前沒有直接調用 handleCheckAuth 的組件
  //    - 大部分組件都是通過 useAuth() 獲取 auth 狀態
  //
  // 🔗 3. 調用 auth 路由的組件：
  //    - 登入頁面：/pages/user/login.js (使用 login 函數)
  //    - 註冊頁面：/pages/user/register.js (使用 auth 狀態)
  //    - 儀表板：/pages/dashboard/index.js (使用 auth 狀態)
  //    - 購物車：/pages/cart/index.js (使用 auth 狀態)
  //    - 部落格：/pages/blog/**/*.js (使用 auth 狀態)
  //    - 產品頁：/pages/product/[pid].js (使用 auth 狀態)
  //    - 群組管理：/components/group/GroupManagement.js (使用 auth 狀態)
  //    - 優惠券：/components/coupon/**/*.js (使用 auth 狀態)
  //
  // 📊 4. 使用 useAuth() 的組件統計：
  //    - 總計約 30+ 個組件使用 useAuth()
  //    - 主要用於檢查用戶登入狀態 (auth.isAuth)
  //    - 獲取用戶數據 (auth.userData)
  //    - 執行登入/登出操作 (login/logout 函數)
  //
  // ⚠️ 5. 注意事項：
  //    - handleCheckAuth 主要用於頁面刷新後的認證狀態檢查
  //    - 大部分組件不需要直接調用此函數
  //    - 組件只需要使用 useAuth() 獲取當前狀態即可
  //
  const handleCheckAuth = useCallback(async () => {
    // 如果已經檢查過且不在載入中，直接返回
    if (auth.hasChecked && !auth.isLoading) {
      return
    }

    try {
      // 不在前端讀 cookie 判斷登入（issue #20）：
      // ACCESS_TOKEN 是 httpOnly cookie，JavaScript 的 document.cookie 看不到它，
      // 用 document.cookie.includes('ACCESS_TOKEN') 判斷恆為 false，會把「已登入」誤判成未登入。
      // 正確做法是直接問後端：同源請求時瀏覽器會自動帶上 httpOnly cookie，由後端驗證簽章後回覆。
      // Access Token（15 分鐘）過期時，axios 的回應攔截器會自動呼叫 /auth/refresh 換發，再重送這個請求。
      const response = await axios.get('/auth/verify')

      if (response.status === 200) {
        const result = response.data
        if (result.status === 'success') {
          // 後端確認 token 有效：設置為已登入狀態
          setAuth((prev) => ({
            ...prev,
            isAuth: true,
            userData: result.data?.user || prev.userData,
            isLoading: false,
            hasChecked: true,
          }))

          // 如果已登入但當前在登入/註冊頁面，跳轉到 dashboard
          if (loggedInBlockedRoutes.includes(pathname)) {
            router.push('/dashboard')
          }
        } else {
          throw new Error(result.message || 'Token 驗證失敗')
        }
      } else {
        throw new Error(`Token 驗證失敗: ${response.status}`)
      }
    } catch (error) {
      // 沒登入，或 Access Token 與 Refresh Token 都失效時，後端回 401，
      // axios 對非 2xx 的回應會丟出錯誤，所以會來到這裡，視為未登入。
      // 不需要在前端清除 cookie：httpOnly cookie 前端本來就刪不掉，過期與清除由後端負責。
      console.warn(
        '檢查認證失敗（視為未登入）:',
        error?.response?.status ?? error?.message
      )
      setAuth((prev) => ({
        ...prev,
        isAuth: false,
        isLoading: false,
        hasChecked: true,
      }))

      // 如果在受保護路由，跳轉到登入頁面
      if (protectedRoutes.includes(pathname)) {
        router.push(loginRoute)
      }
    }
  }, [
    auth.hasChecked,
    auth.isLoading,
    pathname,
    router,
    protectedRoutes,
    loggedInBlockedRoutes,
    loginRoute,
  ])

  // ========================================
  // 🔄 狀態變化監聽器
  // ========================================
  // 🚀 頁面載入時立即檢查認證狀態
  useEffect(() => {
    // 一進入主頁就向後端確認是否已登入（不在前端讀 cookie，原因見 handleCheckAuth）
    handleCheckAuth()
  }, [handleCheckAuth]) // 依賴 handleCheckAuth

  // ========================================
  // 📤 返回 Context Provider
  // ========================================
  // 將認證相關的狀態和函數提供給子組件使用 
  // AuthConext是來自react的createContext
  return (
    <AuthContext.Provider
      value={{
        auth, // 認證狀態和用戶數據
        user: auth.userData, // 用戶數據（從 auth.userData 中提取）
        isAuth: auth.isAuth, // 認證狀態（從 auth.isAuth 中提取）
        login, // 登入函數
        logout, // 登出函數
        setAuth, // 設置認證狀態的函數
        handleCheckAuth, // 檢查認證狀態的函數
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// ========================================
// 🎣 自定義 Hook：useAuth
// ========================================
// 功能：讓組件能夠訪問認證相關的狀態和函數
// 使用方式：const { auth, login, logout } = useAuth()
export const useAuth = () => useContext(AuthContext)
