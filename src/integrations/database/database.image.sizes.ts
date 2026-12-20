import { and, eq, isNull, or } from 'drizzle-orm';
import { CloudinaryRateLimitError } from '../cloudinary/cloudinary.service';
import type { CloudinaryService } from '../cloudinary/cloudinary.service';
import type { Database } from './database.client';
import { productImages } from './database.schema';

const BATCH = 100;
const MAX_WAITS = 3;

export interface ImageSizesReport {
  filled: number;
  /** Public ids Cloudinary does not know. */
  missing: string[];
  failed: string[];
}

/**
 * Reads the sizes of photos uploaded before sizes were stored. Only rows
 * without sizes are touched, so it can be run again.
 */
export async function fillImageSizes(
  db: Database,
  cloudinary: Pick<CloudinaryService, 'imageSizes'>,
  wait: (until: Date) => Promise<void>,
): Promise<ImageSizesReport> {
  const unsized = or(isNull(productImages.width), isNull(productImages.height));
  const rows = await db
    .selectDistinct({ publicId: productImages.publicId })
    .from(productImages)
    .where(unsized);
  const report: ImageSizesReport = { filled: 0, missing: [], failed: [] };

  for (let start = 0; start < rows.length; start += BATCH) {
    const ids = rows.slice(start, start + BATCH).map((row) => row.publicId);
    let sizes: Awaited<ReturnType<CloudinaryService['imageSizes']>>;

    try {
      sizes = await readSizes(cloudinary, ids, wait);
    } catch {
      report.failed.push(...ids);
      continue;
    }

    for (const publicId of ids) {
      const size = sizes.get(publicId);

      if (!size) {
        report.missing.push(publicId);
        continue;
      }

      const updated = await db
        .update(productImages)
        .set(size)
        .where(and(eq(productImages.publicId, publicId), unsized))
        .returning({ id: productImages.id });
      report.filled += updated.length;
    }
  }

  return report;
}

async function readSizes(
  cloudinary: Pick<CloudinaryService, 'imageSizes'>,
  ids: string[],
  wait: (until: Date) => Promise<void>,
) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await cloudinary.imageSizes(ids);
    } catch (error) {
      if (
        !(error instanceof CloudinaryRateLimitError) ||
        attempt >= MAX_WAITS
      ) {
        throw error;
      }

      await wait(error.resetAt);
    }
  }
}
