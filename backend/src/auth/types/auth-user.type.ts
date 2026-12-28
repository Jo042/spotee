export interface AuthUser {
  supabaseId: string;
  email: string;
  /** 登録画面で本人が入れた名前。無いときと、本人が入れたと言い切れないときは null */
  signUpName: string | null;
}
