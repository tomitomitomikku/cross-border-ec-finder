// AdSense の切り替え（frontend/vite.config.js の adsenseToggle・isAdsenseEnabled）の確認（指摘事項_31 の再確認）
// 使い方: node tests/unit/adsense_toggle.test.mjs   （frontend で npm ci 済みであること）
// 結果は adsense_toggle_results.json に保存する
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const { adsenseToggle, isAdsenseEnabled, ADSENSE_CSP } = await import(path.join(here, '../../frontend/vite.config.js'))

const results = []
const rec = (id, actual, pass, note = '') => results.push({ id, actual, pass: !!pass, note })
const run = (enabled, html) => {
  try {
    return { out: adsenseToggle(enabled).transformIndexHtml(html) }
  } catch (e) {
    return { error: e.message }
  }
}
const SRC = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-0000000000000000'
const page = (scripts, head = '<meta charset="UTF-8" />') =>
  `<!doctype html>\n<html><head>\n    ${head}\n    <title>t</title>\n${scripts}\n  </head><body><div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body></html>`

// ---- AT-01：今の frontend/index.html（属性が複数行）から外せる
const realHtml = fs.readFileSync(path.join(here, '../../frontend/index.html'), 'utf8')
let r = run(false, realHtml)
rec('AT-01', r.error || `外したあとの googlesyndication=${/googlesyndication/.test(r.out.html)}、meta=${r.out.tags[0].attrs.content}、main.jsx は残る=${r.out.html.includes('/src/main.jsx')}`,
  !r.error && !/googlesyndication/.test(r.out.html) && r.out.tags[0].attrs.content === ADSENSE_CSP && r.out.tags[0].injectTo === 'head-prepend' && r.out.html.includes('/src/main.jsx'),
  '今の index.html（属性が複数行の <script>）から外し、CSP の meta を <head> の先頭に入れる')

// ---- AT-02：属性の順番・改行・大文字・空白の違い
r = run(false, page(`    <SCRIPT\n      crossorigin="anonymous"\n      src="${SRC}"\n      async\n    ></SCRIPT >`))
rec('AT-02', r.error || `残り=${/googlesyndication/i.test(r.out.html)}`, !r.error && !/googlesyndication/i.test(r.out.html), '属性の順番・改行・大文字の <SCRIPT>・閉じタグの空白が違っても外せる')

// ---- AT-03：複数のタグ（読み込み＋インラインの push）
r = run(false, page(`    <script async src="${SRC}" crossorigin="anonymous"></script>\n    <script>(adsbygoogle = window.adsbygoogle || []).push({});</script>`))
rec('AT-03', r.error || `残り=${/googlesyndication|adsbygoogle/i.test(r.out.html)}`, !r.error && !/googlesyndication|adsbygoogle/i.test(r.out.html), '読み込みのタグとインラインの push のタグが両方あっても、すべて外す')

// ---- AT-04：<meta charset> の書き方が違っても CSP が入る（文字列の置き換えに頼らない）
r = run(false, page(`    <script async src="${SRC}"></script>`, "<meta charset='utf-8'>"))
rec('AT-04', r.error || `tags=${JSON.stringify(r.out.tags)}`, !r.error && r.out.tags.length === 1 && r.out.tags[0].attrs['http-equiv'] === 'Content-Security-Policy', "<meta charset='utf-8'> のように書き方が違っても、CSP の meta を入れる")

// ---- AT-05：AdSense のタグがないとき（index.html から AdSense を消したあと）はビルドを続け、CSP だけ入れる
const origWarn = console.warn
const warned = []
console.warn = (m) => warned.push(String(m))
r = run(false, page(''))
console.warn = origWarn
rec('AT-05', r.error || `例外なし、CSP=${r.out.tags[0].attrs.content}、警告=${warned.length}件`,
  !r.error && r.out.tags[0].attrs.content === ADSENSE_CSP && warned.some((w) => /AdSense のスクリプトがありません/.test(w)),
  'AdSense のタグがなければ、外すものがないだけなので、警告を出して CSP を入れ、ビルドは続ける（AdSense を消したあとも VITE_ENABLE_ADSENSE=0 のままで動く）')

// ---- AT-06：script 以外（preconnect など）に googlesyndication が残るときも失敗させる
r = run(false, page(`    <link rel="preconnect" href="https://pagead2.googlesyndication.com" />\n    <script async src="${SRC}"></script>`))
rec('AT-06', r.error || '例外なし', /残っています/.test(r.error || ''), 'script 以外にドメインが残る場合もビルドを失敗させる（見落とさない）')

// ---- AT-07：有効（既定）のときは何も変えない。ほかのスクリプトは外さない
r = run(true, realHtml)
const r2 = run(false, page(`    <script async src="${SRC}"></script>\n    <script type="application/ld+json">{"@type":"WebSite"}</script>`))
rec('AT-07', `既定=${r.out === realHtml}、ld+json は残る=${!r2.error && r2.out.html.includes('application/ld+json')}`,
  r.out === realHtml && !r2.error && r2.out.html.includes('application/ld+json'), '既定（有効）では index.html を変えない。AdSense 以外の <script> は外さない')

// ---- AT-08：値の解釈（画面の import.meta.env と同じ規則）
const cases = [[{}, true], [{ VITE_ENABLE_ADSENSE: '1' }, true], [{ VITE_ENABLE_ADSENSE: '0' }, false], [{ VITE_ENABLE_ADSENSE: '' }, true]]
const got = cases.map(([env]) => isAdsenseEnabled(env))
rec('AT-08', JSON.stringify(got), got.every((v, i) => v === cases[i][1]),
  "'0' のときだけ外す（未設定・'1'・空は読み込む）。PrivacyPolicy.tsx の判定（!== '0'）と同じ")

// ---- AT-09：PrivacyPolicy.tsx も同じ変数・同じ判定を使う（ソースの確認）
const pp = fs.readFileSync(path.join(here, '../../frontend/src/pages/PrivacyPolicy.tsx'), 'utf8')
rec('AT-09', /import\.meta\.env\.VITE_ENABLE_ADSENSE !== '0'/.test(pp) ? '同じ判定' : '違う判定',
  /import\.meta\.env\.VITE_ENABLE_ADSENSE !== '0'/.test(pp), 'プライバシーポリシーの表示も同じ変数を同じ規則で見る')

fs.writeFileSync(path.join(here, 'adsense_toggle_results.json'), JSON.stringify(results, null, 2))
for (const x of results) console.log(`${x.pass ? '○' : '×'} ${x.id} ${x.note} → ${x.actual}`)
const ng = results.filter((x) => !x.pass).length
console.log(`AT: ${results.length}件 実行、合格 ${results.length - ng}、不合格 ${ng}`)
process.exit(ng ? 1 : 0)
