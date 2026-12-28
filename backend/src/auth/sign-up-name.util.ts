export interface SignUpClaims {
  /** Supabase が書き込む。本人は変えられない */
  app_metadata?: { providers?: unknown };
  /** 本人がいつでも書き換えられる。権限の判定に使わない */
  user_metadata?: { name?: unknown };
}

/**
 * メールで登録した人が、登録画面で入れた名前を取り出す。
 * Google でもログインできる人の名前は、Google アカウントの本名で上書きされて
 * いることがあるため使わない
 */
export function extractSignUpName({
  app_metadata,
  user_metadata,
}: SignUpClaims): string | null {
  const providers = app_metadata?.providers;
  const isEmailOnly =
    Array.isArray(providers) &&
    providers.length > 0 &&
    providers.every((provider) => provider === 'email');
  if (!isEmailOnly) return null;

  const name = user_metadata?.name;
  return typeof name === 'string' ? name : null;
}
