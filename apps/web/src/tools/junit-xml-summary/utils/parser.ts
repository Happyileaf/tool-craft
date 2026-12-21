import { XMLParser, XMLValidator } from "fast-xml-parser";
import type {
  AnalysisIssue,
  AnalysisLimits,
  ClassSummary,
  DurationSource,
  FailureDetail,
  FileSummary,
  JUnitAnalysis,
  ReportSummary,
  SuiteSummary,
  TestCase,
  TestCounts,
  TestFilters,
  TestStatus,
  TestSummary,
  XmlInput,
} from "./types";

export const DEFAULT_LIMITS: AnalysisLimits = {
  maxFiles: 20,
  maxFileBytes: 20 * 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024,
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
  ignoreDeclaration: true,
});

type XmlRecord = Record<string, unknown>;

interface ParsedDocument {
  report: ReportSummary;
  suites: SuiteSummary[];
  testCases: TestCase[];
}

interface ParsedSuite {
  summary: SuiteSummary;
  counts: TestCounts;
}

interface SplitResult {
  documents: string[];
  error?: string;
}

function isRecord(value: unknown): value is XmlRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function attr(node: XmlRecord, name: string): string {
  const value = node[`@_${name}`];
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function textContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(textContent).join("");
  if (!isRecord(value)) return "";

  let result = "";
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith("@_")) continue;
    result += textContent(child);
  }
  return result;
}

function emptyCounts(): TestCounts {
  return { tests: 0, failures: 0, errors: 0, skipped: 0, passed: 0, unknown: 0 };
}

function addCounts(target: TestCounts, source: TestCounts): void {
  target.tests += source.tests;
  target.failures += source.failures;
  target.errors += source.errors;
  target.skipped += source.skipped;
  target.passed += source.passed;
  target.unknown += source.unknown;
}

function roundDuration(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function durationFromMs(value: number | null): Pick<TestSummary, "durationMs" | "durationSeconds"> {
  return {
    durationMs: value,
    durationSeconds: value === null ? null : roundDuration(value / 1000),
  };
}

function makeSummary(
  counts: TestCounts,
  duration: Pick<TestSummary, "durationMs" | "durationSeconds" | "durationComplete" | "durationSource">,
): TestSummary {
  const executed = counts.tests - counts.skipped;
  return {
    ...counts,
    passRate: counts.tests > 0 ? (counts.passed / counts.tests) * 100 : null,
    executedPassRate: executed > 0 ? (counts.passed / executed) * 100 : null,
    ...duration,
  };
}

function emptyDuration(source: DurationSource = "none") {
  return { ...durationFromMs(null), durationComplete: false, durationSource: source };
}

function combineDurations(items: Array<Pick<TestSummary, "durationMs" | "durationComplete" | "durationSource">>) {
  const available = items.filter((item) => item.durationMs !== null);
  const sources = new Set(items.map((item) => item.durationSource).filter((source) => source !== "none"));
  let durationSource: DurationSource = "none";
  if (sources.size === 1) durationSource = [...sources][0] ?? "none";
  if (sources.size > 1) durationSource = "mixed";
  if (available.length === 0) return emptyDuration(durationSource);

  const durationMs = roundDuration(available.reduce((sum, item) => sum + (item.durationMs ?? 0), 0));

  return {
    ...durationFromMs(durationMs),
    durationComplete: items.every((item) => item.durationMs !== null && item.durationComplete),
    durationSource,
  };
}

function testCaseDuration(testCases: TestCase[]) {
  if (testCases.length === 0) return emptyDuration();
  const timed = testCases.filter((testCase) => testCase.timeMs !== null);
  if (timed.length === 0) return emptyDuration("testcases");
  const durationMs = roundDuration(timed.reduce((sum, testCase) => sum + (testCase.timeMs ?? 0), 0));
  return {
    ...durationFromMs(durationMs),
    durationComplete: timed.length === testCases.length,
    durationSource: "testcases" as const,
  };
}

function readTagEnd(input: string, start: number): number {
  let quote = "";
  for (let i = start + 1; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return i + 1;
    }
  }
  return -1;
}

function skipComment(input: string, start: number): number {
  const end = input.indexOf("-->", start + 4);
  return end === -1 ? -1 : end + 3;
}

