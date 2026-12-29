/** 空白だけの入力は null にする。サーバーでは null が「消す」になる */
export function trimOrNull(value: string | null | undefined): string | null {
  return value?.trim() || null;
}
