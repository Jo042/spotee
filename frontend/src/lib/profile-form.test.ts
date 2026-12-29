import { describe, it, expect } from "vitest";
import {
  BIO_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from "../../../backend/src/user/dto/user-input.constants";
import { PROFILE_INPUT_LIMITS, toProfileInput } from "./profile-form";

describe("PROFILE_INPUT_LIMITS", () => {
  it("フロントの文字数の上限が、バックエンドの検証の上限と一致する", () => {
    expect(PROFILE_INPUT_LIMITS).toEqual({
      name: NAME_MAX_LENGTH,
      bio: BIO_MAX_LENGTH,
    });
  });
});

describe("toProfileInput", () => {
  const values = { name: "たなか", bio: "カフェが好きです", avatarUrl: "" };

  it("自己紹介を空にしたら、null を送る（送らないと「変えない」になる）", () => {
    expect(toProfileInput({ ...values, bio: "" }).bio).toBeNull();
  });

  it("自己紹介が空白だけでも、null を送る", () => {
    expect(toProfileInput({ ...values, bio: " \n　" }).bio).toBeNull();
  });

  it("名前と自己紹介は、前後の空白を除いて送る", () => {
    expect(
      toProfileInput({ ...values, name: " たなか ", bio: " 旅行\nカフェ " }),
    ).toMatchObject({ name: "たなか", bio: "旅行\nカフェ" });
  });

  it("画像が無ければ null、あれば URL を送る", () => {
    const url = "https://example.com/me.jpg";
    expect(toProfileInput(values).avatarUrl).toBeNull();
    expect(toProfileInput({ ...values, avatarUrl: url }).avatarUrl).toBe(url);
  });
});
