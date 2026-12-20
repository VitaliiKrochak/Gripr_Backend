import type { RequestImage } from '../../integrations/database/database.schema';

type Topical<T> = T & { topic: NonNullable<RequestImage['topic']> };

/** Images saved before topics existed show the piece itself. */
export function withTopics<T extends RequestImage>(images: T[]): Topical<T>[] {
  return images.map((image) => ({ ...image, topic: image.topic ?? 'piece' }));
}

/** The picture of a request in lists and orders: the piece before details. */
export function requestCover<T extends RequestImage>(images: T[]): T | null {
  return (
    images.find((image) => (image.topic ?? 'piece') === 'piece') ??
    images[0] ??
    null
  );
}
