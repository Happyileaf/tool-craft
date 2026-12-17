export const GO_TEST_LIMITS = {
  maxLines: 200_000,
  maxEvents: 200_000,
  maxOutputCharsPerEvent: 20_000,
  maxTotalOutputChars: 2_000_000,
  maxDiagnostics: 200,
  maxDiagnosticRawChars: 500,
} as const;

export const DEFAULT_FILTERS = {
  packageName: "all",
  status: "all",
  query: "",
} as const;

export const STATUS_LABELS: Record<string, string> = {
  all: "全部状态",
  pass: "通过",
  fail: "失败",
  skip: "跳过",
  running: "运行中",
  unknown: "未知 / 未结束",
  bench: "Benchmark",
};

export const STATUS_COLORS: Record<string, string> = {
  pass: "green",
  fail: "red",
  skip: "default",
  running: "blue",
  unknown: "orange",
  bench: "purple",
};

const SAMPLE_EVENTS = [
  {
    Time: "2026-12-18T06:00:00Z",
    Action: "start",
    Package: "example.com/shop/api",
  },
  {
    Action: "run",
    Package: "example.com/shop/api",
    Test: "TestCreateOrder",
    Elapsed: 0,
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Test: "TestCreateOrder",
    Output:
      "=== RUN   TestCreateOrder\n    order_test.go:42: creating order for user\n",
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Test: "TestCreateOrder",
    Output: "--- PASS: TestCreateOrder (0.08s)\n",
  },
  {
    Action: "pass",
    Package: "example.com/shop/api",
    Test: "TestCreateOrder",
    Elapsed: 0.08,
  },
  {
    Action: "run",
    Package: "example.com/shop/api",
    Test: "TestChargeCard",
    Elapsed: 0,
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Test: "TestChargeCard",
    Output:
      "=== RUN   TestChargeCard\n    payment_test.go:88: charge failed\n\tamount: 4200\n\twant: approved\n\tgot: declined\n",
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Test: "TestChargeCard",
    Output: "--- FAIL: TestChargeCard (0.35s)\n",
  },
  {
    Action: "fail",
    Package: "example.com/shop/api",
    Test: "TestChargeCard",
    Elapsed: 0.35,
  },
  {
    Action: "run",
    Package: "example.com/shop/api",
    Test: "TestLegacyCoupon",
    Elapsed: 0,
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Test: "TestLegacyCoupon",
    Output:
      "=== RUN   TestLegacyCoupon\n    coupon_test.go:15: deprecated; skipped\n--- SKIP: TestLegacyCoupon (0.00s)\n",
  },
  {
    Action: "skip",
    Package: "example.com/shop/api",
    Test: "TestLegacyCoupon",
    Elapsed: 0,
  },
  {
    Action: "output",
    Package: "example.com/shop/api",
    Output: "FAIL\texample.com/shop/api\t1.204s\n",
  },
  { Action: "fail", Package: "example.com/shop/api", Elapsed: 1.204 },
  { Action: "start", Package: "example.com/shop/worker" },
  {
    Action: "run",
    Package: "example.com/shop/worker",
    Test: "TestRetry",
    Elapsed: 0,
  },
  {
    Action: "output",
    Package: "example.com/shop/worker",
    Test: "TestRetry",
    Output: "=== RUN   TestRetry\n--- PASS: TestRetry (0.62s)\n",
  },
  {
    Action: "pass",
    Package: "example.com/shop/worker",
    Test: "TestRetry",
    Elapsed: 0.62,
  },
  {
    Action: "output",
    Package: "example.com/shop/worker",
    Output: "ok  \texample.com/shop/worker\t0.711s\n",
  },
  { Action: "pass", Package: "example.com/shop/worker", Elapsed: 0.711 },
];

export const DEFAULT_SAMPLE_INPUT = SAMPLE_EVENTS.map((event) =>
  JSON.stringify(event),
).join("\n");
