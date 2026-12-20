import { aggregateAssertions, aggregateSuites, summarizeDuration } from "./aggregate";
import type {
  Assertion,
  Diagnostic,
  DiagnosticCounts,
  JestReport,
  JestStatus,
  ParseResult,
  ReportOverview,
  Suite,
} from "./types";

const MAX_DIAGNOSTICS = 200;

type JsonRecord = Record<string, unknown>;

interface DiagnosticSink {
  items: Diagnostic[];
  counts: DiagnosticCounts;
  truncated: boolean;
  add: (
    severity: Diagnostic["severity"],
    code: string,
    path: string,
    message: string,
  ) => void;
}

interface WalkState {
  suite: Suite;
  assertions: Assertion[];
  diagnostics: DiagnosticSink;
  assertionIndex: number;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createDiagnosticSink(): DiagnosticSink {
  const items: Diagnostic[] = [];
  const counts: DiagnosticCounts = { error: 0, warning: 0 };
  return {
    items,
    counts,
    truncated: false,
    add(severity, code, path, message) {
      counts[severity] += 1;
      if (items.length < MAX_DIAGNOSTICS) {
        items.push({ severity, code, path, message });
      } else {
        this.truncated = true;
      }
    },
  };
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function optionalNumber(
  record: JsonRecord,
  key: string,
  path: string,
  diagnostics: DiagnosticSink,
  options: { integer?: boolean } = {},
): number | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    (!options.integer || Number.isInteger(value));
  if (!valid) {
    diagnostics.add(
      "warning",
      "invalid-number",
      `${path}.${key}`,
      options.integer
        ? "应为非负整数；已按未提供处理。"
        : "应为非负有限数值（毫秒）；已按未提供处理。",
    );
    return null;
  }
  return value as number;
}

function optionalStringArray(
  record: JsonRecord,
  key: string,
  path: string,
  diagnostics: DiagnosticSink,
): string[] {
  const value = record[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.add(
      "warning",
      "invalid-string-array",
      `${path}.${key}`,
      "应为字符串数组；已按空数组处理。",
    );
    return [];
  }
  const messages: string[] = [];
  value.forEach((item, index) => {
    if (typeof item === "string") {
      messages.push(item);
    } else {
      diagnostics.add(
        "warning",
        "invalid-message",
        `${path}.${key}[${index}]`,
        "失败信息应为字符串，已跳过该条目。",
      );
    }
  });
  return messages;
}

const STATUS_ALIASES: Record<string, JestStatus> = {
  passed: "passed",
  pass: "passed",
  failed: "failed",
  fail: "failed",
  pending: "pending",
  todo: "todo",
  skipped: "skipped",
  skip: "skipped",
  disabled: "disabled",
};

function normalizeStatus(
  value: unknown,
  path: string,
  diagnostics: DiagnosticSink,
): { status: JestStatus; rawStatus: string | null } {
  const rawStatus = typeof value === "string" ? value : null;
  if (rawStatus === null || rawStatus.trim() === "") {
    diagnostics.add(
      "warning",
      "missing-status",
      path,
      "缺少 status；已归为 unknown，不计入通过或失败。",
    );
    return { status: "unknown", rawStatus: null };
  }
  const normalized = STATUS_ALIASES[rawStatus.toLowerCase()];
  if (!normalized) {
    diagnostics.add(
      "warning",
      "unsupported-status",
      path,
      `无法识别状态 ${JSON.stringify(rawStatus)}；已保留原值并归为 unknown。`,
    );
    return { status: "unknown", rawStatus };
  }
  return { status: normalized, rawStatus };
}

function readAncestorTitles(
  node: JsonRecord,
  path: string,
  diagnostics: DiagnosticSink,
): string[] {
  const value = node.ancestorTitles;
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    diagnostics.add(
      "warning",
      "invalid-ancestors",
      `${path}.ancestorTitles`,
      "应为字符串数组；已忽略该字段。",
    );
    return [];
  }
  const titles: string[] = [];
  value.forEach((title, index) => {
    if (typeof title === "string") {
      titles.push(title);
    } else {
      diagnostics.add(
        "warning",
        "invalid-ancestor",
        `${path}.ancestorTitles[${index}]`,
        "祖先标题应为字符串，已跳过该条目。",
      );
    }
  });
  return titles;
}

