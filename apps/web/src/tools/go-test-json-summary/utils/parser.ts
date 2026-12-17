import { GO_TEST_LIMITS } from "../constants";
import type {
  Diagnostic,
  GoTestFilters,
  GoTestLimits,
  PackageSummary,
  ParseResult,
  ParseSummary,
  ParseWarning,
  StatusCounts,
  TestCase,
  TestStatus,
} from "./types";

const ACTIONS = new Set([
  "start",
  "run",
  "pause",
  "cont",
  "bench",
  "output",
  "pass",
  "fail",
  "skip",
]);

const TERMINAL_ACTIONS: Record<string, TestStatus> = {
  pass: "pass",
  fail: "fail",
  skip: "skip",
  bench: "bench",
};

interface MutableTarget {
  status: TestStatus;
  elapsed: number | null;
  output: string;
  outputEvents: number;
  outputChars: number;
  truncatedOutputEvents: number;
  lastAction: string;
}

interface MutablePackage extends MutableTarget {
  name: string;
  counts: StatusCounts;
}

interface MutableTest extends MutableTarget {
  id: string;
  packageName: string;
  name: string;
}

interface OutputBudget {
  remaining: number;
  perEventTruncated: boolean;
  totalTruncated: boolean;
}

export function createStatusCounts(): StatusCounts {
  return { pass: 0, fail: 0, skip: 0, running: 0, unknown: 0, bench: 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name === "" ? null : name;
}

function readElapsed(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function newTarget(action: string): MutableTarget {
  return {
    status:
      action === "run" ||
      action === "pause" ||
      action === "cont" ||
      action === "start"
        ? "running"
        : "unknown",
    elapsed: null,
    output: "",
    outputEvents: 0,
    outputChars: 0,
    truncatedOutputEvents: 0,
    lastAction: action,
  };
}

function appendOutput(
  target: MutableTarget,
  rawOutput: string,
  maxPerEvent: number,
  budget: OutputBudget,
) {
  target.outputEvents += 1;
  let output = rawOutput;
  let truncated = false;

  if (output.length > maxPerEvent) {
    output = output.slice(0, maxPerEvent);
    truncated = true;
    budget.perEventTruncated = true;
  }

  if (output.length > budget.remaining) {
    output = output.slice(0, Math.max(0, budget.remaining));
    truncated = true;
    budget.totalTruncated = true;
    budget.remaining = 0;
  } else {
    budget.remaining -= output.length;
  }

  if (truncated) target.truncatedOutputEvents += 1;
  target.output += output;
  target.outputChars += output.length;
}

function diagnosticRaw(raw: string, maxChars: number): string {
  return raw.length > maxChars ? `${raw.slice(0, maxChars)}…` : raw;
}

function addWarning(warnings: ParseWarning[], warning: ParseWarning) {
  if (!warnings.some((item) => item.code === warning.code))
    warnings.push(warning);
}

function sortedPackages(
  packages: Map<string, MutablePackage>,
): PackageSummary[] {
  return [...packages.values()]
    .map((pkg) => ({
      name: pkg.name,
      status: pkg.status,
      elapsed: pkg.elapsed,
      output: pkg.output,
      outputEvents: pkg.outputEvents,
      outputChars: pkg.outputChars,
      truncatedOutputEvents: pkg.truncatedOutputEvents,
      counts: { ...pkg.counts },
      lastAction: pkg.lastAction,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function sortedTests(tests: Map<string, MutableTest>): TestCase[] {
  return [...tests.values()]
    .map((test) => ({
      id: test.id,
      packageName: test.packageName,
      name: test.name,
      status: test.status,
      elapsed: test.elapsed,
      output: test.output,
      outputEvents: test.outputEvents,
      outputChars: test.outputChars,
      truncatedOutputEvents: test.truncatedOutputEvents,
      lastAction: test.lastAction,
    }))
    .sort(
      (a, b) =>
        a.packageName.localeCompare(b.packageName) ||
        a.name.localeCompare(b.name),
    );
}

export function parseGoTestJson(
  input: string,
  limitOverrides: Partial<GoTestLimits> = {},
): ParseResult {
  const limits: GoTestLimits = { ...GO_TEST_LIMITS, ...limitOverrides };
  const maxLines = Math.max(1, Math.floor(limits.maxLines));
  const maxEvents = Math.max(1, Math.floor(limits.maxEvents));
  const maxPerEvent = Math.max(1, Math.floor(limits.maxOutputCharsPerEvent));
  const maxTotalOutput = Math.max(1, Math.floor(limits.maxTotalOutputChars));
  const maxDiagnostics = Math.max(0, Math.floor(limits.maxDiagnostics));
  const maxRaw = Math.max(1, Math.floor(limits.maxDiagnosticRawChars));

  const packages = new Map<string, MutablePackage>();
  const tests = new Map<string, MutableTest>();
  const diagnostics: Diagnostic[] = [];
  const warnings: ParseWarning[] = [];
  const budget: OutputBudget = {
    remaining: maxTotalOutput,
    perEventTruncated: false,
    totalTruncated: false,
  };

  let totalLines = 0;
  let processedLines = 0;
  let blankLines = 0;
  let validEvents = 0;
  let rejectedEvents = 0;
  let diagnosticCount = 0;
  let diagnosticsTruncated = false;
  let eventLimitHit = false;
  let lineLimitHit = false;

  const reject = (
    line: number,
    message: string,
    raw?: string,
    severity: Diagnostic["severity"] = "error",
  ) => {
    rejectedEvents += 1;
    diagnosticCount += 1;
    if (diagnostics.length < maxDiagnostics) {
      const diagnostic: Diagnostic = {
        line,
        severity,
        code: "invalid-event",
        message,
      };
      if (raw !== undefined) diagnostic.raw = diagnosticRaw(raw, maxRaw);
      diagnostics.push(diagnostic);
    } else {
      diagnosticsTruncated = true;
    }
  };

  let lineStart = 0;
  while (lineStart < input.length) {
    let lineEnd = lineStart;
    while (
      lineEnd < input.length &&
      input[lineEnd] !== "\n" &&
      input[lineEnd] !== "\r"
    ) {
      lineEnd += 1;
    }

    totalLines += 1;
    const lineNumber = totalLines;

    if (lineNumber > maxLines) {
      lineLimitHit = true;
    } else {
      processedLines += 1;
      const line = input.slice(lineStart, lineEnd);
      if (line.trim() === "") {
        blankLines += 1;
      } else if (lineNumber <= maxLines && !eventLimitHit) {
        if (validEvents >= maxEvents) {
          eventLimitHit = true;
          addWarning(warnings, {
            code: "event-limit",
            message: `已达到 ${maxEvents.toLocaleString()} 条有效事件上限，后续非空行未再解析。`,
          });
        } else {
          let event: unknown;
          let parseFailed = false;
          try {
            event = JSON.parse(line);
          } catch (error) {
            parseFailed = true;
            const detail =
              error instanceof Error ? error.message : String(error);
            diagnosticCount += 1;
            rejectedEvents += 1;
            if (diagnostics.length < maxDiagnostics) {
              diagnostics.push({
                line: lineNumber,
                severity: "error",
                code: "invalid-json",
                message: `JSON 语法错误：${detail}`,
                raw: diagnosticRaw(line, maxRaw),
              });
            } else {
              diagnosticsTruncated = true;
            }
          }

          if (!parseFailed) {
            if (!isRecord(event)) {
              diagnosticCount += 1;
              rejectedEvents += 1;
              if (diagnostics.length < maxDiagnostics) {
                diagnostics.push({
                  line: lineNumber,
                  severity: "error",
                  code: "non-object",
                  message:
                    "每行必须是一个 JSON 对象，数组、字符串、数字和 null 均不接受。",
                  raw: diagnosticRaw(line, maxRaw),
                });
              } else {
                diagnosticsTruncated = true;
              }
            } else {
              const action = readName(event.Action);
              const packageName = readName(event.Package);
              const testName =
                event.Test === undefined ? null : readName(event.Test);
              let problem: string | null = null;

              if (!action) {
                problem = "缺少有效的 Action 字段。";
              } else if (!ACTIONS.has(action)) {
                problem = `无法识别的 Action：${action}。`;
              } else if (!packageName) {
                problem = "缺少有效的 Package 字段，无法归入包摘要。";
              } else if (event.Test !== undefined && !testName) {
                problem = "Test 字段必须是非空字符串；包级事件应省略 Test。";
              } else if (
                action === "output" &&
                typeof event.Output !== "string"
              ) {
                problem = "output 事件缺少字符串 Output 字段。";
              }

              if (problem) {
                reject(lineNumber, problem, line);
              } else if (action && packageName) {
                validEvents += 1;
                let pkg = packages.get(packageName);
                if (!pkg) {
                  pkg = {
                    ...newTarget(testName ? "" : action),
                    name: packageName,
                    counts: createStatusCounts(),
                  };
                  packages.set(packageName, pkg);
                }

                let test: MutableTest | null = null;
                if (testName) {
                  const id = `${packageName}\u0000${testName}`;
                  test = tests.get(id) ?? null;
                  if (!test) {
                    test = {
                      ...newTarget(action),
                      id,
                      packageName,
                      name: testName,
                    };
                    tests.set(id, test);
                  }
                }

                const target: MutableTarget = test ?? pkg;
                target.lastAction = action;

                if (action === "output") {
                  appendOutput(
                    target,
                    event.Output as string,
                    maxPerEvent,
                    budget,
                  );
                } else {
                  const terminalStatus = TERMINAL_ACTIONS[action];
                  if (terminalStatus) {
                    target.status = terminalStatus;
                    target.elapsed = readElapsed(event.Elapsed);
                  } else if (
                    action === "run" ||
                    action === "pause" ||
                    action === "cont" ||
                    action === "start"
                  ) {
                    target.status = "running";
                  }
                }

                // test 存在时只更新测试目标；无 Test 时 target 就是包目标。
                // 包自身的事件不会进入 tests，测试状态在归并结束后统一计数。
              }
            }
          }
        }
      }
    }

    if (lineEnd < input.length) {
      if (input[lineEnd] === "\r" && input[lineEnd + 1] === "\n") {
        lineStart = lineEnd + 2;
      } else {
        lineStart = lineEnd + 1;
      }
    } else {
      lineStart = lineEnd;
    }
  }

  if (lineLimitHit) {
    addWarning(warnings, {
      code: "line-limit",
      message: `输入超过 ${maxLines.toLocaleString()} 行；仅解析前 ${maxLines.toLocaleString()} 行，其余行未处理。`,
    });
  }
  if (budget.perEventTruncated) {
    addWarning(warnings, {
      code: "output-event-limit",
      message: `部分单条 Output 超过 ${maxPerEvent.toLocaleString()} 字符，超出部分已截断。`,
    });
  }
  if (budget.totalTruncated) {
    addWarning(warnings, {
      code: "output-total-limit",
      message: `保留的 Output 总字符数已达到 ${maxTotalOutput.toLocaleString()} 上限，后续输出被丢弃；状态与耗时仍按已解析事件统计。`,
    });
  }
  if (diagnosticsTruncated) {
    addWarning(warnings, {
      code: "diagnostic-limit",
      message: `诊断最多展示 ${maxDiagnostics.toLocaleString()} 条；总异常数仍在摘要中计数。`,
    });
  }

  const packageList = sortedPackages(packages);
  const testList = sortedTests(tests);
  const counts = createStatusCounts();
  for (const test of testList) {
    counts[test.status] += 1;
    const pkg = packages.get(test.packageName);
    if (pkg) pkg.counts[test.status] += 1;
  }
  for (const item of packageList) {
    const source = packages.get(item.name);
    if (source) item.counts = { ...source.counts };
  }

  const summary: ParseSummary = {
    totalLines,
    processedLines,
    blankLines,
    validEvents,
    rejectedEvents,
    diagnosticCount,
    truncatedOutputEvents:
      packageList.reduce((sum, pkg) => sum + pkg.truncatedOutputEvents, 0) +
      testList.reduce((sum, test) => sum + test.truncatedOutputEvents, 0),
    outputChars:
      packageList.reduce((sum, pkg) => sum + pkg.outputChars, 0) +
      testList.reduce((sum, test) => sum + test.outputChars, 0),
    packages: packageList.length,
    tests: testList.length,
    counts: { ...counts },
  };

  return {
    isEmpty: !/\S/.test(input),
    hasValidEvents: validEvents > 0,
    summary,
    packages: packageList,
    tests: testList,
    diagnostics,
    warnings,
    limits: {
      ...GO_TEST_LIMITS,
      ...limitOverrides,
      maxLines,
      maxEvents,
      maxOutputCharsPerEvent: maxPerEvent,
      maxTotalOutputChars: maxTotalOutput,
      maxDiagnostics,
      maxDiagnosticRawChars: maxRaw,
    },
  };
}

export function filterTests(
  tests: readonly TestCase[],
  filters: GoTestFilters,
) {
  const query = filters.query.trim().toLocaleLowerCase();
  const filtered = tests.filter((test) => {
    if (
      filters.packageName !== "all" &&
      test.packageName !== filters.packageName
    ) {
      return false;
    }
    if (filters.status !== "all" && test.status !== filters.status)
      return false;
    if (query) {
      const haystack =
        `${test.packageName}\n${test.name}\n${test.output}`.toLocaleLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return {
    tests: filtered,
    slowest: [...filtered]
      .filter(
        (test): test is TestCase & { elapsed: number } => test.elapsed !== null,
      )
      .sort(
        (a, b) =>
          b.elapsed - a.elapsed ||
          a.packageName.localeCompare(b.packageName) ||
          a.name.localeCompare(b.name),
      ),
  };
}
