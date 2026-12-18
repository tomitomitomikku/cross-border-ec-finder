# E2Eテスト（2026-12-18、指摘事項_31 の修正後。e2e_1217.py に E2E-22・E2E-23 を追加）
# 画面（Vite 開発サーバー http://localhost:5173）から API（DEV_MOCK=1、http://localhost:3000）と
# ローカルの PostgreSQL までを通して操作する。ブラウザは Playwright で動かす Chrome（ヘッドレス）。
#
# 使い方:
#   1. ローカルの PostgreSQL に空のDBを用意し、src/.env に DATABASE_URL と DEV_MOCK=1 を書く
#   2. cd src && node index.js            （E2E-20 だけは RATE_LIMIT_LOGIN_FAILURES_PER_HOUR=2 で起動し直す）
#   3. cd frontend && VITE_API_BASE_URL=http://localhost:5173 npx vite --port 5173
#   4. python3 tests/e2e/e2e_1218.py [--only E2E-20] [--psql "psql 接続先"]
#   5. E2E-23 は AdSense を外したビルドで行う：
#        cd frontend && VERCEL=1 VITE_ENABLE_ADSENSE=0 VITE_API_BASE_URL=http://localhost:4173 npm run build
#        VERCEL=1 npx vite preview --port 4173   （/api は vite.config.js の proxy で localhost:3000 へ中継される）
#        サーバーは CORS_EXTRA_ORIGINS=http://localhost:4173 を付けて起動し直す（4173 は許可リストにないため）
#        python3 tests/e2e/e2e_1218.py --only E2E-23
# 結果は tests/e2e/e2e_1218_results.json に保存する。
#
# 外部への通信（AdSense など）は止める。為替レートの API（外部サイト）はこの環境から届かないため、
# 画面の /api/exchange-rate の応答だけを固定の値（1ドル=150.25円）に差し替える（E2E-01）。
import argparse
import json
import os
import re
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

BASE = 'http://localhost:5173'
PREVIEW = 'http://localhost:4173'
HERE = os.path.dirname(os.path.abspath(__file__))
PASSWORD = 'e2e-password-1217'
U1, U2, LOCK = 'e2e-user1@example.com', 'e2e-user2@example.com', 'e2e-lock@example.com'

parser = argparse.ArgumentParser()
parser.add_argument('--only', default='')
parser.add_argument('--psql', default='PGPASSWORD=e2e psql -h localhost -U e2e -d item_journal_e2e')
parser.add_argument('--chrome', default='/usr/bin/google-chrome')
args = parser.parse_args()

results = []


def rec(sid, actual, ok, note=''):
    results.append({'id': sid, 'actual': actual, 'pass': bool(ok), 'note': note})
    print(f"{'○' if ok else '×'} {sid} {note} → {actual}", flush=True)


def sql(q):
    out = subprocess.run(f'{args.psql} -tA -c "{q}"', shell=True, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=20)
    return out.stdout.strip()


def body(pg):
    return pg.inner_text('body')


class Dialogs:
    """alert・confirm の文を記録する。answer は confirm への答え（True=OK）"""
    def __init__(self):
        self.messages = []
        self.answer = False

    def handle(self, d):
        self.messages.append(f'{d.type}:{d.message}')
        if d.type == 'confirm':
            d.accept() if self.answer else d.dismiss()
        else:
            d.accept()


def new_page(ctx, dialogs, rate=True):
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    pg.route(re.compile(r'^https?://(?!localhost)'), lambda r: r.abort())
    if rate:
        pg.route('**/api/exchange-rate', lambda r: r.fulfill(
            status=200, content_type='application/json', body=json.dumps({'usdToJpy': 150.25})))
    pg.on('dialog', dialogs.handle)
    return pg


def login(pg, email, password=PASSWORD):
    pg.goto(BASE + '/login')
    pg.fill('input[type=email]', email)
    pg.fill('input[type=password]', password)
    pg.locator('button:has-text("ログイン")').last.click()


def search(pg, text):
    pg.fill('input[placeholder^="例"]', text)
    pg.get_by_role('button', name='検索', exact=True).click()


class guard:
    """シナリオの途中で例外が起きたら × として記録し、次のシナリオへ進む"""
    def __init__(self, sid):
        self.sid = sid

    def __enter__(self):
        return want(self.sid)

    def __exit__(self, et, ev, tb):
        if et is not None:
            rec(self.sid, f'{et.__name__}: {str(ev).splitlines()[0][:200]}', False, '実行中にエラー')
            return True
        return False


def click_text(pg, text):
    pg.locator('a, button').filter(has_text=re.compile('^' + re.escape(text) + '$')).first.click()


