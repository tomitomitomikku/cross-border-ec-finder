import React from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageMeta } from '../usePageMeta';

// AdSense のスクリプトを読み込むか（指摘事項_31 SEC-01・CON-06）。ビルド時の環境変数 VITE_ENABLE_ADSENSE が '0' のときだけ外す。
// 外したときは、広告を配信していないことをこのページにも表示する（vite.config.js の adsenseToggle と同じ値を見る）
const ADSENSE_ENABLED = import.meta.env.VITE_ENABLE_ADSENSE !== '0';

interface PrivacyPolicyProps {
  onBack?: () => void;
}

export const PrivacyPolicy: React.FC<PrivacyPolicyProps> = ({ onBack }) => {
  const navigate = useNavigate();
  usePageMeta(
    'プライバシーポリシー・免責事項 | Item Journal',
    'Item Journal（item-journal.com）のプライバシーポリシーと免責事項です。取得する情報の利用目的、Cookie・広告（Google AdSense）の扱い、表示内容の正確性などについて説明しています。'
  );

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate('/');
    }
  };

  return (
    <div className="mx-auto my-6 max-w-[800px] rounded-xl border border-line bg-paper p-5 leading-relaxed text-ink shadow-xs">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy pb-3">
        <div>
          <h1 className="m-0 text-xl font-bold text-navy">
            Item Journal - プライバシーポリシー・免責事項
          </h1>
          <p className="m-0 mt-1 text-xs text-ink/70">
            最終更新日: 2026年12月18日 / 対象サイト: Item Journal (item-journal.com)
          </p>
        </div>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={handleBack}
            className="cursor-pointer rounded-md border-0 bg-navy px-3.5 py-1.5 text-sm font-medium text-paper transition hover:bg-stamp-red"
          >
            検索に戻る
          </button>
          <button
            type="button"
            onClick={() => navigate('/help')}
            className="cursor-pointer rounded-md border border-navy bg-white px-3.5 py-1.5 text-sm font-medium text-navy transition hover:bg-navy/5"
          >
            ヘルプ
          </button>
        </div>
      </div>

      <section className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          1. 個人情報の利用目的
        </h2>
        <p className="m-0 text-sm text-ink">
          Item Journal（以下「当サイト」）では、ユーザー登録・ログイン機能やお問い合わせの際に、メールアドレス等の個人情報をご登録いただく場合があります。取得した個人情報は、アカウント認証、サービス機能の提供、およびお問い合わせへの回答・必要なご連絡のみに利用し、これらの目的以外では利用いたしません。
        </p>
        <p className="m-0 mt-2.5 text-sm text-ink">
          また、不正なログインの試行や短時間の大量のアクセスを防ぐため、アクセス元のIPアドレスを、サーバーのメモリ上で一時的に利用します（最長で約1時間。データベースには保存せず、サーバーの再起動で消えます）。ミニゲームのランキングには、メールアドレスではなく、アカウントごとに作った匿名の表示名（Player-xxxxxx）を表示します。
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          2. 広告の配信および Cookie の利用について（Google AdSense）
        </h2>
        {!ADSENSE_ENABLED && (
          <p className="m-0 mb-2.5 rounded-md bg-paper/60 p-2 text-sm text-ink">
            現在、当サイトでは広告を配信しておらず、Google AdSense のスクリプトも読み込んでいません。今後広告の配信を始める場合は、以下の内容に沿って取り扱います。
          </p>
        )}
        <p className="m-0 mb-2.5 text-sm text-ink">
          当サイトでは、第三者配信の広告サービス（Google AdSense）を利用しています。このような広告配信事業者は、ユーザーの興味に応じた商品やサービスの広告を表示するため、当サイトや他サイトへのアクセスに関する情報「Cookie（クッキー）」（氏名、住所、メールアドレス、電話番号は含まれません）を使用することがあります。また、ミニゲームのハイスコアや難易度解放状態などの設定保持のためにブラウザのローカルストレージ（localStorage）を利用する場合があります。
        </p>
        <p className="m-0 text-sm text-ink">
          Google AdSense に関して、このプロセスの詳細や情報が広告配信事業者に使用されないようにする方法については、
          <a
            href="https://policies.google.com/technologies/ads?hl=ja"
            target="_blank"
            rel="noopener noreferrer"
            className="mx-1 font-medium text-navy underline hover:text-stamp-red"
          >
            Google の広告とプライバシーに関するポリシー
          </a>
          をご覧ください。また、ユーザーは Google の
          <a
            href="https://myadcenter.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="mx-1 font-medium text-navy underline hover:text-stamp-red"
          >
            マイ アド センター
          </a>
          にアクセスすることで、パーソナライズ広告を無効にすることができます。ブラウザの設定から Cookie を無効にすることも可能ですが、一部機能が正常に動作しない場合があります。
        </p>
      </section>

      <section className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          3. 免責事項（価格・為替・関税・商品情報について）
        </h2>
        <div className="mb-2.5 rounded-r-md border-l-4 border-stamp-red bg-stamp-red/10 px-3 py-2 text-xs sm:text-sm font-medium text-stamp-red">
          実際の購入手続きの際は、必ずリンク先の販売サイトにて最終的な金額・条件をご確認ください。
        </div>
        <ul className="m-0 list-disc space-y-1.5 pl-5 text-sm text-ink">
          <li>
            当サイトに掲載されている各ECサイト（Amazon、eBay、楽天市場 等）の商品価格、送料、在庫状況、および日本円換算額は、取得時点の参考値または概算値です。為替レートの変動や販売元の価格改定により実際の請求額と異なる場合があります。
          </li>
          <li>
            個人輸入に伴う関税・消費税・通関手数料の有無および金額は、商品の材質・原産国・課税価格や税関の判断によって変動するため、当サイトはその正確性を保証するものではありません。
          </li>
          <li>
            当サイトからのリンクやバナーなどで移動した外部サイトで提供される情報、サービス、取引等について一切の責任を負いません。
          </li>
        </ul>
      </section>

      <section className="mb-6 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          4. 著作権・知的財産権・ポリシーの変更について
        </h2>
        <p className="m-0 mb-2 text-sm text-ink">
          当サイトで掲載している文章や画像、システム構成などの著作権は運営者に帰属します。法的に認められる引用の範囲を超えて、無断で転載・複製することを禁止します。また、各ECサイトの名称・ロゴ・商品画像の権利はそれぞれの権利所有者に帰属します。
        </p>
        <p className="m-0 text-sm text-ink">
          当サイトは、法令やサービス内容の変更に応じて、本ポリシーの内容を適宜見直し・改定することがあります。重要な変更がある場合は当サイト上でお知らせします。
        </p>
      </section>

      <section className="mb-2 rounded-xl border border-line bg-white p-4 shadow-2xs">
        <h2 className="mt-0 border-b-2 border-navy pb-1.5 text-base font-bold text-navy">
          5. お問い合わせ・運営者情報
        </h2>
        <p className="m-0 mb-2.5 text-sm text-ink">
          当サイトの運営に関するご質問、不具合のご報告、掲載内容に関するお問い合わせは、以下の連絡先までお願いいたします。
        </p>
        <table className="w-full border-collapse text-xs sm:text-sm">
          <tbody>
            <tr>
              <th className="w-32 border border-line bg-navy px-2.5 py-2 text-left font-medium text-paper">
                サービス名
              </th>
              <td className="border border-line px-2.5 py-2 text-ink">
                Item Journal（越境EC比較ツール）
              </td>
            </tr>
            <tr>
              <th className="border border-line bg-navy px-2.5 py-2 text-left font-medium text-paper">
                運営者
              </th>
              <td className="border border-line px-2.5 py-2 text-ink">
                Item Journal 運営事務局
              </td>
            </tr>
            <tr>
              <th className="border border-line bg-navy px-2.5 py-2 text-left font-medium text-paper">
                連絡先
              </th>
              <td className="border border-line px-2.5 py-2 text-ink">
                <a
                  href="mailto:fugaoyongren@gmail.com"
                  className="font-medium text-navy underline hover:text-stamp-red"
                >
                  fugaoyongren@gmail.com
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
};

export default PrivacyPolicy;