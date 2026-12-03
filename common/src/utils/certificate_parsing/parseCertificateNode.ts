import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import type { CertificateData } from './dataStructure.js';

export function addOpenSslInfo(
  certificateData: CertificateData,
  pem: string,
  _fileName: string
): CertificateData {
  const tempDir = mkdtempSync(join(tmpdir(), 'cert-'));
  const tempCertPath = join(tempDir, 'cert.pem');

  const formattedPem = pem.includes('-----BEGIN CERTIFICATE-----')
    ? pem
    : `-----BEGIN CERTIFICATE-----\n${pem}\n-----END CERTIFICATE-----`;

  try {
    writeFileSync(tempCertPath, formattedPem);
    const openSslOutput = execFileSync('openssl', [
      'x509',
      '-in',
      tempCertPath,
      '-text',
      '-noout',
    ]).toString();
    certificateData.rawTxt = openSslOutput;
  } catch (error) {
    console.error(`Error executing OpenSSL command: ${error}`);
    certificateData.rawTxt = 'Error: Unable to generate human-readable format';
  } finally {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch (e) {
      // Ignore cleanup errors
    }
  }

  return certificateData;
}
