import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'

// Google AdSense の切り替え（指摘事項_31 SEC-01）。ビルド時に VITE_ENABLE_ADSENSE=0 なら、
// index.html から AdSense のスクリプトを外し、CSP の script-src を自分のサイトだけに制限する <meta> を入れる。
// 未設定（既定）は今までどおり読み込む。Vercel の環境変数を変えて再デプロイすれば切り替わる（基本設計書 7.9節）
function adsenseToggle(enabled) {
  return {
    name: 'adsense-toggle',
    apply: 'build',
    transformIndexHtml(html) {
      if (enabled) return html
      const removed = html.replace(/\s*<script\b[^>]*pagead2\.googlesyndication\.com[^>]*>\s*<\/script>/, '')
      if (removed === html) throw new Error('index.html に AdSense のスクリプトが見つかりません（adsenseToggle）')
      return removed.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="script-src 'self'; object-src 'none'; base-uri 'self'" />`
      )
    }
  }
}

export default defineConfig(({ mode }) => {
  const isVercel = process.env.VERCEL;
  const env = loadEnv(mode, import.meta.dirname, 'VITE_')
  const adsenseEnabled = (process.env.VITE_ENABLE_ADSENSE ?? env.VITE_ENABLE_ADSENSE) !== '0'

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