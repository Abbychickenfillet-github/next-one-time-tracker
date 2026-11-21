# 首頁大時鐘 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把首頁第 0 張投影片換成占滿可視高度的深色金屬錶圈大時鐘（試做頁 B），指針照真實時間走。

**Architecture:** 角度計算抽成純函式（`lib/clock-angles.js`，用 Jest 測）；`use-clock-hands` 用 `requestAnimationFrame` 直接寫 `ref.style`；`HomeClock` 是靜態 SVG，指針 mount 後才動。時鐘大小用容器單位，依賴第 0 張投影片是 `container-type: size`。

**Tech Stack:** Next.js 15（App Router）、React 19、CSS Modules / SCSS、Jest 29（`testEnvironment: node`，無 jsdom）

**Spec:** `docs/superpowers/specs/2026-11-21-homepage-clock-design.md`（issue #13）

## Global Constraints

- 只改 `app/intro/page.js` 的 `data-slide={0}` 那張；第 1–6 張、`SlideDots`、`useSlideDeck` 不動
- 不新增 npm 套件
- 時鐘與第 0 張背景的顏色全部寫死在 `home-clock.module.css` 與 `.heroSection`，不讀 `data-theme` 或任何主題變數，不為主題調整顏色
- 顏色一律 `oklch(...)`；不用 emoji；不加 hover 位移、模糊、額外動畫
- 秒針模式 prop：`'tick'`（預設，每秒一格）、`'sweep'`（連續滑動）；首頁不放切換 UI
- 開場 `INTRO_MS = 2200`；轉圈數時針 1、分針 5、秒針 12；之後照真實時間
- tick 回彈：`transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1)`
- `prefers-reduced-motion: reduce`：跳過開場、tick 不做回彈
- 首屏文字：標題「智能時間管理，從免費開始」；按鈕「立即開始記錄」（`/trial`）、「了解更多」（`goTo(1)`）
- 拿掉：`heroDescription` 段落、`adCard`、四張 `floatingCard`
- 專案規則：預期載入超過 3 秒的區塊要有骨架畫面；錶盤是靜態 SVG，首屏即有
- commit 訊息結尾加 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`；只在使用者同意後 commit

## Review Focus

1. 分頁切到背景再回來（tick 模式）：秒針往前補到正確位置，不多轉整圈（Task 1 測試）
2. 午夜 23:59:59.999 → 00:00:00：時針角度連續（359.99… → 0），不產生負角度（Task 1 測試）
3. `prefers-reduced-motion`：開場進度直接為 1（Task 1 測試）
4. 手機寬度 375×667、矮視窗 1440×600：時鐘不蓋到標題與按鈕（Task 3 手動檢查）
5. SSR/hydration：render 階段不呼叫 `new Date()` / `Date.now()`，Console 無 hydration 警告（Task 2 檢查、Task 3 手動檢查）

---

## 名詞說明：cqh、cqw

| 項目 | 說明 |
|---|---|
| 全名 | container query length units（容器查詢長度單位） |
| `cqw` | 「容器」內容區寬度的 1%。`90cqw` = 容器寬度的 90% |
| `cqh` | 「容器」內容區高度的 1%。`100cqh` = 容器整個高度 |
| `cqmin` / `cqmax` | `cqw` 與 `cqh` 較小／較大的那個 |
| 容器是誰 | 往上找最近一個設了 `container-type: size` 的祖先（只設 `inline-size` 時只能量寬，`cqh` 不能用） |
| 找不到容器 | 退回視窗單位（`cqh` 退回 `svh`），所以沒設容器時看起來「有效」但量的是視窗，不是區塊 |
| 記憶提示 | cq = container query；w = width、h = height，跟 `vw`、`vh` 一樣，只是「基準從視窗換成容器」 |

**對照視窗單位：**

| 單位 | 基準 | 本案為什麼不用 |
|---|---|---|
| `100svh` / `100vh` | 瀏覽器視窗高度 | 這個站的 `<main>` 自己有捲軸，上有 76px 導覽列、下有 footer，首頁實際可視高度約 745px，視窗卻是 900px。時鐘比可視區高，標題和按鈕被 footer 蓋住 |
| `100cqh` | 第 0 張投影片（`.heroSection`）的高度 | 第 0 張高度 = `--deck-h` = `<main>` 可視高度，時鐘大小跟著實際可用空間走 |

**本案怎麼用：**

1. `.heroSection` 設 `container-type: size`，當容器（`app/intro/intro.module.scss`）。
2. `.clock` 的 `--size: min(calc(100cqh - 150px), 90cqw)`（`components/home-clock/home-clock.module.css`）：
   a. `100cqh - 150px`：容器高度扣掉標題、兩顆按鈕與間距約 150px，剩下的高度給時鐘。
   b. `90cqw`：寬度最多用 90%，窄螢幕（手機）由寬度決定大小。
   c. `min()` 取兩者較小，時鐘是圓形，所以長寬用同一個值。
3. 標題字級 `clamp(1.1rem, 3.2cqh, 2rem)`：字級也跟容器高度縮放。

**實作時踩到的地雷：**

| 現象 | 原因 | 解法 |
|---|---|---|
| 時鐘縮成一個點（寬高 0） | 容器的高度只有 `min-height: var(--deck-h)`、`height: auto` 時，Chrome 算出的 `cqh` 是 0；加上明確的 `height` 就正常 | `.introPage .slide.heroSection { height: var(--deck-h, calc(100svh - 59px)) }`，多疊一個 class 蓋過 `.introPage .slide` 的 `height: auto` |
| 容器內容撐不開容器 | `container-type: size` 會讓容器忽略內容大小，高度只能由外面決定 | 高度由 `--deck-h`（`useSlideDeck` 量 `<main>` 得到）提供 |

未查證：各瀏覽器開始支援的版本（印象是 Chrome 105、Safari 16、Firefox 110 之後）。

---

### Task 1: 角度計算純函式

**Files:**
- Create: `lib/clock-angles.js`
- Test: `test/clock-angles.test.js`

**Interfaces:**
- Produces（Task 2 使用）:
  - `INTRO_MS: number`（2200）
  - `getTargetAngles(date: Date): { hour: number, minute: number, second: number }`
  - `introProgress(elapsedMs: number, reduced: boolean): number`（0 到 1，`reduced` 為 true 回傳 1）
  - `introAngles(target: {hour,minute,second}, progress: number): {hour,minute,second}`
  - `createTickState(): { lastSec: number | null, offset: number }`
  - `tickAngle(state: ReturnType<typeof createTickState>, seconds: number): number`（會改 `state`）

- [ ] **Step 1: Write the failing tests** in `test/clock-angles.test.js`（`import` 自 `../lib/clock-angles.js`，不需要 mock）

  - `getTargetAngles`：
    - `new Date(2026, 10, 21, 3, 0, 0, 0)` → `{ hour: 90, minute: 0, second: 0 }`
    - `new Date(2026, 10, 21, 15, 30, 30, 500)` → `second` ≈ 183、`minute` ≈ 183.05、`hour` ≈ 105.2542（`toBeCloseTo`，3 位）
    - `23:59:59.999` 的 `hour` ≈ 360（`toBeCloseTo(360, 3)`），`00:00:00.000` 的 `hour` 為 0
  - `introProgress`：`(0,false)` = 0、`(1100,false)` = 0.5、`(5000,false)` = 1、`(0,true)` = 1
  - `introAngles`：
    - `progress` 1 時回傳值與 `target` 完全相等
    - `target` 全 0、`progress` 0 時 → `{ hour: 360, minute: 1800, second: 4320 }`
    - `target` 全 0、`progress` 0.5 時 `second` ≈ 135
  - `tickAngle`（每個 case 用新的 `createTickState()`）：
    - 依序傳 57、58、59、0、1 → 342、348、354、360、366
    - 依序傳 10、40、5 → 60、240、390（10→40 不多轉；40→5 才加一圈）

- [ ] **Step 2: Run test to verify it fails**

  Run: `npm test -- test/clock-angles.test.js`
  Expected: FAIL，找不到 `../lib/clock-angles.js`

- [ ] **Step 3: Implement** `lib/clock-angles.js` 的上述 export

  `introAngles` 用 `easeOutExpo(p) = p >= 1 ? 1 : 1 - 2^(-10p)`；各針角度 = `target + (1 - easeOutExpo(p)) * 360 * spins`，spins 為時針 1、分針 5、秒針 12。`tickAngle` 在 `seconds < state.lastSec` 時 `offset += 360`。`introProgress` 以 `Math.min(elapsedMs / INTRO_MS, 1)` 計算。

- [ ] **Step 4: Run test to verify it passes**

  Run: `npm test -- test/clock-angles.test.js`
  Expected: PASS

- [ ] **Step 5: Commit**（先問使用者）

  ```bash
  git add lib/clock-angles.js test/clock-angles.test.js
  git commit -m "feat(clock): 新增時鐘指針角度純函式與測試"
  ```

### Task 2: HomeClock 元件

**Files:**
- Create: `components/home-clock/HomeClock.js`
- Create: `components/home-clock/use-clock-hands.js`
- Create: `components/home-clock/home-clock.module.css`
- 參考（只讀）: `app/clock-demo/HomeClock.js`、`use-clock-hands.js`、`clock-demo.module.css`（B 版）

**Interfaces:**
- Consumes: Task 1 的全部 export
- Produces（Task 3 使用）: `export default function HomeClock({ mode = 'tick' }: { mode?: 'tick' | 'sweep' })`。root 元素寬高為 `var(--size)`，預設 `min(calc(100cqh - 150px), 90cqw)`；呼叫端必須把它放在 `container-type: size` 的祖先裡。

- [ ] **Step 1: Implement `useClockHands({ mode }): { hourRef, minuteRef, secondRef, readoutRef }`** in `use-clock-hands.js`

  從 `app/clock-demo/use-clock-hands.js` 搬來，改成呼叫 Task 1 的函式（`getTargetAngles`、`introProgress`、`introAngles`、`createTickState`、`tickAngle`），不再自己內嵌數學。保留：`'use client'`、直接寫 `ref.style`、tick 只在秒數變動時寫入、`readoutRef.textContent` 只在字串改變時更新、mode 用 ref 同步、切 mode 時 `createTickState()` 重來、cleanup 取消 `requestAnimationFrame`。

- [ ] **Step 2: Implement `HomeClock({ mode })`** in `HomeClock.js`

  只留 B：60 個刻度（`TICKS` 照試做頁）、`TIMELOG` 品牌字、三根指針 `<g>`、中心圓、數位時間 `<p aria-hidden>`（初始文字 `--:--:--`）。`svg` 要有 `role="img"` 與 `aria-label="即時時鐘"`。render 階段不得呼叫 `Date`。

- [ ] **Step 3: Implement `home-clock.module.css`**

  只留試做頁 `.stage_b` 對應的規則，去掉 `.stage_b` 前綴；`.clock` 的 `--size` 用上面 Interfaces 的值。保留金屬錶圈的 `conic-gradient` 與向下陰影（B 的質感來源，spec 已同意）。顏色全部 oklch。

- [ ] **Step 4: Verify**

  Run: `npx eslint components/home-clock lib/clock-angles.js`
  Expected: 0 errors、0 warnings

  Run: `grep -nE "new Date|Date\.now" components/home-clock/HomeClock.js`
  Expected: 沒有輸出（`Date` 只出現在 hook 的 effect 裡）

- [ ] **Step 5: Commit**（先問使用者）

  ```bash
  git add components/home-clock
  git commit -m "feat(clock): 新增 HomeClock 深色質感大時鐘元件"
  ```

### Task 3: 接上首頁並收尾

**Files:**
- Modify: `app/intro/page.js:163-241`（第 0 張投影片整段）
- Modify: `app/intro/intro.module.scss`（`.heroSection` 與 hero 專用 selector）
- Delete: `app/clock-demo/`（整個資料夾）

**Interfaces:**
- Consumes: Task 2 的 `HomeClock`（`import HomeClock from '@/components/home-clock/HomeClock'`）

- [ ] **Step 1: Replace slide 0 in `page.js`**

  `<section className={`${styles.heroSection} ${styles.slide}`} data-slide={0}>` 保留，裡面改成：`<HomeClock />`、`<h1 className={styles.heroTitle}>智能時間管理，從免費開始</h1>`、`<div className={styles.heroButtons}>` 內兩個 react-bootstrap `Button`（`立即開始記錄` 用 `as={Link} href="/trial" variant="light"`，`了解更多` 用 `variant="outline-light" onClick={() => goTo(1)}`）。移除不再使用的 import（若有）。

- [ ] **Step 2: Update `.heroSection` in `intro.module.scss`**

  背景改 `oklch(0.16 0.01 270)`；移除 `::before` 光暈；加 `container-type: size`；`align-items: center`、`gap` 約 `1rem`。`.heroTitle` 字級改成跟容器高度走（例如 `clamp(1.1rem, 3.2cqh, 2rem)`）、置中、不再用 `.highlight` 黃字。移除只有舊 hero 用過的 `.heroDescription`、`.adCard`、`.floatingCard`、`.heroImage`、`.cardIcon`、`.highlight`（含 media query 內的同名規則）。移除前用 `grep` 確認 `page.js` 與 `app/about/page.js` 沒有引用。

- [ ] **Step 3: Delete the demo**

  Run: `git rm -r --cached app/clock-demo 2>/dev/null; rm -rf app/clock-demo`
  Expected: `app/clock-demo` 不存在

- [ ] **Step 4: Verify in the browser**（`preview_start` 的 `next-dev`，連 `http://localhost:3001/`）

  - 1440×900：時鐘占滿第一屏，標題與兩顆按鈕在時鐘下方、完全可見，開場旋轉後照真實時間走
  - 1440×600（矮視窗）與 375×667（手機）：時鐘不蓋到標題與按鈕
  - 點「了解更多」捲到第 1 張；右側圓點導覽仍可用；第 1–6 張外觀沒變
  - Console 無 error、無 hydration 警告
  - 開 `/clock-demo` 回 404

  Run: `npm test -- test/clock-angles.test.js && npx eslint app/intro components/home-clock lib/clock-angles.js`
  Expected: 全部通過、0 errors

- [ ] **Step 5: 更新 issue 並問 commit**

  Run: `gh issue comment 13 --body "首頁第 0 張已換成 B 版大時鐘（深色質感）。"`
  然後問使用者是否 commit：

  ```bash
  git add app/intro components/home-clock lib/clock-angles.js test/clock-angles.test.js
  git commit -m "feat(home): 首頁第一屏改為深色質感大時鐘"
  ```

  `.claude/launch.json` 是否保留，問使用者。
