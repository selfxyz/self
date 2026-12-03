// SPDX-FileCopyrightText: 2025-2026 Social Connect Labs, Inc.
// SPDX-License-Identifier: BUSL-1.1
// NOTE: Converts to Apache-2.0 on 2029-06-11 per LICENSE.

import { pointsApiBaseUrl } from '@/consts/links';

export const POINTS_API_BASE_URL = pointsApiBaseUrl;
export const POINTS_API_ROUTES = {
  pointsByAddress: (address: string) => `/points/${address.toLowerCase()}`,
  hasDisclosedByAddress: (address: string) =>
    `/has-disclosed/${address.toLowerCase()}`,
  whitelistedAddresses: '/whitelisted-addresses',
  discloseFix: '/points-disclose-fix',
  verifyAction: '/verify-action',
  referralsRefer: '/referrals/refer',
  jobStatus: (jobId: string) => `/job/${jobId}/status`,
  pushCodeByWallet: (walletAddress: string) => `/push/wallet/${walletAddress}`,
} as const;
export const POINTS_SELF_APP_ENDPOINT =
  '0x829d183faaa675f8f80e8bb25fb1476cd4f7c1f0';
export const POINTS_SELF_APP_NAME = '✨ Self Points';
export const POINTS_SELF_APP_SCOPE = 'minimal-disclosure-quest';
export const POINTS_TOKEN_CONTRACT_ADDRESS =
  '0xb489dfec524d5a57d3f0b993ae5ab31df455c334'; // gitleaks:allow
