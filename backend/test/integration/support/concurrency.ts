import type { PrismaService } from '../../../prisma/prisma.service';

const POLL_INTERVAL_MS = 20;
const WAIT_TIMEOUT_MS = 5000;

/**
 * スポットの行に関門（行ロック）を置いてから requests を1本ずつ送り、
 * 全部がロック待ちになったことを確かめてから関門を外す。
 *
 * 同時に送るだけでは、実際には1本ずつ処理されて重ならないことがある。
 * 関門で止めることで、すべてのトランザクションが同時に開いている状態を毎回作る。
 * 届く順番で待つかどうかが変わるので、止まったのを見てから次を送り、順番も固定する
 */
export async function sendConcurrentlyThroughGate<T>(
  prisma: PrismaService,
  spotId: string,
  requests: (() => Promise<T>)[],
): Promise<T[]> {
  const sent: Promise<T>[] = [];

  try {
    await prisma.$transaction(
      async (tx) => {
        // UPDATE と同じ強さのロック。外部キーの確認（FOR KEY SHARE）とはぶつからないので、
        // リクエストは like_count の更新か、同じ行への書き込みの手前まで進んで止まる
        await tx.$queryRaw`SELECT 1 FROM spots WHERE id = ${spotId} FOR NO KEY UPDATE`;
        for (const send of requests) {
          sent.push(send());
          await waitForLockWaiters(prisma, sent.length);
        }
      },
      { timeout: WAIT_TIMEOUT_MS * 2 },
    );
  } catch (error) {
    await Promise.allSettled(sent);
    throw error;
  }

  return Promise.all(sent);
}

/**
 * 関門のトランザクションの外で数える。pg_stat_activity はトランザクションの中では
 * 最初に読んだ時点の写しを返し続けるため、中で数えると待ちが増えても見えない
 */
async function waitForLockWaiters(
  prisma: PrismaService,
  expected: number,
): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;

  for (;;) {
    const [{ waiting }] = await prisma.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
    `;
    if (waiting >= expected) return;
    if (Date.now() > deadline) {
      throw new Error(
        `ロック待ちが ${expected} 本になりませんでした（${waiting} 本）`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}
