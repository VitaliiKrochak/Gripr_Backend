import { Inject, Injectable } from '@nestjs/common';
import { createClient, isAuthApiError } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CONFIG } from './supabase.config';
import type { SupabaseConfig } from './supabase.config';

const USERS_PER_PAGE = 200;

export interface AnonymousUser {
  id: string;
  createdAt: Date;
}

/** Supabase Auth users, managed with the server-only secret key. */
@Injectable()
export class SupabaseAdminService {
  private readonly client: SupabaseClient<any, any, any, any, any> | null;

  constructor(@Inject(SUPABASE_CONFIG) config: SupabaseConfig) {
    this.client = config.secretKey
      ? createClient(config.url, config.secretKey, {
          auth: {
            autoRefreshToken: false,
            detectSessionInUrl: false,
            persistSession: false,
          },
        })
      : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  /** A user that is already gone counts as deleted. */
  async deleteUser(id: string): Promise<void> {
    const { error } = await this.admin().deleteUser(id);

    if (error && !(isAuthApiError(error) && error.status === 404)) {
      throw error;
    }
  }

  /** Every anonymous user. Pages are counted here: `nextPage` is cut off. */
  async anonymousUsers(): Promise<AnonymousUser[]> {
    const found: AnonymousUser[] = [];

    for (let page = 1; ; page += 1) {
      const { data, error } = await this.admin().listUsers({
        page,
        perPage: USERS_PER_PAGE,
      });

      if (error) throw error;
      if (!data.users.length) return found;

      for (const user of data.users) {
        if (user.is_anonymous) {
          found.push({ id: user.id, createdAt: new Date(user.created_at) });
        }
      }
    }
  }

  private admin() {
    if (!this.client) {
      throw new Error('SUPABASE_SECRET_KEY is not configured');
    }

    return this.client.auth.admin;
  }
}
