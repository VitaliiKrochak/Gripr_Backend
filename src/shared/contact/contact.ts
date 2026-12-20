import type { ContactMethod } from '../../integrations/database/database.schema';
import { normalizeUkrainianPhone } from '../phone/ukrainian.phone';

/** How to reach a customer; an older record without it means a phone call. */
export interface Contact {
  contactMethod: ContactMethod | null;
  contactValue: string | null;
}

export const NO_CONTACT: Contact = { contactMethod: null, contactValue: null };

/** A wrong contact; services answer it with `400`. */
export class ContactError extends Error {}

const PHONE_LIKE = /^[\d+\s()-]+$/;
const TELEGRAM_USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

/**
 * Checks and cleans a contact. Numbers are saved as `380XXXXXXXXX`, Telegram
 * usernames without `@`. A method without a value uses the fallback phone.
 */
export function normalizeContact(
  method: ContactMethod | null | undefined,
  value: string | null | undefined,
  fallbackPhone: string | null,
): Contact {
  const text = value?.trim() ?? '';

  if (!method) {
    if (text) {
      throw new ContactError('Choose contactMethod for contactValue');
    }

    return NO_CONTACT;
  }

  if (!text) {
    if (!fallbackPhone) {
      throw new ContactError('contactValue is required without a phone number');
    }

    return { contactMethod: method, contactValue: fallbackPhone };
  }

  const contactValue =
    method === 'telegram' ? telegramContact(text) : phoneContact(text);

  if (!contactValue) {
    throw new ContactError(
      method === 'telegram'
        ? 'contactValue must be a Ukrainian phone number or a Telegram username'
        : 'contactValue must be a Ukrainian phone number',
    );
  }

  return { contactMethod: method, contactValue };
}

/** Letters would be dropped by the phone check, so they are refused first. */
function phoneContact(text: string): string | null {
  return PHONE_LIKE.test(text) ? normalizeUkrainianPhone(text) : null;
}

function telegramContact(text: string): string | null {
  const name = text
    .replace(/^https?:\/\//i, '')
    .replace(/^(www\.)?(t|telegram)\.me\//i, '')
    .replace(/^@/, '')
    .replace(/[?/].*$/s, '');

  return phoneContact(name) ?? (TELEGRAM_USERNAME.test(name) ? name : null);
}