def want(sid):
    return not args.only or sid in args.only.split(',')


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chrome, args=['--no-sandbox'])
        dialogs = Dialogs()

        if args.only == 'E2E-20':
            e2e_20(browser, dialogs)
            browser.close()
            return save()
        if args.only == 'E2E-23':
            e2e_23(browser, dialogs)
            browser.close()
            return save()

        # ---- E2E-01 未ログインでトップを見る
        ctx = browser.new_context()
        pg = new_page(ctx, dialogs)
        with guard('E2E-01') as go:
          if go:
            pg.goto(BASE + '/')
            pg.wait_for_selector('text=参考為替レート')
            t = body(pg)
            c1 = all(s in t for s in ['参考為替レート: 1ドル ≒ 150.25円 (送料・関税別)', 'Item Journal とは', '© 2026 Item Journal']) \
                and pg.locator('input[placeholder^="例"]').count() == 1
            pg.get_by_role('button', name='ヘルプ・使い方を見る').click()
            pg.wait_for_url('**/help')
            pg.get_by_role('link', name=re.compile('転送サービス')).first.click()
            pg.wait_for_timeout(500)
            sec5_visible = pg.evaluate("""() => { const h=[...document.querySelectorAll('h2,h3')].find(e=>e.innerText.includes('転送サービス'));
                if(!h) return false; const r=h.getBoundingClientRect(); return r.top>=-5 && r.top < innerHeight; }""")
            click_text(pg, 'プライバシーポリシー・免責事項')
            pg.wait_for_url('**/privacy')
            heads = pg.eval_on_selector_all('h2', 'els=>els.map(e=>e.innerText.trim())')
            pt = body(pg)
            privacy_ok = 'アクセス元のIPアドレスを、サーバーのメモリ上で一時的に利用します' in pt and '最終更新日: 2026年12月18日' in pt \
                and '現在、当サイトでは広告を配信しておらず' not in pt
            adsense_in_html = 'pagead2.googlesyndication.com' in pg.request.get(BASE + '/').text()
            click_text(pg, 'ヘルプ')
            pg.wait_for_url('**/help')
            rec('E2E-01', f'トップ表示={c1}、転送サービスの節へ移動={sec5_visible}、プライバシーの節={len(heads)}（{"／".join(h[:8] for h in heads)}）、IPアドレスの記載・最終更新日・広告ありの表示={privacy_ok}、既定の index.html に AdSense={adsense_in_html}、ヘルプへ戻る={pg.url.endswith("/help")}',
                c1 and sec5_visible and len(heads) >= 5 and privacy_ok and adsense_in_html and pg.url.endswith('/help'),
                '為替レートは固定値に差し替え（外部APIに届かないため）')

        # ---- E2E-02 会員登録してログインする
        with guard('E2E-02') as go:
          if go:
            pg.goto(BASE + '/login')
            pg.get_by_role('button', name='新規登録').click()
            pg.fill('input[type=email]', U1)
            pg.fill('input[type=password]', PASSWORD)
            pg.get_by_role('button', name='登録する').click()
            pg.wait_for_selector('text=登録できました。ログインしてください。')
            back_to_login = pg.get_by_role('button', name='登録する').count() == 0
            pg.fill('input[type=password]', PASSWORD)
            with pg.expect_response('**/api/login') as lr:
                pg.locator('button:has-text("ログイン")').last.click()
            login_body = lr.value.json()
            pg.wait_for_url('**/dashboard')
            pg.get_by_role('button', name='マイページ').click()
            pg.wait_for_url('**/mypage')
            pg.wait_for_selector('text=まだお気に入りがありません。')
            rec('E2E-02', f'登録メッセージ○、ログインモードに戻る={back_to_login}、/dashboard へ移動○、マイページ「まだお気に入りがありません。」○、ログイン応答={json.dumps(login_body, ensure_ascii=False)}',
                back_to_login and 'token' not in login_body,
                'ログインの応答に token が含まれないこと（SEC-01）もあわせて確認')

        # ---- E2E-03 ログインを4回失敗する（ERR-02 の補足文）
        with guard('E2E-03') as go:
          if go:
            ctx3 = browser.new_context()
            p3 = new_page(ctx3, dialogs)
            msgs = []
            for i in range(4):
                login(p3, LOCK, 'wrong-password-' + str(i)) if i == 0 else (p3.fill('input[type=password]', 'wrong-password-' + str(i)), p3.locator('button:has-text("ログイン")').last.click())
                p3.wait_for_timeout(700)
                msgs.append(body(p3))
            first3 = [re.search(r'メールアドレスまたはパスワードが違います。（[^）]*）', m) for m in msgs[:3]]
            btn = p3.locator('button:has-text("制限中")')
            btn_text = btn.inner_text() if btn.count() else ''
            last = msgs[3]
            ok = all(first3) and 'あと3回' in first3[0].group(0) and 'あと2回' in first3[1].group(0) and 'あと1回' in first3[2].group(0) \
                and 'ログイン試行回数の上限（4回）に達したため、1時間ログインを制限しています。' in last \
                and 'ログイン試行回数の上限に達したため、一時的にログインを制限しています。' in last \
                and '試行回数の上限（4回）に達したため、1時間ログインを制限しています。' not in last.replace('ログイン試行回数の上限（4回）に達したため、1時間ログインを制限しています。', '') \
                and re.search(r'制限中（あと約60分（3[56]\d\d秒））', btn_text) and btn.is_disabled()
            rec('E2E-03', f'1〜3回目={[m.group(0)[-22:] if m else None for m in first3]}、4回目のサーバーの文○、補足=「ログイン試行回数の上限に達したため、一時的にログインを制限しています。」、ボタン={btn_text}（押せない={btn.is_disabled() if btn.count() else None}）',
                ok, '補足の文は理由を限定しない文になった（ERR-02）。4回の理由はサーバーの文で出る')
            ctx3.close()

        # ---- E2E-04 商品を検索する（今すぐ買いたい）
        with guard('E2E-04') as go:
          if go:
            pg.goto(BASE + '/dashboard')
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=「今すぐ買いたい」の意図と判定し、現行販売タブを表示しています')
            t = body(pg)
            cards = t.count('判定理由:')
            labels = [t.count('信頼できるサイト'), t.count('情報の少ないサイト'), t.count('⚠️信頼性の低いサイトの可能性があります')]
            overseas = t.count('海外サイト\n')
            ok = cards == 6 and labels == [3, 2, 1] and overseas == 3 and '日本版のサイトに自動で転送される場合があります' in t \
                and '客観的な指標から「信頼性の低いサイト」に引き上げました' in t and 'ドメイン(dummy.example)の登録から30日と新しい' in t
            rec('E2E-04', f'カード={cards}件、ラベル（信頼/情報少/低い）={labels}、海外サイト={overseas}件、転送の注意書き○、引き上げの表示と根拠○', ok)

        # ---- E2E-05 相場を知りたい検索をする
        with guard('E2E-05') as go:
          if go:
            search(pg, 'ゲーム機 相場')
            pg.wait_for_selector('text=「相場を知りたい」の意図と判定し、過去の相場タブを表示しています')
            links = pg.eval_on_selector_all('a', "els=>els.filter(e=>e.innerText.endsWith(' で見る')).map(e=>[e.innerText,e.href])")
            names = [l[0] for l in links]
            enc = 'ゲーム機'
            hrefs_ok = all(('%E3%82%B2' in h or enc in h) for _, h in links)
            ok = names == ['ヤフオク! で見る', 'eBay(過去の落札) で見る', 'メルカリ で見る', 'Amazon で見る', '楽天市場 で見る'] and hrefs_ok \
                and not any(s in body(pg) for s in ['Etsy で見る', 'AliExpress で見る'])
            rec('E2E-05', f'リンク={names}、入力した語のURL={hrefs_ok}', ok)

        # ---- E2E-06 地域フィルターで絞り込む
        with guard('E2E-06') as go:
          if go:
            def state():
                pg.get_by_role('button', name='現行販売').click()
                t = body(pg)
                n = t.count('判定理由:')
                note = '日本版のサイトに自動で転送される場合があります' in t
                pg.get_by_role('button', name='過去の相場').click()
                a = pg.eval_on_selector_all('a', "els=>els.filter(e=>e.innerText.endsWith(' で見る')).map(e=>e.innerText.replace(' で見る',''))")
                return n, note, a
            pg.get_by_role('button', name='国内', exact=True).click(); d = state()
            pg.get_by_role('button', name='国外', exact=True).click(); o = state()
            pg.get_by_role('button', name='国内外', exact=True).click(); g = state()
            ok = d[0] == 3 and not d[1] and len(d[2]) == 4 and 'eBay(過去の落札)' not in d[2] \
                and o[0] == 3 and o[1] and o[2] == ['eBay(過去の落札)'] and g[0] == 6 and len(g[2]) == 5
            rec('E2E-06', f'国内={d}、国外={o}、国内外=({g[0]}件, {len(g[2])}サイト)', ok)

        # ---- E2E-07 信頼性の低いサイトを開こうとする
        with guard('E2E-07') as go:
          if go:
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=判定理由:')
            dialogs.messages.clear(); dialogs.answer = False
            popups = []
            ctx.on('page', lambda np: popups.append(np.url))
            pg.locator('a:has-text("【ダミー】極端に安いと表示するサイト")').click()
            pg.wait_for_timeout(600)
            risky_dialogs = list(dialogs.messages); risky_popups = len(popups)
            dialogs.messages.clear()
            pg.locator('a:has-text("【ダミー】公式オンラインストア(国内)")').click()
            pg.wait_for_timeout(800)
            trusted_dialogs = list(dialogs.messages)
            for extra in ctx.pages[1:]:
                extra.close()
            ok = risky_dialogs == ['confirm:このサイトは信頼性が低い可能性があります。それでも開きますか？'] and risky_popups == 0 and trusted_dialogs == []
            rec('E2E-07', f'risky={risky_dialogs}、キャンセル後に開いたタブ={risky_popups}、trusted のダイアログ={trusted_dialogs}', ok,
                'trusted のリンクは新しいタブで外部サイトへ向かう（外部への通信は止めている）')

        # ---- E2E-08 相場チェックをする
        with guard('E2E-08') as go:
          if go:
            pg.fill('input[placeholder^="例"]', 'Nintendo Switch 有機ELモデル')
            pg.get_by_role('button', name='相場', exact=True).click()
            pg.wait_for_selector('text=3,000円 〜 8,000円')
            t1 = body(pg)
            pg.fill('input[placeholder^="例"]', 'ポケモン')
            pg.get_by_role('button', name='相場', exact=True).click()
            pg.wait_for_selector('text=キーワード不足、正式な商品名を入力してください')
            ok = all(s in t1 for s in ['発売', '3,000円 〜 8,000円'])
            rec('E2E-08', '①価格帯 3,000円 〜 8,000円 の表示○ ②「キーワード不足、正式な商品名を入力してください」○', ok)

        # ---- E2E-09 お気に入りに登録して、マイページで削除する
        with guard('E2E-09') as go:
          if go:
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=判定理由:')
            dialogs.messages.clear()
            pg.get_by_role('button', name='現行販売').click()
            pg.locator('button:has-text("♡")').first.click()
            pg.wait_for_timeout(600)
            pg.get_by_role('button', name='過去の相場').click()
            pg.locator('button:has-text("♡")').first.click()
            pg.wait_for_timeout(600)
            added = list(dialogs.messages)
            hearts = pg.locator('button:has-text("♥")').count()
            pg.get_by_role('button', name='マイページ').click()
            pg.wait_for_url('**/mypage')
            pg.wait_for_selector('text=検索キーワード:')
            favs = pg.eval_on_selector_all('a[target=_blank]', 'els=>els.map(e=>[e.innerText,e.href])')
            kw = body(pg).count('検索キーワード: 軽くて防水のトレッキングシューズ')
            dialogs.messages.clear(); dialogs.answer = True
            pg.locator('button:has-text("☓")').first.click()
            pg.wait_for_timeout(800)
            del_dialogs = list(dialogs.messages)
            pg.reload(); pg.wait_for_selector('text=検索キーワード:')
            after = pg.eval_on_selector_all('a[target=_blank]', 'els=>els.map(e=>e.innerText)')
            ok = added == ['alert:お気に入りに登録されました！'] * 2 and len(favs) == 2 and favs[0][0] == 'ヤフオク!' \
                and favs[1][0] == '【ダミー】公式オンラインストア(国内)' and kw == 2 \
                and del_dialogs == ['confirm:このお気に入りを削除しますか？', 'alert:お気に入りから削除しました'] and after == ['【ダミー】公式オンラインストア(国内)']
            rec('E2E-09', f'登録={added}、♥（過去の相場タブ）={hearts}、一覧（新しい順）={[f[0] for f in favs]}、キーワード一致={kw}件、削除={del_dialogs}、再表示後={after}', ok)

        # ---- E2E-10 同じお気に入りを二重に登録しようとする
        with guard('E2E-10') as go:
          if go:
            pg.goto(BASE + '/dashboard')
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=判定理由:')
            first_btn = pg.locator('button:has-text("♥"), button:has-text("♡")').first
            txt = first_btn.inner_text(); dis = first_btn.is_disabled()
            count = sql(f"SELECT COUNT(*) FROM favorites f JOIN users u ON u.id=f.user_id WHERE u.email='{U1}'")
            rec('E2E-10', f'登録済みのカード={txt}（押せない={dis}）、DBの件数={count}', txt == '♥' and dis and count == '1',
                '登録済みは最初から ♥ で押せない（#3846）。サーバーの409は単体テストで確認済み')

        # ---- E2E-11 検索中にミニゲームで遊ぶ ＋ E2E-18 過去の相場リンクの並行取得（ERR-04）
        with guard('E2E-11') as go:
          if go or want('E2E-18'):
            timeline = []
            t0 = time.time()

            def slow(route):
                timeline.append(('smart-start', round(time.time() - t0, 2)))
                time.sleep(3)
                route.continue_()
            pg.route('**/api/smart-search', slow)
            pg.on('request', lambda r: timeline.append(('search-req', round(time.time() - t0, 2))) if '/api/search?' in r.url else None)
            pg.on('response', lambda r: timeline.append(('smart-res', round(time.time() - t0, 2))) if r.url.endswith('/api/smart-search') else None)
            pg.get_by_role('button', name='ミニゲーム').click()
            pg.get_by_role('button', name='数字バトル').click()
            pg.get_by_role('button', name='▶ スタート！').click()
            t0 = time.time(); timeline.clear()
            search(pg, '防水 トレッキングシューズ ハイカット')
            pg.wait_for_selector('text=裏側で商品を検索中です…（ゲームはそのまま続けられます）', timeout=2000)
            game_alive = pg.locator('text=▶ スタート！').count() == 0
            pg.wait_for_selector('text=検索が完了しました！', timeout=15000)
            still_game = pg.get_by_role('button', name='検索結果・画面へ戻る').count() == 1
            pg.get_by_role('button', name='検索結果を見る').click()
            pg.wait_for_selector('text=判定理由:')
            pg.unroute('**/api/smart-search')
            if want('E2E-11'):
                rec('E2E-11', f'検索中の表示○、ゲームは続く={game_alive and still_game}、完了通知→「検索結果を見る」で結果表示○', game_alive and still_game,
                    '/api/smart-search を画面側で約3秒遅らせて再現')
            if want('E2E-18'):
                req = next((t for k, t in timeline if k == 'search-req'), None)
                res = next((t for k, t in timeline if k == 'smart-res'), None)
                rec('E2E-18', f'/api/search の要求={req}秒、/api/smart-search の応答={res}秒（時系列 {timeline}）',
                    req is not None and res is not None and req < 1.0 and req < res - 2,
                    '過去の相場のリンクを、AI検索の完了を待たずに並行して取りに行く（ERR-04）')

        # ---- E2E-12 ミニゲームのスコアがマイページに反映される
        with guard('E2E-12') as go:
          if go:
            pg.get_by_role('button', name='ミニゲーム').click()
            pg.get_by_role('button', name='1.00秒目押し').click()
            pg.get_by_role('button', name='NORMAL').click()
            pg.get_by_role('button', name='▶ スタート！').click()
            pg.wait_for_timeout(1000)
            with pg.expect_response('**/api/minigame-scores') as sr:
                pg.get_by_role('button', name='ストップ！').click()
            score = sr.value.json()
            gtext = body(pg)
            err = re.search(r'[±+\-]\s?\d\.\d{3}\s?秒', gtext)
            pg.get_by_role('button', name='マイページ').click()
            pg.wait_for_url('**/mypage')
            pg.get_by_role('button', name='1.00秒目押し').first.click()
            pg.wait_for_selector('text=(自分)')
            mt = body(pg)
            me_row = pg.locator('div:has(> span:has-text("(自分)"))').first.inner_text() if pg.locator('text=(自分)').count() else ''
            ok = score.get('bestScore') is not None and err and '(自分)' in mt and 'Player-' in me_row and '@' not in mt.split('お気に入り')[0]
            rec('E2E-12', f'保存={json.dumps(score, ensure_ascii=False)}、結果の誤差={err.group(0) if err else None}、ランキングの自分の行={me_row.strip()!r}', ok,
                'ランキングの表示名は匿名名（Player-xxxxxx）で、メールアドレスは出ない')

        # ---- E2E-13 入力と結果をリセットする
        with guard('E2E-13') as go:
          if go:
            pg.goto(BASE + '/dashboard')
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=判定理由:')
            pg.fill('input[placeholder^="例"]', 'Nintendo Switch 有機ELモデル')
            pg.get_by_role('button', name='相場', exact=True).click()
            pg.wait_for_selector('text=3,000円 〜 8,000円')
            pg.get_by_role('button', name='リセット').click()
            pg.wait_for_timeout(300)
            t = body(pg)
            v = pg.input_value('input[placeholder^="例"]')
            ok = v == '' and '判定理由:' not in t and '3,000円 〜 8,000円' not in t and 'Item Journal とは' in t
            rec('E2E-13', f'検索欄={v!r}、結果なし={"判定理由:" not in t}、相場なし={"3,000円" not in t}、解説あり={"Item Journal とは" in t}', ok)

        # ---- E2E-19 ログイン時のセッションID再発行・ログアウト時のCookie削除（SEC-05）
        with guard('E2E-19') as go:
          if go:
            def sid():
                c = [c for c in ctx.cookies() if c['name'] == 'connect.sid']
                return c[0]['value'] if c else None
            def raw(v):
                from urllib.parse import unquote
                return unquote(v)[2:].split('.')[0] if v else None
            if raw(sid()) is None:  # 単独で実行したとき（--only E2E-19）は user1 でログインしておく
                login(pg, U1); pg.wait_for_url('**/dashboard')
            sid_a = raw(sid())
            # ログアウトせずに、同じブラウザで別のアカウント（user2）を登録してログインし直す
            pg.goto(BASE + '/login')
            pg.get_by_role('button', name='新規登録').click()
            pg.fill('input[type=email]', U2); pg.fill('input[type=password]', PASSWORD)
            pg.get_by_role('button', name='登録する').click()
            pg.wait_for_selector('text=/登録できました。ログインしてください。|すでに登録されているメールアドレスです/')
            if pg.get_by_role('button', name='登録する').count():
                pg.get_by_role('button', name='ログイン').last.click()  # 登録済み（再実行時）はログインモードへ
            pg.fill('input[type=password]', PASSWORD)
            pg.locator('button:has-text("ログイン")').last.click()
            pg.wait_for_url('**/dashboard')
            sid_b = raw(sid())
            a_left = sql(f"SELECT COUNT(*) FROM session WHERE sid='{sid_a}'")
            b_user = sql(f"SELECT sess->>'userId' FROM session WHERE sid='{sid_b}'")
            u2_id = sql(f"SELECT id FROM users WHERE email='{U2}'")
            # Bearer を付けても本人として扱わない（SEC-01）。偽造ではなく、本物の秘密鍵で作った JWT を使う
            token = subprocess.run(['node', '-e', f"console.log(require('{os.path.abspath(os.path.join(HERE, '../../src/node_modules/jsonwebtoken'))}').sign({{userId: {u2_id}}}, 'kari-no-himitsu-kagi', {{expiresIn: '7d'}}))"],
                                   capture_output=True, text=True).stdout.strip()
            ctx_b = browser.new_context()
            pb = new_page(ctx_b, dialogs)
            pb.goto(BASE + '/help')
            me = pb.evaluate("""async (t) => { const r = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + t } }); return r.status; }""", token)
            ctx_b.close()
            pg.get_by_role('button', name='ログアウト').click()
            pg.wait_for_url('**/login')
            sid_after = sid()
            b_left = sql(f"SELECT COUNT(*) FROM session WHERE sid='{sid_b}'")
            ok = sid_a and sid_b and sid_a != sid_b and a_left == '0' and b_user == u2_id and me == 401 and sid_after is None and b_left == '0'
            rec('E2E-19', f'ログイン中のsid={sid_a[:8]}…→ログインし直したsid={sid_b[:8]}…、古いセッション残り={a_left}、新しいセッションのuserId={b_user}（user2={u2_id}）、Bearerだけの /api/me={me}、ログアウト後のCookie={sid_after}、DBのセッション残り={b_left}',
                ok, 'ログインのたびにセッションIDを作り直し、ログアウトでCookieも消す（SEC-05）。Bearer は既定で受け付けない（SEC-01）')

        # ---- E2E-14 ログアウトする（E2E-19 でログアウト済みの状態から）
        with guard('E2E-14') as go:
          if go:
            login(pg, U1); pg.wait_for_url('**/dashboard')
            pg.get_by_role('button', name='ログアウト').click(); pg.wait_for_url('**/login'); a = pg.url
            pg.goto(BASE + '/mypage'); pg.wait_for_url('**/login'); b_ = pg.url
            pg.goto(BASE + '/'); pg.wait_for_selector('input[placeholder^="例"]'); c = pg.url
            login_btn = pg.get_by_role('button', name='ログイン').count() == 1
            pg.goto(BASE + '/dashboard'); pg.wait_for_url('**/login'); d = pg.url
            rec('E2E-14', f'①{a} ②{b_} ③{c}（「ログイン」表示={login_btn}） ④{d}',
                a.endswith('/login') and b_.endswith('/login') and c.rstrip('/') == BASE and login_btn and d.endswith('/login'))

        # ---- E2E-15 他のユーザーのお気に入りが見えない
        with guard('E2E-15') as go:
          if go:
            login(pg, U2); pg.wait_for_url('**/dashboard')
            pg.get_by_role('button', name='マイページ').click(); pg.wait_for_url('**/mypage')
            pg.wait_for_selector('text=まだお気に入りがありません。')
            u2_empty = True
            pg.goto(BASE + '/dashboard')
            search(pg, 'ゲーム機 相場'); pg.wait_for_selector('text=「相場を知りたい」')
            dialogs.messages.clear()
            pg.locator('button:has-text("♡")').nth(2).click(); pg.wait_for_timeout(600)
            pg.get_by_role('button', name='マイページ').click(); pg.wait_for_selector('text=検索キーワード:')
            u2_list = pg.eval_on_selector_all('a[target=_blank]', 'els=>els.map(e=>e.innerText)')
            pg.get_by_role('button', name='ログアウト').click(); pg.wait_for_url('**/login')
            login(pg, U1); pg.wait_for_url('**/dashboard')
            pg.get_by_role('button', name='マイページ').click(); pg.wait_for_selector('text=検索キーワード:')
            u1_list = pg.eval_on_selector_all('a[target=_blank]', 'els=>els.map(e=>e.innerText)')
            ok = u2_empty and u2_list == ['メルカリ'] and u1_list == ['【ダミー】公式オンラインストア(国内)']
            rec('E2E-15', f'user2 は最初は空○、user2={u2_list}、user1={u1_list}', ok)

        # ---- E2E-21 AI検索に失敗しても過去の相場のリンクは出る（CON-02）
        with guard('E2E-21') as go:
          if go:
            pg.goto(BASE + '/dashboard')
            pg.route('**/api/smart-search', lambda r: r.fulfill(status=500, content_type='application/json', body=json.dumps({'error': '検索に失敗しました'})))
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=検索に失敗しました。')
            t = body(pg)
            links = pg.eval_on_selector_all('a', "els=>els.filter(e=>e.innerText.endsWith(' で見る')).map(e=>e.innerText)")
            tabs = pg.get_by_role('button', name='現行販売').count() + pg.get_by_role('button', name='過去の相場').count()
            retry = pg.get_by_role('button', name='もう一度検索する').count()
            pg.unroute('**/api/smart-search')
            ok = retry == 1 and tabs == 0 and len(links) == 5 and '「今すぐ買いたい」' not in t and '表示するサイト:' not in t
            rec('E2E-21', f'エラーの文○、「もう一度検索する」={retry}、タブ={tabs}、意図・地域フィルターなし={"表示するサイト:" not in t}、過去の相場のリンク={len(links)}件',
                ok, '/api/smart-search を画面側で500にして再現。設計書の記述（基本設計書 8.1節・9.3節）と画面が一致すること')

        # ---- E2E-22 検索に失敗したあと、入力欄を変えてから「もう一度検索する」を押す（ERR-01）
        with guard('E2E-22') as go:
          if go:
            pg.goto(BASE + '/dashboard')
            sent = []
            state = {'fail': True}

            def smart(route):
                sent.append(json.loads(route.request.post_data or '{}').get('text'))
                if state['fail']:
                    route.fulfill(status=500, content_type='application/json', body=json.dumps({'error': '検索に失敗しました'}))
                else:
                    route.continue_()
            pg.route('**/api/smart-search', smart)
            search(pg, '軽くて防水のトレッキングシューズ')
            pg.wait_for_selector('text=検索に失敗しました。')
            pg.fill('input[placeholder^="例"]', '')  # 失敗のあとで入力欄を消す
            state['fail'] = False
            pg.get_by_role('button', name='もう一度検索する').click()
            pg.wait_for_selector('text=判定理由:', timeout=8000)
            cleared_ok = list(sent)
            # 入力欄を別の語に書き換えた場合も、失敗した語でやり直す
            state['fail'] = True
            search(pg, 'ゲーム機 相場')
            pg.wait_for_selector('text=検索に失敗しました。')
            pg.fill('input[placeholder^="例"]', 'まったく別の語')
            state['fail'] = False
            pg.get_by_role('button', name='もう一度検索する').click()
            pg.wait_for_selector('text=「相場を知りたい」', timeout=8000)
            pg.unroute('**/api/smart-search')
            ok = cleared_ok == ['軽くて防水のトレッキングシューズ', '軽くて防水のトレッキングシューズ'] and sent[2:] == ['ゲーム機 相場', 'ゲーム機 相場']
            rec('E2E-22', f'送られた語={sent}', ok,
                '失敗のあとで入力欄を消しても、別の語に書き換えても、「もう一度検索する」は失敗した語でやり直す（ERR-01）。/api/smart-search を画面側で500にして再現')

        ctx.close()
        browser.close()
    save()


