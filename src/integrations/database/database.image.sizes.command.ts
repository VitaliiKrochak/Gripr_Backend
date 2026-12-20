import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getCloudinaryConfig } from '../cloudinary/cloudinary.config';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { getDatabaseConfig } from './database.config';
import { fillImageSizes } from './database.image.sizes';
import * as schema from './database.schema';

async function run(): Promise<void> {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }

  const client = postgres(getDatabaseConfig().url, { prepare: false, max: 1 });

  try {
    const report = await fillImageSizes(
      drizzle(client, { schema }),
      new CloudinaryService(getCloudinaryConfig()),
      async (until) => {
        console.log(
          `Cloudinary limit reached, waiting until ${until.toISOString()}`,
        );
        await sleep(Math.max(1_000, until.getTime() - Date.now()));
      },
    );
    console.log(
      `Image sizes: ${report.filled} filled, ${report.missing.length} missing, ${report.failed.length} failed`,
    );
    for (const id of report.missing) console.log(`missing: ${id}`);
    for (const id of report.failed) console.log(`failed: ${id}`);
    process.exitCode = report.failed.length ? 1 : 0;
  } finally {
    await client.end();
  }
}

void run();
