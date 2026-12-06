import { createTestApp, type TestApp } from './support/test-app';
import {
  createLike,
  createSpot,
  createUser,
  resetDatabase,
} from './support/fixtures';
import { sendConcurrentlyThroughGate } from './support/concurrency';

const TOGGLE_LIKE = `
  mutation ($spotId: ID!) { toggleLike(spotId: $spotId) { liked likeCount } }
`;

const CONCURRENCY = 5;

describe('いいねの同時実行', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  async function setup() {
    const owner = await createUser(t.prisma, '投稿者');
    const spot = await createSpot(t.prisma, owner.user.id);
    return { spot };
  }

  const toggleLike = (spotId: string, token: string) => () =>
    t.graphql(TOGGLE_LIKE, { variables: { spotId }, token });

  async function countsOf(spotId: string) {
    const [rows, spot] = await Promise.all([
      t.prisma.like.count({ where: { spotId } }),
      t.prisma.spot.findUniqueOrThrow({
        where: { id: spotId },
        select: { likeCount: true },
      }),
    ]);
    return { rows, likeCount: spot.likeCount };
  }

  it('同じ人のいいねが同時に届くと、1本だけ成功し残りはエラーになる。行と数は一致する', async () => {
    const { spot } = await setup();
    const me = await createUser(t.prisma, '自分');

    const responses = await sendConcurrentlyThroughGate(
      t.prisma,
      spot.id,
      Array.from({ length: CONCURRENCY }, () => toggleLike(spot.id, me.token)),
    );

    expect(responses.filter((res) => res.errors)).toHaveLength(CONCURRENCY - 1);
    expect(await countsOf(spot.id)).toEqual({ rows: 1, likeCount: 1 });
  });

  it('同じ人の取り消しが同時に届くと、1本だけ成功し残りはエラーになる。行と数は一致する', async () => {
    const { spot } = await setup();
    const me = await createUser(t.prisma, '自分');
    await createLike(t.prisma, me.user.id, spot.id);

    const responses = await sendConcurrentlyThroughGate(
      t.prisma,
      spot.id,
      Array.from({ length: CONCURRENCY }, () => toggleLike(spot.id, me.token)),
    );

    expect(responses.filter((res) => res.errors)).toHaveLength(CONCURRENCY - 1);
    expect(await countsOf(spot.id)).toEqual({ rows: 0, likeCount: 0 });
  });

  it('別の人のいいねが同時に届くと、全部が成功し、行と数は人数に一致する', async () => {
    const { spot } = await setup();
    const users = await Promise.all(
      Array.from({ length: CONCURRENCY }, (_, i) =>
        createUser(t.prisma, `利用者${i}`),
      ),
    );

    const responses = await sendConcurrentlyThroughGate(
      t.prisma,
      spot.id,
      users.map((user) => toggleLike(spot.id, user.token)),
    );

    expect(responses.filter((res) => res.errors)).toHaveLength(0);
    expect(await countsOf(spot.id)).toEqual({
      rows: CONCURRENCY,
      likeCount: CONCURRENCY,
    });
  });
});
