import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

// Google AdSense の切り替え（指摘事項_31 SEC-01）。ビルド時に VITE_ENABLE_ADSENSE=0 なら、
// index.html から AdSense のスクリプトを外し、CSP の script-src を自分のサイトだけに制限する <meta> を入れる。
// 未設定（既定）は今までどおり読み込む。Vercel の環境変数を変えて再デプロイすれば切り替わる（基本設計書 7.9節）
//
// 外し方（指摘事項_31 の再確認で見直し）：
// - <script> の属性の順番・改行・空白に左右されないよう、<script ...>…</script> をすべて調べ、開始タグか中身に
//   AdSense のドメイン（googlesyndication.com）か adsbygoogle を含むものを、いくつあってもすべて外す。
// - 外したあとに googlesyndication.com が1つでも残っていたら、ビルドを失敗させる（外したつもりで読み込み続けないため）。
// - AdSense のタグが1つもないとき（index.html から AdSense を消したあとなど）は、外すものがないだけなので、
//   警告を出して CSP だけ入れ、ビルドは続ける（指摘事項_31 の再々確認。以前はここでも失敗させていた）。
// - CSP の <meta> は、文字列の置き換えではなく Vite の tags で <head> の先頭に入れる（<meta charset> の書き方に左右されない）。
export const ADSENSE_CSP = "script-src 'self'; object-src 'none'; base-uri 'self'"
const SCRIPT_TAG = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi
const ADSENSE_MARK = /googlesyndication\.com|adsbygoogle/i

export function adsenseToggle(enabled) {
  return {
    name: 'adsense-toggle',
    apply: 'build',
    transformIndexHtml(html) {
      if (enabled) return html
      let removedCount = 0
      const stripped = html.replace(SCRIPT_TAG, (tag) => {
        if (!ADSENSE_MARK.test(tag)) return tag
        removedCount += 1
        return ''
      })
      if (/googlesyndication\.com/i.test(stripped)) {
        throw new Error('AdSense のスクリプトを外したあとも googlesyndication.com が残っています（adsenseToggle）')
      }
      if (removedCount === 0) {
        console.warn('[adsense-toggle] index.html に AdSense のスクリプトがありません。外すものはないため、CSP の meta だけを入れます')
      }
      return {
        html: stripped,
        tags: [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: ADSENSE_CSP }, injectTo: 'head-prepend' }]
      }
    }
  }
}

// VITE_ENABLE_ADSENSE は loadEnv で読む。loadEnv は、ビルドを動かした時点の環境変数（Vercel の設定）を
// .env ファイルより優先して返す。画面の import.meta.env も Vite が同じ規則で作るため、index.html と
// プライバシーポリシー（PrivacyPolicy.tsx）の表示は同じ値で決まる（指摘事項_31 の再確認）
export function isAdsenseEnabled(env) {
  return env.VITE_ENABLE_ADSENSE !== '0'
}

export default defineConfig(({ mode }) => {
  const isVercel = process.env.VERCEL;
  const env = loadEnv(mode, import.meta.dirname, 'VITE_')
  const adsenseEnabled = isAdsenseEnabled(env)

  return {
    plugins: [react(), tailwindcss(), adsenseToggle(adsenseEnabled)],
    resolve: {
      alias: {
        react: resolve(import.meta.dirname, 'node_modules/react'),
        'react-dom': resolve(import.meta.dirname, 'node_modules/react-dom'),
      },
    },
    server: {
      proxy: {
        '/api': 'http://localhost:3000'
      }
    },
    build: {
      outDir: isVercel ? 'dist' : resolve(import.meta.dirname, '../extension'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          // Vercelの場合はindex.htmlを、それ以外はpopup.htmlをメインにするなどの切り分け
          main: resolve(import.meta.dirname, isVercel ? 'index.html' : 'popup.html'),
        },
        output: {
          entryFileNames: 'assets/[name].js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]'
        }
      }
    }
  }
})