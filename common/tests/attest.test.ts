import forge from 'node-forge';
import { describe, expect, it } from 'vitest';

import { validatePKIToken } from '../src/utils/attest.js';

// Pinned Confidential Space root (same as GCP_ROOT_CERT in attest.ts), as x5c base64 (padded, per RFC 7515).
const ROOT_X5C = [
  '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',
  'uyT5CnJulxSC5CT1',
].join('');

// JWS segments are unpadded base64url (RFC 7515 §2), so a header whose JSON byte length
// is not a multiple of 3 encodes to a length that is not a multiple of 4.
function headerSegment(kid: string): string {
  const json = JSON.stringify({
    alg: 'RS256',
    kid,
    typ: 'JWT',
    x5c: [ROOT_X5C, ROOT_X5C, ROOT_X5C],
  });
  return Buffer.from(json, 'utf8').toString('base64url');
}

function headerWithLengthMod4(mod: number): string {
  for (let i = 0; i < 8; i++) {
    const seg = headerSegment('k'.repeat(i + 1));
    if (seg.length % 4 === mod) return seg;
  }
  throw new Error(`no header with length % 4 === ${mod}`);
}

const PAYLOAD = Buffer.from('{"aud":"USER"}', 'utf8').toString('base64url');
const SIGNATURE = Buffer.from('not-a-real-signature', 'utf8').toString('base64url');

describe('validatePKIToken JWT header decoding', () => {
  // Prod TEE headers are 8934 chars (≡ 2 mod 4) since the 2026-12-11 Confidential Space leaf reissue.
  it.each([0, 2, 3])('parses an unpadded base64url header with length mod 4 = %i', (mod) => {
    const header = headerWithLengthMod4(mod);
    expect(header).not.toContain('=');

    // The header must parse and the root must match; the fake signature then fails verification,
    // which validatePKIToken reports as verified:false rather than throwing.
    const result = validatePKIToken(`${header}.${PAYLOAD}.${SIGNATURE}`, false);
    expect(result.verified).toBe(false);
  });

  it('decodes base64url-only characters (- and _) in the header', () => {
    // '?', '>', '~' and non-ASCII bytes yield '-' / '_' in base64url, which raw forge.decode64 drops.
    let header = '';
    for (let i = 1; i < 64 && !/[-_]/.test(header); i++) header = headerSegment('?>~ÿ'.repeat(i));
    expect(header).toMatch(/[-_]/);

    const result = validatePKIToken(`${header}.${PAYLOAD}.${SIGNATURE}`, false);
    expect(result.verified).toBe(false);
  });

  it('still rejects a header that is not RS256', () => {
    const json = JSON.stringify({ alg: 'none', x5c: [ROOT_X5C, ROOT_X5C, ROOT_X5C] });
    const header = Buffer.from(json, 'utf8').toString('base64url');
    expect(() => validatePKIToken(`${header}.${PAYLOAD}.${SIGNATURE}`, false)).toThrow(
      'Invalid alg: none'
    );
  });

  it('sanity: the pinned root parses as an x5c entry', () => {
    expect(() =>
      forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(ROOT_X5C)))
    ).not.toThrow();
  });
});
