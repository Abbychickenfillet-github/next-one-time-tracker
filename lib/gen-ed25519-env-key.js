// 'server-only' 一次性的產生金要腳本。因為不是Next.js的模組所以這樣寫反而會出錯
import { generateKeyPairSync } from "node:crypto";

/**
 * 用generateKeyPairSync得原因是城市會停下來，等津要產生完才往下走
 * @param {string} pem 多行PEM字串
 * @returns {string} 可以放進 .env的單行字串
 * returns後面沒有名稱的欄位。所以型別後面的字全部被當成說明文字
 */

function toEnvLine(pem){
    return pem.trim().replace(/\n/g, '\\n') //.env一個變數只能放一行
}

// 'ed25519' 一定要小寫：這是node:crypto 的津要種類名稱
const { privateKey, publicKey } =  generateKeyPairSync('ed25519');

// 私鑰轉成PKCS#8 格式的 PEM (-----BEGIN PRIVATE KEY-----)，jose的importPKCS8 吃這種 
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem'})
// 公鑰轉成 SPKI 格式的 PEM (-----BEGIN PUBLIC KEY-----)，給驗章的一方，可以公開。
// SPKI＝SubjectPublicKeyInfo（主體公鑰資訊），X.509 憑證規格 RFC 5280 定義的公鑰包裝格式。
// 它把兩樣東西包在一起：(1) 演算法識別碼 OID（Ed25519 是 1.3.101.112，RFC 8410）(2) 公鑰本體 32 bytes。
// 有了 OID，讀到這把公鑰的程式不用另外被告知，就知道它是 Ed25519 的公鑰；jose 的 importSPKI 吃這種格式。
const publicPem = publicKey.export({type: 'spki', format:'pem'})

console.log(privatePem)
console.log(publicPem)
console.log(`JWT_PRIVATE_KEY="${toEnvLine(privatePem)}"`) //單行版本，直接貼近 .env 
console.log(`JWT_PUBLIC_KEY="${toEnvLine(publicPem)}"`)