function skipProcessingInstruction(input: string, start: number): number {
  const end = input.indexOf("?>", start + 2);
  return end === -1 ? -1 : end + 2;
}

function skipCdata(input: string, start: number): number {
  const end = input.indexOf("]]>", start + 9);
  return end === -1 ? -1 : end + 3;
}

function skipDoctype(input: string, start: number): number {
  let quote = "";
  let bracketDepth = 0;
  for (let i = start + 9; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "[") {
      bracketDepth += 1;
    } else if (char === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (char === ">" && bracketDepth === 0) {
      return i + 1;
    }
  }
  return -1;
}

function tagName(rawTag: string): string {
  const match = rawTag.match(/^<\/?\s*([^\s/>]+)/);
  return match?.[1] ?? "";
}

function splitXmlDocuments(input: string): SplitResult {
  const documents: string[] = [];
  const stack: string[] = [];
  let i = 0;
  let rootStart = -1;

  const fail = (message: string): SplitResult => ({
    documents,
    error: `XML 结构无效（位置 ${i + 1}）：${message}`,
  });

  while (i < input.length) {
    const char = input[i];
    if (char !== "<") {
      if (stack.length === 0 && char?.trim() !== "") return fail("根元素之外存在非空白文本");
      i += 1;
      continue;
    }

    if (input.startsWith("<!--", i)) {
      const end = skipComment(input, i);
      if (end === -1) return fail("注释未闭合");
      i = end;
      continue;
    }
    if (input.startsWith("<![CDATA[", i)) {
      if (stack.length === 0) return fail("根元素之外存在 CDATA");
      const end = skipCdata(input, i);
      if (end === -1) return fail("CDATA 未闭合");
      i = end;
      continue;
    }
    if (input.startsWith("<?", i)) {
      const end = skipProcessingInstruction(input, i);
      if (end === -1) return fail("处理指令未闭合");
      i = end;
      continue;
    }
    if (input.toUpperCase().startsWith("<!DOCTYPE", i)) {
      if (stack.length !== 0) return fail("嵌套的 DOCTYPE");
      const end = skipDoctype(input, i);
      if (end === -1) return fail("DOCTYPE 未闭合");
      i = end;
      continue;
    }
    if (input[i + 1] === "!") return fail("不支持的声明或注释语法");

    const end = readTagEnd(input, i);
    if (end === -1) return fail("标签未闭合");
    const rawTag = input.slice(i, end);
    const name = tagName(rawTag);
    if (!name) return fail("无法识别标签名");

    if (rawTag.startsWith("</")) {
      if (stack.length === 0 || stack[stack.length - 1] !== name) {
        return fail(`意外的结束标签 ${name}`);
      }
      stack.pop();
      i = end;
      if (stack.length === 0) {
        documents.push(input.slice(rootStart, i));
        rootStart = -1;
      }
      continue;
    }

    const selfClosing = /\/\s*>$/.test(rawTag);
    if (stack.length === 0) rootStart = i;
    if (!selfClosing) stack.push(name);
    i = end;

    if (selfClosing && stack.length === 0) {
      documents.push(input.slice(rootStart, i));
      rootStart = -1;
    }
  }

  if (stack.length !== 0 || rootStart !== -1) return fail(`标签 ${stack[stack.length - 1] ?? ""} 未闭合`);
  return { documents };
}

function parseNumericAttribute(
  node: XmlRecord,
  name: string,
  source: string,
  warnings: AnalysisIssue[],
  options: { integer?: boolean; unit?: string } = {},
): number | null {
  const raw = node[`@_${name}`];
  if (raw === undefined) return null;
  const valueText = String(raw).trim();
  const value = Number(valueText);
  const invalid =
    valueText === "" ||
    !Number.isFinite(value) ||
    value < 0 ||
    (options.integer === true && !Number.isInteger(value));

  if (invalid) {
    warnings.push({
      severity: "warning",
      source,
      message: `属性 ${name}="${valueText}" 不是有效的非负${options.integer ? "整数" : options.unit ?? "数字"}，已忽略该值。`,
    });
    return null;
  }
  return value;
}

