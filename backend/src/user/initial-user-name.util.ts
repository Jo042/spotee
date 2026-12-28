import { maxLength } from 'class-validator';
import { NAME_MAX_LENGTH } from './dto/user-input.constants';

export const UNSET_USER_NAME = '名前未設定';

/** 登録画面を通らずに送られた値も届くため、プロフィール編集と同じ決まりで確かめる */
export function toInitialUserName(signUpName: string | null): string {
  const name = signUpName?.trim();
  return name && maxLength(name, NAME_MAX_LENGTH) ? name : UNSET_USER_NAME;
}