def e2e_23(browser, dialogs):
    # ---- E2E-23 AdSense を外したビルド（VITE_ENABLE_ADSENSE=0）で使う（SEC-01・CON-06・SEC-08）
    ctx = browser.new_context()
    pg = ctx.new_page()
    pg.set_default_timeout(8000)
    external = []
    pg.route(re.compile(r'^https?://(?!localhost)'), lambda r: (external.append(r.request.url), r.abort()))
    pg.route('**/api/exchange-rate', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'usdToJpy': 150.25})))
    violations = []
    pg.on('console', lambda m: violations.append(m.text) if 'Content Security Policy' in m.text else None)
    pg.on('dialog', dialogs.handle)
    html = pg.request.get(PREVIEW + '/').text()
    pg.goto(PREVIEW + '/')
    pg.wait_for_selector('text=参考為替レート')
    meta = pg.eval_on_selector('meta[http-equiv="Content-Security-Policy"]', 'e => e.content') if pg.locator('meta[http-equiv="Content-Security-Policy"]').count() else None
    # ログインして検索まで（CSP の下でも画面が動くこと）
    pg.goto(PREVIEW + '/login')
    pg.fill('input[type=email]', U1); pg.fill('input[type=password]', PASSWORD)
    pg.locator('button:has-text("ログイン")').last.click()
    try:
        pg.wait_for_url('**/dashboard')
    except Exception:
        print('DEBUG', pg.url, body(pg)[:300], violations[:3])
        raise
    pg.fill('input[placeholder^="例"]', '軽くて防水のトレッキングシューズ')
    pg.get_by_role('button', name='検索', exact=True).click()
    pg.wait_for_selector('text=判定理由:')
    # インラインのスクリプトが止められることも確かめる
    blocked = pg.evaluate("""() => new Promise((resolve) => {
        window.__inlineRan = false;
        document.addEventListener('securitypolicyviolation', () => resolve('blocked'), { once: true });
        const s = document.createElement('script'); s.textContent = 'window.__inlineRan = true'; document.body.appendChild(s);
        setTimeout(() => resolve(window.__inlineRan ? 'ran' : 'unknown'), 500);
      })""")
    pg.goto(PREVIEW + '/privacy')
    pg.wait_for_selector('text=個人情報の利用目的')
    t = body(pg)
    ok = 'pagead2.googlesyndication.com' not in html and meta == "script-src 'self'; object-src 'none'; base-uri 'self'" \
        and blocked == 'blocked' and not any('googlesyndication' in u for u in external) \
        and '現在、当サイトでは広告を配信しておらず、Google AdSense のスクリプトも読み込んでいません。' in t \
        and 'アクセス元のIPアドレスを、サーバーのメモリ上で一時的に利用します' in t and '最終更新日: 2026年12月18日' in t
    rec('E2E-23', f'HTMLに AdSense なし={"pagead2" not in html}、CSP={meta}、ログイン・検索○、インラインスクリプト={blocked}、AdSense への通信={sum("googlesyndication" in u for u in external)}件、プライバシーポリシーの表示（広告なし・IPアドレス・最終更新日）○',
        ok, '`VERCEL=1 VITE_ENABLE_ADSENSE=0` でビルドし、vite preview で確認（SEC-01・CON-06・SEC-08）。既定のビルドに AdSense が残ることは E2E-01 で確認')
    ctx.close()


