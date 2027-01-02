import { BadRequestException } from '@nestjs/common';
import {
  encodeCursor,
  decodeCursor,
  buildCursorCondition,
  assertCursorMatchesSort,
  CursorData,
} from './spot-cursor.util';
import { SpotSortBy, SortOrder } from './dto/spot-sort.input';

const BASE_DATE = new Date('2024-01-15T10:00:00.000Z');
const BASE_DATE_ISO = BASE_DATE.toISOString();

describe('encodeCursor', () => {
  it('CREATED_AT ソートのとき id と createdAt だけを含む', () => {
    const cursor = encodeCursor(
      { id: 'spot-1', createdAt: BASE_DATE },
      SpotSortBy.CREATED_AT,
    );
    const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8'));

    expect(decoded).toEqual({ id: 'spot-1', createdAt: BASE_DATE_ISO });
  });

  it('LIKE_COUNT ソートのとき likeCount も含む', () => {
    const cursor = encodeCursor(
      { id: 'spot-1', createdAt: BASE_DATE, likeCount: 42 },
      SpotSortBy.LIKE_COUNT,
    );
    const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8'));

    expect(decoded).toEqual({
      id: 'spot-1',
      createdAt: BASE_DATE_ISO,
      likeCount: 42,
    });
  });

  it('TITLE ソートのとき title も含む', () => {
    const cursor = encodeCursor(
      { id: 'spot-1', createdAt: BASE_DATE, title: '渋谷カフェ' },
      SpotSortBy.TITLE,
    );
    const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8'));

    expect(decoded).toEqual({
      id: 'spot-1',
      createdAt: BASE_DATE_ISO,
      title: '渋谷カフェ',
    });
  });
});

describe('decodeCursor', () => {
  const valid = {
    id: '6191d552-8cba-4e1d-9de7-2c96e75e9279',
    createdAt: BASE_DATE_ISO,
  };
  const toCursor = (data: unknown) =>
    Buffer.from(JSON.stringify(data)).toString('base64');

  it('encodeCursor で生成したカーソルを正しくデコードできる', () => {
    const cursor = encodeCursor(
      { id: valid.id, createdAt: BASE_DATE, likeCount: 10 },
      SpotSortBy.LIKE_COUNT,
    );

    expect(decodeCursor(cursor)).toEqual({ ...valid, likeCount: 10 });
  });

  it.each([
    ['base64 でない文字列', 'not-valid-base64!!'],
    ['base64 だが JSON でない', Buffer.from('hello').toString('base64')],
    ['JSON の null', toCursor(null)],
    ['JSON の数値', toCursor(1)],
    ['id が無い', toCursor({ createdAt: valid.createdAt })],
    ['id が UUID でない', toCursor({ ...valid, id: 'spot-1' })],
    ['id が文字列でない', toCursor({ ...valid, id: { contains: 'a' } })],
    ['createdAt が無い', toCursor({ id: valid.id })],
    ['createdAt が日時でない', toCursor({ ...valid, createdAt: 'not-a-date' })],
    [
      'createdAt が存在しない月',
      toCursor({ ...valid, createdAt: '2026-13-01T00:00:00.000Z' }),
    ],
    [
      'createdAt の年が DB の範囲を超える',
      toCursor({ ...valid, createdAt: '+275000-01-01T00:00:00.000Z' }),
    ],
  ])('%s なら入力エラーにする', (_case, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(BadRequestException);
  });
});

