import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { User } from '@supabase/supabase-js';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { setupApp } from '../../src/app.setup';
import {
  DATABASE,
  Database,
} from '../../src/integrations/database/database.client';
import * as schema from '../../src/integrations/database/database.schema';
import { seedDatabase } from '../../src/integrations/database/database.seed';
import { SupabaseAdminService } from '../../src/integrations/supabase/supabase.admin.service';
import type { AnonymousUser } from '../../src/integrations/supabase/supabase.admin.service';
import { SupabaseService } from '../../src/integrations/supabase/supabase.service';
import { SupabaseStorageService } from '../../src/integrations/supabase/supabase.storage.service';
import { TelegramGatewayService } from '../../src/integrations/telegram/telegram.gateway.service';
import { TurboSmsService } from '../../src/integrations/turbosms/turbosms.service';
import { FakeStorage } from './storage.fake';

export const TEST_ENV: Record<string, string> = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
  SWAGGER_USERNAME: 'swagger-user',
  SWAGGER_PASSWORD: 'swagger-password',
  FRONTEND_URL: 'https://example.com',
  DATABASE_URL: 'postgres://unused:unused@localhost:5432/unused',
  SUPABASE_SMS_HOOK_SECRET: `v1,whsec_${Buffer.from('hook-secret').toString('base64')}`,
  TELEGRAM_GATEWAY_TOKEN: 'telegram-token',
  TURBOSMS_TOKEN: 'turbosms-token',
  TURBOSMS_SENDER: 'Jewelry',
  LIQPAY_PUBLIC_KEY: 'liqpay-public',
  LIQPAY_PRIVATE_KEY: 'liqpay-private',
  LIQPAY_SANDBOX: 'true',
  LIQPAY_RESULT_URL: 'https://example.com/checkout/result',
  PUBLIC_API_URL: 'https://api.example.com',
  LIQPAY_RRO_GOOD_ID: '777',
  LIQPAY_LAB_PUBLIC_KEY: 'liqpay-lab-public',
  LIQPAY_LAB_PRIVATE_KEY: 'liqpay-lab-private',
  LIQPAY_LAB_RRO_GOOD_ID: '888',
  CLOUDINARY_CLOUD_NAME: 'demo-cloud',
  CLOUDINARY_API_KEY: 'cloudinary-key',
  CLOUDINARY_API_SECRET: 'cloudinary-secret',
  NOVAPOSHTA_API_KEY: 'novaposhta-key',
};

function user(id: string, phone: string, role?: string): User {
  return {
    id,
    phone,
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: role ? { role } : {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
}

function guest(id: string): User {
  return { ...user(id, ''), phone: undefined, is_anonymous: true };
}

/** Access tokens accepted by the fake Supabase client, mapped to users. */
export const USERS = {
  admin: user('00000000-0000-4000-8000-000000000001', '380500000001', 'admin'),
  customer: user('00000000-0000-4000-8000-000000000002', '380500000002'),
  otherCustomer: user('00000000-0000-4000-8000-000000000003', '380500000003'),
  guest: guest('00000000-0000-4000-8000-000000000004'),
  otherGuest: guest('00000000-0000-4000-8000-000000000005'),
};

export type TestUser = keyof typeof USERS;

const addedUsers = new Map<string, User>();

/** One more user of this test file: a guest, or a customer with a phone. */
export function addUser(phone?: string): {
  id: string;
  token: string;
  cookie: string;
  user: User;
} {
  const id = randomUUID();
  const added = phone ? user(id, phone) : guest(id);
  addedUsers.set(id, added);
  return { id, token: id, cookie: `access_token=${id}`, user: added };
}

export function cookieFor(testUser: TestUser): string {
  return `access_token=${testUser}`;
}

export interface TestContext {
  app: INestApplication<App>;
  db: Database;
  telegram: { isConfigured: jest.Mock; sendVerificationCode: jest.Mock };
  turboSms: { isConfigured: jest.Mock; sendHybrid: jest.Mock };
  storage: FakeStorage;
  supabaseAdmin: {
    isConfigured: jest.Mock<boolean, []>;
    deleteUser: jest.Mock<Promise<void>, [string]>;
    anonymousUsers: jest.Mock<Promise<AnonymousUser[]>, []>;
  };
  overrides: Map<unknown, unknown>;
  close: () => Promise<void>;
}

export async function createTestApp(
  extraOverrides: Array<[unknown, unknown]> = [],
): Promise<TestContext> {
  Object.assign(process.env, TEST_ENV);

  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Database;
  await migrate(drizzle(client), {
    migrationsFolder: join(__dirname, '../../drizzle'),
  });
  await seedDatabase(db);

  const telegram = {
    isConfigured: jest.fn(() => true),
    sendVerificationCode: jest.fn(() => Promise.resolve()),
  };
  const turboSms = {
    isConfigured: jest.fn(() => true),
    sendHybrid: jest.fn(() => Promise.resolve()),
  };
  const supabaseAdmin: TestContext['supabaseAdmin'] = {
    isConfigured: jest.fn(() => true),
    deleteUser: jest.fn<Promise<void>, [string]>(() => Promise.resolve()),
    anonymousUsers: jest.fn(() => Promise.resolve([])),
  };
  const supabase = {
    getUser: (token: string) => {
      const found = USERS[token as TestUser] ?? addedUsers.get(token);
      return found
        ? Promise.resolve(found)
        : Promise.reject(new Error('invalid token'));
    },
  };

  const storage = new FakeStorage();
  const overrides = new Map<unknown, unknown>([
    [SupabaseStorageService, storage],
    [DATABASE, db],
    [SupabaseService, supabase],
    [SupabaseAdminService, supabaseAdmin],
    [TelegramGatewayService, telegram],
    [TurboSmsService, turboSms],
    ...extraOverrides,
  ]);
  let builder = Test.createTestingModule({ imports: [AppModule] });

  for (const [token, value] of overrides) {
    builder = builder.overrideProvider(token).useValue(value);
  }

  const moduleFixture = await builder.compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>({
    rawBody: true,
  });
  setupApp(app);
  await app.init();

  return {
    app,
    db,
    telegram,
    turboSms,
    storage,
    supabaseAdmin,
    overrides,
    close: async () => {
      await app.close();
      await client.close();
    },
  };
}
