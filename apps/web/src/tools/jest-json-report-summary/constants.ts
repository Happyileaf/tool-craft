import type { JestFilters, JestStatus } from "./utils/types";

export const DEFAULT_FILTERS: JestFilters = {
  suiteId: "all",
  status: "all",
  query: "",
};

export const STATUS_LABELS: Record<JestStatus | "all", string> = {
  all: "全部状态",
  passed: "通过 passed",
  failed: "失败 failed",
  pending: "待处理 pending",
  todo: "待办 todo",
  skipped: "跳过 skipped",
  disabled: "禁用 disabled",
  unknown: "未知状态",
};

export const STATUS_COLORS: Record<JestStatus, string> = {
  passed: "green",
  failed: "red",
  pending: "gold",
  todo: "cyan",
  skipped: "default",
  disabled: "default",
  unknown: "orange",
};

const SAMPLE_REPORT = {
  numFailedTestSuites: 1,
  numFailedTests: 1,
  numPassedTestSuites: 1,
  numPassedTests: 2,
  numPendingTests: 2,
  numTodoTests: 1,
  numPendingTestSuites: 0,
  numRuntimeErrorTestSuites: 0,
  numTotalTestSuites: 2,
  numTotalTests: 6,
  success: false,
  startTime: 1797811200000,
  snapshot: {
    added: 0,
    matched: 11,
    unmatched: 1,
    updated: 0,
    total: 12,
  },
  testResults: [
    {
      name: "/workspace/shop/tests/payment.test.ts",
      status: "failed",
      startTime: 1797811200100,
      endTime: 1797811201300,
      assertionResults: [
        {
          ancestorTitles: ["Payment", "createPayment"],
          fullName: "Payment createPayment 成功创建订单",
          title: "成功创建订单",
          status: "passed",
          duration: 82,
          failureMessages: [],
        },
        {
          ancestorTitles: ["Payment", "chargeCard"],
          fullName: "Payment chargeCard 余额不足时返回 decline",
          title: "余额不足时返回 decline",
          status: "failed",
          duration: 356,
          failureMessages: [
            "\u001b[31mExpected: \"approved\"\u001b[39m\nReceived: \"declined\"\n\n  at Object.<anonymous> (tests/payment.test.ts:42:20)",
          ],
          failureDetails: [
            {
              matcherName: "toBe",
              expected: "approved",
              actual: "declined",
            },
          ],
        },
        {
          ancestorTitles: ["Payment", "retry"],
          fullName: "Payment retry 等待第三方查询",
          title: "等待第三方查询",
          status: "pending",
        },
        {
          ancestorTitles: ["Payment", "legacy"],
          fullName: "Payment legacy 导出对账单",
          title: "导出对账单",
          status: "todo",
        },
      ],
    },
    {
      name: "/workspace/shop/tests/worker.test.ts",
      status: "passed",
      startTime: 1797811200200,
      endTime: 1797811201100,
      assertionResults: [
        {
          ancestorTitles: ["Worker queue", "retry"],
          fullName: "Worker queue retry 只重试一次",
          title: "只重试一次",
          status: "passed",
          duration: 620,
          failureMessages: [],
        },
        {
          ancestorTitles: ["Worker queue", "schedule"],
          fullName: "Worker queue schedule 暂停消费",
          title: "暂停消费",
          status: "skipped",
          duration: 0,
          failureMessages: [],
        },
      ],
    },
  ],
};

export const DEFAULT_SAMPLE_INPUT = JSON.stringify(SAMPLE_REPORT, null, 2);
