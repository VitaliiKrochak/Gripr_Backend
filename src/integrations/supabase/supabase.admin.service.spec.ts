import { SupabaseAdminService } from './supabase.admin.service';

const ID = '00000000-0000-4000-8000-000000000001';
const CONFIG = {
  url: 'https://example.supabase.co',
  publishableKey: 'publishable',
};

describe('SupabaseAdminService', () => {
  const service = new SupabaseAdminService({ ...CONFIG, secretKey: 'secret' });
  let fetchSpy: jest.SpyInstance<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('is off without the secret key', async () => {
    const off = new SupabaseAdminService({ ...CONFIG, secretKey: null });
    expect(off.isConfigured()).toBe(false);
    await expect(off.deleteUser(ID)).rejects.toThrow('SUPABASE_SECRET_KEY');
  });

  it('counts a missing user as deleted and reports other errors', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({ code: 'user_not_found', msg: 'gone' }, { status: 404 }),
    );
    await expect(service.deleteUser(ID)).resolves.toBeUndefined();
    fetchSpy.mockResolvedValueOnce(
      Response.json({ code: 'not_admin', msg: 'no' }, { status: 403 }),
    );
    await expect(service.deleteUser(ID)).rejects.toThrow();
  });

  it('reads anonymous users from every page', async () => {
    const created_at = '2026-01-01T00:00:00Z';

    for (let page = 1; page <= 11; page += 1) {
      fetchSpy.mockResolvedValueOnce(
        Response.json({
          users: [
            { id: `guest-${page}`, is_anonymous: true, created_at },
            { id: `customer-${page}`, is_anonymous: false, created_at },
          ],
        }),
      );
    }

    fetchSpy.mockResolvedValueOnce(Response.json({ users: [] }));

    const users = await service.anonymousUsers();
    expect(users).toHaveLength(11);
    expect(users[10]).toEqual({
      id: 'guest-11',
      createdAt: new Date(created_at),
    });
  });
});
