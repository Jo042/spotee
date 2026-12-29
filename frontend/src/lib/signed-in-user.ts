/**
 * ログインしていた人がいなくなったか、別の人に変わったか。
 * 同じ人のまま JWT だけが新しくなることもあるため、ID で比べる
 */
export function shouldReloadForUserChange(
  previousId: string | null,
  currentId: string | null,
): boolean {
  return previousId !== null && previousId !== currentId;
}
