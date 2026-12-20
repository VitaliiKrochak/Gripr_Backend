import { createHash } from 'node:crypto';
import {
  CloudinaryRateLimitError,
  CloudinaryService,
} from './cloudinary.service';

describe('CloudinaryService', () => {
  const service = new CloudinaryService({
    cloudName: 'demo',
    apiKey: 'key',
    apiSecret: 'secret',
    rootFolder: 'jewelry',
  });

  it('signs uploads with the sorted parameters and the API secret', () => {
    const signature = service.createUploadSignature('jewelry/products', 100);

    expect(signature).toEqual({
      cloudName: 'demo',
      apiKey: 'key',
      timestamp: 100,
      folder: 'jewelry/products',
      signature: createHash('sha1')
        .update('folder=jewelry/products&timestamp=100secret')
        .digest('hex'),
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
    });
  });

  it('uploads remote images with a signed request', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      Response.json({
        public_id: 'jewelry/products/abc',
        secure_url: 'https://res.cloudinary.com/demo/image/upload/abc.jpg',
        width: 1200,
        height: 1600,
      }),
    );

    await expect(
      service.uploadFromUrl('https://media.test/a.jpg', 'jewelry/products'),
    ).resolves.toEqual({
      publicId: 'jewelry/products/abc',
      url: 'https://res.cloudinary.com/demo/image/upload/abc.jpg',
      width: 1200,
      height: 1600,
    });

    const body = fetchSpy.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get('file')).toBe('https://media.test/a.jpg');
    expect(body.get('folder')).toBe('jewelry/products');
    expect(body.get('signature')).toBe(
      createHash('sha1')
        .update(
          `folder=jewelry/products&timestamp=${body.get('timestamp')}secret`,
        )
        .digest('hex'),
    );
    fetchSpy.mockRestore();
  });

  it('rejects failed remote uploads', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        Response.json({ error: { message: 'bad url' } }, { status: 400 }),
      );

    await expect(
      service.uploadFromUrl('https://media.test/a.jpg', 'jewelry/products'),
    ).rejects.toThrow('bad url');
    fetchSpy.mockRestore();
  });

  it('reads image sizes in one call and skips unknown images', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      Response.json({
        resources: [{ public_id: 'jewelry/a', width: 3, height: 4 }],
      }),
    );

    await expect(
      service.imageSizes(['jewelry/a', 'jewelry/gone']),
    ).resolves.toEqual(new Map([['jewelry/a', { width: 3, height: 4 }]]));

    const [url, init] = fetchSpy.mock.calls[0];
    expect(new URL(url as string).searchParams.getAll('public_ids[]')).toEqual([
      'jewelry/a',
      'jewelry/gone',
    ]);
    expect(init?.headers).toEqual({
      authorization: `Basic ${Buffer.from('key:secret').toString('base64')}`,
    });
    fetchSpy.mockRestore();
  });

  it('deletes a folder until nothing is left', async () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        Response.json({ partial: true, next_cursor: 'more' }),
      )
      .mockResolvedValueOnce(Response.json({ partial: false }));

    await service.deleteFolder('jewelry/custom-requests/guest');

    const calls = fetchSpy.mock.calls.map(([url, init]) => ({
      method: init?.method,
      query: Object.fromEntries(new URL(url as string).searchParams),
    }));
    // The trailing slash keeps folders with a longer name.
    const prefix = 'jewelry/custom-requests/guest/';
    expect(calls).toEqual([
      { method: 'DELETE', query: { prefix } },
      { method: 'DELETE', query: { prefix, next_cursor: 'more' } },
    ]);
    fetchSpy.mockRestore();
  });

  it('reports when the Admin API limit resets', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response('{}', {
        status: 420,
        headers: {
          'X-FeatureRateLimit-Reset': 'Wed, 03 Oct 2012 08:00:00 GMT',
        },
      }),
    );

    const error: unknown = await service
      .imageSizes(['a'])
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudinaryRateLimitError);
    expect((error as CloudinaryRateLimitError).resetAt.toISOString()).toBe(
      '2012-10-03T08:00:00.000Z',
    );
    fetchSpy.mockRestore();
  });

  it('builds folders below the root folder', () => {
    expect(service.folder('custom-requests', 'user-1')).toBe(
      'jewelry/custom-requests/user-1',
    );
  });

  it('accepts only assets from this cloud and folder', () => {
    const folder = 'jewelry/custom-requests/user-1';
    const publicId = `${folder}/ring`;
    const url = `https://res.cloudinary.com/demo/image/upload/v1/${publicId}.jpg`;

    expect(service.isOwnedAsset({ publicId, url }, folder)).toBe(true);
    expect(
      service.isOwnedAsset(
        { publicId, url: url.replace('/demo/', '/other/') },
        folder,
      ),
    ).toBe(false);
    expect(
      service.isOwnedAsset(
        { publicId: 'jewelry/custom-requests/user-2/ring', url },
        folder,
      ),
    ).toBe(false);
  });
});
