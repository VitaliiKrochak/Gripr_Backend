import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { printFiles } from '../../src/integrations/database/database.schema';
import { DELIVERY } from './order.fixtures';
import { TestContext } from './test.app';

type Body = Record<string, unknown> & { id: string };

/** An image uploaded to the folder of a customer or guest. */
export const uploadedImage = (customerId: string, name = 'photo') => {
  const publicId = `jewelry/custom-requests/${customerId}/${name}`;
  return {
    publicId,
    url: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${publicId}.jpg`,
  };
};

/** Calls of one customer or guest, signed in with `cookie`. */
export function actor(context: TestContext, id: string, cookie: string) {
  const server = () => context.app.getHttpServer();
  const get = (url: string) => request(server()).get(url).set('Cookie', cookie);
  const post = (url: string, body: object = {}) =>
    request(server()).post(url).set('Cookie', cookie).send(body);
  const created = async (url: string, body: object): Promise<Body> => {
    const response = await post(url, body);
    expect(response.status).toBeLessThan(300);
    return response.body as Body;
  };
  const me = '/api/customers/me';

  return {
    id,
    cookie,
    get,
    post,
    patch: (url: string, body: object = {}) =>
      request(server()).patch(url).set('Cookie', cookie).send(body),
    put: (url: string) => request(server()).put(url).set('Cookie', cookie),
    delete: (url: string) =>
      request(server()).delete(url).set('Cookie', cookie),
    profile: async () => (await get(me).expect(200)).body as Body,
    cart: async () =>
      (await get(`${me}/cart`).expect(200)).body.items as Array<{
        id: string;
        productId: string;
        quantity: number;
      }>,
    addToCart: (productId: string, body: object = {}) =>
      created(`${me}/cart/items`, { productId, ...body }),
    checkout: (body: object = {}) =>
      post(`${me}/orders`, {
        contactName: 'Олена',
        delivery: DELIVERY,
        ...body,
      }),
    order: async (productId: string, contactPhone: string): Promise<Body> => {
      await created(`${me}/cart/items`, { productId });
      return created(`${me}/orders`, {
        contactName: 'Олена',
        contactPhone,
        delivery: DELIVERY,
      });
    },
    customRequest: (body: object = {}) =>
      post(`${me}/custom-requests`, {
        productType: 'ring',
        description: 'Каблучка з сапфіром у вінтажному стилі',
        ...body,
      }),
    /** A model that staff measure by hand, so no upload is needed. */
    file: async (): Promise<string> => {
      const fileId = randomUUID();
      await get(me).expect(200);
      await context.db.insert(printFiles).values({
        id: fileId,
        customerId: id,
        fileName: 'model.step',
        extension: 'step',
        sizeBytes: 1,
        storagePath: `${fileId}.step`,
        status: 'manual',
      });
      return fileId;
    },
    printDraft: async (fileId: string): Promise<string> =>
      (
        await created(`${me}/print-requests`, {
          rightsConfirmed: true,
          items: [{ fileId }],
        })
      ).id,
    submitPrint: (requestId: string, body: object = {}) =>
      post(`${me}/print-requests/${requestId}/submit`, body),
  };
}