function issueFromNode(value: unknown, kind: "failure" | "error") {
  const nodes = asArray(value);
  return nodes.map((node) => {
    if (isRecord(node)) {
      return {
        kind,
        message: attr(node, "message"),
        type: attr(node, "type"),
        text: textContent(node),
      };
    }
    return { kind, message: "", type: "", text: textContent(node) };
  });
}

function statusFrom(testCaseNode: XmlRecord, issues: TestCase["issues"]): TestStatus {
  if (issues.some((issue) => issue.kind === "error")) return "error";
  if (issues.some((issue) => issue.kind === "failure")) return "failed";

  const status = attr(testCaseNode, "status").toLowerCase();
  const result = attr(testCaseNode, "result").toLowerCase();
  if (testCaseNode.skipped !== undefined || status === "skipped" || status === "pending" || status === "disabled") {
    return "skipped";
  }
  if (status === "error" || result === "error") return "error";
  if (status === "failed" || status === "failure" || result === "failed" || result === "failure") return "failed";
  if (status === "passed" || status === "pass" || status === "success" || result === "passed") return "passed";
  if (status === "" && result === "") return "passed";
  return "unknown";
}

function countStatus(counts: TestCounts, status: TestStatus): void {
  counts.tests += 1;
  if (status === "passed") counts.passed += 1;
  else if (status === "failed") counts.failures += 1;
  else if (status === "error") counts.errors += 1;
  else if (status === "skipped") counts.skipped += 1;
  else counts.unknown += 1;
}

function compareDeclaredCounts(
  node: XmlRecord,
  counts: TestCounts,
  source: string,
  warnings: AnalysisIssue[],
): void {
  const fields: Array<[string, keyof TestCounts]> = [
    ["tests", "tests"],
    ["failures", "failures"],
    ["errors", "errors"],
    ["skipped", "skipped"],
  ];
  for (const [attribute, key] of fields) {
    if (node[`@_${attribute}`] === undefined) continue;
    const declared = parseNumericAttribute(node, attribute, source, warnings, { integer: true });
    if (declared !== null && declared !== counts[key]) {
      warnings.push({
        severity: "warning",
        source,
        message: `声明的 ${attribute}=${declared} 与实际 testcase 统计 ${counts[key]} 不一致；总览以实际 testcase 状态为准。`,
      });
    }
  }
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export interface ParsedJunitDocument {
  rootName: "testsuites" | "testsuite";
  root: XmlRecord;
}

export function parseJunitXml(xml: string): ParsedJunitDocument {
  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    const location = validation.err?.line ? `（第 ${validation.err.line} 行第 ${validation.err.col ?? 1} 列）` : "";
    throw new Error(`XML 语法错误${location}：${validation.err?.msg ?? "无法解析"}`);
  }
  const parsed = parser.parse(xml) as unknown;
  if (!isRecord(parsed)) throw new Error("XML 根节点不是有效的 JUnit 报告。");
  const rootName = Object.keys(parsed).find((key) => !key.startsWith("?"));
  if (!rootName) throw new Error("XML 中没有 JUnit 根节点。");
  if (rootName !== "testsuites" && rootName !== "testsuite") {
    throw new Error(`非 JUnit 根节点 <${rootName}>；需要 <testsuites> 或 <testsuite>。`);
  }
  const root = parsed[rootName];
  if (!isRecord(root)) throw new Error(`JUnit 根节点 <${rootName}> 内容无效。`);
  return { rootName, root };
}