describe('buildCursorCondition', () => {
  const cursorData: CursorData = {
    id: 'spot-1',
    createdAt: BASE_DATE_ISO,
    likeCount: 5,
    title: '渋谷カフェ',
  };

  describe('CREATED_AT ソート', () => {
    it('DESC のとき createdAt の lte 範囲条件と同値タイの除外条件を返す', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.CREATED_AT,
        SortOrder.DESC,
      );
      expect(result).toEqual({
        createdAt: { lte: new Date(BASE_DATE_ISO) },
        OR: [
          { createdAt: { not: new Date(BASE_DATE_ISO) } },
          { id: { lt: 'spot-1' } },
        ],
      });
    });

    it('ASC のとき createdAt の gte 範囲条件と同値タイの除外条件を返す', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.CREATED_AT,
        SortOrder.ASC,
      );
      expect(result).toEqual({
        createdAt: { gte: new Date(BASE_DATE_ISO) },
        OR: [
          { createdAt: { not: new Date(BASE_DATE_ISO) } },
          { id: { gt: 'spot-1' } },
        ],
      });
    });
  });

  describe('TITLE ソート', () => {
    it('DESC のとき title の lte 範囲条件と同値タイの除外条件を返す', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.TITLE,
        SortOrder.DESC,
      );
      expect(result).toEqual({
        title: { lte: '渋谷カフェ' },
        OR: [{ title: { not: '渋谷カフェ' } }, { id: { lt: 'spot-1' } }],
      });
    });

    it('ASC のとき title の gte 範囲条件と同値タイの除外条件を返す', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.TITLE,
        SortOrder.ASC,
      );
      expect(result).toEqual({
        title: { gte: '渋谷カフェ' },
        OR: [{ title: { not: '渋谷カフェ' } }, { id: { gt: 'spot-1' } }],
      });
    });
  });

  describe('LIKE_COUNT ソート', () => {
    it('DESC のとき likeCount の lte 範囲条件と3段の除外条件を返す', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.LIKE_COUNT,
        SortOrder.DESC,
      );
      expect(result).toEqual({
        likeCount: { lte: 5 },
        OR: [
          { likeCount: { not: 5 } },
          { createdAt: { lt: new Date(BASE_DATE_ISO) } },
          { createdAt: new Date(BASE_DATE_ISO), id: { lt: 'spot-1' } },
        ],
      });
    });

    it('ASC のとき範囲条件だけ gte になり、同数タイの条件は lt のままになる', () => {
      const result = buildCursorCondition(
        cursorData,
        SpotSortBy.LIKE_COUNT,
        SortOrder.ASC,
      );
      expect(result).toEqual({
        likeCount: { gte: 5 },
        OR: [
          { likeCount: { not: 5 } },
          { createdAt: { lt: new Date(BASE_DATE_ISO) } },
          { createdAt: new Date(BASE_DATE_ISO), id: { lt: 'spot-1' } },
        ],
      });
    });
  });

  describe('実行計画を保つための構造', () => {
    const cases = [
      [SpotSortBy.CREATED_AT, SortOrder.DESC, 'createdAt', 'lte'],
      [SpotSortBy.CREATED_AT, SortOrder.ASC, 'createdAt', 'gte'],
      [SpotSortBy.TITLE, SortOrder.DESC, 'title', 'lte'],
      [SpotSortBy.TITLE, SortOrder.ASC, 'title', 'gte'],
      [SpotSortBy.LIKE_COUNT, SortOrder.DESC, 'likeCount', 'lte'],
      [SpotSortBy.LIKE_COUNT, SortOrder.ASC, 'likeCount', 'gte'],
    ] as const;

    it.each(cases)(
      '%s / %s は第1キー %s に %s の範囲条件を持つ',
      (sortBy, order, key, rangeOperator) => {
        const result = buildCursorCondition(cursorData, sortBy, order);

        // 第1キーの範囲条件がトップレベルに独立していないと
        // PostgreSQL が Index Cond を導出できず、深いページで劣化する
        expect(result).toHaveProperty(`${key}.${rangeOperator}`);
      },
    );

    it.each(cases)(
      '%s / %s は同値タイの除外条件を OR で持つ',
      (sortBy, order) => {
        const result = buildCursorCondition(cursorData, sortBy, order);

        expect(Array.isArray(result.OR)).toBe(true);
        expect((result.OR as unknown[]).length).toBeGreaterThanOrEqual(2);
      },
    );

    it('最終段が id の比較になっている', () => {
      for (const [sortBy, order] of cases) {
        const result = buildCursorCondition(cursorData, sortBy, order);
        const branches = result.OR as Record<string, unknown>[];

        expect(branches[branches.length - 1]).toHaveProperty('id');
      }
    });
  });
});

describe('assertCursorMatchesSort', () => {
  const base: CursorData = { id: 'spot-1', createdAt: BASE_DATE_ISO };

  it('CREATED_AT は id と createdAt があれば通る', () => {
    expect(() =>
      assertCursorMatchesSort(base, SpotSortBy.CREATED_AT),
    ).not.toThrow();
  });

  describe('ソート種別と食い違うカーソル', () => {
    it('LIKE_COUNT ソートに likeCount を含まないカーソルを渡すと落ちる', () => {
      expect(() =>
        assertCursorMatchesSort(base, SpotSortBy.LIKE_COUNT),
      ).toThrow(BadRequestException);
    });

    it('TITLE ソートに title を含まないカーソルを渡すと落ちる', () => {
      expect(() => assertCursorMatchesSort(base, SpotSortBy.TITLE)).toThrow(
        BadRequestException,
      );
    });

    it('LIKE_COUNT ソートに likeCount を含むカーソルなら通る', () => {
      expect(() =>
        assertCursorMatchesSort(
          { ...base, likeCount: 3 },
          SpotSortBy.LIKE_COUNT,
        ),
      ).not.toThrow();
    });

    it('TITLE ソートに title を含むカーソルなら通る', () => {
      expect(() =>
        assertCursorMatchesSort({ ...base, title: 'カフェ' }, SpotSortBy.TITLE),
      ).not.toThrow();
    });
  });

  it.each([1.5, -1, 2_147_483_648])(
    'likeCount が DB に入らない値（%s）なら落ちる',
    (likeCount) => {
      expect(() =>
        assertCursorMatchesSort({ ...base, likeCount }, SpotSortBy.LIKE_COUNT),
      ).toThrow(BadRequestException);
    },
  );

  it('buildCursorCondition からも検証が働く', () => {
    expect(() =>
      buildCursorCondition(base, SpotSortBy.LIKE_COUNT, SortOrder.DESC),
    ).toThrow(BadRequestException);
  });
});
