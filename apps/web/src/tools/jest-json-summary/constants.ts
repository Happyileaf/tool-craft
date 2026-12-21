export const JEST_LIMITS = {
  maxInputChars: 5_000_000,
  maxFileBytes: 5 * 1024 * 1024,
  maxExtractionCandidates: 40,
} as const;

export const DEFAULT_TOP_N = 10;
export const TOP_N_OPTIONS = [5, 10, 20, 50];
export const FAILURE_PAGE_SIZE = 10;

export const STATUS_LABELS = {
  all: "全部状态",
  passed: "通过",
  failed: "失败",
  skipped: "跳过 skipped",
  pending: "待办 pending",
  todo: "TODO",
  disabled: "已禁用",
  unknown: "未提供状态",
} as const;

export const FILTER_STATUS_LABELS = {
  all: "全部状态",
  failed: "失败",
  passed: "通过",
  pending: "待执行 / 跳过",
  todo: "TODO",
} as const;

export const STATUS_COLORS: Record<string, string> = {
  passed: "green",
  failed: "red",
  skipped: "default",
  pending: "orange",
  todo: "purple",
  disabled: "default",
  unknown: "default",
};

const SAMPLE_REPORT = {
  numFailedTestSuites: 1,
  numFailedTests: 1,
  numPassedTestSuites: 1,
  numPassedTests: 3,
  numPendingTestSuites: 0,
  numPendingTests: 2,
  numRuntimeErrorTestSuites: 0,
  numTodoTests: 1,
  numTotalTestSuites: 2,
  numTotalTests: 7,
  success: false,
  startTime: 1766275200000,
  snapshot: {
    added: 1,
    matched: 4,
    unmatched: 1,
    updated: 0,
    unchecked: 0,
    total: 6,
    filesAdded: 1,
    filesRemoved: 0,
    filesUnmatched: 1,
    filesUpdated: 0,
    didUpdate: false,
    failure: true,
  },
  testResults: [
    {
      testFilePath: "/workspace/shop/tests/order.test.js",
      numFailingTests: 1,
      numPassingTests: 1,
      numPendingTests: 2,
      numTodoTests: 1,
      skipped: false,
      testResults: [
        {
          ancestorTitles: ["Order API"],
          title: "creates an order",
          fullName: "Order API creates an order",
          status: "passed",
          duration: 82,
          failureMessages: [],
          location: null,
          numPassingAsserts: 2,
        },
        {
          ancestorTitles: ["Order API", "charge card"],
          title: "rejects an expired card",
          fullName: "Order API charge card rejects an expired card",
          status: "failed",
          duration: 356,
          failureMessages: [
            "Expected: approved\nReceived: declined\n\n\u001b[31mExpected amount: 4200\u001b[39m\nReceived amount: 0\n<p class=\"x\">特殊字符 & 不会作为 HTML 执行</p>",
            "at Object.<anonymous> (/workspace/shop/tests/order.test.js:42:13)\nat runTest (/workspace/shop/node_modules/jest-circus/build/run.js:1:1)",
          ],
          location: { line: 42, column: 13 },
          numPassingAsserts: 0,
        },
        {
          ancestorTitles: ["Order API", "legacy coupon"],
          title: "skips retired coupons",
          fullName: "Order API legacy coupon skips retired coupons",
          status: "skipped",
          duration: null,
          failureMessages: [],
          location: null,
        },
        {
          ancestorTitles: ["Order API", "future invoice"],
          title: "waits for the invoice service",
          fullName: "Order API future invoice waits for the invoice service",
          status: "pending",
          duration: null,
          failureMessages: [],
          location: null,
        },
        {
          ancestorTitles: ["Order API", "todo"],
          title: "supports split payment",
          fullName: "Order API todo supports split payment",
          status: "todo",
          duration: null,
          failureMessages: [],
          location: null,
        },
      ],
      perfStats: {
        start: 1766275200040,
        end: 1766275200900,
        runtime: 860,
      },
      failureMessage: "",
    },
    {
      testFilePath: "/workspace/shop/tests/worker.test.js",
      numFailingTests: 0,
      numPassingTests: 2,
      numPendingTests: 0,
      numTodoTests: 0,
      skipped: false,
      testResults: [
        {
          ancestorTitles: ["Worker"],
          title: "retries a job",
          fullName: "Worker retries a job",
          status: "passed",
          duration: 610,
          failureMessages: [],
          location: null,
        },
        {
          ancestorTitles: ["Worker"],
          title: "reports progress",
          fullName: "Worker reports progress",
          status: "passed",
          duration: 95,
          failureMessages: [],
          location: null,
        },
      ],
      perfStats: {
        start: 1766275200060,
        end: 1766275200700,
        runtime: 640,
      },
      failureMessage: "",
    },
  ],
};

export const DEFAULT_SAMPLE_INPUT = JSON.stringify(SAMPLE_REPORT, null, 2);
