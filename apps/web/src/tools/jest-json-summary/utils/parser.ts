import { JEST_LIMITS } from "../constants";
import type {
  AssertionResult,
  FailureItem,
  FilteredReport,
  JestFilters,
  JestLocation,
  JestReport,
  JestTestStatus,
  ParseFailure,
  ParseOutcome,
  RankedItem,
  StatusCounts,
  SuiteResult,
} from "./types";

const TEST_STATUSES = new Set<JestTestStatus>([
  "passed",
  "failed",
  "skipped",
  "pending",
  "todo",
  "disabled",
  "unknown",
]);

export class JestReportParseError extends Error {
  readonly path: string;

  constructor(failure: ParseFailure) {
    super(failure.message);
    this.name = "JestReportParseError";
    this.path = failure.path;
  }
}

function fail(path: string, message: string): never {
  throw new JestReportParseError({ path, message });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createCounts(): StatusCounts {
  return {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
    todo: 0,
    unknown: 0,
  };
}

function countStatus(counts: StatusCounts, status: JestTestStatus) {
  counts.total += 1;
  if (status === "disabled") {
    counts.skipped += 1;
    return;
  }
  counts[status] += 1;
}

function readOptionalNumber(
  record: Record<string, unknown>,
  key: string,
  path: string,
  warnings: string[],
): number | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  warnings.push(`${path}.${key} 应为非负有限数字或 null，已按“未提供”处理。`);
  return null;
}

function readTime(
  record: Record<string, unknown>,
  key: string,
  path: string,
  warnings: string[],
): number | null {
  const value = record[key];
  if (value === undefined || value === null) return null;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  warnings.push(`${path}.${key} 不是有效时间，已按“未提供”处理。`);
  return null;
}

function readString(
  value: unknown,
  path: string,
  warnings: string[],
): string {
  if (typeof value === "string") return value;
  if (value !== undefined && value !== null) {
    warnings.push(`${path} 应为字符串，已忽略该字段。`);
  }
  return "";
}

function parseStatus(
  value: unknown,
  path: string,
  warnings: string[],
  required: boolean,
): JestTestStatus {
  if (value === undefined || value === null || value === "") {
    if (required) fail(path, `缺少必需的 ${path} 状态字段。`);
    return "unknown";
  }
  if (typeof value !== "string") {
    fail(path, `${path} 应为字符串状态，实际为 ${Array.isArray(value) ? "数组" : typeof value}。`);
  }
  if (value === "focused") {
    warnings.push(`${path} 的 focused 表示仅运行该用例，不能据此判定通过或失败，已归为未知。`);
    return "unknown";
  }
  if (!TEST_STATUSES.has(value as JestTestStatus)) {
    warnings.push(`${path} 包含无法识别的状态 ${JSON.stringify(value)}，已归为未知。`);
    return "unknown";
  }
  return value as JestTestStatus;
}

function parseMessages(
  value: unknown,
  path: string,
  warnings: string[],
): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") return value === "" ? [] : [value];
  if (!Array.isArray(value)) {
    warnings.push(`${path} 应为字符串数组，已按无失败消息处理。`);
    return [];
  }
  const messages: string[] = [];
  value.forEach((entry, index) => {
    if (typeof entry === "string") {
      messages.push(entry);
    } else if (entry !== null && entry !== undefined) {
      warnings.push(`${path}[${index}] 不是字符串，已忽略。`);
    }
  });
  return messages;
}

function extractStackLocation(messages: readonly string[]): string | null {
  for (const message of messages) {
    const lines = message.split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(
        /(?:at\s+.*?\s+\()?((?:[A-Za-z]:[\\/]|\/)?[^()\s]+?\.(?:[cm]?[jt]sx?)):(\d+)(?::(\d+))?\)?/,
      );
      if (match) {
        return `${match[1]}:${match[2]}${match[3] ? `:${match[3]}` : ""}`;
      }
    }
  }
  return null;
}

function parseLocation(
  value: unknown,
  fallbackFile: string,
  path: string,
  warnings: string[],
): JestLocation | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && value.trim()) {
    return { file: value, line: null, column: null, text: value };
  }
  if (!isRecord(value)) {
    warnings.push(`${path} 应为 { line, column } 或位置字符串，已忽略。`);
    return null;
  }
  const line = readOptionalNumber(value, "line", path, warnings);
  const column = readOptionalNumber(value, "column", path, warnings);
  const explicitFile =
    typeof value.file === "string"
      ? value.file
      : typeof value.path === "string"
        ? value.path
        : null;
  const file = explicitFile ?? (line !== null ? fallbackFile : null);
  if (line === null && column === null && !file) return null;
  const text = file
    ? `${file}${line !== null ? `:${line}` : ""}${column !== null ? `:${column}` : ""}`
    : null;
  return { file, line, column, text };
}

