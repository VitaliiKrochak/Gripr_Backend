const UKRAINIAN_PHONE = /^380\d{9}$/;

/**
 * Normalizes a Ukrainian mobile number to `380XXXXXXXXX`, or returns `null`
 * when the value is not a Ukrainian number.
 */
export function normalizeUkrainianPhone(value: string): string | null {
  let digits = value.replace(/\D/g, '');

  if (digits.length === 10 && digits.startsWith('0')) {
    digits = `38${digits}`;
  }

  return UKRAINIAN_PHONE.test(digits) ? digits : null;
}

/** Hides most of a number for logs: `380*******33`. */
export function maskPhone(phone: string): string {
  if (phone.length < 6) {
    return '***';
  }

  return `${phone.slice(0, 3)}${'*'.repeat(phone.length - 5)}${phone.slice(-2)}`;
}

export function toE164(phone: string): string {
  return `+${phone}`;
}
