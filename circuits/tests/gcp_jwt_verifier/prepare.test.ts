import { expect } from 'chai';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import forge from 'node-forge';

const CIRCUIT_CHUNK_BITS = 120n;

function makeCert(cn: string, issuer: string, keyPem: string, signerPem: string) {
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(keyPem);
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.UTC(2020, 0, 1));
  cert.validity.notAfter = new Date(Date.UTC(2099, 0, 1));
  cert.setSubject([{ name: 'commonName', value: cn }]);
  cert.setIssuer([{ name: 'commonName', value: issuer }]);
  cert.sign(forge.pki.privateKeyFromPem(signerPem), forge.md.sha256.create());
  return Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    'binary'
  ).toString('base64');
}

const newKey = (modulusLength: number) =>
  crypto.generateKeyPairSync('rsa', {
    modulusLength,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });

/** A self-signed token shaped like a Confidential Space PKI token. */
function makeToken(leafBits: number): string {
  const [root, intermediate, leaf] = [newKey(2048), newKey(2048), newKey(leafBits)];
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    x5c: [
      makeCert('leaf', 'intermediate', leaf.publicKey, intermediate.privateKey),
      makeCert('intermediate', 'root', intermediate.publicKey, root.privateKey),
      makeCert('root', 'root', root.publicKey, root.privateKey),
    ],
  };
  const payload = {
    aud: 'USER',
    iss: 'https://confidentialcomputing.googleapis.com',
    sub: 'synthetic',
    eat_nonce: ['ab'.repeat(32), 'self_protocol'],
    submods: {
      container: { image_digest: `sha256:${'a1'.repeat(32)}`, restart_policy: 'Never' },
    },
  };
  const signed = [header, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.');
  return `${signed}.${crypto.sign('sha256', Buffer.from(signed), leaf.privateKey).toString('base64url')}`;
}

const signatureOf = (token: string) =>
  BigInt(`0x${Buffer.from(token.split('.')[2], 'base64url').toString('hex')}`);

const fromChunks = (chunks: string[]) =>
  chunks.reduce((sum, chunk, i) => sum + (BigInt(chunk) << (BigInt(i) * CIRCUIT_CHUNK_BITS)), 0n);

function prepare(token: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jwt-input-'));
  const [tokenFile, out] = [path.join(dir, 'token.txt'), path.join(dir, 'inputs.json')];
  try {
    fs.writeFileSync(tokenFile, token);
    const { stderr } = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'circuits/gcp_jwt_verifier/prepare.ts', tokenFile, out],
      { encoding: 'utf8' }
    );
    return {
      stderr,
      inputs: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : undefined,
    };
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

describe('gcp_jwt_verifier prepare: jwt_signature', function () {
  this.timeout(60_000);

  for (const bits of [2048, 3072, 4096]) {
    it(`carries the whole signature of an RSA-${bits} token`, () => {
      const token = makeToken(bits);
      const { inputs, stderr } = prepare(token);
      expect(inputs, stderr).to.not.equal(undefined);
      expect(inputs.jwt_signature).to.have.length(35);
      expect(fromChunks(inputs.jwt_signature)).to.equal(signatureOf(token));
    });
  }

  it('rejects a signature that does not fit in the circuit', () => {
    const { inputs, stderr } = prepare(makeToken(5120));
    expect(inputs).to.equal(undefined);
    expect(stderr).to.match(/does not fit/);
  });
});
