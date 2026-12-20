import { Global, Module } from '@nestjs/common';
import { getSupabaseConfig, SUPABASE_CONFIG } from './supabase.config';
import { SupabaseAdminService } from './supabase.admin.service';
import { SupabaseService } from './supabase.service';
import { SupabaseStorageService } from './supabase.storage.service';

@Global()
@Module({
  providers: [
    {
      provide: SUPABASE_CONFIG,
      useFactory: getSupabaseConfig,
    },
    SupabaseService,
    SupabaseAdminService,
    SupabaseStorageService,
  ],
  exports: [SupabaseService, SupabaseAdminService, SupabaseStorageService],
})
export class SupabaseModule {}
