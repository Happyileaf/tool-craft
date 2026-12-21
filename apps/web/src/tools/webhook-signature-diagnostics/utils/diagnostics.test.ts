import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSampleInput } from '../constants';
import {
  buildReportJson,
  buildReportText,
  diagnoseWebhook,
  type DiagnosticInput,
  type WebhookPlatform,
} from './diagnostics';

const SECRET = 'whsec_test_only_8f29c71b6d4e';
const NOW = 1_767_225_600;
const TIMESTAMP = '1767225600';
const BODY = '{"action":"ping","message":"你好，webhook"}';

function hmac(payload: string, secret = SECRET): string {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

function payloadFor(platform: WebhookPlatform, timestamp = TIMESTAMP, body = BODY): string {
  if (platform === 'github') return body;
  if (platform === 'stripe') return `${timestamp}.${body}`;
  return `v0:${timestamp}:${body}`;
}

function headerFor(
  platform: WebhookPlatform,
  options: { timestamp?: string; body?: string; secret?: string } = {},
): string {
  const timestamp = options.timestamp ?? TIMESTAMP;
  const body = options.body ?? BODY;
  const digest = hmac(payloadFor(platform, timestamp, body), options.secret);
  if (platform === 'github') return `sha256=${digest}`;
  if (platform === 'stripe') return `t=${timestamp},v1=${digest}`;
  return `v0=${digest}`;
}

function inputFor(
  platform: WebhookPlatform,
  overrides: Partial<DiagnosticInput> = {},
): DiagnosticInput {
  return {
    platform,
    signatureHeader: headerFor(platform),
    timestamp: platform === 'slack' ? TIMESTAMP : '',
    body: BODY,
    secret: SECRET,
    clockToleranceSeconds: 300,
    now: NOW,
    ...overrides,
  };
}

function stage(report: Awaited<ReturnType<typeof diagnoseWebhook>>, id: string) {
  const found = report.stages.find((item) => item.id === id);
  if (!found) throw new Error(`Missing stage ${id}`);
  return found;
}

describe('diagnoseWebhook three platform signatures', () => {
  it.each(['github', 'stripe', 'slack'] as const)('%s 使用正确 signed payload 匹配', async (platform) => {
    const report = await diagnoseWebhook(inputFor(platform));

    expect(report.overall).toBe('success');
    expect(report.signatureMatched).toBe(true);
    expect(report.matchCount).toBe(1);
    expect(report.expectedSignature).toBe(hmac(payloadFor(platform)));
    expect(stage(report, 'digest').status).toBe('pass');
    expect(stage(report, 'comparison').status).toBe('pass');
    expect(report.disclaimer).toContain('不验证平台公钥');
  });

  it.each(['github', 'stripe', 'slack'] as const)('%s 错误 secret 是签名不匹配而非格式错误', async (platform) => {
    const report = await diagnoseWebhook(inputFor(platform, { secret: 'wrong_test_secret' }));

    expect(report.overall).toBe('mismatch');
    expect(report.signatureMatched).toBe(false);
    expect(stage(report, 'format').status).not.toBe('error');
    expect(stage(report, 'comparison').status).toBe('error');
    expect(report.recommendation).toContain('secret');
  });

  it('GitHub 使用原始 body，而不是添加时间戳', async () => {
    const report = await diagnoseWebhook(
      inputFor('github', { timestamp: TIMESTAMP }),
    );

    expect(report.signedPayload).toBe(BODY);
  });

  it('Stripe 使用 t.body，并可从头部读取 t', async () => {
    const report = await diagnoseWebhook(inputFor('stripe', { timestamp: '' }));

    expect(report.timestamp.source).toBe('header');
    expect(report.signedPayload).toBe(`${TIMESTAMP}.${BODY}`);
    expect(report.overall).toBe('success');
  });

  it('Slack 使用 v0:timestamp:body', async () => {
    const report = await diagnoseWebhook(inputFor('slack'));

    expect(report.signedPayload).toBe(`v0:${TIMESTAMP}:${BODY}`);
    expect(report.timestamp.source).toBe('input');
  });
});

describe('built-in UI samples', () => {
  it.each(['github', 'stripe', 'slack'] as const)('%s 匹配示例与过期示例均可复现', async (platform) => {
    const fresh = await diagnoseWebhook(createSampleInput(platform));
    const expired = await diagnoseWebhook(createSampleInput(platform, true));

    expect(fresh.overall).toBe('success');
    expect(fresh.signatureMatched).toBe(true);
    expect(expired.signatureMatched).toBe(true);
    expect(expired.overall).toBe('warning');
    expect(expired.timestamp.fresh).toBe(false);
  });
});

describe('signature header formats and candidates', () => {
  it('GitHub 错误 sha1 scheme 被识别为格式错误', async () => {
    const digest = hmac(BODY);
    const report = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `sha1=${digest}` }),
    );

    expect(report.overall).toBe('format-error');
    expect(stage(report, 'format').summary).toContain('scheme');
    expect(report.expectedSignature).toBeNull();
  });

  it('非 hex 与错误长度分别给出可操作原因', async () => {
    const nonHex = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `sha256=${'z'.repeat(64)}` }),
    );
    const wrongLength = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `sha256=abcd` }),
    );

    expect(nonHex.overall).toBe('format-error');
    expect(stage(nonHex, 'format').details.join('\n')).toContain('合法 hex');
    expect(wrongLength.overall).toBe('format-error');
    expect(stage(wrongLength, 'format').details.join('\n')).toContain('64');
  });

  it('大写 scheme 和大写 hex 可比较，但产生格式警告', async () => {
    const digest = hmac(BODY).toUpperCase();
    const report = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `SHA256=${digest}` }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(stage(report, 'format').status).toBe('warning');
  });

  it('Stripe 支持多个 v1，并在错误候选后找到匹配项', async () => {
    const digest = hmac(`${TIMESTAMP}.${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('stripe', {
        signatureHeader: `t=${TIMESTAMP},v1=${'0'.repeat(64)},v1=${digest}`,
      }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.matchCount).toBe(1);
    expect(report.candidates).toHaveLength(2);
    expect(report.candidates[1]?.matched).toBe(true);
    expect(stage(report, 'comparison').details.join('\n')).toContain('候选 #2（v1）：匹配');
  });

  it('Stripe 单个坏 v1 不阻断其他有效候选', async () => {
    const digest = hmac(`${TIMESTAMP}.${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('stripe', {
        signatureHeader: `t=${TIMESTAMP},v1=broken,v1=${digest}`,
      }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(stage(report, 'format').status).toBe('error');
    expect(report.overall).toBe('warning');
  });

  it('Stripe 缺 t 是时间戳错误，而不是签名不匹配', async () => {
    const digest = hmac(`${TIMESTAMP}.${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('stripe', { signatureHeader: `v1=${digest}` }),
    );

    expect(report.overall).toBe('timestamp-error');
    expect(report.signedPayload).toBeNull();
    expect(report.expectedSignature).toBeNull();
    expect(stage(report, 'timestamp').status).toBe('error');
    expect(stage(report, 'format').status).not.toBe('error');
  });

  it('支持附带正确的完整 Header 名称，但拒绝其他平台头部', async () => {
    const digest = hmac(BODY);
    const named = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `X-Hub-Signature-256: sha256=${digest}` }),
    );
    const wrongName = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `X-Slack-Signature: v0=${digest}` }),
    );

    expect(named.signatureMatched).toBe(true);
    expect(wrongName.overall).toBe('format-error');
    expect(stage(wrongName, 'format').details.join('\n')).toContain('X-Hub-Signature-256');
  });
});

describe('timestamp freshness and replay distinction', () => {
  it('Slack 缺 timestamp 时无法构造 payload', async () => {
    const report = await diagnoseWebhook(inputFor('slack', { timestamp: '' }));

    expect(report.overall).toBe('timestamp-error');
    expect(stage(report, 'timestamp').details.join('\n')).toContain('缺失');
  });

  it('过期但签名匹配仍明确报告匹配和重放风险', async () => {
    const oldTimestamp = String(NOW - 301);
    const digest = hmac(`${oldTimestamp}.${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('stripe', {
        signatureHeader: `t=${oldTimestamp},v1=${digest}`,
      }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.overall).toBe('warning');
    expect(report.timestamp.fresh).toBe(false);
    expect(report.timestamp.ageSeconds).toBe(301);
    expect(report.headline).toContain('签名匹配');
    expect(report.headline).toContain('过期');
  });

  it('GitHub 可选时间戳过期不阻断 HMAC，只给出重放警告', async () => {
    const oldTimestamp = String(NOW - 301);
    const report = await diagnoseWebhook(
      inputFor('github', { timestamp: oldTimestamp }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.overall).toBe('warning');
    expect(report.signedPayload).toBe(BODY);
  });

  it('未来时间超过偏差时失败为新鲜度警告，签名仍可匹配', async () => {
    const future = String(NOW + 301);
    const digest = hmac(`v0:${future}:${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('slack', {
        timestamp: future,
        signatureHeader: `v0=${digest}`,
      }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.timestamp.fresh).toBe(false);
    expect(report.overall).toBe('warning');
    expect(stage(report, 'timestamp').summary).toContain('未来');
  });

  it('边界上的 ±300 秒仍视为新鲜，now 可由测试注入', async () => {
    const edge = String(NOW + 300);
    const digest = hmac(`v0:${edge}:${BODY}`);
    const report = await diagnoseWebhook(
      inputFor('slack', { timestamp: edge, signatureHeader: `v0=${digest}` }),
    );

    expect(report.timestamp.fresh).toBe(true);
    expect(report.overall).toBe('success');
  });

  it('毫秒时间戳得到明确格式提示', async () => {
    const report = await diagnoseWebhook(
      inputFor('slack', { timestamp: '1767225600000' }),
    );

    expect(report.overall).toBe('timestamp-error');
    expect(stage(report, 'timestamp').details.join('\n')).toContain('毫秒');
  });
});

describe('raw body fidelity and privacy', () => {
  it('空 body 是合法输入并原样参与 GitHub HMAC', async () => {
    const digest = hmac('');
    const report = await diagnoseWebhook(
      inputFor('github', { body: '', signatureHeader: `sha256=${digest}` }),
    );

    expect(report.overall).toBe('success');
    expect(report.signedPayload).toBe('');
    expect(report.body.isEmpty).toBe(true);
    expect(report.body.utf8Bytes).toBe(0);
  });

  it('空白 body 中的空格与换行不被裁剪', async () => {
    const body = ' \n\t ';
    const digest = hmac(`v0:${TIMESTAMP}:${body}`);
    const report = await diagnoseWebhook(
      inputFor('slack', { body, signatureHeader: `v0=${digest}` }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.signedPayload).toBe(`v0:${TIMESTAMP}:${body}`);
    expect(report.body.isBlank).toBe(true);
    expect(report.body.utf8Bytes).toBe(4);
  });

  it('Unicode body 按 UTF-8 字节参与计算，不做 JSON 解析或格式化', async () => {
    const body = '{"message":"你好 🪝","n":1}';
    const digest = hmac(`${TIMESTAMP}.${body}`);
    const report = await diagnoseWebhook(
      inputFor('stripe', { body, signatureHeader: `t=${TIMESTAMP},v1=${digest}` }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.signedPayload).toBe(`${TIMESTAMP}.${body}`);
    expect(report.body.utf8Bytes).toBe(Buffer.byteLength(body, 'utf8'));
  });

  it('body 末尾换行变化会导致不匹配，signed payload 保留差异', async () => {
    const report = await diagnoseWebhook(
      inputFor('github', { body: `${BODY}\n` }),
    );

    expect(report.overall).toBe('mismatch');
    expect(report.signedPayload).toBe(`${BODY}\n`);
  });

  it('核心逻辑保留 CRLF，不主动规范化换行', async () => {
    const body = '{\r\n  "ok": true\r\n}';
    const digest = hmac(body);
    const report = await diagnoseWebhook(
      inputFor('github', { body, signatureHeader: `sha256=${digest}` }),
    );

    expect(report.signatureMatched).toBe(true);
    expect(report.signedPayload).toBe(body);
  });

  it('secret 首尾空格不会被自动 trim', async () => {
    const secret = ` ${SECRET} `;
    const digest = hmac(BODY, secret);
    const report = await diagnoseWebhook(inputFor('github', { secret }));

    expect(report.signatureMatched).toBe(false);
    const matching = await diagnoseWebhook(
      inputFor('github', { secret, signatureHeader: `sha256=${digest}` }),
    );
    expect(matching.signatureMatched).toBe(true);
  });

  it('JSON 和文本报告均不包含 secret、原始签名头或 signed payload', async () => {
    const signatureHeader = headerFor('stripe');
    const report = await diagnoseWebhook(inputFor('stripe', { signatureHeader }));
    const json = buildReportJson(report);
    const text = buildReportText(report);

    for (const exported of [json, text]) {
      expect(exported).not.toContain(SECRET);
      expect(exported).not.toContain(signatureHeader);
      expect(exported).not.toContain(BODY);
      expect(exported).toContain(report.expectedSignature!);
    }
    expect(json).not.toContain('signedPayload');
    expect(json).not.toContain('"secret":');

    const mistakenScheme = await diagnoseWebhook(
      inputFor('github', { signatureHeader: `${SECRET}=${'a'.repeat(64)}` }),
    );
    expect(buildReportJson(mistakenScheme)).not.toContain(SECRET);
    expect(buildReportText(mistakenScheme)).not.toContain(SECRET);
  });
});
