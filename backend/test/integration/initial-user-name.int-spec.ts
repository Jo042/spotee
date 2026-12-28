import { createTestApp, type TestApp } from './support/test-app';
import { resetDatabase } from './support/fixtures';
import { signToken } from './support/test-auth';

const SUPABASE_ID = 'supabase-user';
const UNSET_NAME = '名前未設定';

const tokenOf = (providers: string[], userMetadata?: Record<string, unknown>) =>
  signToken({
    sub: SUPABASE_ID,
    email: 'hanako.sato@example.com',
    app_metadata: { provider: providers[0], providers },
    user_metadata: userMetadata,
  });

describe('初めてログインした人の名前', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.prisma));

  /** 本人として初めて開いた後に、未ログインの人から見える名前 */
  async function publicNameAfterFirstLogin(token: string): Promise<string> {
    const me = await t.graphql<{ me: { id: string } }>(`query { me { id } }`, {
      token,
    });
    expect(me.errors).toBeUndefined();

    const res = await t.graphql<{ user: { name: string } }>(
      `query ($id: ID!) { user(id: $id) { name } }`,
      { variables: { id: me.data?.me.id } },
    );
    return res.data!.user.name;
  }

  it('メールで登録した人は、登録で入れた名前になる', async () => {
    const token = tokenOf(['email'], { name: 'たなか' });

    expect(await publicNameAfterFirstLogin(token)).toBe('たなか');
  });

  it('前後の空白は取り除く', async () => {
    const token = tokenOf(['email'], { name: ' 　たなか　 ' });

    expect(await publicNameAfterFirstLogin(token)).toBe('たなか');
  });

  it('50文字の名前は、そのまま使う', async () => {
    const name = 'あ'.repeat(50);

    expect(await publicNameAfterFirstLogin(tokenOf(['email'], { name }))).toBe(
      name,
    );
  });

  it.each([
    ['名前が無いとき', {}],
    ['空白だけのとき', { name: ' 　 ' }],
    ['51文字のとき', { name: 'あ'.repeat(51) }],
    ['文字でないとき', { name: { first: 'たなか' } }],
  ])('%sは、仮の名前になる', async (_label, userMetadata) => {
    const token = tokenOf(['email'], userMetadata);

    expect(await publicNameAfterFirstLogin(token)).toBe(UNSET_NAME);
  });

  it.each([
    ['Google で登録した人', ['google']],
    ['メールと Google の両方でログインできる人', ['email', 'google']],
  ])('%sは、Google の名前を使わず仮の名前になる', async (_label, providers) => {
    const token = tokenOf(providers, {
      name: '佐藤花子',
      full_name: '佐藤花子',
    });

    expect(await publicNameAfterFirstLogin(token)).toBe(UNSET_NAME);
  });

  it('ログイン方法が分からないときは、仮の名前になる', async () => {
    const token = signToken({
      sub: SUPABASE_ID,
      email: 'hanako.sato@example.com',
      user_metadata: { name: '佐藤花子' },
    });

    expect(await publicNameAfterFirstLogin(token)).toBe(UNSET_NAME);
  });

  it('プロフィール編集で変えた名前は、次のログインで元に戻らない', async () => {
    const token = tokenOf(['email'], { name: 'たなか' });
    await publicNameAfterFirstLogin(token);
    await t.graphql(
      `mutation ($input: UpdateProfileInput!) { updateProfile(input: $input) { id } }`,
      { token, variables: { input: { name: '変えた名前' } } },
    );

    expect(await publicNameAfterFirstLogin(token)).toBe('変えた名前');
  });
});
