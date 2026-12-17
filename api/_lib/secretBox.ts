/**
 * Sealing for secrets the server must keep but never hand back.
 *
 * The assistant's provider key is stored encrypted with AES-256-GCM under a key from the
 * environment (ASSISTANT_ENCRYPTION_KEY, base64, 32 bytes). A sealed value carries its version and
 * the nonce it was encrypted with, so a key rotation can be recognised rather than silently
 * failing to decrypt. Nothing here is reversible without the environment key, which is why a
 * database dump on its own cannot expose a provider key.
 */
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';

const VERSION = 'v1';
const ALGO = 'aes-256-gcm';

function environmentKey(): Buffer {
  const raw = process.env.ASSISTANT_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('ASSISTANT_ENCRYPTION_KEY is not set; the assistant cannot store a key.');
  }
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('ASSISTANT_ENCRYPTION_KEY must be 32 bytes, base64 encoded.');
  }
  return key;
}

export function encryptionConfigured(): boolean {
  try {
    environmentKey();
    return true;
  } catch {
    return false;
  }
}

/** Seal a plaintext secret into a single storable string. */
export function sealSecret(plaintext: string): string {
  const key = environmentKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(
    ':',
  );
}

/** Open a sealed secret. Throws when the value was sealed under another key or was tampered with. */
export function openSecret(sealed: string): string {
  const parts = sealed.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unrecognised sealed value.');
  }
  const key = environmentKey();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/** Constant-time comparison for token hashes. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
