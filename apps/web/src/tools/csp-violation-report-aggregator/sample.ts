export const SAMPLE_CSP_VIOLATION_REPORTS = [
  {
    'csp-report': {
      'document-uri': 'https://app.example.com/checkout',
      referrer: 'https://example.com/',
      'violated-directive': "script-src 'self'",
      'effective-directive': 'script-src',
      'blocked-uri': 'https://cdn.example.net/analytics.js',
      'source-file': 'https://app.example.com/checkout',
      'line-number': 42,
      'column-number': 17,
      'status-code': 200,
      'script-sample': '',
      disposition: 'enforce',
    },
  },
  {
    type: 'csp-violation',
    body: {
      documentURL: 'https://app.example.com/checkout',
      effectiveDirective: 'script-src',
      violatedDirective: "script-src 'self'",
      blockedURI: 'https://cdn.example.net/analytics.js',
      sourceFile: 'https://app.example.com/checkout',
      lineNumber: 42,
      columnNumber: 17,
      statusCode: 200,
      referrer: 'https://example.com/',
      originalPolicy: "default-src 'self'; script-src 'self'",
      disposition: 'enforce',
    },
  },
  {
    'csp-report': {
      'document-uri': 'https://app.example.com/search',
      'effective-directive': 'script-src',
      'blocked-uri': 'https://cdn.example.net/analytics.js',
      'source-file': 'https://app.example.com/search',
      'line-number': 88,
      'status-code': 200,
    },
  },
  {
    'document-uri': 'https://app.example.com/profile',
    'effective-directive': 'img-src',
    'blocked-uri': 'https://images.example.net/avatar.png',
    'source-file': '',
    'line-number': 0,
  },
  {
    type: 'csp-violation',
    body: {
      documentURL: 'https://app.example.com/checkout',
      effectiveDirective: 'connect-src',
      blockedURI: 'https://api.example.net/telemetry',
      sourceFile: 'https://app.example.com/assets/checkout.js',
      lineNumber: 126,
      columnNumber: 9,
      disposition: 'report',
    },
  },
  null,
] as const;

export const DEFAULT_SAMPLE_INPUT = JSON.stringify(
  SAMPLE_CSP_VIOLATION_REPORTS,
  null,
  2,
);

/** 兼容注册表或测试中按 SAMPLE_INPUT 引用示例。 */
export const SAMPLE_INPUT = DEFAULT_SAMPLE_INPUT;