function parseAssertion(
  raw: unknown,
  suiteIndex: number,
  index: number,
  suiteName: string,
  warnings: string[],
): AssertionResult {
  const path = `$.testResults[${suiteIndex}].assertionResults[${index}]`;
  if (!isRecord(raw)) fail(path, `${path} 必须是对象。`);

  const ancestorTitles = Array.isArray(raw.ancestorTitles)
    ? raw.ancestorTitles.map((title, titleIndex) => {
        if (typeof title === "string") return title;
        warnings.push(`${path}.ancestorTitles[${titleIndex}] 不是字符串，已忽略。`);
        return "";
      }).filter(Boolean)
    : [];
  if (raw.ancestorTitles !== undefined && !Array.isArray(raw.ancestorTitles)) {
    warnings.push(`${path}.ancestorTitles 应为字符串数组，已按空路径处理。`);
  }

  let title = typeof raw.title === "string" ? raw.title : "";
  if (!title) {
    title = ancestorTitles.at(-1) || `未命名断言 #${index + 1}`;
    warnings.push(`${path}.title 缺失或不是有效字符串，已使用祖先标题或序号代替。`);
  }
  const fullName =
    typeof raw.fullName === "string" && raw.fullName.trim()
      ? raw.fullName
      : [...ancestorTitles, title].join(" ");
  const duration = readOptionalNumber(raw, "duration", `${path}.duration`, warnings);
  const failureMessages = parseMessages(
    raw.failureMessages,
    `${path}.failureMessages`,
    warnings,
  );
  const location = parseLocation(
    raw.location,
    suiteName,
    `${path}.location`,
    warnings,
  );

  return {
    id: `${suiteIndex}:${index}`,
    suiteIndex,
    suiteName,
    ancestorTitles,
    title,
    fullName,
    status: parseStatus(raw.status, `${path}.status`, warnings, true),
    duration,
    passingAsserts: readOptionalNumber(
      raw,
      "numPassingAsserts",
      `${path}.numPassingAsserts`,
      warnings,
    ),
    failureMessages,
    location,
    failureLocation:
      location?.text ?? extractStackLocation(failureMessages),
  };
}

function readExecError(
  raw: unknown,
  path: string,
  warnings: string[],
): string[] {
  if (raw === undefined || raw === null) return [];
  if (!isRecord(raw)) {
    warnings.push(`${path} 应为 { message, stack }，已忽略。`);
    return [];
  }
  const messages: string[] = [];
  const message = readString(raw.message, `${path}.message`, warnings);
  const stack = readString(raw.stack, `${path}.stack`, warnings);
  if (message) messages.push(message);
  if (stack && stack !== message) messages.push(stack);
  return messages;
}

