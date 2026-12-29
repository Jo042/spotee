import { createTestApp, type TestApp } from './support/test-app';
import { createUser, resetDatabase } from './support/fixtures';

describe('ユーザーの公開範囲', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  it('他人のユーザー情報から、名前は取得できるがメールアドレスは問い合わせられない', async () => {
    const { user } = await createUser(t.prisma, '他人');

    const withName = await t.graphql<{ user: { name: string } }>(
      `query ($id: ID!) { user(id: $id) { name } }`,
      { variables: { id: user.id } },
    );
    expect(withName.data?.user.name).toBe('他人');

    const withEmail = await t.graphql(
      `query ($id: ID!) { user(id: $id) { name email } }`,
      { variables: { id: user.id } },
    );
    expect(withEmail.data).toBeUndefined();
    expect(withEmail.errors?.[0].extensions?.code).toBe(
      'GRAPHQL_VALIDATION_FAILED',
    );
  });

  it('自分の情報（me）からも、メールアドレスは問い合わせられない', async () => {
    const { token } = await createUser(t.prisma, '自分');

    const res = await t.graphql(`query { me { name email } }`, { token });

    expect(res.data).toBeUndefined();
    expect(res.errors?.[0].extensions?.code).toBe('GRAPHQL_VALIDATION_FAILED');
  });
});

describe('プロフィール編集', () => {
  const BEFORE = {
    name: '自分',
    bio: 'カフェが好きです',
    avatarUrl: 'https://example.com/before.jpg',
  };
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  async function update(input: Record<string, unknown>) {
    const { user, token } = await createUser(t.prisma, BEFORE.name);
    await t.prisma.user.update({ where: { id: user.id }, data: BEFORE });

    const res = await t.graphql(
      `mutation ($input: UpdateProfileInput!) { updateProfile(input: $input) { id } }`,
      { token, variables: { input } },
    );
    const saved = await t.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { name: true, bio: true, avatarUrl: true },
    });
    return { res, saved };
  }

  it('自己紹介に null を送ると消え、送っていない名前と画像は残る', async () => {
    const { res, saved } = await update({ bio: null });

    expect(res.errors).toBeUndefined();
    expect(saved).toEqual({ ...BEFORE, bio: null });
  });

  it('名前だけを送ると、自己紹介と画像は変わらない', async () => {
    const { res, saved } = await update({ name: '新しい名前' });

    expect(res.errors).toBeUndefined();
    expect(saved).toEqual({ ...BEFORE, name: '新しい名前' });
  });

  it('名前に null を送ると、入力のエラーになり、何も変わらない', async () => {
    const { res, saved } = await update({ name: null, bio: null });

    expect(res.errors?.[0].extensions).toMatchObject({
      code: 'BAD_REQUEST',
      originalError: {
        message: expect.arrayContaining(['名前を入力してください']) as string[],
      },
    });
    expect(saved).toEqual(BEFORE);
  });
});
