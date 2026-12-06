import {
  createTestApp,
  type GraphQLResponse,
  type TestApp,
} from './support/test-app';
import {
  createLike,
  createSpot,
  createUser,
  resetDatabase,
} from './support/fixtures';
import { sendConcurrentlyThroughGate } from './support/concurrency';

const LIKE_SPOT = `
  mutation ($spotId: ID!) { likeSpot(spotId: $spotId) { isLiked likeCount } }
`;
const UNLIKE_SPOT = `
  mutation ($spotId: ID!) { unlikeSpot(spotId: $spotId) { isLiked likeCount } }
`;
const TOGGLE_LIKE = `
  mutation ($spotId: ID!) { toggleLike(spotId: $spotId) { liked likeCount } }
`;

type SpotLikeState = { isLiked: boolean | null; likeCount: number };

const CONCURRENCY = 5;

describe('いいね', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  async function createOthersSpot() {
    const owner = await createUser(t.prisma, '投稿者');
    return createSpot(t.prisma, owner.user.id);
  }

  const likeSpot = (spotId: string, token?: string) => () =>
    t.graphql<{ likeSpot: SpotLikeState }>(LIKE_SPOT, {
      variables: { spotId },
      token,
    });

  const unlikeSpot = (spotId: string, token?: string) => () =>
    t.graphql<{ unlikeSpot: SpotLikeState }>(UNLIKE_SPOT, {
      variables: { spotId },
      token,
    });

  const toggleLike = (spotId: string, token: string) => () =>
    t.graphql(TOGGLE_LIKE, { variables: { spotId }, token });

  const times = <T>(count: number, send: () => Promise<T>) =>
    Array.from({ length: count }, () => send);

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

  describe('認可', () => {
    it('未ログインではいいねできない', async () => {
      const spot = await createOthersSpot();

      const res = await likeSpot(spot.id)();

      expect(res.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
      expect(await countsOf(spot.id)).toEqual({ rows: 0, likeCount: 0 });
    });

    it('いいねすると、ログインしている本人のいいねとして記録される', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');

      const res = await likeSpot(spot.id, me.token)();

      expect(res.data?.likeSpot).toEqual({ isLiked: true, likeCount: 1 });
      expect(await t.prisma.like.findMany()).toEqual([
        expect.objectContaining({ userId: me.user.id, spotId: spot.id }),
      ]);
    });

    it('取り消しても、他人のいいねは消えず数も変わらない', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');
      const other = await createUser(t.prisma, '他人');
      await createLike(t.prisma, other.user.id, spot.id);

      const res = await unlikeSpot(spot.id, me.token)();

      expect(res.data?.unlikeSpot).toEqual({ isLiked: false, likeCount: 1 });
      expect(await t.prisma.like.findMany()).toEqual([
        expect.objectContaining({ userId: other.user.id, spotId: spot.id }),
      ]);
    });
  });

  describe('冪等性', () => {
    it('同じ人が続けて2回いいねしても、2回目も成功し、行は1つ・数は1のまま', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');

      await likeSpot(spot.id, me.token)();
      const second = await likeSpot(spot.id, me.token)();

      expect(second.data?.likeSpot).toEqual({ isLiked: true, likeCount: 1 });
      expect(await countsOf(spot.id)).toEqual({ rows: 1, likeCount: 1 });
    });

    it('いいねしていないスポットを取り消しても成功し、数は0のまま', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');

      const res = await unlikeSpot(spot.id, me.token)();

      expect(res.data?.unlikeSpot).toEqual({ isLiked: false, likeCount: 0 });
      expect(await countsOf(spot.id)).toEqual({ rows: 0, likeCount: 0 });
    });
  });

  describe('同時実行', () => {
    it('同じ人のいいねが同時に届いても、全部が成功し、行は1つ・数は1', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');

      const responses = await sendConcurrentlyThroughGate(
        t.prisma,
        spot.id,
        times(CONCURRENCY, likeSpot(spot.id, me.token)),
      );

      expect(responses.map((res) => res.data?.likeSpot)).toEqual(
        Array(CONCURRENCY).fill({ isLiked: true, likeCount: 1 }),
      );
      expect(await countsOf(spot.id)).toEqual({ rows: 1, likeCount: 1 });
    });

    it('同じ人の取り消しが同時に届いても、全部が成功し、行は0・数は0', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');
      await createLike(t.prisma, me.user.id, spot.id);

      const responses = await sendConcurrentlyThroughGate(
        t.prisma,
        spot.id,
        times(CONCURRENCY, unlikeSpot(spot.id, me.token)),
      );

      expect(responses.filter((res) => res.errors)).toHaveLength(0);
      expect(await countsOf(spot.id)).toEqual({ rows: 0, likeCount: 0 });
    });

    it('別の人のいいねが同時に届くと、全部が成功し、行と数は人数に一致する', async () => {
      const spot = await createOthersSpot();
      const users = await Promise.all(
        Array.from({ length: CONCURRENCY }, (_, i) =>
          createUser(t.prisma, `利用者${i}`),
        ),
      );

      const responses = await sendConcurrentlyThroughGate(
        t.prisma,
        spot.id,
        users.map((user) => likeSpot(spot.id, user.token)),
      );

      expect(responses.filter((res) => res.errors)).toHaveLength(0);
      expect(await countsOf(spot.id)).toEqual({
        rows: CONCURRENCY,
        likeCount: CONCURRENCY,
      });
    });

    it('同じ人のいいねと取り消しが同時に届いても、全部が成功し、行と数は一致する', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');
      // いいね済みから始める。取り消しが先に行を消し、いいねがその確定を待つ形で全部が止まる
      await createLike(t.prisma, me.user.id, spot.id);

      const responses = await sendConcurrentlyThroughGate<
        GraphQLResponse<unknown>
      >(t.prisma, spot.id, [
        unlikeSpot(spot.id, me.token),
        likeSpot(spot.id, me.token),
        unlikeSpot(spot.id, me.token),
        likeSpot(spot.id, me.token),
      ]);

      expect(responses.filter((res) => res.errors)).toHaveLength(0);
      const { rows, likeCount } = await countsOf(spot.id);
      expect(rows).toBeLessThanOrEqual(1);
      expect(likeCount).toBe(rows);
    });
  });

  // 直す前の toggleLike で、上の同時実行と同じ条件を流した結果
  describe('toggleLike の同時実行', () => {
    it('同じ人のいいねが同時に届くと、1本だけ成功し残りはエラーになる。行と数は一致する', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');

      const responses = await sendConcurrentlyThroughGate(
        t.prisma,
        spot.id,
        times(CONCURRENCY, toggleLike(spot.id, me.token)),
      );

      expect(responses.filter((res) => res.errors)).toHaveLength(
        CONCURRENCY - 1,
      );
      expect(await countsOf(spot.id)).toEqual({ rows: 1, likeCount: 1 });
    });

    it('同じ人の取り消しが同時に届くと、1本だけ成功し残りはエラーになる。行と数は一致する', async () => {
      const spot = await createOthersSpot();
      const me = await createUser(t.prisma, '自分');
      await createLike(t.prisma, me.user.id, spot.id);

      const responses = await sendConcurrentlyThroughGate(
        t.prisma,
        spot.id,
        times(CONCURRENCY, toggleLike(spot.id, me.token)),
      );

      expect(responses.filter((res) => res.errors)).toHaveLength(
        CONCURRENCY - 1,
      );
      expect(await countsOf(spot.id)).toEqual({ rows: 0, likeCount: 0 });
    });

    it('別の人のいいねが同時に届くと、全部が成功し、行と数は人数に一致する', async () => {
      const spot = await createOthersSpot();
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
});
