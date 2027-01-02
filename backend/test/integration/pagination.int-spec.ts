import { randomUUID } from 'node:crypto';
import { createTestApp, type TestApp } from './support/test-app';
import {
  createFolder,
  createSpot,
  createUser,
  resetDatabase,
} from './support/fixtures';

const TOTAL = 51;
const CONNECTION = `edges { node { id } } pageInfo { hasNextPage endCursor }`;

type Connection = {
  edges: { node: { id: string } }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};
type ListResult = { list?: Connection; folder?: { list: Connection } | null };
type PageVariables = { first?: number | null; after?: string };

/** userId はプロフィールの持ち主、folderId はその人のフォルダ */
const LISTS = [
  ['spots', `list: spots(first: $first, after: $after)`],
  [
    'userSpots',
    `list: userSpots(userId: $userId, first: $first, after: $after)`,
  ],
  ['mySpots', `list: mySpots(first: $first, after: $after)`],
  ['myLikedSpots', `list: myLikedSpots(first: $first, after: $after)`],
  [
    'userFollowers',
    `list: userFollowers(userId: $userId, first: $first, after: $after)`,
  ],
  [
    'userFollowing',
    `list: userFollowing(userId: $userId, first: $first, after: $after)`,
  ],
  ['collections', `list: collections(first: $first, after: $after)`],
  ['myCollections', `list: myCollections(first: $first, after: $after)`],
  [
    'Folder.spots',
    `folder(id: $folderId) { list: spots(first: $first, after: $after)`,
  ],
] as const;

const toCursor = (data: unknown) =>
  Buffer.from(JSON.stringify(data)).toString('base64');

describe('一覧の件数とカーソル', () => {
  let t: TestApp;
  let token: string;
  let userId: string;
  let folderId: string;

  // どのテストも読むだけなので、データは最初に1回だけ作る
  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t.prisma);

    const me = await createUser(t.prisma, '自分');
    token = me.token;
    userId = me.user.id;
    folderId = (await createFolder(t.prisma, userId, 'フォルダ')).id;
    const { categoryId } = await createSpot(t.prisma, userId);
    await t.prisma.spot.deleteMany();

    // 2件ずつ同じ作成日時にして、id での並びも通す
    const rows = Array.from({ length: TOTAL }, (_, i) => ({
      id: randomUUID(),
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, Math.floor(i / 2))),
    }));

    await t.prisma.spot.createMany({
      data: rows.map((row, i) => ({
        ...row,
        title: `スポット${i}`,
        address: '神奈川県横浜市',
        likeCount: i % 5,
        userId,
        categoryId,
      })),
    });
    await t.prisma.user.createMany({
      data: rows.map(({ id }, i) => ({
        id,
        supabaseId: randomUUID(),
        name: `他人${i}`,
      })),
    });
    await t.prisma.like.createMany({
      data: rows.map(({ id, createdAt }) => ({
        userId,
        spotId: id,
        createdAt,
      })),
    });
    await t.prisma.bookmark.createMany({
      data: rows.map(({ id, createdAt }) => ({
        userId,
        folderId,
        spotId: id,
        createdAt,
      })),
    });
    await t.prisma.follow.createMany({
      data: rows.flatMap(({ id, createdAt }) => [
        { followerId: id, followingId: userId, createdAt },
        { followerId: userId, followingId: id, createdAt },
      ]),
    });
    await t.prisma.collection.createMany({
      data: rows.map((row, i) => ({ ...row, userId, title: `特集${i}` })),
    });
  });
  afterAll(() => t.close());

  const fetchList = async (selection: string, page: PageVariables) => {
    const closing = selection.startsWith('folder(') ? '}' : '';
    const params = [
      '$first: Int, $after: String',
      selection.includes('$userId') && '$userId: ID!',
      selection.includes('$folderId') && '$folderId: ID!',
    ].filter(Boolean);
    const res = await t.graphql<ListResult>(
      `query (${params.join(', ')}) { ${selection} { ${CONNECTION} } ${closing} }`,
      { variables: { ...page, userId, folderId }, token },
    );
    return {
      list: res.data?.list ?? res.data?.folder?.list,
      errorCode: res.errors?.[0].extensions?.code,
    };
  };

  describe.each(LISTS)('%s', (_name, selection) => {
    it('50件まで取れる', async () => {
      const { list, errorCode } = await fetchList(selection, { first: 50 });

      expect(errorCode).toBeUndefined();
      expect(list?.edges).toHaveLength(50);
      expect(list?.pageInfo.hasNextPage).toBe(true);
    });

    it('51件を頼むと入力エラーになる', async () => {
      const { errorCode } = await fetchList(selection, { first: 51 });

      expect(errorCode).toBe('BAD_REQUEST');
    });

    it('カーソルで続きを取ると、抜けも重なりもない', async () => {
      const ids: string[] = [];
      let after: string | undefined;

      for (const expected of [20, 20, 11]) {
        const { list } = await fetchList(selection, { first: 20, after });
        expect(list?.edges).toHaveLength(expected);
        ids.push(...(list?.edges ?? []).map((edge) => edge.node.id));
        after = list?.pageInfo.endCursor ?? undefined;
      }

      expect(new Set(ids).size).toBe(TOTAL);
    });

    it.each([
      ['読めない文字列', 'hello'],
      [
        '日時が壊れている',
        toCursor({ id: randomUUID(), createdAt: 'not-a-date' }),
      ],
      ['ID が無い', toCursor({ createdAt: '2026-01-01T00:00:10.000Z' })],
    ])('カーソルが壊れていると入力エラーになる（%s）', async (_case, after) => {
      const { errorCode } = await fetchList(selection, { first: 20, after });

      expect(errorCode).toBe('BAD_REQUEST');
    });
  });

  describe('spots の細かい条件', () => {
    const SPOTS = LISTS[0][1];
    const BY_LIKES = `list: spots(first: $first, after: $after, sort: { sortBy: LIKE_COUNT, order: DESC })`;

    it('件数を書かなければ20件になる', async () => {
      const { list } = await fetchList(SPOTS, {});

      expect(list?.edges).toHaveLength(20);
    });

    it.each([0, -1, null])('件数が %s だと入力エラーになる', async (first) => {
      const { errorCode } = await fetchList(SPOTS, { first });

      expect(errorCode).toBe('BAD_REQUEST');
    });

    it('新着順のカーソルを人気順で使うと入力エラーになる', async () => {
      const { list } = await fetchList(SPOTS, { first: 20 });
      const { errorCode } = await fetchList(BY_LIKES, {
        first: 20,
        after: list?.pageInfo.endCursor ?? undefined,
      });

      expect(errorCode).toBe('BAD_REQUEST');
    });

    it('ID の形がおかしいカーソルは入力エラーになる', async () => {
      const { errorCode } = await fetchList(SPOTS, {
        first: 20,
        after: toCursor({
          id: 'a\u0000',
          createdAt: '2026-01-01T00:00:10.000Z',
        }),
      });

      expect(errorCode).toBe('BAD_REQUEST');
    });

    it('いいね数が DB に入らない大きさのカーソルは入力エラーになる', async () => {
      const { errorCode } = await fetchList(BY_LIKES, {
        first: 20,
        after: toCursor({
          id: randomUUID(),
          createdAt: '2026-01-01T00:00:10.000Z',
          likeCount: 1e12,
        }),
      });

      expect(errorCode).toBe('BAD_REQUEST');
    });
  });
});