function parseSuite(
  raw: unknown,
  index: number,
  warnings: string[],
): SuiteResult {
  const path = `$.testResults[${index}]`;
  if (!isRecord(raw)) fail(path, `${path} 必须是套件结果对象。`);

  let name =
    typeof raw.testFilePath === "string"
      ? raw.testFilePath
      : typeof raw.name === "string"
        ? raw.name
        : "";
  if (!name) {
    name = `未命名套件 #${index + 1}`;
    warnings.push(`${path}.name / testFilePath 缺失或无效，已使用序号代替。`);
  }

  const rawAssertions = raw.assertionResults ?? raw.testResults;
  if (!Array.isArray(rawAssertions)) {
    fail(
      `${path}.assertionResults`,
      `缺少数组字段 ${path}.assertionResults（兼容 formatted JSON 的 testResults），无法读取套件断言。`,
    );
  }
  const assertions = rawAssertions.map((assertion, assertionIndex) =>
    parseAssertion(assertion, index, assertionIndex, name, warnings),
  );

  let status = parseStatus(raw.status, `${path}.status`, warnings, false);
  const statusProvided =
    raw.status !== undefined && raw.status !== null && raw.status !== "";
  if (!statusProvided) {
    if (raw.skipped === true) status = "skipped";
    else if (raw.testExecError || raw.failureMessage || raw.message) status = "failed";
    else if (assertions.some((test) => test.status === "failed")) status = "failed";
    else if (assertions.some((test) => test.status === "passed")) status = "passed";
    else if (assertions.every((test) => test.status === "todo")) status = "todo";
    else if (assertions.every((test) => test.status === "skipped" || test.status === "disabled")) {
      status = "skipped";
    } else if (assertions.length > 0) status = "pending";
  }

  const perfStats = isRecord(raw.perfStats) ? raw.perfStats : null;
  const startFromPerf = perfStats
    ? readTime(perfStats, "start", `${path}.perfStats.start`, warnings)
    : null;
  const endFromPerf = perfStats
    ? readTime(perfStats, "end", `${path}.perfStats.end`, warnings)
    : null;
  const startTime = readTime(raw, "startTime", `${path}.startTime`, warnings) ?? startFromPerf;
  const endTime = readTime(raw, "endTime", `${path}.endTime`, warnings) ?? endFromPerf;
  const runtime = perfStats
    ? readOptionalNumber(perfStats, "runtime", `${path}.perfStats.runtime`, warnings)
    : null;
  const explicitDuration = readOptionalNumber(raw, "duration", `${path}.duration`, warnings);
  const duration =
    explicitDuration ??
    runtime ??
    (startTime !== null && endTime !== null && endTime >= startTime
      ? endTime - startTime
      : null);
  const message =
    typeof raw.message === "string"
      ? raw.message
      : typeof raw.failureMessage === "string"
        ? raw.failureMessage
        : "";
  if (raw.message !== undefined && typeof raw.message !== "string") {
    warnings.push(`${path}.message 应为字符串，已忽略。`);
  }

  const counts = createCounts();
  for (const assertion of assertions) countStatus(counts, assertion.status);
  const hasExecError =
    raw.testExecError !== undefined &&
    raw.testExecError !== null &&
    raw.testExecError !== false;
  if (counts.failed > 0 || hasExecError) status = "failed";

  return {
    id: `suite:${index}`,
    index,
    name,
    status,
    statusProvided,
    duration,
    startTime,
    endTime,
    message,
    counts,
    assertions,
    failureLocation: extractStackLocation(
      parseMessages(raw.failureMessages, `${path}.failureMessages`, warnings).concat(
        message ? [message] : [],
      ),
    ),
  };
}

function parseSnapshot(
  raw: unknown,
  warnings: string[],
): JestReport["snapshot"] {
  if (raw === undefined || raw === null) return null;
  if (!isRecord(raw)) {
    warnings.push("$.snapshot 应为对象，已按未提供快照摘要处理。");
    return null;
  }
  const read = (key: string) =>
    readOptionalNumber(raw, key, `$.snapshot`, warnings);
  return {
    added: read("added"),
    matched: read("matched"),
    unmatched: read("unmatched"),
    updated: read("updated"),
    unchecked: read("unchecked"),
    total: read("total"),
    filesAdded: read("filesAdded"),
    filesRemoved: read("filesRemoved"),
    filesUnmatched: read("filesUnmatched"),
    filesUpdated: read("filesUpdated"),
  };
}

function readTopCount(
  raw: Record<string, unknown>,
  key: string,
  warnings: string[],
): number | null {
  return readOptionalNumber(raw, key, "$", warnings);
}

