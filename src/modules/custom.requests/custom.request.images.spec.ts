import type {
  RequestImage,
  RequestImageTopic,
} from '../../integrations/database/database.schema';
import { requestCover, withTopics } from './custom.request.images';

const image = (publicId: string, topic?: RequestImageTopic): RequestImage => ({
  publicId,
  url: `https://example.com/${publicId}.jpg`,
  ...(topic ? { topic } : {}),
});

describe('request images', () => {
  it('shows the first image of the piece', () => {
    const images = [image('a', 'stone'), image('b', 'piece'), image('c')];
    expect(requestCover(images)?.publicId).toBe('b');
  });

  it('counts an image without a topic as the piece', () => {
    expect(requestCover([image('a', 'stone'), image('b')])?.publicId).toBe('b');
  });

  it('falls back to the first image, or none', () => {
    const images = [image('a', 'finish'), image('b', 'stone')];
    expect(requestCover(images)?.publicId).toBe('a');
    expect(requestCover([])).toBeNull();
  });

  it('fills in the topic of older images', () => {
    expect(
      withTopics([image('a'), image('b', 'other')]).map(({ topic }) => topic),
    ).toEqual(['piece', 'other']);
  });
});
