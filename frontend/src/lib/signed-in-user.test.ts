import { describe, expect, it } from "vitest";
import { shouldReloadForUserChange } from "./signed-in-user";

describe("shouldReloadForUserChange", () => {
  it("ログアウトしたら読み込み直す", () => {
    expect(shouldReloadForUserChange("user-a", null)).toBe(true);
  });

  it("別の人に変わったら読み込み直す", () => {
    expect(shouldReloadForUserChange("user-a", "user-b")).toBe(true);
  });

  it("ログインしただけなら読み込み直さない", () => {
    expect(shouldReloadForUserChange(null, "user-a")).toBe(false);
  });

  it("同じ人のままなら読み込み直さない（JWT の更新など）", () => {
    expect(shouldReloadForUserChange("user-a", "user-a")).toBe(false);
  });

  it("ログインしていないままなら読み込み直さない", () => {
    expect(shouldReloadForUserChange(null, null)).toBe(false);
  });
});
