export type WebhookPlatform = 'github' | 'stripe' | 'slack';

export type DiagnosticStageId =
  | 'required'
  | 'timestamp'
  | 'format'
  | 'secret'
  | 'digest'
  | 'comparison';

export type DiagnosticStatus = 'pass' | 'warning' | 'error' | 'skip';

export type OverallDiagnosis =
  | 'incomplete'
  | 'success'
  | 'warning'
  | 'format-error'
  | 'timestamp-error'
  | 'mismatch'
  | 'error';

export interface DiagnosticInput {
  platform: WebhookPlatform;
  signatureHeader: string;
  /** Slack 必填，GitHub 可选；Stripe 仅用于与头部 t 交叉核对 */
  timestamp?: string | number | null;
  /** 原始请求体文本，空字符串也是合法输入 */
  body: string;
  /** HMAC 原始密钥，不做 trim 或解码 */
  secret: string;
  /** 允许的时钟偏差，默认 300 秒 */
  clockToleranceSeconds?: number;
  /** 诊断当前时间，Unix 秒；测试可固定此值 */
  now?: number;
}

export interface DiagnosticStage {
  id: DiagnosticStageId;
  title: string;
  status: DiagnosticStatus;
  summary: string;
  details: string[];
}

export interface SignatureCandidate {
  index: number;
  scheme: string;
  validFormat: boolean;
  matched: boolean;
}

export interface TimestampDiagnosis {
  value: number | null;
  source: 'header' | 'input' | 'none';
  ageSeconds: number | null;
  fresh: boolean | null;
  currentTimeSeconds: number | null;
  toleranceSeconds: number | null;
}

export interface DiagnosticReport {
  platform: WebhookPlatform;
  overall: OverallDiagnosis;
  headline: string;
  recommendation: string;
  signatureMatched: boolean;
  matchCount: number;
  canVerify: boolean;
  expectedSignature: string | null;
  signedPayload: string | null;
  body: {
    utf8Bytes: number;
    isEmpty: boolean;
    isBlank: boolean;
  };
  timestamp: TimestampDiagnosis;
  candidates: SignatureCandidate[];
  stages: DiagnosticStage[];
  disclaimer: string;
}

interface ParsedCandidate extends Omit<SignatureCandidate, 'matched'> {
  normalizedHex?: string;
}

interface ParsedHeader {
  skipped: boolean;
  errors: string[];
  warnings: string[];
  candidates: ParsedCandidate[];
  timestampText?: string;
}

interface ParsedTimestamp {
  value: number | null;
  error?: string;
}

const EXPECTED_HEADER: Record<WebhookPlatform, string> = {
  github: 'X-Hub-Signature-256',
  stripe: 'Stripe-Signature',
  slack: 'X-Slack-Signature',
};

const EXPECTED_SCHEME: Record<WebhookPlatform, string> = {
  github: 'sha256',
  stripe: 'v1',
  slack: 'v0',
};

const PLATFORM_LABELS: Record<WebhookPlatform, string> = {
  github: 'GitHub',
  stripe: 'Stripe',
  slack: 'Slack',
};

const DISCLAIMER =
  '本工具只核对你提供的 secret、头部和原始 body 是否能产生一致的 HMAC，不验证平台公钥、请求来源、账户身份或真实网络投递，也不能替代服务端的重放防护。';

function stage(
  id: DiagnosticStageId,
  title: string,
  status: DiagnosticStatus,
  summary: string,
  details: string[] = [],
): DiagnosticStage {
  return { id, title, status, summary, details };
}

function parseTimestampText(value: string | number | null | undefined): ParsedTimestamp {
  if (value === null || value === undefined) {
    return { value: null, error: '时间戳缺失。' };
  }

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      return { value: null, error: '时间戳必须是非负安全整数，单位为 Unix 秒。' };
    }
    return { value };
  }

  const text = value.trim();
  if (!text) {
    return { value: null, error: '时间戳缺失。' };
  }
  if (!/^\d+$/.test(text)) {
    return {
      value: null,
      error: '时间戳必须只包含十进制数字，不能使用 ISO 日期、小数或正负号。',
    };
  }
  if (/^\d{13}$/.test(text)) {
    return {
      value: null,
      error: '这看起来是 13 位毫秒时间戳；请转换为 Unix 秒（通常为 10 位）后重试。',
    };
  }

  const seconds = Number(text);
  if (!Number.isSafeInteger(seconds)) {
    return { value: null, error: '时间戳超出安全整数范围，请确认单位为 Unix 秒。' };
  }
  return { value: seconds };
}

