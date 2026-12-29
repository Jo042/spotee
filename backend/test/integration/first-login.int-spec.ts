import { createTestApp, type TestApp } from './support/test-app';
import { resetDatabase } from './support/fixtures';
import { signToken } from './support/test-auth';

const EMAIL = 'hanako.sato@example.com';

const tokenOf = (supabaseId: string) =>
  signToken({
    sub: supabaseId,
    email: EMAIL,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { name: 'たなか' },
  });

describe('初めてのログイン', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  const fetchMe = (token: string) =>
    t.graphql<{ me: { id: string } }>(`query { me { id } }`, { token });

  it('メールアドレスを users に保存しない', async () => {
    const me = await fetchMe(tokenOf('supabase-user'));
    expect(me.errors).toBeUndefined();

    const rows = await t.prisma.$queryRaw<{ row: string }[]>`
      SELECT to_jsonb(users)::text AS row FROM users
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0].row).not.toContain(EMAIL);
  });

  it('同じメールアドレスで登録し直した人も、新しい人として使い始められる', async () => {
    const before = await fetchMe(tokenOf('old-supabase-user'));
    const after = await fetchMe(tokenOf('new-supabase-user'));

    expect(after.errors).toBeUndefined();
    expect(after.data?.me.id).not.toBe(before.data?.me.id);
  });
});
