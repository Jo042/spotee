import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  createCollection,
  createFolder,
  createLike,
  createSpot,
  createUser,
  resetDatabase,
} from './support/fixtures';

type TableRow = { tablename: string; rowsecurity: boolean };

function listTables(prisma: PrismaService): Promise<TableRow[]> {
  return prisma.$queryRaw<TableRow[]>`
    SELECT tablename, rowsecurity FROM pg_tables
    WHERE schemaname = 'public' ORDER BY tablename
  `;
}

async function findTablesWithRows(
  db: Prisma.TransactionClient,
  tables: string[],
): Promise<string[]> {
  const found: string[] = [];
  for (const table of tables) {
    const rows = await db.$queryRawUnsafe<unknown[]>(
      `SELECT 1 FROM "public"."${table}" LIMIT 1`,
    );
    if (rows.length > 0) found.push(table);
  }
  return found;
}

/**
 * 表の権限は全部持つが、所有者ではないロールとして実行する。
 * ロールの作成もトランザクションに含め、最後に必ず取り消す
 */
async function runAsNonOwner<T>(
  prisma: PrismaService,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const rollback = new Error('rollback');
  let result: T | undefined;

  await prisma
    .$transaction(async (tx) => {
      await tx.$executeRaw`CREATE ROLE rls_probe`;
      await tx.$executeRaw`GRANT USAGE ON SCHEMA public TO rls_probe`;
      await tx.$executeRaw`GRANT ALL ON ALL TABLES IN SCHEMA public TO rls_probe`;
      await tx.$executeRaw`SET LOCAL ROLE rls_probe`;
      result = await run(tx);
      throw rollback;
    })
    .catch((error: unknown) => {
      if (error !== rollback) throw error;
    });

  return result as T;
}

/** すべての表に1行以上ある状態を作る */
async function fillAllTables(prisma: PrismaService): Promise<void> {
  const { user } = await createUser(prisma, '投稿者');
  const { user: follower } = await createUser(prisma, 'フォロワー');
  const spot = await createSpot(prisma, user.id);
  const folder = await createFolder(prisma, user.id, 'フォルダ');
  const tag = { name: 'テスト', slug: 'test' };

  await createLike(prisma, user.id, spot.id);
  await createCollection(prisma, user.id, {
    title: '特集',
    spotIds: [spot.id],
  });
  await prisma.follow.create({
    data: { followerId: follower.id, followingId: user.id },
  });
  await prisma.bookmark.create({
    data: { userId: user.id, spotId: spot.id, folderId: folder.id },
  });
  await prisma.spot.update({
    where: { id: spot.id },
    data: {
      images: { create: { url: 'https://example.com/test.jpg' } },
      attributeTags: { create: { tag: { create: tag } } },
      moodTags: { create: { tag: { create: tag } } },
    },
  });
}

describe('行レベルセキュリティ（RLS）', () => {
  const prisma = new PrismaService();

  beforeAll(() => prisma.$connect());
  afterAll(() => prisma.$disconnect());
  beforeEach(() => resetDatabase(prisma));

  it('public のすべての表で有効になっている', async () => {
    const tables = await listTables(prisma);

    expect(tables.map((t) => t.tablename)).toContain('users');
    expect(
      tables.filter((t) => !t.rowsecurity).map((t) => t.tablename),
    ).toEqual([]);
  });

  it('表の権限を持っていても、所有者でなければ1行も見えない', async () => {
    await fillAllTables(prisma);
    const tables = (await listTables(prisma)).map((t) => t.tablename);
    expect(await findTablesWithRows(prisma, tables)).toEqual(tables);

    const visible = await runAsNonOwner(prisma, (tx) =>
      findTablesWithRows(tx, tables),
    );

    expect(visible).toEqual([]);
  });

  it('表の権限を持っていても、所有者でなければ追加できない', async () => {
    const insert = runAsNonOwner(
      prisma,
      (tx) => tx.$executeRaw`
        INSERT INTO categories (id, name, slug, updated_at)
        VALUES ('probe', 'probe', 'probe', now())
      `,
    );

    await expect(insert).rejects.toThrow('row-level security');
  });
});
