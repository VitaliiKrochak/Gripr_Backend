import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CLOUDINARY_CONFIG } from './cloudinary.config';
import type { CloudinaryConfig } from './cloudinary.config';

export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
  uploadUrl: string;
}

export interface ImageSize {
  width: number;
  height: number;
}

/** The hourly limit of the Admin API is used up until `resetAt`. */
export class CloudinaryRateLimitError extends Error {
  constructor(readonly resetAt: Date) {
    super('Cloudinary Admin API limit reached');
  }
}

const ADMIN_RATE_LIMITED = 420;
const HOUR_MS = 60 * 60 * 1000;

@Injectable()
export class CloudinaryService {
  constructor(
    @Inject(CLOUDINARY_CONFIG) private readonly config: CloudinaryConfig,
  ) {}

  /** Absolute folder path below the application root folder. */
  folder(...segments: string[]): string {
    return [this.config.rootFolder, ...segments].join('/');
  }

  /**
   * Signs a direct browser upload restricted to `folder`. The browser posts
   * the file with these fields to `uploadUrl`.
   */
  createUploadSignature(
    folder: string,
    timestamp = Math.floor(Date.now() / 1000),
  ): UploadSignature {
    return {
      cloudName: this.config.cloudName,
      apiKey: this.config.apiKey,
      timestamp,
      folder,
      signature: this.sign({ folder, timestamp }),
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.config.cloudName}/image/upload`,
    };
  }

  /** Server-side upload of a remote image into `folder`. */
  async uploadFromUrl(
    url: string,
    folder: string,
  ): Promise<{ publicId: string; url: string } & Partial<ImageSize>> {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = new URLSearchParams({
      file: url,
      folder,
      timestamp: String(timestamp),
      api_key: this.config.apiKey,
      signature: this.sign({ folder, timestamp }),
    });
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${this.config.cloudName}/image/upload`,
      { method: 'POST', body },
    );
    const payload = (await response.json()) as {
      public_id?: string;
      secure_url?: string;
      width?: number;
      height?: number;
      error?: { message?: string };
    };

    if (!response.ok || !payload.public_id || !payload.secure_url) {
      throw new Error(
        `Cloudinary upload failed: ${payload.error?.message ?? response.status}`,
      );
    }

    return {
      publicId: payload.public_id,
      url: payload.secure_url,
      ...(payload.width && payload.height
        ? { width: payload.width, height: payload.height }
        : {}),
    };
  }

  /**
   * Sizes of up to 100 uploaded images by public id, from the Admin API.
   * Unknown images are left out.
   */
  async imageSizes(publicIds: string[]): Promise<Map<string, ImageSize>> {
    const query = new URLSearchParams(
      publicIds.map((id) => ['public_ids[]', id]),
    );
    const payload = (await this.admin('GET', `?${query.toString()}`)) as {
      resources?: Array<{
        public_id: string;
        width?: number;
        height?: number;
      }>;
    };
    const sizes = new Map<string, ImageSize>();

    for (const { public_id, width, height } of payload.resources ?? []) {
      if (width && height) {
        sizes.set(public_id, { width, height });
      }
    }

    return sizes;
  }

  /** Deletes every image below `folder`, 1000 per call. */
  async deleteFolder(folder: string): Promise<void> {
    let cursor: string | undefined;

    do {
      const query = new URLSearchParams({
        prefix: `${folder}/`,
        ...(cursor ? { next_cursor: cursor } : {}),
      });
      const payload = (await this.admin('DELETE', `?${query.toString()}`)) as {
        partial?: boolean;
        next_cursor?: string;
      };
      cursor = payload.partial ? payload.next_cursor : undefined;
    } while (cursor);
  }

  async destroy(publicId: string): Promise<void> {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      api_key: this.config.apiKey,
      signature: this.sign({ public_id: publicId, timestamp }),
    });
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${this.config.cloudName}/image/destroy`,
      { method: 'POST', body },
    );
    const payload = (await response.json()) as { result?: string };

    if (payload.result !== 'ok' && payload.result !== 'not found') {
      throw new Error(`Cloudinary destroy failed: ${payload.result}`);
    }
  }

  /** `true` when the asset was uploaded to this cloud inside `folder`. */
  isOwnedAsset(asset: { publicId: string; url: string }, folder: string) {
    return (
      asset.publicId.startsWith(`${folder}/`) &&
      asset.url.startsWith(
        `https://res.cloudinary.com/${this.config.cloudName}/`,
      ) &&
      asset.url.includes(`/${asset.publicId}`)
    );
  }

  /** Admin API call on uploaded images, authorized with the API secret. */
  private async admin(
    method: 'GET' | 'DELETE',
    query: string,
  ): Promise<unknown> {
    const { cloudName, apiKey, apiSecret } = this.config;
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload${query}`,
      {
        method,
        headers: {
          authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`,
        },
      },
    );

    if (response.status === ADMIN_RATE_LIMITED) {
      const reset = Date.parse(
        response.headers.get('x-featureratelimit-reset') ?? '',
      );
      throw new CloudinaryRateLimitError(
        new Date(Number.isNaN(reset) ? Date.now() + HOUR_MS : reset),
      );
    }

    if (!response.ok) {
      throw new Error(`Cloudinary Admin API failed: ${response.status}`);
    }

    return response.json();
  }

  private sign(params: Record<string, string | number>): string {
    const payload = Object.keys(params)
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&');

    return createHash('sha1')
      .update(payload + this.config.apiSecret)
      .digest('hex');
  }
}