function isPrefix(prefix: string[], values: string[]): boolean {
  return (
    prefix.length <= values.length &&
    prefix.every((title, index) => title === values[index])
  );
}

function mergeAncestors(inherited: string[], own: string[]): string[] {
  if (inherited.length === 0) return own;
  if (own.length === 0 || isPrefix(own, inherited)) return inherited;
  if (isPrefix(inherited, own)) return own;
  return [...inherited, ...own];
}

function normalizeFailureDetails(value: unknown): unknown[] | null {
  if (value === undefined || value === null) return null;
  return Array.isArray(value) ? value : [value];
}

function walkAssertionNodes(
  nodes: unknown,
  inheritedAncestors: string[],
  path: string,
  state: WalkState,
): void {
  if (!Array.isArray(nodes)) {
    if (nodes !== undefined && nodes !== null) {
      state.diagnostics.add(
        "warning",
        "invalid-assertions",
        path,
        "assertionResults 应为数组；该套件没有可展开的断言。",
      );
    }
    return;
  }

  nodes.forEach((rawNode, index) => {
    const nodePath = `${path}[${index}]`;
    if (!isRecord(rawNode)) {
      state.diagnostics.add(
        "warning",
        "invalid-assertion",
        nodePath,
        "断言节点应为对象，已跳过。",
      );
      return;
    }

    const ownAncestors = readAncestorTitles(
      rawNode,
      nodePath,
      state.diagnostics,
    );
    let ancestors = mergeAncestors(inheritedAncestors, ownAncestors);
    const childNodes = rawNode.assertionResults;
    const hasChildNodes = Array.isArray(childNodes);
    const title = nonEmptyString(rawNode.title);
    const fullName = nonEmptyString(rawNode.fullName);
    const isGroup =
      hasChildNodes &&
      rawNode.status === undefined &&
      (title !== null || fullName === undefined);

    if (isGroup) {
      if (title && ancestors[ancestors.length - 1] !== title) {
        ancestors = [...ancestors, title];
      }
      walkAssertionNodes(
        childNodes,
        ancestors,
        `${nodePath}.assertionResults`,
        state,
      );
      return;
    }

    const statusInfo = normalizeStatus(
      rawNode.status,
      `${nodePath}.status`,
      state.diagnostics,
    );
    const displayTitle = title ?? fullName ?? "未命名断言";
    const displayFullName =
      fullName ??
      (ancestors.length > 0
        ? [...ancestors, title].filter(Boolean).join(" › ")
        : displayTitle);
    if (title === null && fullName === null) {
      state.diagnostics.add(
        "warning",
        "missing-assertion-name",
        nodePath,
        "断言缺少 title / fullName，已使用“未命名断言”。",
      );
    }

    const durationMs = optionalNumber(
      rawNode,
      "duration",
      nodePath,
      state.diagnostics,
    );
    const failureMessages = optionalStringArray(
      rawNode,
      "failureMessages",
      nodePath,
      state.diagnostics,
    );
    const assertion: Assertion = {
      id: `${state.suite.id}:assertion-${state.assertionIndex}`,
      suiteId: state.suite.id,
      suiteName: state.suite.name,
      fullName: displayFullName,
      title: displayTitle,
      ancestorTitles: ancestors,
      status: statusInfo.status,
      rawStatus: statusInfo.rawStatus,
      durationMs,
      failureMessages,
      failureDetails: normalizeFailureDetails(rawNode.failureDetails),
    };
    state.assertionIndex += 1;
    state.assertions.push(assertion);

    if (hasChildNodes) {
      walkAssertionNodes(
        childNodes,
        [...ancestors, displayTitle],
        `${nodePath}.assertionResults`,
        state,
      );
    }
  });
}

interface SuiteWithAssertions {
  suite: Suite;
  assertions: Assertion[];
}

