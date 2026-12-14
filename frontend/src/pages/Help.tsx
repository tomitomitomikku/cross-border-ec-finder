import React from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageMeta } from '../usePageMeta';

export default function Help() {
  const navigate = useNavigate();
  usePageMeta(
    'ヘルプ・使い方 | Item Journal',
    '海外通販・個人輸入のヘルプです。決済方法、関税・消費税の目安、怪しいサイトの見分け方、よく使う英単語、転送サービスの使い方と、Item Journal の使い方をまとめています。'
  );

  return (
    <div className="mx-auto my-6 max-w-[800px] rounded-xl border border-line bg-paper p-5 leading-relaxed text-ink shadow-xs">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy pb-3">
        <h1 className="m-0 text-xl font-bold text-navy">Item Journal - ヘルプ</h1>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="cursor-pointer rounded-md border-0 bg-navy px-3.5 py-1.5 text-sm font-medium text-paper transition hover:bg-stamp-red"
          >
            検索に戻る
          </button>
          <button
            type="button"
            onClick={() => navigate('/mypage')}
            className="cursor-pointer rounded-md border border-navy bg-white px-3.5 py-1.5 text-sm font-medium text-navy transition hover:bg-navy/5"
          >
            マイページ
          </button>
        </div>
      </div>

      <nav className="mb-5 rounded-xl border border-navy/40 bg-white p-3.5 shadow-2xs">
        <h3 className="m-0 mb-2 text-sm font-bold text-navy">目次</h3>
        <ul className="m-0 list-disc space-y-1 pl-5 text-sm">
          <li>
            <a href="#payment" className="text-navy no-underline hover:text-stamp-red hover:underline">
              1. 決済方法について
            </a>
          </li>
          <li>
            <a href="#tax" className="text-navy no-underline hover:text-stamp-red hover:underline">
              2. 関税・消費税の仕組み
            </a>
          </li>
          <li>
            <a href="#scam" className="text-navy no-underline hover:text-stamp-red hover:underline">
              3. 怪しいサイトの見分け方
            </a>
          </li>
          <li>
            <a href="#glossary" className="text-navy no-underline hover:text-stamp-red hover:underline">
              4. よく使う英単語辞典
            </a>
          </li>
          <li>
            <a href="#forwarding" className="text-navy no-underline hover:text-stamp-red hover:underline">
              5. 転送サービスについて
            </a>
          </li>
          <li>
            <a href="#usage-faq" className="text-navy no-underline hover:text-stamp-red hover:underline">
              6. Item Journal の使い方・Q&A
            </a>
          </li>
        </ul>
      </nav>

      <section id="payment" className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          1. 決済方法について
        </h2>
        <p className="text-sm text-ink">海外サイトでは主に以下の決済方法が使われます。</p>
        <table className="mt-2.5 w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-navy text-paper">
              <th className="border border-line px-2.5 py-2 text-left font-medium">決済方法</th>
              <th className="border border-line px-2.5 py-2 text-left font-medium">特徴</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">クレジットカード</td>
              <td className="border border-line px-2.5 py-2">一番一般的。3Dセキュア(本人認証)が求められる場合がある</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">PayPal</td>
              <td className="border border-line px-2.5 py-2">カード情報をサイトに直接渡さずに決済できるので比較的安全。多くのECサイトで対応</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Wise (旧TransferWise)</td>
              <td className="border border-line px-2.5 py-2">海外送金サービス。銀行振込よりレートが良いことが多い</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2.5 text-xs text-ink/70">
          銀行振込のみしか選べないサイトは、後述の「怪しいサイトの見分け方」に該当することが多いので注意してください。
        </p>
      </section>

      <section id="tax" className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          2. 関税・消費税の仕組み
        </h2>
        <p className="m-0 mb-2.5 text-sm text-ink">
          海外から商品を個人輸入する場合、商品の価格や種類によって関税・消費税がかかることがあります。
          金額はサイト購入時の価格には含まれておらず、荷物が日本に届く際に配達員への現金払いや事前オンライン決済で別途請求されるケースが多いため、事前に目安を知っておくと安心です。
        </p>
        <ul className="m-0 list-disc space-y-1 pl-5 text-sm text-ink">
          <li>
            <strong>16,666円以下（原則免税）：</strong>個人使用目的の輸入で、商品代金（または商品代金×0.6＋送料）の課税価格が1万円以下（小売価格ベースで約16,666円以下）の場合、原則として関税・消費税は免除されます。
          </li>
          <li>
            <strong>例外品目に注意：</strong>革製品（バッグ・靴・財布など）やニット製品などは、16,666円以下であっても関税がかかる場合があります。
          </li>
        </ul>
      </section>

      <section id="scam" className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          3. 怪しいサイトの見分け方
        </h2>
        <div className="mb-2.5 rounded-r-md border-l-4 border-stamp-red bg-stamp-red/10 px-3 py-2.5 text-sm font-medium text-stamp-red">
          以下に複数当てはまる場合は、購入前に一度立ち止まって確認しましょう。
        </div>
        <ul className="m-0 list-disc space-y-1 pl-5 text-sm text-ink">
          <li>価格が相場より極端に安い</li>
          <li>支払い方法が銀行振込のみ</li>
          <li>サイト全体の日本語/英語が不自然(機械翻訳感が強い)</li>
          <li>会社情報・住所・問い合わせ先が不明瞭</li>
          <li>レビュー・評価が全くない、または不自然に高評価ばかり</li>
          {/* #3559: 要件定義書 FR-07 の項目 */}
          <li>ドメイン(URL)の取得時期が新しい(登録から間もない)</li>
          <li>有名ブランドや大手サイトに似せたドメイン(なりすましドメイン)。例: 綴りを1文字変えたURLや、ハイフンを多用したURL</li>
          <li>鍵マーク(SSL / https)があるだけで安心しない。鍵マークは通信が暗号化されていることを示すだけで、運営者が信頼できることを保証するものではない</li>
        </ul>
      </section>

      <section id="glossary" className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          4. よく使う英単語辞典
        </h2>
        <table className="mt-2.5 w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-navy text-paper">
              <th className="border border-line px-2.5 py-2 text-left font-medium">英単語</th>
              <th className="border border-line px-2.5 py-2 text-left font-medium">意味</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Buy It Now</td>
              <td className="border border-line px-2.5 py-2">即決価格(入札せずすぐ購入できる)</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Bid</td>
              <td className="border border-line px-2.5 py-2">入札</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Sold</td>
              <td className="border border-line px-2.5 py-2">売却済み・落札済み</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Shipping</td>
              <td className="border border-line px-2.5 py-2">配送・送料</td>
            </tr>
            {/* #3559: 要件定義書 FR-07 の項目 */}
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Ships to</td>
              <td className="border border-line px-2.5 py-2">発送先(配送できる国・地域)。「Japan」が含まれていないと日本へは届かない</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Tracking number</td>
              <td className="border border-line px-2.5 py-2">追跡番号(荷物の配送状況を調べるための番号)</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">In Stock / Out of Stock</td>
              <td className="border border-line px-2.5 py-2">在庫あり / 在庫切れ</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">Pre-owned / Used</td>
              <td className="border border-line px-2.5 py-2">中古品（状態説明欄の Condition もあわせて確認）</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section id="forwarding" className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          5. 転送サービスについて
        </h2>
        <p className="m-0 mb-2.5 text-sm text-ink">
          海外のECサイトや出品者によっては、「日本への直接配送（International Shipping）に対応していない」ケースがあります。その際に役立つのが<strong>海外転送サービス（パッケージフォワーディング）</strong>です。
        </p>

        <div className="mb-3 rounded-lg border border-navy/20 bg-paper/60 p-3 text-xs sm:text-sm">
          <p className="m-0 mb-1.5 font-bold text-navy">利用の基本ステップ</p>
          <ol className="m-0 list-decimal space-y-1 pl-5 text-ink">
            <li>転送サービスに無料登録し、現地（アメリカ・イギリス・中国など）の専用倉庫住所を取得する</li>
            <li>海外ECサイトの配送先（Shipping Address）にその現地倉庫住所を入力して購入する</li>
            <li>倉庫に荷物が届いたら、転送サービスのマイページから日本への国際発送手続き（送料決済）を行う</li>
          </ol>
        </div>

        <table className="mt-2.5 w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-navy text-paper">
              <th className="border border-line px-2.5 py-2 text-left font-medium">ポイント</th>
              <th className="border border-line px-2.5 py-2 text-left font-medium">内容・注意点</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">同梱発送（まとめ梱包）</td>
              <td className="border border-line px-2.5 py-2">複数のショップで買った商品を1つの箱にまとめて日本へ送れるため、個別発送より国際送料を抑えやすい</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">禁制品の確認</td>
              <td className="border border-line px-2.5 py-2">リチウムイオン電池単体、スプレー缶、香水・アルコール類など航空便で送れない品目があるため事前確認が必要</td>
            </tr>
            <tr>
              <td className="border border-line px-2.5 py-2 font-bold text-navy">転送手数料・保管期限</td>
              <td className="border border-line px-2.5 py-2">国際送料のほかに梱包手数料や無料保管期間（例：30日間）が設定されているため、各社の料金表を確認する</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section id="usage-faq" className="mb-2 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          6. Item Journal の使い方・Q&A
        </h2>
        <div className="space-y-3 text-xs sm:text-sm text-ink">
          <div>
            <p className="m-0 font-bold text-navy">Q. 「検索」と「相場」はどう使い分ければいいですか？</p>
            <p className="m-0 mt-1 text-ink/85">
              今すぐ買える出品や販売先を探したいときは「検索」、発売時期や発売元、参考価格帯の目安を確認したいときは「相場」を押してください。検索結果の「国内／国外」フィルターや「現行販売／過去の相場」タブを切り替えることで、国内外の比較がしやすくなります。
            </p>
          </div>
          <div className="border-t border-line pt-2.5">
            <p className="m-0 font-bold text-navy">Q. 表示される価格や信頼度ラベルは確定情報ですか？</p>
            <p className="m-0 mt-1 text-ink/85">
              為替レートや相場目安、サイトの信頼度表示は参考情報です。実際の販売価格・在庫状況・送料・関税はショップや時期によって変動するため、購入前に必ず各販売サイトの商品ページと利用規約をご確認ください。
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}