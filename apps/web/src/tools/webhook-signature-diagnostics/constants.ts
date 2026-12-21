import type { DiagnosticInput, WebhookPlatform } from './utils/diagnostics';

export const DEFAULT_CLOCK_TOLERANCE_SECONDS = 300;
export const SAMPLE_NOW_SECONDS = 1_767_225_600;
export const SAMPLE_EXPIRED_TIMESTAMP = '1767225299';
export const SAMPLE_SECRET = 'whsec_test_only_8f29c71b6d4e';
export const SAMPLE_BODY = '{"action":"ping","message":"你好，webhook"}';

export const PLATFORM_OPTIONS: Array<{
  value: WebhookPlatform;
  label: string;
  header: string;
  scheme: string;
  timestampLabel: string;
}> = [
  {
    value: 'github',
    label: 'GitHub',
    header: 'X-Hub-Signature-256',
    scheme: 'sha256=',
    timestampLabel: '时间戳（可选，仅用于重放提示）',
  },
  {
    value: 'stripe',
    label: 'Stripe',
    header: 'Stripe-Signature',
    scheme: 't=…,v1=…',
    timestampLabel: '额外对照时间戳（可选，实际读取头部 t）',
  },
  {
    value: 'slack',
    label: 'Slack',
    header: 'X-Slack-Signature',
    scheme: 'v0=',
    timestampLabel: 'X-Slack-Request-Timestamp（必填）',
  },
];

const FRESH_SIGNATURES: Record<WebhookPlatform, string> = {
  github: 'sha256=1aed65fcb919ea41b01652b3f4afc699e5159863f7e1d70c92beb50368846893',
  stripe:
    't=1767225600,v1=f4576108c15bf610e265eee494ad0d2c211076e3560f374059f3e03387892e86',
  slack: 'v0=5d791f65e07c7a1a514b5e9a1fc4996dd9bf3e4771f9984f417b1ded357e42ec',
};

const EXPIRED_SIGNATURES: Record<WebhookPlatform, string> = {
  github: FRESH_SIGNATURES.github,
  stripe:
    't=1767225299,v1=8c29358f0e7cdd0fcc8cfdd4326132191589e1a79276d15081eb583b8686d319',
  slack: 'v0=3931d9d10b6533fa58ba687c07e4fa1a6e2c774e47d286bc8e632b730780efec',
};

export function createSampleInput(
  platform: WebhookPlatform,
  expired = false,
): DiagnosticInput {
  const timestamp = expired ? SAMPLE_EXPIRED_TIMESTAMP : String(SAMPLE_NOW_SECONDS);
  return {
    platform,
    signatureHeader: expired
      ? EXPIRED_SIGNATURES[platform]
      : FRESH_SIGNATURES[platform],
    timestamp: platform === 'github' ? (expired ? timestamp : '') : timestamp,
    body: SAMPLE_BODY,
    secret: SAMPLE_SECRET,
    clockToleranceSeconds: DEFAULT_CLOCK_TOLERANCE_SECONDS,
    now: SAMPLE_NOW_SECONDS,
  };
}
