const sampleReport = {
  fetchTime: '2026-12-18T08:00:00.000Z',
  finalUrl: 'https://example.com/',
  categories: {
    performance: {
      id: 'performance',
      title: 'Performance',
      score: 0.61,
      auditRefs: [
        { id: 'first-contentful-paint', weight: 10 },
        { id: 'largest-contentful-paint', weight: 25 },
        { id: 'total-blocking-time', weight: 30 },
        { id: 'cumulative-layout-shift', weight: 25 },
        { id: 'speed-index', weight: 10 },
        { id: 'unused-javascript', weight: 0 },
      ],
    },
    accessibility: {
      id: 'accessibility',
      title: 'Accessibility',
      score: 0.94,
      auditRefs: [
        { id: 'color-contrast', weight: 3 },
        { id: 'image-alt', weight: 4 },
      ],
    },
    'best-practices': {
      id: 'best-practices',
      title: 'Best Practices',
      score: 0.75,
      auditRefs: [{ id: 'errors-in-console', weight: 1 }],
    },
    seo: {
      id: 'seo',
      title: 'SEO',
      score: 1,
      auditRefs: [{ id: 'meta-description', weight: 1 }],
    },
    pwa: {
      id: 'pwa',
      title: 'PWA',
      score: null,
      auditRefs: [],
    },
  },
  audits: {
    'first-contentful-paint': {
      id: 'first-contentful-paint',
      title: 'First Contentful Paint',
      score: 0.72,
      displayValue: '1.6 s',
      numericValue: 1600,
    },
    'largest-contentful-paint': {
      id: 'largest-contentful-paint',
      title: 'Largest Contentful Paint',
      score: 0.42,
      displayValue: '4.8 s',
      numericValue: 4800,
    },
    'total-blocking-time': {
      id: 'total-blocking-time',
      title: 'Total Blocking Time',
      score: 0.55,
      displayValue: '350 ms',
      numericValue: 350,
    },
    'cumulative-layout-shift': {
      id: 'cumulative-layout-shift',
      title: 'Cumulative Layout Shift',
      score: 0.82,
      displayValue: '0.15',
      numericValue: 0.15,
    },
    'speed-index': {
      id: 'speed-index',
      title: 'Speed Index',
      score: 0.95,
      displayValue: '3.2 s',
      numericValue: 3200,
    },
    'unused-javascript': {
      id: 'unused-javascript',
      title: 'Reduce unused JavaScript',
      score: 0.2,
      displayValue: '180 KiB',
      numericValue: 184320,
      details: {
        items: [
          {
            node: {
              selector: 'script.app-bundle',
              snippet: '<script src="/static/app.js"></script>',
              nodeLabel: 'app.js',
            },
          },
          {
            node: {
              selector: 'script.analytics',
              snippet: '<script src="/analytics.js"></script>',
              nodeLabel: 'analytics.js',
            },
          },
        ],
      },
    },
    'color-contrast': {
      id: 'color-contrast',
      title: 'Background and foreground colors have a sufficient contrast ratio',
      score: 1,
      displayValue: '',
      numericValue: null,
    },
    'image-alt': {
      id: 'image-alt',
      title: 'Image elements have [alt] attributes',
      score: 1,
      displayValue: '',
      numericValue: null,
    },
    'errors-in-console': {
      id: 'errors-in-console',
      title: 'Browser errors were logged to the console',
      score: 0,
      displayValue: '2 errors',
      numericValue: 2,
      details: {
        items: [
          { source: 'network', description: 'Failed to load resource (示例)' },
        ],
      },
    },
    'meta-description': {
      id: 'meta-description',
      title: 'Document has a meta description',
      score: 1,
      displayValue: '',
      numericValue: null,
    },
  },
};

export const DEFAULT_SAMPLE_INPUT = JSON.stringify(sampleReport, null, 2);
