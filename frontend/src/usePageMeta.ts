import { useEffect } from 'react';

/**
 * ページごとに document.title と meta description を切り替える。
 * ページを離れると index.html の値に戻す。
 *
 * 注意：SNS（X・LINE・Facebook など）のクローラーは JavaScript を実行しないため、
 * シェア時の OGP は常に index.html に書いた内容になる。ここで変わるのは
 * ブラウザのタブ名と、JavaScript を実行する検索エンジン（Google など）が読む値。
 */
export function usePageMeta(title: string, description: string): void {
  useEffect(() => {
    const prevTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevDescription = meta?.getAttribute('content') ?? null;

    document.title = title;
    if (meta) meta.setAttribute('content', description);

    return () => {
      document.title = prevTitle;
      if (meta && prevDescription !== null) meta.setAttribute('content', prevDescription);
    };
  }, [title, description]);
}
