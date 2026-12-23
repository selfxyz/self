import test from 'node:test';
import assert from 'node:assert';
import { ethers } from 'ethers';
import { hashEndpointWithScope } from '@selfxyz/common/utils/scope';
import { SelfBackendVerifier } from '../src/SelfBackendVerifier.js';
import { DefaultConfigStore } from '../src/store/DefaultConfigStore.js';
import { AllIds, discloseIndices } from '../src/utils/constants.js';
import { calculateUserIdentifierHash } from '../src/utils/hash.js';
import { normalizePublicSignal } from '../src/utils/utils.js';

const TRUE = '0x' + '0'.repeat(63) + '1';

class StubProvider extends ethers.JsonRpcProvider {
  constructor() {
    super('http://127.0.0.1:1', undefined, { staticNetwork: ethers.Network.from(42220) });
  }
  async call(): Promise<string> {
    return TRUE;
  }
}

const userContextData = '00'.repeat(64);

// builds a passport (id 1) signal set that passes every check in verify()
function buildSignals(): string[] {
  const now = new Date();
  const date =
    String(now.getUTCFullYear()).slice(2) +
    String(now.getUTCMonth() + 1).padStart(2, '0') +
    String(now.getUTCDate()).padStart(2, '0');
  const signals: string[] = new Array(21).fill('0');
  date.split('').forEach((digit, i) => (signals[discloseIndices[1].currentDateIndex + i] = digit));
  signals[discloseIndices[1].attestationIdIndex] = '1';
  signals[discloseIndices[1].scopeIndex] = hashEndpointWithScope('https://example.com', 'scope');
  signals[discloseIndices[1].userIdentifierIndex] = BigInt(
    calculateUserIdentifierHash(Buffer.from(userContextData, 'hex'))
  ).toString();
  return signals;
}

async function verifyWith(signals: ethers.BigNumberish[]) {
  const verifier: any = new SelfBackendVerifier(
    'scope',
    'https://example.com',
    false,
    AllIds,
    new DefaultConfigStore({}),
    'hex'
  );
  verifier.provider = new StubProvider();
  verifier.identityVerificationHubContract = {
    registry: async () => '0x' + '11'.repeat(20),
    discloseVerifier: async () => '0x' + '22'.repeat(20),
  };
  return verifier.verify(
    1,
    {
      a: [0, 0],
      b: [
        [0, 0],
        [0, 0],
      ],
      c: [0, 0],
    },
    signals,
    userContextData
  );
}

test('normalizePublicSignal leaves decimal strings, numbers and bigints as decimal', () => {
  assert.strictEqual(normalizePublicSignal('255'), '255');
  assert.strictEqual(normalizePublicSignal(255), '255');
  assert.strictEqual(normalizePublicSignal(255n), '255');
  assert.strictEqual(normalizePublicSignal('0'), '0');
  assert.strictEqual(normalizePublicSignal(''), '');
});

test('normalizePublicSignal converts unprefixed hex to decimal', () => {
  assert.strictEqual(normalizePublicSignal('ff'), '255');
  assert.strictEqual(normalizePublicSignal('FF'), '255');
});

test('normalizePublicSignal converts 0x and 0X prefixed hex to decimal', () => {
  assert.strictEqual(normalizePublicSignal('0xff'), '255');
  assert.strictEqual(normalizePublicSignal('0Xff'), '255');
  assert.strictEqual(normalizePublicSignal('0xFF'), '255');
  assert.strictEqual(normalizePublicSignal('0x10'), '16');
});

test('verify() accepts decimal public signals', async () => {
  const result = await verifyWith(buildSignals());
  assert.strictEqual(result.isValidDetails.isValid, true);
});

test('verify() accepts bigint public signals', async () => {
  const result = await verifyWith(buildSignals().map(BigInt));
  assert.strictEqual(result.isValidDetails.isValid, true);
});

test('verify() accepts 0x and 0X prefixed hex public signals', async () => {
  for (const prefix of ['0x', '0X']) {
    const signals = buildSignals().map((x) => prefix + BigInt(x).toString(16));
    const result = await verifyWith(signals);
    assert.strictEqual(result.isValidDetails.isValid, true);
  }
});

test('verify() accepts unprefixed hex public signals', async () => {
  const signals = buildSignals().map((x) => BigInt(x).toString(16));
  const result = await verifyWith(signals);
  assert.strictEqual(result.isValidDetails.isValid, true);
});
