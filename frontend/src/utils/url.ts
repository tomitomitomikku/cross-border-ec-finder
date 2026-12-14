// URLスキーム検証（XSS対策、Redmine #3549）。http: または https: のみ true を返す
export function isSafeUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// href に渡す値。安全でないURLは '#' にしてリンクを無効にする
export function safeHref(url: unknown): string {
  return isSafeUrl(url) ? (url as string) : '#';
}