export function analyzeXmlInputs(inputs: XmlInput[], limits: AnalysisLimits = DEFAULT_LIMITS): JUnitAnalysis {
  const reports: ReportSummary[] = [];
  const suitesRegistry: SuiteSummary[] = [];
  const testCases: TestCase[] = [];
  const issues: AnalysisIssue[] = [];
  const warnings: AnalysisIssue[] = [];
  const seen = new Set<string>();
  let totalBytes = 0;
  let fileCount = 0;
  let idSequence = 0;

  const nextId = (prefix: string) => `${prefix}-${++idSequence}`;
  const addWarning = (source: string, message: string) => {
    const issue: AnalysisIssue = { severity: "warning", source, message };
    warnings.push(issue);
    issues.push(issue);
  };
  const addError = (source: string, message: string) => {
    issues.push({ severity: "error", source, message });
  };

  for (const input of inputs) {
    const originalName = input.name?.trim() || "粘贴 XML";
    if (input.readError) {
      if (input.name) fileCount += 1;
      if (input.name && fileCount > limits.maxFiles) {
        addError(originalName, `最多处理 ${limits.maxFiles} 个文件，已跳过。`);
      } else {
        addError(originalName, input.readError);
      }
      continue;
    }
    if (input.content.trim() === "") {
      addError(originalName, "输入为空，请粘贴 JUnit XML 或选择 .xml 文件。");
      continue;
    }

    const isFile = Boolean(input.name);
    if (isFile) {
      fileCount += 1;
      if (fileCount > limits.maxFiles) {
        addError(originalName, `最多处理 ${limits.maxFiles} 个文件，已跳过。`);
        continue;
      }
    }

    const bytes = input.size ?? utf8Bytes(input.content);
    if (bytes > limits.maxFileBytes) {
      addError(originalName, `单个输入超过 ${formatBytes(limits.maxFileBytes)}，已跳过。`);
      continue;
    }
    if (totalBytes + bytes > limits.maxTotalBytes) {
      addError(originalName, `输入总大小超过 ${formatBytes(limits.maxTotalBytes)}，已跳过；其他有效输入仍会分析。`);
      continue;
    }
    totalBytes += bytes;

    const duplicateKey = input.name ? `${input.name}\u0000${input.content}` : null;
    if (duplicateKey && seen.has(duplicateKey)) {
      addWarning(originalName, "检测到同名且内容相同的重复文件，已跳过；不会重复计入汇总。");
      continue;
    }
    if (duplicateKey) seen.add(duplicateKey);

    const split = splitXmlDocuments(input.content);
    if (split.error) addError(originalName, split.error);

    for (const [documentIndex, documentXml] of split.documents.entries()) {
      const sourceName =
        split.documents.length > 1 ? `${originalName} #${documentIndex + 1}` : originalName;
      try {
        const { rootName, root } = parseJunitXml(documentXml);
        const reportId = nextId("report");
        const documentWarnings: AnalysisIssue[] = [];
        const reportCases: TestCase[] = [];
        const topLevelSuites: ParsedSuite[] = [];
        const allSuites: SuiteSummary[] = [];
        let suiteCount = 0;

        const parseSuite = (
          node: XmlRecord,
          parentNames: string[],
          parentIds: string[],
          parentId: string | null,
          inheritedFile: string,
        ): ParsedSuite => {
          const id = nextId("suite");
          const name = attr(node, "name");
          const file = attr(node, "file") || inheritedFile;
          const pathNames = [...parentNames, name || "(未命名套件)"];
          const pathIds = [...parentIds, id];
          const suiteSource = `${sourceName} / ${pathNames.join(" / ")}`;
          const summary: SuiteSummary = {
            id,
            parentId,
            reportId,
            fileName: originalName,
            sourceName,
            name,
            path: pathNames.join(" / "),
            file: attr(node, "file") || inheritedFile,
            classNames: [],
            ...emptyCounts(),
            ...emptyDuration(),
            passRate: null,
            executedPassRate: null,
          };
          // Reserve preorder position before parsing nested suites.
          allSuites.push(summary);
          const directCases: TestCase[] = [];
          const counts = emptyCounts();
          const declaredTime = parseNumericAttribute(node, "time", suiteSource, documentWarnings);

          for (const caseValue of asArray(node.testcase)) {
            if (!isRecord(caseValue)) continue;
            const caseName = attr(caseValue, "name");
            const classname = attr(caseValue, "classname") || attr(node, "classname");
            const caseFile = attr(caseValue, "file") || file;
            const rawTime = caseValue["@_time"];
            const time = parseNumericAttribute(caseValue, "time", `${suiteSource} / ${caseName || "(未命名用例)"}`, documentWarnings);
            const failureIssues = issueFromNode(caseValue.failure, "failure");
            const errorIssues = issueFromNode(caseValue.error, "error");
            const issuesForCase = [...errorIssues, ...failureIssues];
            const status = statusFrom(caseValue, issuesForCase);
            const skippedNodes = asArray(caseValue.skipped);
            const skipReason = skippedNodes
              .map((skipped) =>
                isRecord(skipped)
                  ? [attr(skipped, "message"), textContent(skipped)].filter(Boolean).join("\n")
                  : textContent(skipped),
              )
              .filter(Boolean)
              .join("\n");

            const testCase: TestCase = {
              id: nextId("case"),
              reportId,
              fileName: originalName,
              sourceName,
              suiteId: id,
              suiteName: name,
              suitePath: pathNames.join(" / "),
              suiteIds: pathIds,
              classname,
              name: caseName,
              file: caseFile,
              time,
              timeMs: time === null ? null : roundDuration(time * 1000),
              status,
              issues: issuesForCase,
              skipReason,
              hasSystemOut: caseValue["system-out"] !== undefined,
              hasSystemErr: caseValue["system-err"] !== undefined,
            };
            directCases.push(testCase);
            reportCases.push(testCase);
            countStatus(counts, status);
          }

          const childSuites = asArray(node.testsuite)
            .filter(isRecord)
            .map((child) => parseSuite(child, pathNames, pathIds, id, file));
          for (const child of childSuites) addCounts(counts, child.counts);
          suiteCount += 1;

          let duration;
          if (declaredTime !== null) {
            duration = {
              ...durationFromMs(roundDuration(declaredTime * 1000)),
              durationComplete: true,
              durationSource: "suites" as const,
            };
          } else {
            const directDuration = testCaseDuration(directCases);
            const childDurations = childSuites.map((child) => child.summary);
            duration = combineDurations([
              ...(directCases.length > 0 ? [directDuration] : []),
              ...childDurations,
            ]);
          }

          const classNames = [
            ...new Set(
              reportCases
                .filter((testCase) => testCase.suiteIds.includes(id) && testCase.classname)
                .map((testCase) => testCase.classname),
            ),
          ];
          Object.assign(summary, {
            file,
            classNames,
            ...makeSummary(counts, duration),
          });

          compareDeclaredCounts(node, counts, suiteSource, documentWarnings);
          return { summary, counts };
        };

        let rootCounts = emptyCounts();
        if (rootName === "testsuite") {
          const parsedSuite = parseSuite(root, [], [], null, "");
          topLevelSuites.push(parsedSuite);
          rootCounts = parsedSuite.counts;
        } else {
          for (const suiteNode of asArray(root.testsuite).filter(isRecord)) {
            const parsedSuite = parseSuite(suiteNode, [], [], null, "");
            topLevelSuites.push(parsedSuite);
            addCounts(rootCounts, parsedSuite.counts);
          }
          compareDeclaredCounts(root, rootCounts, sourceName, documentWarnings);
          for (const caseNode of asArray(root.testcase)) {
            if (isRecord(caseNode)) {
              documentWarnings.push({
                severity: "warning",
                source: sourceName,
                message: "testsuites 下直接出现的 testcase 已忽略；标准结构应放在 testsuite 内。",
              });
            }
          }
        }

        const rootTime = parseNumericAttribute(root, "time", sourceName, documentWarnings);
        let duration;
        if (rootTime !== null) {
          duration = {
            ...durationFromMs(roundDuration(rootTime * 1000)),
            durationComplete: true,
            durationSource: "report" as const,
          };
        } else if (rootName === "testsuite" && topLevelSuites[0]) {
          duration = {
            durationMs: topLevelSuites[0].summary.durationMs,
            durationSeconds: topLevelSuites[0].summary.durationSeconds,
            durationComplete: topLevelSuites[0].summary.durationComplete,
            durationSource: topLevelSuites[0].summary.durationSource,
          };
        } else {
          duration = combineDurations(topLevelSuites.map((suite) => suite.summary));
        }

        if (reportCases.length === 0) {
          documentWarnings.push({ severity: "warning", source: sourceName, message: "未发现 testcase；报告可能为空或结构不受支持。" });
        }

        const report: ReportSummary = {
          id: reportId,
          fileName: originalName,
          sourceName,
          rootName,
          suiteCount,
          ...makeSummary(rootCounts, duration),
        };
        reports.push(report);
        testCases.push(...reportCases);
        suitesRegistry.push(...allSuites);

        for (const warning of documentWarnings) addWarning(warning.source, warning.message);
      } catch (error) {
        addError(sourceName, error instanceof Error ? error.message : "无法解析该 XML 报告。");
      }
    }
  }

  const allCounts = emptyCounts();
  for (const report of reports) {
    for (const key of Object.keys(allCounts) as Array<keyof TestCounts>) allCounts[key] += report[key];
  }

  const fileMap = new Map<string, FileSummary>();
  for (const report of reports) {
    let file = fileMap.get(report.fileName);
    if (!file) {
      file = {
        name: report.fileName,
        reports: 0,
        suiteCount: 0,
        ...emptyCounts(),
        ...emptyDuration(),
        passRate: null,
        executedPassRate: null,
      };
      fileMap.set(report.fileName, file);
    }
    file.reports += 1;
    file.suiteCount += report.suiteCount;
    for (const key of Object.keys(allCounts) as Array<keyof TestCounts>) file[key] += report[key];
  }
  const files = [...fileMap.values()].map((file) => {
    const reportsForFile = reports.filter((report) => report.fileName === file.name);
    return { ...file, ...makeSummary(file, combineDurations(reportsForFile)) };
  });

  const classMap = new Map<string, ClassSummary>();
  for (const testCase of testCases) {
    const name = testCase.classname || testCase.suiteName || "(未分类)";
    let group = classMap.get(name);
    if (!group) {
      group = {
        classname: name,
        suiteNames: [],
        fileNames: [],
        ...emptyCounts(),
        ...emptyDuration(),
        passRate: null,
        executedPassRate: null,
      };
      classMap.set(name, group);
    }
    countStatus(group, testCase.status);
    if (testCase.suitePath && !group.suiteNames.includes(testCase.suitePath)) group.suiteNames.push(testCase.suitePath);
    if (!group.fileNames.includes(testCase.fileName)) group.fileNames.push(testCase.fileName);
  }
  const classes = [...classMap.values()].map((group) => {
    const cases = testCases.filter((testCase) => (testCase.classname || testCase.suiteName || "(未分类)") === group.classname);
    const duration = testCaseDuration(cases);
    return {
      classname: group.classname,
      suiteNames: group.suiteNames,
      fileNames: group.fileNames,
      ...makeSummary(group, duration),
    };
  }).sort((a, b) => b.tests - a.tests || a.classname.localeCompare(b.classname));

  const duration = combineDurations(reports);
  return {
    ...makeSummary(allCounts, duration),
    reports,
    files,
    suites: suitesRegistry,
    classes,
    testCases,
    issues,
    warnings,
  };
}