function normalizeSuite(
  rawSuite: unknown,
  index: number,
  diagnostics: DiagnosticSink,
): SuiteWithAssertions | null {
  const path = `testResults[${index}]`;
  if (!isRecord(rawSuite)) {
    diagnostics.add(
      "warning",
      "invalid-suite",
      path,
      "套件应为对象，已跳过。",
    );
    return null;
  }

  const filePath = nonEmptyString(rawSuite.testFilePath);
  const name =
    nonEmptyString(rawSuite.name) ??
    filePath ??
    `未命名套件 #${index + 1}`;
  if (
    nonEmptyString(rawSuite.name) === null &&
    filePath === null
  ) {
    diagnostics.add(
      "warning",
      "missing-suite-name",
      path,
      "套件缺少 name / testFilePath，已使用占位名称。",
    );
  }

  const statusInfo = normalizeStatus(
    rawSuite.status,
    `${path}.status`,
    diagnostics,
  );
  const startTime = optionalNumber(
    rawSuite,
    "startTime",
    path,
    diagnostics,
  );
  const endTime = optionalNumber(rawSuite, "endTime", path, diagnostics);
  let durationMs: number | null = null;
  if (startTime !== null && endTime !== null && endTime >= startTime) {
    durationMs = endTime - startTime;
  } else {
    if (startTime !== null && endTime !== null && endTime < startTime) {
      diagnostics.add(
        "warning",
        "invalid-suite-range",
        path,
        "endTime 早于 startTime；忽略该时间范围并尝试 duration。",
      );
    }
    durationMs = optionalNumber(rawSuite, "duration", path, diagnostics);
  }

  const suite: Suite = {
    id: `suite-${index}`,
    index,
    name,
    status: statusInfo.status,
    rawStatus: statusInfo.rawStatus,
    startTime,
    endTime,
    durationMs,
    failureMessages: optionalStringArray(
      rawSuite,
      "failureMessages",
      path,
      diagnostics,
    ),
    counts: {
      total: 0,
      passed: 0,
      failed: 0,
      pending: 0,
      todo: 0,
      skipped: 0,
      disabled: 0,
      unknown: 0,
    },
  };
  const assertions: Assertion[] = [];
  const state: WalkState = {
    suite,
    assertions,
    diagnostics,
    assertionIndex: 0,
  };
  walkAssertionNodes(rawSuite.assertionResults, [], `${path}.assertionResults`, state);
  suite.counts = aggregateAssertions(assertions);
  return { suite, assertions };
}

function normalizeOverview(
  raw: JsonRecord,
  diagnostics: DiagnosticSink,
): ReportOverview {
  const count = (key: string) =>
    optionalNumber(raw, key, "$", diagnostics, { integer: true });
  let success: boolean | null = null;
  if (typeof raw.success === "boolean") {
    success = raw.success;
  } else if (raw.success !== undefined && raw.success !== null) {
    diagnostics.add(
      "warning",
      "invalid-success",
      "$.success",
      "应为布尔值；已按未提供处理，不据此推断成功或失败。",
    );
  }

  let snapshot: ReportOverview["snapshot"] = null;
  if (raw.snapshot !== undefined && raw.snapshot !== null) {
    if (!isRecord(raw.snapshot)) {
      diagnostics.add(
        "warning",
        "invalid-snapshot",
        "$.snapshot",
        "应为对象；快照摘要已省略。",
      );
    } else {
      snapshot = {
        total: optionalNumber(raw.snapshot, "total", "$.snapshot", diagnostics, {
          integer: true,
        }),
        matched: optionalNumber(
          raw.snapshot,
          "matched",
          "$.snapshot",
          diagnostics,
          { integer: true },
        ),
        unmatched: optionalNumber(
          raw.snapshot,
          "unmatched",
          "$.snapshot",
          diagnostics,
          { integer: true },
        ),
        updated: optionalNumber(
          raw.snapshot,
          "updated",
          "$.snapshot",
          diagnostics,
          { integer: true },
        ),
        added: optionalNumber(raw.snapshot, "added", "$.snapshot", diagnostics, {
          integer: true,
        }),
      };
    }
  }

  return {
    success,
    startTime: optionalNumber(raw, "startTime", "$", diagnostics),
    endTime: optionalNumber(raw, "endTime", "$", diagnostics),
    reportedDurationMs:
      optionalNumber(raw, "duration", "$", diagnostics) ??
      optionalNumber(raw, "testDuration", "$", diagnostics),
    numTotalTests: count("numTotalTests"),
    numPassedTests: count("numPassedTests"),
    numFailedTests: count("numFailedTests"),
    numPendingTests: count("numPendingTests"),
    numTodoTests: count("numTodoTests"),
    numTotalTestSuites: count("numTotalTestSuites"),
    snapshot,
  };
}

