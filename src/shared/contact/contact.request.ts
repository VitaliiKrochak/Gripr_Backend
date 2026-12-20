import { BadRequestException } from '@nestjs/common';
import type { User } from '@supabase/supabase-js';
import { normalizeUkrainianPhone } from '../phone/ukrainian.phone';
import { ContactError, normalizeContact } from './contact';
import type { Contact } from './contact';
import type { ContactChoiceDto } from './contact.dto';

/** The contact sent with a request; a wrong one answers `400`. */
export function resolveContact(
  dto: ContactChoiceDto,
  fallbackPhone: string | null,
): Contact {
  try {
    return normalizeContact(dto.contactMethod, dto.contactValue, fallbackPhone);
  } catch (error) {
    if (error instanceof ContactError) {
      throw new BadRequestException(error.message);
    }

    throw error;
  }
}

/** The phone of a request; a guest has no account phone and must send one. */
export function resolveRequestPhone(
  user: User,
  requested: string | null | undefined,
): string | null {
  const phone = resolvePhone(requested, user.phone);

  if (!phone && user.is_anonymous) {
    throw new BadRequestException(
      'contactPhone must be a Ukrainian phone number',
    );
  }

  return phone;
}

/** The sent phone, which must be Ukrainian, or else the known one. */
export function resolvePhone(
  requested: string | null | undefined,
  known: string | null | undefined,
): string | null {
  if (!requested) {
    return known ? normalizeUkrainianPhone(known) : null;
  }

  const phone = normalizeUkrainianPhone(requested);

  if (!phone) {
    throw new BadRequestException(
      'contactPhone must be a Ukrainian phone number',
    );
  }

  return phone;
}
