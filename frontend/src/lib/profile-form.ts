import type { UpdateProfileInput } from "@/graphql/generated/graphql";
import { trimOrNull } from "./form-value";

/**
 * プロフィールの文字数の上限。サーバーの検証
 * （backend/src/user/dto/user-input.constants.ts）の写しで、
 * 値が一致することを単体テストで確かめている
 */
export const PROFILE_INPUT_LIMITS = {
  name: 50,
  bio: 200,
} as const;

/** 送信する形に直す。空にした項目は null で送る（送らないと「変えない」になる） */
export function toProfileInput(values: {
  name: string;
  bio: string;
  avatarUrl: string;
}): UpdateProfileInput {
  return {
    name: values.name.trim(),
    bio: trimOrNull(values.bio),
    avatarUrl: trimOrNull(values.avatarUrl),
  };
}