def e2e_20(browser, dialogs):
    # ---- E2E-20 IPアドレス単位のログイン失敗の上限（ERR-02）。サーバーは RATE_LIMIT_LOGIN_FAILURES_PER_HOUR=2 で起動
    ctx = browser.new_context()
    pg = new_page(ctx, dialogs)
    texts = []
    for i, email in enumerate(['e2e-ip1@example.com', 'e2e-ip2@example.com', 'e2e-ip3@example.com']):
        login(pg, email, 'wrong-password')
        pg.wait_for_timeout(700)
        texts.append(body(pg))
    last = texts[2]
    btn = pg.locator('button:has-text("制限中")')
    ok = 'リクエストが多すぎます。しばらくしてからお試しください' in last \
        and 'ログイン試行回数の上限に達したため、一時的にログインを制限しています。' in last \
        and '（4回）' not in last and btn.count() == 1 and btn.is_disabled()
    rec('E2E-20', f'1・2回目=401、3回目（別のアドレス）={"「リクエストが多すぎます…」" if "リクエストが多すぎます" in last else "?"}、補足=「ログイン試行回数の上限に達したため、一時的にログインを制限しています。」、「（4回）」の表示なし={"（4回）" not in last}、ボタン={btn.inner_text() if btn.count() else None}',
        ok, '同じIPから別々のアドレスで失敗し、IP単位の上限に達したときに「4回」と誤った理由を出さない（ERR-02）')
    ctx.close()


def save():
    out = os.path.join(HERE, 'e2e_1218_results.json')
    old = []
    if args.only and os.path.exists(out):
        old = [r for r in json.load(open(out, encoding='utf-8')) if r['id'] not in {x['id'] for x in results}]
    allr = sorted(old + results, key=lambda r: int(r['id'].split('-')[1]))
    json.dump(allr, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    ng = [r['id'] for r in results if not r['pass']]
    print(f'E2E: {len(results)}件 実行、合格 {len(results) - len(ng)}、不合格 {len(ng)} {ng}')
    sys.exit(1 if ng else 0)


if __name__ == '__main__':
    main()
