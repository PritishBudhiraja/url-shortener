import { randomBytes } from 'node:crypto';
import { isValidShortCode as sharedIsValidShortCode } from '@url-shortener/shared';

const BASE62_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const DEFAULT_CODE_LENGTH = 8;

export function generateShortCode(length: number = DEFAULT_CODE_LENGTH): string {
  const bytes = randomBytes(length);
  let code = '';

  for (let index = 0; index < length; index += 1) {
    const byte = bytes[index];
    if (byte === undefined) {
      throw new Error('Failed to generate short code');
    }

    code += BASE62_ALPHABET[byte % BASE62_ALPHABET.length];
  }

  return code;
}

export function isValidShortCode(code: string): boolean {
  return sharedIsValidShortCode(code);
}