function findEmbeddedJson(input: string): unknown | null {
  let candidates = 0;
  for (let start = 0; start < input.length; start += 1) {
    if (input[start] !== "{" || candidates >= JEST_LIMITS.maxExtractionCandidates) {
      continue;
    }
    candidates += 1;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let end = start; end < input.length; end += 1) {
      const char = input[end];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          const candidate = input.slice(start, end + 1);
          try {
            return JSON.parse(candidate) as unknown;
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

export function parseJestReportData(data: unknown, extractedFromText = false): JestReport {
  const warnings: string[] = [];
  if (!isRecord(data)) {
    fail("$", `报告顶层必须是 JSON 对象，实际为 ${Array.isArray(data) ? "数组" : data === null ? "null" : typeof data}。`);
  }
  if (!Array.isArray(data.testResults)) {
    fail(
      "$.testResults",
      "缺少 $.testResults 数组；请选择 Jest --json --outputFile 生成的单次报告，而不是普通控制台日志、JUnit XML 或覆盖率文件。",
    );
  }

  const suites = data.testResults.map((suite, index) =>
    parseSuite(suite, index, warnings),
  );
  const tests = suites.flatMap((suite) => suite.assertions);
  if (suites.length === 0) {
    warnings.push("报告中没有任何测试套件（testResults 为空），空报告不能证明测试已通过。");
  }
  const testCounts = createCounts();
  const suiteCounts = createCounts();
  for (const suite of suites) {
    countStatus(suiteCounts, suite.status);
    for (const test of suite.assertions) countStatus(testCounts, test.status);
  }

  const failures: FailureItem[] = [];
  for (const suite of suites) {
    const execRaw = (data.testResults[suite.index] as Record<string, unknown>)
      .testExecError;
    const execMessages = readExecError(
      execRaw,
      `$.testResults[${suite.index}].testExecError`,
      warnings,
    );
    if (execMessages.length > 0 || execRaw !== undefined) {
      failures.push({
        id: `${suite.index}:exec-error`,
        kind: "suite",
        suiteIndex: suite.index,
        suiteName: suite.name,
        testId: null,
        title: "套件执行错误 testExecError",
        fullName: suite.name,
        status: "failed",
        duration: suite.duration,
        failureMessages: execMessages,
        location: null,
        failureLocation: extractStackLocation(execMessages),
      });
    }

    for (const test of suite.assertions) {
      if (test.status !== "failed") continue;
      failures.push({
        id: `assertion:${test.id}`,
        kind: "assertion",
        suiteIndex: suite.index,
        suiteName: suite.name,
        testId: test.id,
        title: test.title,
        fullName: test.fullName,
        status: test.status,
        duration: test.duration,
        failureMessages: test.failureMessages,
        location: test.location,
        failureLocation: test.failureLocation,
      });
    }

    if (
      suite.status === "failed" &&
      !suite.assertions.some((test) => test.status === "failed") &&
      !(execMessages.length > 0 || execRaw !== undefined)
    ) {
      failures.push({
        id: `${suite.index}:suite-message`,
        kind: "suite",
        suiteIndex: suite.index,
        suiteName: suite.name,
        testId: null,
        title: "套件级失败（没有失败断言）",
        fullName: suite.name,
        status: "failed",
        duration: suite.duration,
        failureMessages: suite.message ? [suite.message] : [],
        location: null,
        failureLocation: suite.failureLocation,
      });
    }
  }

  const startTime = readTime(data, "startTime", "$", warnings);
  const endTime = readTime(data, "endTime", "$", warnings);
  const explicitDuration =
    readOptionalNumber(data, "totalDuration", "$", warnings) ??
    readOptionalNumber(data, "duration", "$", warnings);
  const suiteStarts = suites
    .map((suite) => suite.startTime)
    .filter((value): value is number => value !== null);
  const suiteEnds = suites
    .map((suite) => suite.endTime)
    .filter((value): value is number => value !== null);
  const rangeStart = startTime ?? (suiteStarts.length > 0 ? Math.min(...suiteStarts) : null);
  const rangeEnd = endTime ?? (suiteEnds.length > 0 ? Math.max(...suiteEnds) : null);
  const wallDuration =
    rangeStart !== null && rangeEnd !== null && rangeEnd >= rangeStart
      ? rangeEnd - rangeStart
      : null;
  const knownSuiteDurations = suites.every((suite) => suite.duration !== null);
  const suiteDurationSum =
    suites.length > 0 && knownSuiteDurations
      ? suites.reduce((sum, suite) => sum + (suite.duration ?? 0), 0)
      : null;
  const success =
    typeof data.success === "boolean"
      ? data.success
      : data.success === undefined || data.success === null
        ? null
        : (warnings.push("$.success 应为布尔值，已按“未提供”处理。"), null);

  return {
    success,
    numTotalTestSuites: readTopCount(data, "numTotalTestSuites", warnings),
    numPassedTestSuites: readTopCount(data, "numPassedTestSuites", warnings),
    numFailedTestSuites: readTopCount(data, "numFailedTestSuites", warnings),
    numPendingTestSuites: readTopCount(data, "numPendingTestSuites", warnings),
    numTotalTests: readTopCount(data, "numTotalTests", warnings),
    numPassedTests: readTopCount(data, "numPassedTests", warnings),
    numFailedTests: readTopCount(data, "numFailedTests", warnings),
    numPendingTests: readTopCount(data, "numPendingTests", warnings),
    numTodoTests: readTopCount(data, "numTodoTests", warnings),
    startTime,
    totalDuration: explicitDuration ?? wallDuration ?? suiteDurationSum,
    durationSource:
      explicitDuration !== null
        ? "top-level"
        : wallDuration !== null
          ? startTime !== null && endTime !== null
            ? "start-end"
            : "suite-range"
          : suiteDurationSum !== null
            ? "suite-sum"
            : null,
    suiteDurationSum,
    snapshot: parseSnapshot(data.snapshot, warnings),
    suites,
    tests,
    failures,
    suiteCounts,
    testCounts,
    warnings,
    extractedFromText,
  };
}

export function parseJestReport(input: string): JestReport {
  if (!input.trim()) fail("$", "输入为空，请粘贴或上传 Jest JSON 报告。");
  if (input.length > JEST_LIMITS.maxInputChars) {
    fail(
      "$",
      `输入为 ${input.length.toLocaleString()} 字符，超过 ${JEST_LIMITS.maxInputChars.toLocaleString()} 字符上限；请裁剪报告后重试。`,
    );
  }

  const normalized = input.replace(/^\uFEFF/, "").trim();
  let data: unknown;
  let syntaxError: unknown;
  try {
    data = JSON.parse(normalized) as unknown;
  } catch (error) {
    syntaxError = error;
    data = undefined;
  }

  let extracted = false;
  if (syntaxError) {
    const embedded = findEmbeddedJson(normalized);
    if (embedded === null) {
      const detail = syntaxError instanceof Error ? syntaxError.message : String(syntaxError);
      fail("$", `JSON 语法错误：${detail}。也未能从混杂控制台文本中提取完整 JSON 对象。`);
    }
    data = embedded;
    extracted = true;
  }

  return parseJestReportData(data, extracted);
}

export function parseJestReportResult(input: string): ParseOutcome {
  try {
    return { ok: true, report: parseJestReport(input) };
  } catch (error) {
    if (error instanceof JestReportParseError) {
      return { ok: false, error: { message: error.message, path: error.path } };
    }
    return {
      ok: false,
      error: {
        path: "$",
        message: error instanceof Error ? error.message : "无法解析 Jest 报告。",
      },
    };
  }
}

export function filterTests(
  tests: readonly AssertionResult[],
  filters: JestFilters,
): AssertionResult[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return tests.filter((test) => {
    if (filters.status === "failed" && test.status !== "failed") return false;
    if (filters.status === "passed" && test.status !== "passed") return false;
    if (filters.status === "skipped" && test.status !== "skipped" && test.status !== "disabled") return false;
    if (filters.status === "pending" && test.status !== "pending") return false;
    if (filters.status === "todo" && test.status !== "todo") return false;
    if (!query) return true;
    return `${test.suiteName}\n${test.fullName}\n${test.ancestorTitles.join(" ")}\n${test.failureMessages.join("\n")}`
      .toLocaleLowerCase()
      .includes(query);
  });
}

export function filterFailures(
  failures: readonly FailureItem[],
  filters: JestFilters,
): FailureItem[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return failures.filter((failure) => {
    if (filters.status !== "all" && filters.status !== "failed") return false;
    if (!query) return true;
    return `${failure.suiteName}\n${failure.fullName}\n${failure.title}\n${failure.failureMessages.join("\n")}`
      .toLocaleLowerCase()
      .includes(query);
  });
}

export function applyFilters(
  report: JestReport,
  filters: JestFilters,
): FilteredReport {
  return {
    tests: filterTests(report.tests, filters),
    failures: filterFailures(report.failures, filters),
  };
}

export function slowestSuites(
  suites: readonly SuiteResult[],
  limit: number,
): Array<RankedItem<SuiteResult>> {
  return suites
    .filter((suite): suite is SuiteResult & { duration: number } => suite.duration !== null)
    .map((item) => ({ item, duration: item.duration }))
    .sort((a, b) => b.duration - a.duration || a.item.name.localeCompare(b.item.name))
    .slice(0, limit);
}

export function slowestTests(
  tests: readonly AssertionResult[],
  limit: number,
): Array<RankedItem<AssertionResult>> {
  return tests
    .filter((test): test is AssertionResult & { duration: number } => test.duration !== null)
    .map((item) => ({ item, duration: item.duration }))
    .sort((a, b) => b.duration - a.duration || a.item.fullName.localeCompare(b.item.fullName))
    .slice(0, limit);
}

export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "未提供";
  if (ms < 1000) return `${Number(ms.toFixed(2))} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(3)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = (ms % 60_000) / 1000;
  return `${minutes}m ${seconds.toFixed(1)}s`;
}

export function formatStartTime(ms: number | null): string {
  if (ms === null) return "未提供";
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? "未提供" : date.toISOString();
}