function normalizeHeader(raw: string, platform: WebhookPlatform): {
  value: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: '' };
  if (/[\r\n]/.test(trimmed)) {
    return {
      value: '',
      error:
        '签名头应只包含该头部的一行值。请只复制对应 header 的 value，不要把多个 HTTP 头部或换行一起粘贴。',
    };
  }

  const headerPrefix = trimmed.match(/^([!#$%&'*+\-.^_`|~0-9A-Za-z]+)\s*:\s*/);
  if (headerPrefix) {
    const name = headerPrefix[1]!.toLowerCase();
    if (name !== EXPECTED_HEADER[platform].toLowerCase()) {
      return {
        value: '',
        error: `检测到其他头部名称。当前平台应粘贴 ${EXPECTED_HEADER[platform]} 的值；请确认平台选择以及是否误粘了其他签名头。`,
      };
    }
    return { value: trimmed.slice(headerPrefix[0].length).trim() };
  }

  return { value: trimmed };
}

function validateHex(
  key: string,
  hex: string,
  index: number,
  errors: string[],
  warnings: string[],
): ParsedCandidate {
  const scheme = key.toLowerCase();
  const base = { index, scheme };

  if (scheme !== key) {
    warnings.push(`候选 #${index + 1} 的参数名使用了大写字符，已按 ${scheme} 识别；规范写法为小写。`);
  }
  if (!hex) {
    errors.push(`候选 #${index + 1} 缺少十六进制摘要值。`);
    return { ...base, validFormat: false };
  }
  if (hex.length !== 64) {
    errors.push(
      `候选 #${index + 1} 的摘要长度为 ${hex.length} 个字符；SHA-256 的 hex 应为 64 个字符。`,
    );
    return { ...base, validFormat: false };
  }
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    errors.push(
      `候选 #${index + 1} 不是合法 hex；请检查是否混入 0x、空格、换行或非十六进制字符。`,
    );
    return { ...base, validFormat: false };
  }
  if (hex !== hex.toLowerCase()) {
    warnings.push(`候选 #${index + 1} 使用大写 hex；比较不区分大小写，但平台通常输出小写。`);
  }

  return {
    ...base,
    validFormat: true,
    normalizedHex: hex.toLowerCase(),
  };
}

function parseSingleSchemeHeader(
  value: string,
  platform: 'github' | 'slack',
  errors: string[],
  warnings: string[],
): ParsedCandidate[] {
  const segments = value.split(',').map((part) => part.trim());
  if (segments.length !== 1 || !segments[0]) {
    errors.push(
      `${PLATFORM_LABELS[platform]} 这里只应有一个 ${EXPECTED_SCHEME[platform]}=<64 位 hex> 候选；请删除逗号后的额外内容或空项。`,
    );
  }

  const candidates: ParsedCandidate[] = [];
  segments.forEach((segment, index) => {
    if (!segment) return;
    const equals = segment.indexOf('=');
    const key = equals >= 0 ? segment.slice(0, equals) : segment;
    const hex = equals >= 0 ? segment.slice(equals + 1) : '';
    if (
      equals <= 0 ||
      key !== key.trim() ||
      !key ||
      /\s/.test(key) ||
      /\s/.test(hex) ||
      hex.includes('=')
    ) {
      errors.push(
        `候选 #${index + 1} 格式无法解析，应为 ${EXPECTED_SCHEME[platform]}=<64 位 hex>，且 = 两侧不要添加空格。`,
      );
      return;
    }

    const normalizedKey = key.toLowerCase();
    if (normalizedKey !== EXPECTED_SCHEME[platform]) {
      errors.push(
        `候选 #${index + 1} 的 scheme 不受支持。${PLATFORM_LABELS[platform]} 需要 ${EXPECTED_SCHEME[platform]}，例如 ${EXPECTED_SCHEME[platform]}=…；GitHub 的 sha1= 或其他平台的 v0/v1 不能替代它。`,
      );
      candidates.push({ index, scheme: 'unsupported', validFormat: false });
      return;
    }

    candidates.push(validateHex(key, hex, index, errors, warnings));
  });

  return candidates;
}

function parseStripeHeader(
  value: string,
  errors: string[],
  warnings: string[],
): { candidates: ParsedCandidate[]; timestampText?: string } {
  const candidates: ParsedCandidate[] = [];
  let timestampText: string | undefined;

  value.split(',').forEach((rawPart, index) => {
    const part = rawPart.trim();
    const equals = part.indexOf('=');
    const key = equals >= 0 ? part.slice(0, equals) : part;
    const parameterValue = equals >= 0 ? part.slice(equals + 1) : '';

    if (
      !part ||
      equals <= 0 ||
      key !== key.trim() ||
      !key ||
      /\s/.test(key) ||
      /\s/.test(parameterValue) ||
      parameterValue.includes('=')
    ) {
      errors.push(
        `第 ${index + 1} 个逗号分段无法解析；Stripe 应为 t=<Unix 秒>,v1=<64 位 hex>，多个 v1 用逗号分隔。`,
      );
      return;
    }

    const normalizedKey = key.toLowerCase();
    if (normalizedKey === 't') {
      if (key !== 't') {
        warnings.push('时间戳参数名使用了大写字符，已按 t 识别；规范写法为小写 t。');
      }
      if (timestampText !== undefined) {
        errors.push('头部包含多个 t 参数；无法确定应使用哪一个构造 signed payload。');
        return;
      }
      timestampText = parameterValue;
      return;
    }

    if (normalizedKey === 'v1') {
      candidates.push(validateHex(key, parameterValue, candidates.length, errors, warnings));
      return;
    }

    warnings.push(
      `第 ${index + 1} 个分段是未识别参数，已忽略；只有 t 和 v1 参与本次诊断。`,
    );
  });

  if (candidates.length === 0) {
    errors.push('Stripe 头部没有可用的 v1 候选；请检查是否误粘了 v0、sha256 或其他 scheme。');
  }

  return { candidates, timestampText };
}

function parseHeader(raw: string, platform: WebhookPlatform): ParsedHeader {
  const normalized = normalizeHeader(raw, platform);
  if (normalized.error) {
    return {
      skipped: false,
      errors: [normalized.error],
      warnings: [],
      candidates: [],
    };
  }
  if (!normalized.value) {
    return { skipped: true, errors: [], warnings: [], candidates: [] };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  if (platform === 'stripe') {
    const parsed = parseStripeHeader(normalized.value, errors, warnings);
    return {
      skipped: false,
      errors,
      warnings,
      candidates: parsed.candidates,
      timestampText: parsed.timestampText,
    };
  }

  const candidates = parseSingleSchemeHeader(normalized.value, platform, errors, warnings);
  return {
    skipped: false,
    errors,
    warnings,
    candidates,
  };
}

async function computeHmacSha256(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeHexEqual(expected: string, actual: string): boolean {
  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ actual.charCodeAt(index);
  }
  return difference === 0;
}

function formatSeconds(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3);
}

/**
 * 诊断 Webhook 原始 body、时间戳与 HMAC 签名。
 * 不会在报告中返回 secret 或原始签名头。
 */
export async function diagnoseWebhook(input: DiagnosticInput): Promise<DiagnosticReport> {
  const platform = input.platform;
  const header = parseHeader(input.signatureHeader, platform);
  const headerMissing = input.signatureHeader.trim().length === 0;
  const secretMissing = input.secret.length === 0;
  const missingLabels: string[] = [];
  if (headerMissing) missingLabels.push('签名头');
  if (secretMissing) missingLabels.push('secret');

  const requiredStage = stage(
    'required',
    '必需输入',
    missingLabels.length > 0 ? 'error' : 'pass',
    missingLabels.length > 0
      ? `还缺少：${missingLabels.join('、')}。空 body 是合法输入，不会被当作缺失。`
      : '签名头与 secret 均已提供；body 按原始文本读取，空字符串也可参与计算。',
    [
      'secret 区分大小写，首尾空白也属于密钥内容；工具不会自动 trim、hex 解码或 base64 解码。',
      '只需粘贴签名头 value；也支持附带当前平台的标准 Header 名称。',
    ],
  );

  const tolerance = input.clockToleranceSeconds ?? 300;
  const toleranceValid = Number.isFinite(tolerance) && tolerance >= 0;
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const nowValid = Number.isFinite(now) && now >= 0;
  const currentTimeSeconds = nowValid ? now : null;
  const toleranceSeconds = toleranceValid ? tolerance : null;

  let timestampValue: number | null = null;
  let timestampSource: TimestampDiagnosis['source'] = 'none';
  let timestampTextForPayload: string | undefined;
  let timestampError: string | undefined;
  let timestampRequired = false;
  const timestampDetails: string[] = [];

  if (platform === 'stripe') {
    timestampRequired = true;
    if (header.timestampText === undefined) {
      timestampError = '签名头缺少 t 参数，或 t 所在分段无法解析。';
    } else {
      const parsed = parseTimestampText(header.timestampText);
      timestampValue = parsed.value;
      timestampError = parsed.error;
      timestampSource = 'header';
      if (!timestampError) timestampTextForPayload = header.timestampText.trim();
    }

    if (input.timestamp !== undefined && input.timestamp !== null && String(input.timestamp).trim()) {
      const manual = parseTimestampText(input.timestamp);
      if (manual.error) {
        timestampDetails.push(`额外填写的对照时间戳无效：${manual.error} 它不替代 Stripe 头部的 t。`);
      } else if (
        manual.value !== null &&
        timestampValue !== null &&
        manual.value !== timestampValue
      ) {
        timestampDetails.push(
          '额外填写的时间戳与 Stripe 头部 t 不一致；签名 payload 和新鲜度判断以头部 t 为准。',
        );
      }
    }
  } else if (platform === 'slack' || String(input.timestamp ?? '').trim()) {
    timestampRequired = platform === 'slack';
    const parsed = parseTimestampText(input.timestamp);
    timestampValue = parsed.value;
    timestampError = parsed.error;
    timestampSource = 'input';
    if (!timestampError) {
      if (typeof input.timestamp === 'string') {
        timestampTextForPayload = input.timestamp.trim();
      } else if (timestampValue !== null) {
        timestampTextForPayload = String(timestampValue);
      }
    }
  }

  let ageSeconds: number | null = null;
  let fresh: boolean | null = null;
  let timestampStatus: DiagnosticStatus = 'skip';
  let timestampSummary = '未提供可选时间戳，跳过 GitHub 重放时间提示；这不影响 HMAC 计算。';

  if (timestampError) {
    timestampStatus = timestampRequired ? 'error' : 'warning';
    timestampSummary = timestampRequired
      ? '必需时间戳缺失或格式错误，无法构造 signed payload。'
      : '可选时间戳格式错误；HMAC 仍可计算，但不能提供重放时间提示。';
    timestampDetails.unshift(timestampError);
  } else if (timestampValue !== null) {
    timestampSource = timestampSource === 'none' ? 'input' : timestampSource;
    if (!toleranceValid || !nowValid) {
      timestampStatus = 'warning';
      timestampSummary = '时间戳格式有效，但当前时间或允许偏差无效，未能完成新鲜度判断。';
      if (!toleranceValid) {
        timestampDetails.push('允许时钟偏差必须是大于或等于 0 的有限秒数。');
      }
      if (!nowValid) {
        timestampDetails.push('用于诊断的当前时间必须是大于或等于 0 的有限 Unix 秒。');
      }
    } else {
      ageSeconds = now - timestampValue;
      if (ageSeconds > tolerance) {
        fresh = false;
        timestampStatus = 'warning';
        timestampSummary = '时间戳已超过允许时钟偏差；即使签名匹配，也应按重放风险处理。';
        timestampDetails.push(
          `时间戳比诊断当前时间早 ${formatSeconds(ageSeconds)} 秒，允许偏差为 ${formatSeconds(tolerance)} 秒。过期本身不会改变 HMAC 计算结果。`,
        );
      } else if (ageSeconds < -tolerance) {
        fresh = false;
        timestampStatus = 'warning';
        timestampSummary = '时间戳位于过远的未来；请检查发送端时钟、时间单位和当前时间覆盖值。';
        timestampDetails.push(
          `时间戳比诊断当前时间晚 ${formatSeconds(-ageSeconds)} 秒，超过允许偏差 ${formatSeconds(tolerance)} 秒。`,
        );
      } else {
        fresh = true;
        timestampStatus = 'pass';
        timestampSummary = '时间戳格式正确，且位于允许的时钟偏差范围内。';
        timestampDetails.push(
          `年龄 ${formatSeconds(ageSeconds)} 秒（负数表示未来），允许偏差 ±${formatSeconds(tolerance)} 秒。`,
        );
      }
    }
    timestampDetails.push(
      `使用${timestampSource === 'header' ? ' Stripe 头部 t ' : '输入的 X-Slack-Request-Timestamp / 可选时间戳'}：${timestampValue}（Unix 秒）。`,
    );
  }

  const timestampStage = stage(
    'timestamp',
    '时间戳格式与新鲜度',
    timestampStatus,
    timestampSummary,
    timestampDetails,
  );

  const validCandidates = header.candidates.filter((candidate) => candidate.validFormat);
  const formatErrors = [...header.errors];
  if (!header.skipped && validCandidates.length === 0 && formatErrors.length === 0) {
    formatErrors.push('没有格式正确的签名候选。');
  }
  const formatFatal = !header.skipped && validCandidates.length === 0;
  const formatWarnings = [...header.warnings];

  let formatStatus: DiagnosticStatus = 'pass';
  let formatSummary = `已识别 ${validCandidates.length} 个格式正确的 ${EXPECTED_SCHEME[platform]} 候选，hex 长度均为 64。`;
  if (header.skipped) {
    formatStatus = 'skip';
    formatSummary = '等待签名头；尚未解析 scheme 或 hex。';
  } else if (formatFatal) {
    formatStatus = 'error';
    formatSummary = '签名头格式或 scheme 存在阻断性错误，不能把它当作“密钥错误”处理。';
  } else if (formatErrors.length > 0) {
    formatStatus = 'error';
    formatSummary = `仍有头部格式错误，但 ${validCandidates.length} 个有效候选会继续参与计算和比较。`;
  } else if (formatWarnings.length > 0) {
    formatStatus = 'warning';
    formatSummary = '签名候选可参与计算，但头部有需要清理的格式或兼容性警告。';
  }

  const formatStage = stage(
    'format',
    '签名头格式与 scheme',
    formatStatus,
    formatSummary,
    [...formatErrors, ...formatWarnings],
  );

  const secretStage = stage(
    'secret',
    '密钥与编码',
    secretMissing ? 'error' : 'pass',
    secretMissing
      ? 'secret 为空，无法导入 HMAC 密钥。'
      : 'secret 将按原始 UTF-8 文本导入 Web Crypto HMAC-SHA-256。',
    secretMissing
      ? ['请使用平台后台或 Slack Signing Secret 的原值；不要把 secret 当作 hex/base64 自行解码。']
      : [
          '不会显示、导出或持久化 secret；报告只包含各阶段状态、非敏感参数与计算出的摘要。',
          '若平台提供的是 whsec_ 等形式的完整密钥，请按平台签名文档确认前缀是否应保留；本工具不会自动去除任何字符。',
        ],
  );

  let signedPayload: string | null = null;
  if (platform === 'github') {
    signedPayload = input.body;
  } else if (platform === 'stripe' && timestampTextForPayload !== undefined) {
    signedPayload = `${timestampTextForPayload}.${input.body}`;
  } else if (platform === 'slack' && timestampTextForPayload !== undefined) {
    signedPayload = `v0:${timestampTextForPayload}:${input.body}`;
  }

  const bodyBytes = new TextEncoder().encode(input.body).byteLength;
  const bodyIsBlank = input.body.trim().length === 0;
  const bodyDetails = [
    `原始 body 为 ${bodyBytes} 个 UTF-8 字节；未执行 JSON parse、格式化、字符规范化或首尾 trim。`,
  ];
  if (input.body.length === 0) {
    bodyDetails.push('body 是空字符串（0 字节），仍会按对应平台的公式参与 HMAC。');
  } else if (bodyIsBlank) {
    bodyDetails.push('body 只包含空白字符；这些空格、制表符或换行会原样参与签名。');
  }
  bodyDetails.push('若框架已消费 body、代理重写了 JSON、换行或字符编码，浏览器粘贴的文本可能与服务端实际签名的字节不一致。');

  const timestampBlocksPayload =
    signedPayload === null && (platform === 'stripe' || platform === 'slack');
  const canCompute =
    !headerMissing &&
    !secretMissing &&
    !formatFatal &&
    !timestampBlocksPayload &&
    signedPayload !== null;

  let expectedSignature: string | null = null;
  let digestStatus: DiagnosticStatus = 'skip';
  let digestSummary = '等待必需输入、有效签名头和可构造的 signed payload。';
  const digestDetails = [...bodyDetails];

  if (canCompute && signedPayload !== null) {
    try {
      expectedSignature = await computeHmacSha256(signedPayload, input.secret);
      digestStatus = 'pass';
      digestSummary = '已使用 Web Crypto 对 signed payload 计算 HMAC-SHA-256。';
      digestDetails.push(`signed payload 公式：${platform === 'github' ? '原始 body' : platform === 'stripe' ? '`${t}.${body}`' : '`v0:${t}:${body}`'}。`);
    } catch {
      digestStatus = 'error';
      digestSummary = 'Web Crypto 无法导入密钥或计算摘要；请检查浏览器是否支持 crypto.subtle。';
    }
  }

  const digestStage = stage(
    'digest',
    '构造 payload 并计算摘要',
    digestStatus,
    digestSummary,
    digestDetails,
  );

  let comparisonStatus: DiagnosticStatus = 'skip';
  let comparisonSummary = '尚未执行常量时间比较。';
  const comparisonDetails: string[] = [];
  const comparedCandidates: SignatureCandidate[] = header.candidates.map((candidate) => ({
    index: candidate.index,
    scheme: candidate.scheme,
    validFormat: candidate.validFormat,
    matched: false,
  }));

  if (expectedSignature !== null) {
    let matchCount = 0;
    header.candidates.forEach((candidate, candidateIndex) => {
      if (!candidate.validFormat || !candidate.normalizedHex) {
        comparisonDetails.push(`候选 #${candidate.index + 1}：格式无效，未进入比较。`);
        return;
      }
      const matched = constantTimeHexEqual(expectedSignature, candidate.normalizedHex);
      if (matched) matchCount += 1;
      comparedCandidates[candidateIndex]!.matched = matched;
      comparisonDetails.push(
        `候选 #${candidate.index + 1}（${candidate.scheme}）：${matched ? '匹配' : '不匹配'}。`,
      );
    });

    comparisonStatus = matchCount > 0 ? 'pass' : 'error';
    comparisonSummary =
      matchCount > 0
        ? `常量时间比较完成，${matchCount} 个 v1/签名候选匹配。`
        : '所有格式正确的候选均不匹配；这不是时间戳过期或 hex 格式错误。';
    if (matchCount === 0) {
      comparisonDetails.push(
        '优先核对：secret 是否属于当前环境、body 是否为未经框架/代理修改的原始字节、Stripe t 或 Slack timestamp 是否与签名时完全一致。',
      );
    }
  }

  const comparisonStage = stage(
    'comparison',
    '常量时间比较与多候选匹配',
    comparisonStatus,
    comparisonSummary,
    comparisonDetails,
  );

  const matchCount = comparedCandidates.filter((candidate) => candidate.matched).length;
  const signatureMatched = matchCount > 0;
  const hasTimestampWarning = timestampStatus === 'warning';
  const missingInput = missingLabels.length > 0;

  let overall: OverallDiagnosis;
  let headline: string;
  let recommendation: string;

  if (missingInput) {
    overall = 'incomplete';
    headline = '诊断尚未完成：缺少必需输入';
    recommendation = '补齐签名头与 secret 后再判断。空 body 无需填写任何字符，也可以直接参与计算。';
  } else if (formatFatal) {
    overall = 'format-error';
    headline = '签名头格式或 scheme 错误';
    recommendation =
      '先按“签名头格式与 scheme”阶段修正头部。格式错误不等于签名不匹配，也不能据此判断 secret 错误。';
  } else if (timestampBlocksPayload) {
    overall = 'timestamp-error';
    headline = '时间戳缺失或格式错误，无法构造签名原文';
    recommendation =
      platform === 'stripe'
        ? '从原始 Stripe-Signature 头部恢复 t=<Unix 秒>，不要只保留 v1。'
        : '填写 X-Slack-Request-Timestamp 的原始 Unix 秒值；Slack signed payload 必须包含它。';
  } else if (digestStatus === 'error') {
    overall = 'error';
    headline = '无法计算 HMAC 摘要';
    recommendation = '请在支持 Web Crypto crypto.subtle 的安全上下文或 localhost 中重试。';
  } else if (signatureMatched && hasTimestampWarning) {
    overall = 'warning';
    headline =
      fresh === false
        ? '签名匹配，但时间戳过期或位于过远未来'
        : '签名匹配，但未能确认时间戳新鲜度';
    recommendation =
      'HMAC 一致说明这份 payload 与 secret 的计算结果相符，但时间策略未通过。应拒绝或按重放流程处理，并检查发送端时钟；不要仅凭签名匹配接受重放请求。';
  } else if (signatureMatched && formatStatus !== 'pass' && !hasTimestampWarning) {
    overall = 'warning';
    headline = '至少一个签名候选匹配，但头部仍有格式问题或警告';
    recommendation = '有效候选已完成计算并匹配；仍应按平台规范清理无效候选、大写参数或其他非标准写法，并继续执行时间戳与重放防护。';
  } else if (signatureMatched) {
    overall = 'success';
    headline = '签名匹配，时间戳检查通过或已按平台可选规则跳过';
    recommendation =
      '计算结果支持“该 secret 与这份 signed payload 产生了相同 HMAC”。仍需在服务端完成重放去重、权限校验与来源控制。';
  } else {
    overall = 'mismatch';
    headline = '签名不匹配';
    recommendation =
      '先复制下方 signed payload 与发送端逐字节核对，再核对 secret 和 Stripe t / Slack timestamp。不要重新格式化 body；若框架已消费 body，应在原始请求体读取环节或代理重写前获取。';
    if (hasTimestampWarning) {
      recommendation += ' 当前时间或时钟偏差另有警告，但它不会导致 HMAC 不匹配。';
    }
  }

  return {
    platform,
    overall,
    headline,
    recommendation,
    signatureMatched,
    matchCount,
    canVerify: canCompute,
    expectedSignature,
    signedPayload,
    body: {
      utf8Bytes: bodyBytes,
      isEmpty: input.body.length === 0,
      isBlank: bodyIsBlank,
    },
    timestamp: {
      value: timestampValue,
      source: timestampSource,
      ageSeconds,
      fresh,
      currentTimeSeconds,
      toleranceSeconds,
    },
    candidates: comparedCandidates,
    stages: [
      requiredStage,
      timestampStage,
      formatStage,
      secretStage,
      digestStage,
      comparisonStage,
    ],
    disclaimer: DISCLAIMER,
  };
}

/** 生成不含 secret、原始签名头和 signed payload 的 JSON 导出文本。 */
export function buildReportJson(report: DiagnosticReport): string {
  const { signedPayload: _signedPayload, ...safeReport } = report;
  void _signedPayload;
  return JSON.stringify(safeReport, null, 2);
}

/** 生成不含 secret、原始签名头和 signed payload 的可读文本报告。 */
export function buildReportText(report: DiagnosticReport): string {
  const lines = [
    'Webhook 验签诊断报告',
    `平台：${PLATFORM_LABELS[report.platform]}`,
    `结论：${report.headline}`,
    `建议：${report.recommendation}`,
    `签名匹配：${report.signatureMatched ? '是' : report.expectedSignature === null ? '未计算' : '否'}`,
    `匹配候选数：${report.matchCount}`,
    `HMAC-SHA-256：${report.expectedSignature ?? '未生成'}`,
    `body：${report.body.utf8Bytes} UTF-8 字节${report.body.isEmpty ? '（空字符串）' : report.body.isBlank ? '（仅空白）' : ''}`,
    `时间戳：${report.timestamp.value ?? '无效或未提供'}；新鲜度：${report.timestamp.fresh === null ? '未判定' : report.timestamp.fresh ? '通过' : '未通过'}`,
    '',
    '逐阶段诊断：',
  ];

  report.stages.forEach((item) => {
    lines.push(`[${item.status.toUpperCase()}] ${item.title}：${item.summary}`);
    item.details.forEach((detail) => lines.push(`  - ${detail}`));
  });

  lines.push(
    '',
    report.disclaimer,
    '隐私说明：本报告不包含 secret、原始签名头或 signed payload；如需 signed payload，请使用页面上的单独复制按钮，并注意它可能包含原始请求体。',
  );
  return lines.join('\n');
}
