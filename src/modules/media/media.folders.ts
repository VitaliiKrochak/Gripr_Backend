import { eq } from 'drizzle-orm';
import type { CloudinaryService } from '../../integrations/cloudinary/cloudinary.service';
import type { DatabaseExecutor } from '../../integrations/database/database.client';
import { customers } from '../../integrations/database/database.schema';

/** Cloudinary folder where a customer may upload reference images. */
export function customerUploadFolder(
  cloudinary: CloudinaryService,
  userId: string,
): string {
  return cloudinary.folder('custom-requests', userId);
}

/**
 * The customer's own folder and those of guests moved to this account: a form
 * filled in as a guest can be sent after signing in.
 */
export async function customerUploadFolders(
  db: DatabaseExecutor,
  cloudinary: CloudinaryService,
  userId: string,
): Promise<string[]> {
  const guests = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.mergedIntoId, userId));

  return [userId, ...guests.map((guest) => guest.id)].map((id) =>
    customerUploadFolder(cloudinary, id),
  );
}
