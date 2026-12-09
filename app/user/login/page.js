'use client'
import React, { useState, useEffect } from 'react'
// 樣式已移至全域 globals.scss
import Swal from 'sweetalert2'
// import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { MdOutlineEmail } from 'react-icons/md'
// import Header from '@/components/timelog/Header'
// import MyFooter from '@/components/layout/default-layout/my-footer'
import { AiOutlineEye, AiOutlineEyeInvisible } from 'react-icons/ai'
import { useLoader } from '@/hooks/use-loader'
import Head from 'next/head'
import GlowingText from '@/components/glowing-text/glowing-text'
import { Col } from 'react-bootstrap'

export default function LogIn() {
  const [showpassword, setShowpassword] = useState(false)
  const router = useRouter()
  const { login, auth, isAuth } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({ error: ' ' })
  const { showLoader, hideLoader } = useLoader()
  const [justLoggedIn, setJustLoggedIn] = useState(false)

  const handleSubmit = async (e) => {
    // 1. 擋掉瀏覽器預設的送出（e.preventDefault）
    //    純 HTML 表單（不寫 JS）：按下送出，瀏覽器會「離開目前頁面、跳到 action 網址」把整頁換掉，
    //    也就是整頁重新載入。method 預設是 GET，欄位會被接在網址後面（?email=...&password=...），
    //    密碼會留在網址與瀏覽紀錄裡；而且頁面一換，React 的 state、Swal 彈窗、loader 全部歸零。
    //    改用 JS 送出：先 preventDefault 取消這個預設跳頁，頁面留在原地，再用 axios 在背景把資料送給 API，
    //    等回應回來後由 JS 決定要顯示什麼（Swal 提示、router.replace 跳轉）。
    //    也就是「用 JS 接手送出」＝「不重新整理頁面」，下面所有 showLoader、Swal 都靠這點才看得到。
    //    MDN「Using FormData Objects」的範例同樣是 submit 事件裡先 preventDefault 再 fetch
    e.preventDefault()

    // 2. e.target = 「事件最初發生的那個元素」。submit 事件發生在 <form> 上，所以 e.target 就是這個 <form>
    //    new FormData(form) 會把表單裡「有 name 屬性」的欄位一次打包(bundle)（此頁是 name="email"、name="password"）
    //    FormData 是什麼（MDN）：把表單欄位的 name / value 建成 key/value 配對的集合，
    //    可交給 fetch()、XMLHttpRequest.send()、navigator.sendBeacon() 送出；
    //    送出時用的是跟表單 enctype="multipart/form-data" 相同的格式（欄位用 boundary 分隔，可以夾檔案）
    //    - 只收「有 name 屬性」的欄位，被 disabled 的欄位或 fieldset 不會收進來（MDN）
    //    - 讀值用 formData.get('email')：回傳該 key 的第一個值
    //    - 送出時 Content-Type（含 boundary）由瀏覽器自動設定，自己手寫反而會讓 boundary 消失（MDN）
    //    - 本頁只用到它的「讀值」功能：下面把值取出，再交給 login() 用 axios 以 JSON 送出，
    //      並沒有把 FormData 本身送出去，所以這頁不會出現 multipart/form-data
    //      （這也是這裡只簡單帶過的原因；要上傳檔案、或欄位很多想直接整包送出時，才會把 formData 直接當 body）
    //    - 重要性：不用為每個欄位各寫一個 state 或 ref，欄位多了也只有這一行
    //    - 傳進去的必須是 <form> 元素；若這個函式改掛在按鈕的 onClick，e.target 可能是按鈕或按鈕裡的 icon，
    //      new FormData(按鈕) 會直接丟 TypeError。想確保拿到「掛 handler 的那個元素」用 e.currentTarget
    //    - 為什麼這行寫在 await 之前（本函式第一個 await 是下面的 login）：
    //      a. login() 要拿 formData 的值當參數，所以呼叫前就得建好
    //      b. FormData 記的是「建立當下」的欄位值，之後使用者再改輸入框，formData 裡的值不會跟著變
    //      c. 若改用 e.currentTarget 要注意：async 函式碰到 await 會先回傳，React 接著把
    //         e.currentTarget 設成 null，await 之後才讀會拿到 null。本行用的 e.target 不會被清掉。
    //      用事件循環的角度來說：同步階段是從使用者點擊元素，瀏覽器觸發事件，Reaac的事件系統開始執行我的onClick handler，在這個同步的執行當下，SyntheticEvent物件是有效的，e.currentTarget指向目前正在處理事件的元素。如果在onClick裡面寫了setTimeout或await這些非同步回呼不會立刻跑，而是交給Web API/Prmosie機制，等時間到或Promise resolved之後才排進task queue。等待事件迴圈搬進call stack。
    //      上一行的筆記有三處要更正（原文保留，更正寫在這裡）：
    //      1) 這個函式掛在 <form onSubmit={handleSubmit}>，不是 onClick；本頁唯一的 onClick 是密碼的眼睛按鈕
    //      2) await 後面的程式、Promise 的回呼排進 microtask queue；setTimeout 的回呼才排進 task queue
    //      3) 跟 event pooling 無關。event pooling 是 React 16 以前「事件處理完就清空並重複使用事件物件」的做法，
    //         React 17 已經移除。本專案是 React 19，await 之後 e 還能讀（e.target 仍在），只有 e.currentTarget 是 null，
    //         原因是事件派送結束了；不用 React 的原生 DOM 事件也一樣
    const formData = new FormData(e.target)

    // 3. showLoader()：下面的 login 要等網路與資料庫（await），這段時間畫面不能沒反應
    //    - 讓使用者知道「有在送」，不會以為沒點到而重複點擊，送出兩次登入請求
    //    - 順序：先 preventDefault、先讀完 formData，最後才顯示載入畫面，因為這三件都在 await 之前同步完成
    //      （FormData 不依賴 loader，所以放在 showLoader 前後都讀得到值，這是慣例，不是必須）
    //    - 一定要成對：關掉的 hideLoader() 寫在下面的 finally，成功失敗都會執行，否則出錯時畫面會永遠卡在載入
    showLoader() // 開始載入時顯示

    try {
      // 直接調用 useAuth 的 login 函數，它會處理所有的登入邏輯
      // formData 是瀏覽器內建的 Web API 物件（MDN：FormData），不是 zod 套件提供的：
      //   - 它是上面 new FormData(e.target) 建立的，檔案裡沒有 import，因為它是全域物件
      //   - zod 在本專案是後端驗證資料格式用的（services/definitions/auth.js 的 loginSchema），跟這裡的 FormData 無關
      // formData.get('email')：取出 key 是 'email' 的值（MDN：FormData.get(name) 回傳該 key 的第一個值）
      //   - key 來自表單欄位的 name 屬性：這頁 JSX 裡的 <input name="email"> 與 <input name="password">
      //   - 取到的是使用者輸入的字串（key 是欄位的 name，值是使用者輸入的內容，兩個不要搞混）
      //   - 找不到這個 name 的欄位時回傳 null（MDN），null 送到後端會被 loginSchema 擋下，回 400
      // await：login 是 async 函式，等它跑完才往下；失敗時 login 會丟錯，由下面的 catch 接住
      // 參數順序是 login(email, password)，對應 hooks/use-auth.js 的 login 函數
      await login(formData.get('email'), formData.get('password'))

      // 只有在真正成功時才顯示成功訊息
      if (isAuth) {
        console.log('登入成功，auth 狀態:', auth)
        setJustLoggedIn(true)

        // 顯示詳細的登入成功訊息，等待用戶關閉後再跳轉
        await Swal.fire({
          title: '🎉 登入成功！',
          html: `
            <div style="text-align: left; font-size: 14px;">
              <p><strong>🔐 JWT Token:</strong> 已設置並存儲在 Cookie 中</p>
              <p><strong>🍪 Cookie:</strong> ACCESS_TOKEN 已創建</p>
              <p><strong>📱 Session:</strong> 用戶會話已建立</p>
              <p><strong>🎫 Access Token:</strong> 有效期 3 天</p>
              <hr style="margin: 10px 0;">
              <p><strong>👤 用戶資訊:</strong></p>
              <p>• Email: ${formData.get('email')}</p>
              <p>• 認證狀態: 已登入</p>
              <p>• 即將跳轉到 Dashboard</p>
            </div>
          `,
          icon: 'success',
          confirmButtonText: '前往 Dashboard',
          confirmButtonColor: '#28a745',
          timer: 3000,
          timerProgressBar: true,
          showConfirmButton: true,
        })

        router.replace('/dashboard')
      }
    } catch (error) {
      console.error('登入失敗:', error)
      setErrors({
        message: error.message || '登入失敗，請檢查帳號密碼',
      })
      Swal.fire({
        title: '❌ 登入失敗',
        text: error.message || '請檢查帳號密碼是否正確',
        icon: 'error',
        confirmButtonText: '確定',
        confirmButtonColor: '#dc3545',
      })
    } finally {
      // finally確保無論成功或失敗，資料庫連線都會被正確關閉，避免記憶體洩漏與連線池耗盡
      hideLoader() // 不管成功失敗都要關閉 loader。不用寫$disconnect()因為由框架共同管理
    }
  }

  useEffect(() => {
    // 如果認證檢查還沒完成，不執行跳轉
    if (!auth.hasChecked) {
      console.log('Login 頁面: 認證檢查中...', auth)
      return
    }

    // 如果用戶已登入，重定向到儀表板
    console.log('Login 頁面 auth 狀態:', auth) // 加入 debug
    if (isAuth && !justLoggedIn) {
      // 使用 replace 而不是 push，避免歷史記錄問題
      router.replace('/dashboard')
      console.log('用戶已登入，跳轉到 dashboard')
      return
    }
  }, [isAuth, auth?.hasChecked, router, auth, justLoggedIn])
  return (
    <>
      <Head>
        <title>登入</title>
      </Head>
      <div className="gradient-bg ">
        {/* 雲海效果 - 根據當前主題顯示 */}
        <div className="cloud-effect"></div>

        <div className="container-fluid position-relative geometricShape">
          <div className="mt-5 row align-items-center justify-content-center">
            {/* 左側歡迎區域 */}
            <Col lg={7} className="mb-5 mb-lg-0">
              <div className="text-center text-lg-start position-relative m-0 d-flex flex-column justify-content-center">
                {/* 背景圖片 - 先不放因為會導致畫面有點雜亂*/}
                {/* <Image
                  src="/7-Reasons-To-Keep-Jade-Plant-At-Your-Entrance.jpg"
                  alt="背景圖片"
                  fill
                  style={{
                    objectFit: 'cover',
                    opacity: 0.3,
                    zIndex: -1,
                    borderRadius: '15px',
                    minHeight: '100vh',
                  }}
                /> */}

                <div className="mb-5 mx-auto">
                  <GlowingText
                    text="登入"
                    className="text-white display-4 fw-bold mb-4"
                  />
                </div>
                {/* <div className="mb-5">
                  <GlowingText
                    text="成為時間分析師"
                    className="text-white display-3 fw-bold"
                  />
                </div> */}

                <p className="text-white-50 fs-6 mb-4 mx-auto">
                  智能分析你的時間使用，提升工作效率
                </p>

                {/* 功能特色 */}
                <div className="mb-4">
                  <div className="d-flex flex-wrap gap-4 mb-3 justify-content-center">
                    <div className="d-flex align-items-center gap-2">
                      <i className="bi bi-clock-history text-white fs-4"></i>
                      <span className="text-white-50">智能追蹤</span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      <i className="bi bi-graph-up text-white fs-4"></i>
                      <span className="text-white-50">深度分析</span>
                    </div>
                  </div>

                  {/* 統計數據 */}
                  <div className="row g-3">
                    <div className="col-4 text-center">
                      <div className="text-white fs-4 fw-bold">10K+</div>
                      <div className="text-white-50 small">用戶</div>
                    </div>
                    <div className="col-4 text-center">
                      <div className="text-white fs-4 fw-bold">50M+</div>
                      <div className="text-white-50 small">小時</div>
                    </div>
                    <div className="col-4 text-center">
                      <div className="text-white fs-4 fw-bold">99%</div>
                      <div className="text-white-50 small">滿意度</div>
                    </div>
                  </div>
                </div>
              </div>
            </Col>

            {/* 右側登入表單 */}
            <Col lg={5} md={8} sm={12} className="mx-auto">
              <div
                className="bg-transparent backdrop-blur-sm rounded-4 p-4 p-md-5 border border-white border-opacity-25"
                style={{ zIndex: 100 }}
              >
                {/* 3 日登入持久化提示 */}
                <div
                  className="theme-callout d-flex align-items-start gap-2 mb-4"
                  role="note"
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="theme-callout-icon flex-shrink-0"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <path
                      d="M12 7V13"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <circle cx="12" cy="16" r="1.25" fill="currentColor" />
                  </svg>
                  <div>
                    <div className="fw-semibold text-white">
                      登入狀態將維持 3 天
                    </div>
                    <small className="theme-callout-body">
                      為了方便使用，除非您主動登出，系統會保持登入狀態 3 天。
                    </small>
                  </div>
                </div>
                {/* 頁籤切換 */}
                <div className="d-flex justify-content-center mb-4">
                  <div className="btn-group" role="group">
                    <Link
                      href="/user/login"
                      className="btn btn-outline-light active px-4 py-2"
                    >
                      登入
                    </Link>
                    <Link
                      href="/user/register"
                      className="btn btn-outline-light px-4 py-2"
                    >
                      註冊
                    </Link>
                  </div>
                </div>
                <form className="position-relative" onSubmit={handleSubmit}>
                  <div className="inputs-group">
                    <div className="inputs position-relative">
                      <div className="position-relative mb-3">
                        <label
                          htmlFor="email"
                          className="form-label text-white fw-semibold d-flex align-items-center gap-2"
                        >
                          <svg
                            className="label-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            width="20"
                            height="20"
                          >
                            <path
                              d="M4 4H20C21.1 4 22 4.9 22 6V18C22 19.1 21.1 20 20 20H4C2.9 20 2 19.1 2 18V6C2 4.9 2.9 4 4 4Z"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M22 6L12 13L2 6"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          帳號(信箱)
                        </label>
                        <div className="position-relative">
                          <input
                            type="email"
                            id="login-email"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value)
                            }}
                            className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                            name="email"
                            placeholder="請輸入您的信箱"
                            required
                            style={{
                              backdropFilter: 'blur(10px)',
                              color: 'white',
                            }}
                          />
                          <MdOutlineEmail
                            className="position-absolute top-50 end-0 translate-middle-y me-3 email-icon"
                            size={20}
                          />
                        </div>
                      </div>

                      <div className="position-relative mb-4">
                        <label
                          htmlFor="password"
                          className="form-label text-white fw-semibold d-flex align-items-center gap-2"
                        >
                          <svg
                            className="label-icon"
                            viewBox="0 0 24 24"
                            fill="none"
                            width="20"
                            height="20"
                          >
                            <rect
                              x="3"
                              y="11"
                              width="18"
                              height="11"
                              rx="2"
                              ry="2"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <circle
                              cx="12"
                              cy="16"
                              r="1"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <path
                              d="M7 11V7C7 5.67392 7.52678 4.40215 8.46447 3.46447C9.40215 2.52678 10.6739 2 12 2C13.3261 2 14.5979 2.52678 15.5355 3.46447C16.4732 4.40215 17 5.67392 17 7V11"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          密碼
                        </label>
                        <div className="position-relative">
                          <input
                            type={showpassword ? 'text' : 'password'}
                            value={password}
                            autoComplete="new-password"
                            onChange={(e) => {
                              setPassword(e.target.value)
                            }}
                            id="login-password"
                            name="password"
                            className="form-control form-control-lg bg-white bg-opacity-10 border-white border-opacity-25 text-white"
                            placeholder="請輸入您包含英文大小寫、數字、特殊符號的密碼"
                            required
                            style={{
                              backdropFilter: 'blur(10px)',
                              color: 'white',
                            }}
                          />
                          <button
                            type="button"
                            className="btn position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                            onClick={() => setShowpassword(!showpassword)}
                            style={{ background: 'none', border: 'none' }}
                          >
                            {showpassword ? (
                              <AiOutlineEyeInvisible
                                size={20}
                                className="eye-icon"
                              />
                            ) : (
                              <AiOutlineEye size={20} className="eye-icon" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div
                        id="Error_message"
                        className={`form-text text-white p-5`}
                      >
                        {errors.message && (
                          <div className="error">{errors.message}</div>
                        )}
                      </div>

                      <div className="d-flex flex-wrap justify-content-between align-items-center mt-4">
                        <Link
                          className="text-white text-decoration-none d-flex align-items-center gap-2"
                          href="./forget-password"
                          style={{ fontSize: '14px' }}
                        >
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                          >
                            <path
                              d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>忘記密碼？</span>
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                          >
                            <path
                              d="M7 17L17 7M17 7H7M17 7V17"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </Link>

                        <button
                          className="btn theme-button fw-semibold px-4 py-2"
                          type="submit"
                          style={{
                            borderRadius: '8px',
                            fontSize: '16px',
                          }}
                        >
                          <span>登入</span>
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            className="ms-2"
                          >
                            <path
                              d="M5 12H19M19 12L12 5M19 12L12 19"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            </Col>
          </div>
        </div>
      </div>

      <style jsx>{`
        .error {
          color: red;
          font-size: 16px;
          margin-top: 0.25rem;
        }

        /* Placeholder styling fix - CSS selector specificity was not high enough */
        /* The global styles in globals.scss were overriding the placeholder color */
        /* Using ID selectors and type selectors to increase CSS specificity */
        #login-email.form-control::placeholder,
        #login-email.form-control::-webkit-input-placeholder,
        #login-email.form-control::-moz-placeholder,
        #login-email.form-control:-ms-input-placeholder,
        #login-password.form-control::placeholder,
        #login-password.form-control::-webkit-input-placeholder,
        #login-password.form-control::-moz-placeholder,
        #login-password.form-control:-ms-input-placeholder,
        input[type='email'].form-control::placeholder,
        input[type='email'].form-control::-webkit-input-placeholder,
        input[type='email'].form-control::-moz-placeholder,
        input[type='email'].form-control:-ms-input-placeholder,
        input[type='password'].form-control::placeholder,
        input[type='password'].form-control::-webkit-input-placeholder,
        input[type='password'].form-control::-moz-placeholder,
        input[type='password'].form-control:-ms-input-placeholder,
        input.form-control::placeholder,
        input.form-control::-webkit-input-placeholder,
        input.form-control::-moz-placeholder,
        input.form-control:-ms-input-placeholder {
          color: #ffffff !important;
          opacity: 1 !important;
        }
      `}</style>
    </>
  )
}
