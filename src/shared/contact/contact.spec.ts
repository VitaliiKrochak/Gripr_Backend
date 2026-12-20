import type { ContactMethod } from '../../integrations/database/database.schema';
import { ContactError, NO_CONTACT, normalizeContact } from './contact';

const PHONE = '380501112233';
const valueOf = (method: ContactMethod, value: string) =>
  normalizeContact(method, value, null).contactValue;

describe('normalizeContact', () => {
  it.each(['phone', 'viber'] as const)('saves a number for %s', (method) => {
    expect(normalizeContact(method, ' +38 (050) 111-22-33 ', null)).toEqual({
      contactMethod: method,
      contactValue: PHONE,
    });
    expect(valueOf(method, '0501112233')).toBe(PHONE);

    for (const wrong of ['12345', 'ivan380501112233', '@ivan_petrenko']) {
      expect(() => valueOf(method, wrong)).toThrow(ContactError);
    }
  });

  it.each([
    ['@ivan_petrenko', 'ivan_petrenko'],
    ['  Ivan_Petrenko ', 'Ivan_Petrenko'],
    ['https://t.me/ivan_petrenko?x=1', 'ivan_petrenko'],
    ['http://telegram.me/ivan_petrenko/12', 'ivan_petrenko'],
    ['t.me/ivan_petrenko', 'ivan_petrenko'],
    ['t.me/+380501112233', PHONE],
    ['+38 050 111 22 33', PHONE],
    // Letters make it a username, never a number.
    ['ivan380501234567', 'ivan380501234567'],
    ['abcde', 'abcde'],
    ['a'.repeat(32), 'a'.repeat(32)],
  ])('reads Telegram %s', (value, expected) => {
    expect(valueOf('telegram', value)).toBe(expected);
  });

  it.each([
    'abcd',
    'a'.repeat(33),
    '1ivan',
    'іван_петренко',
    'ivan petrenko',
    '12345',
    'https://example.com/ivan',
    '@',
  ])('refuses Telegram %s', (value) => {
    expect(() => valueOf('telegram', value)).toThrow(ContactError);
  });

  it('uses the known phone for a method without a value', () => {
    for (const empty of [undefined, null, ' ']) {
      expect(normalizeContact('viber', empty, PHONE)).toEqual({
        contactMethod: 'viber',
        contactValue: PHONE,
      });
      expect(() => normalizeContact('viber', empty, null)).toThrow(
        ContactError,
      );
    }
  });

  it('needs a method for a value and accepts neither', () => {
    expect(() => normalizeContact(undefined, PHONE, PHONE)).toThrow(
      ContactError,
    );
    expect(normalizeContact(undefined, undefined, PHONE)).toEqual(NO_CONTACT);
    expect(normalizeContact(null, null, PHONE)).toEqual(NO_CONTACT);
  });
});