export function normalizeJestReport(raw: unknown): ParseResult {
  const diagnostics = createDiagnosticSink();
  if (!isRecord(raw)) {
    return {
      isEmpty: false,
      report: null,
      fatal: "报告顶层必须是 JSON 对象；请选择 Jest --json --outputFile 生成的单份报告。",
      diagnostics: [],
      diagnosticCounts: { error: 1, warning: 0 },
      diagnosticsTruncated: false,
    };
  }
  if (!Array.isArray(raw.testResults)) {
    return {
      isEmpty: false,
      report: null,
      fatal:
        "缺少 $.testResults 数组，或其类型不是数组。请确认输入是 Jest 原生 JSON 报告，而不是测试输出文本、JUnit XML 或 Vitest 事件流。",
      diagnostics: [],
      diagnosticCounts: { error: 1, warning: 0 },
      diagnosticsTruncated: false,
    };
  }

  try {
    const overview = normalizeOverview(raw, diagnostics);
    const suites: Suite[] = [];
    const assertions: Assertion[] = [];
    raw.testResults.forEach((rawSuite, index) => {
      const normalized = normalizeSuite(rawSuite, index, diagnostics);
      if (normalized) {
        suites.push(normalized.suite);
        assertions.push(...normalized.assertions);
      }
    });

    if (raw.testResults.length === 0) {
      diagnostics.add(
        "warning",
        "empty-test-results",
        "$.testResults",
        "报告没有任何套件（testResults 为空）；顶部计数与 success 仍按原报告展示。",
      );
    } else if (suites.length === 0) {
      diagnostics.add(
        "error",
        "no-valid-suites",
        "$.testResults",
        "testResults 中没有可读取的套件对象，无法生成断言与耗时明细。",
      );
    }

    const report: JestReport = {
      overview,
      duration: summarizeDuration({
        suites,
        startTime: overview.startTime,
        endTime: overview.endTime,
        reportedDurationMs: overview.reportedDurationMs,
      }),
      suites,
      assertions,
      suiteCounts: aggregateSuites(suites),
      assertionCounts: aggregateAssertions(assertions),
    };

    return {
      isEmpty: false,
      report,
      fatal: null,
      diagnostics: diagnostics.items,
      diagnosticCounts: diagnostics.counts,
      diagnosticsTruncated: diagnostics.truncated,
    };
  } catch (error) {
    return {
      isEmpty: false,
      report: null,
      fatal: `报告结构过深或包含无法处理的数据：${error instanceof Error ? error.message : String(error)}`,
      diagnostics: diagnostics.items,
      diagnosticCounts: diagnostics.counts,
      diagnosticsTruncated: diagnostics.truncated,
    };
  }
}

export function parseJestReport(input: string): ParseResult {
  if (input.trim() === "") {
    return {
      isEmpty: true,
      report: null,
      fatal: null,
      diagnostics: [],
      diagnosticCounts: { error: 0, warning: 0 },
      diagnosticsTruncated: false,
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch (error) {
    return {
      isEmpty: false,
      report: null,
      fatal: `JSON 语法错误：${error instanceof Error ? error.message : String(error)}`,
      diagnostics: [],
      diagnosticCounts: { error: 1, warning: 0 },
      diagnosticsTruncated: false,
    };
  }
  return normalizeJestReport(raw);
}