export function filterTestCases(testCases: TestCase[], filters: TestFilters): TestCase[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return testCases.filter((testCase) => {
    if (filters.status !== "all" && testCase.status !== filters.status) return false;
    if (filters.suiteId && !testCase.suiteIds.includes(filters.suiteId)) return false;
    if (!query) return true;
    const haystack = [
      testCase.name,
      testCase.classname,
      testCase.suiteName,
      testCase.suitePath,
      testCase.file,
      testCase.fileName,
      testCase.skipReason,
      ...testCase.issues.flatMap((issue) => [issue.message, issue.type, issue.text]),
    ]
      .join("\n")
      .toLocaleLowerCase();
    return haystack.includes(query);
  });
}

export function collectFailureDetails(testCases: TestCase[]): FailureDetail[] {
  return testCases.flatMap((testCase) => testCase.issues.map((issue) => ({ testCase, issue })));
}

export function slowestTests(testCases: TestCase[], limit = 10): TestCase[] {
  return testCases
    .filter((testCase) => testCase.timeMs !== null)
    .sort((a, b) => (b.timeMs ?? 0) - (a.timeMs ?? 0) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function slowestSuites(suites: SuiteSummary[], limit = 10): SuiteSummary[] {
  return suites
    .filter((suite) => suite.durationMs !== null)
    .sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function formatDuration(milliseconds: number | null): string {
  if (milliseconds === null) return "—";
  if (milliseconds < 1000) return `${roundDuration(milliseconds)} ms`;
  if (milliseconds < 60_000) return `${roundDuration(milliseconds / 1000)} s`;
  const minutes = Math.floor(milliseconds / 60_000);
  const seconds = roundDuration((milliseconds % 60_000) / 1000);
  return `${minutes} min ${seconds} s`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${roundDuration(bytes / 1024)} KiB`;
  return `${roundDuration(bytes / (1024 * 1024))} MiB`;
}
