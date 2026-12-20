import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const issuer = 'dayboard';
const audience = 'dayboard-web';

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [salt, hex] = stored.split(':');
  const expected = Buffer.from(hex, 'hex');
  const actual = await derive(password, salt, 64);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}
export function issueToken(userId, secret) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const claims = encode({
    sub: userId, iss: issuer, aud: audience,
    iat: now, exp: now + 3600
  });
  const input = `${header}.${claims}`;
  return `${input}.${signature(input, secret).toString('base64url')}`;
}
export function verifyToken(token, secret) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) return null;
    const [head, body, sig] = parts;
    const header = JSON.parse(Buffer.from(head, 'base64url').toString());
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;
    const actual = Buffer.from(sig, 'base64url');
    const expected = signature(`${head}.${body}`, secret);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== issuer || claims.aud !== audience) return null;
    if (!Number.isInteger(claims.exp) || claims.exp <= now) return null;
    if (typeof claims.sub !== 'string' || !claims.sub) return null;
    return claims.sub;
  } catch { return null; }
}
