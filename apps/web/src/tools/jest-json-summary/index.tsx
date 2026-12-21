'use client';

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { TableColumnsType } from "antd";
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_SAMPLE_INPUT,
  DEFAULT_TOP_N,
  FAILURE_PAGE_SIZE,
  FILTER_STATUS_LABELS,
  JEST_LIMITS,
  STATUS_COLORS,
  STATUS_LABELS,
  TOP_N_OPTIONS,
} from "./constants";
import {
  downloadTextFile,
  failuresToCsv,
  failuresToJson,
  failuresToText,
  failureToText,
  reportToJson,
  testsToCsv,
} from "./utils/exporters";
import {
  applyFilters,
  formatDuration,
  formatStartTime,
  parseJestReportResult,
  slowestSuites,
  slowestTests,
} from "./utils/parser";
import type {
  FailureItem,
  JestReport,
  JestTestStatus,
  StatusCounts,
  StatusFilter,
  SuiteResult,
  AssertionResult,
} from "./utils/types";
import styles from "./index.module.css";

function StatusTag({ status }: { status: JestTestStatus }) {
  return (
    <Tag color={STATUS_COLORS[status] ?? "default"}>
      {STATUS_LABELS[status] ?? status}
    </Tag>
  );
}

function CountSummary({
  title,
  counts,
}: {
  title: string;
  counts: StatusCounts;
}) {
  const items: Array<[string, keyof StatusCounts, string]> = [
    ["总计", "total", "total"],
    ["通过", "passed", "passed"],
    ["失败", "failed", "failed"],
    ["跳过 skipped", "skipped", "skipped"],
    ["待执行 pending", "pending", "pending"],
    ["TODO", "todo", "todo"],
    ["未知", "unknown", "unknown"],
  ];
  return (
    <section aria-label={title}>
      <Typography.Title level={5}>{title}</Typography.Title>
      <div className={styles.statsGrid}>
        {items.map(([label, key, tone]) => (
          <div className={styles.statCard} data-tone={tone} key={key}>
            <span>{label}</span>
            <strong>{counts[key].toLocaleString()}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function ReportedCounts({ report }: { report: JestReport }) {
  const items: Array<[string, number | null]> = [
    ["numTotalTestSuites", report.numTotalTestSuites],
    ["numPassedTestSuites", report.numPassedTestSuites],
    ["numFailedTestSuites", report.numFailedTestSuites],
    ["numPendingTestSuites", report.numPendingTestSuites],
    ["numTotalTests", report.numTotalTests],
    ["numPassedTests", report.numPassedTests],
    ["numFailedTests", report.numFailedTests],
    ["numPendingTests", report.numPendingTests],
    ["numTodoTests", report.numTodoTests],
  ];
  return (
    <details className={styles.reportedCounts}>
      <summary>查看报告顶层原始计数字段（与上方明细统计分开）</summary>
      <div className={styles.reportedGrid}>
        {items.map(([key, value]) => (
          <code key={key}>
            {key}: <strong>{value === null ? "未提供" : value}</strong>
          </code>
        ))}
      </div>
      <Typography.Text type="secondary">
        上方计数由套件和 assertionResults 明细重新计算，避免不同 Jest 版本对 pending / skipped / todo 的聚合差异；此处不修改原始字段。
      </Typography.Text>
    </details>
  );
}

function SnapshotSummary({ report }: { report: JestReport }) {
  const snapshot = report.snapshot;
  if (!snapshot) return null;
  const items: Array<[string, number | null]> = [
    ["新增快照", snapshot.added],
    ["匹配", snapshot.matched],
    ["未匹配", snapshot.unmatched],
    ["更新", snapshot.updated],
    ["未检查", snapshot.unchecked],
    ["快照总数", snapshot.total],
    ["新增快照文件", snapshot.filesAdded],
    ["移除快照文件", snapshot.filesRemoved],
    ["未匹配快照文件", snapshot.filesUnmatched],
    ["更新快照文件", snapshot.filesUpdated],
  ];
  return (
    <Card size="small" title="快照摘要">
      <div className={styles.snapshotGrid}>
        {items.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value === null ? "未提供" : value.toLocaleString()}</strong>
          </div>
        ))}
      </div>
      <Typography.Text type="secondary">
        仅读取报告 snapshot 中有效提供的字段；null 表示未提供，不按 0 处理。
      </Typography.Text>
    </Card>
  );
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 非安全上下文或权限被拒绝时，使用下面的选区回退。
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export default function JestJsonSummary({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [report, setReport] = useState<JestReport | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(
    Boolean((defaultInput ?? DEFAULT_SAMPLE_INPUT).trim()),
  );
  const [parseMs, setParseMs] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [topN, setTopN] = useState(DEFAULT_TOP_N);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);

  useEffect(() => {
    const value = input.trim();
    if (!value) {
      setReport(null);
      setParseError(null);
      setIsParsing(false);
      setParseMs(null);
      return;
    }
    if (input.length > JEST_LIMITS.maxInputChars) {
      setReport(null);
      setParseError(`输入超过 ${JEST_LIMITS.maxInputChars.toLocaleString()} 字符上限，请裁剪后重试。`);
      setIsParsing(false);
      return;
    }
    setIsParsing(true);
    const timer = window.setTimeout(() => {
      const started = performance.now();
      const outcome = parseJestReportResult(input);
      setParseMs(performance.now() - started);
      if (outcome.ok) {
        setReport(outcome.report);
        setParseError(null);
      } else {
        setReport(null);
        setParseError(`${outcome.error.message}（位置：${outcome.error.path}）`);
      }
      setIsParsing(false);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [input]);

  useEffect(
    () => () => {
      fileReadIdRef.current += 1;
    },
    [],
  );

  const filters = useMemo(() => ({ query, status }), [query, status]);
  const filtered = useMemo(
    () => (report ? applyFilters(report, filters) : { tests: [], failures: [] }),
    [report, filters],
  );

  const visibleSuites = useMemo(() => {
    if (!report) return [];
    if (status === "all" && !query.trim()) return report.suites;
    const testSuites = new Set(filtered.tests.map((test) => test.suiteIndex));
    const failureSuites = new Set(filtered.failures.map((failure) => failure.suiteIndex));
    const queryLower = query.trim().toLocaleLowerCase();
    return report.suites.filter((suite) => {
      if (testSuites.has(suite.index) || failureSuites.has(suite.index)) return true;
      return (
        status === "all" &&
        queryLower !== "" &&
        suite.name.toLocaleLowerCase().includes(queryLower)
      );
    });
  }, [report, status, query, filtered]);

  const rankingSuites = useMemo(
    () => (report ? slowestSuites(report.suites, topN) : []),
    [report, topN],
  );
  const rankingTests = useMemo(
    () => (report ? slowestTests(report.tests, topN) : []),
    [report, topN],
  );

  function updateInput(value: string) {
    fileReadIdRef.current += 1;
    setReport(null);
    setParseMs(null);
    if (value.length > JEST_LIMITS.maxInputChars) {
      setParseError(
        `粘贴内容超过 ${JEST_LIMITS.maxInputChars.toLocaleString()} 字符上限，未载入；请裁剪到完整报告后重试。`,
      );
      setIsParsing(false);
      return;
    }
    setInput(value);
    setParseError(null);
    setIsParsing(value.trim().length > 0);
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    const readId = fileReadIdRef.current + 1;
    fileReadIdRef.current = readId;
    setReport(null);
    setParseError(null);
    if (file.size > JEST_LIMITS.maxFileBytes) {
      setParseError(
        `文件大小 ${(file.size / 1024 / 1024).toFixed(2)} MB，超过 ${(JEST_LIMITS.maxFileBytes / 1024 / 1024).toFixed(0)} MB 上限。`,
      );
      return;
    }
    try {
      const text = await file.text();
      if (fileReadIdRef.current !== readId) return;
      updateInput(text);
    } catch {
      if (fileReadIdRef.current === readId) {
        setParseError("文件读取失败，请改用粘贴方式或重新选择 UTF-8 文本文件。");
      }
    }
  }

  async function copyJson() {
    if (!report) return;
    const ok = await copyToClipboard(failuresToJson(report, filtered.failures));
    if (ok) messageApi.success(`已复制 ${filtered.failures.length} 项失败的 JSON`);
    else messageApi.error("复制失败，请使用下载 JSON 或检查浏览器剪贴板权限。");
  }

  async function copyText() {
    if (!report) return;
    const ok = await copyToClipboard(failuresToText(report, filtered.failures));
    if (ok) messageApi.success("已复制失败摘要与完整消息");
    else messageApi.error("复制失败，请改用下载文本或手动选择内容。");
  }

  async function copyCsv() {
    if (!report) return;
    const ok = await copyToClipboard(failuresToCsv(filtered.failures));
    if (ok) messageApi.success(`已复制 ${filtered.failures.length} 项失败的 CSV`);
    else messageApi.error("复制失败，请使用下载 CSV 或检查剪贴板权限。");
  }

  async function copyFailure(failure: FailureItem) {
    const ok = await copyToClipboard(failureToText(failure));
    if (ok) messageApi.success("已复制该条错误");
    else messageApi.error("复制失败，请手动选择错误消息。");
  }

  const failureColumns: TableColumnsType<FailureItem> = [
    {
      title: "状态 / 类型",
      dataIndex: "status",
      width: 142,
      render: (status: JestTestStatus, failure) => (
        <div className={styles.statusCell}>
          <StatusTag status={status} />
          <small>{failure.kind === "suite" ? "套件执行错误" : "断言失败"}</small>
        </div>
      ),
    },
    {
      title: "失败套件 / fullName",
      key: "name",
      render: (_, failure) => (
        <div className={styles.nameCell}>
          <strong>{failure.fullName}</strong>
          <span className={styles.mono}>{failure.suiteName}</span>
        </div>
      ),
    },
    {
      title: "位置",
      key: "location",
      width: 230,
      ellipsis: true,
      render: (_, failure) => (
        <span className={styles.mono}>
          {failure.failureLocation ?? failure.location?.text ?? "报告未提供"}
        </span>
      ),
    },
    {
      title: "耗时",
      dataIndex: "duration",
      width: 112,
      render: (duration: number | null) => formatDuration(duration),
    },
  ];

  const testColumns: TableColumnsType<AssertionResult> = [
    {
      title: "状态",
      dataIndex: "status",
      width: 116,
      render: (status: JestTestStatus) => <StatusTag status={status} />,
    },
    {
      title: "fullName / 标题路径",
      key: "fullName",
      render: (_, test) => (
        <div className={styles.nameCell}>
          <strong>{test.fullName}</strong>
          <span>{test.ancestorTitles.join(" > ") || "无 ancestorTitles"}</span>
        </div>
      ),
    },
    {
      title: "套件路径",
      dataIndex: "suiteName",
      width: 260,
      ellipsis: true,
      render: (name: string) => <span className={styles.mono} title={name}>{name}</span>,
    },
    {
      title: "位置",
      key: "location",
      width: 190,
      ellipsis: true,
      render: (_, test) => (
        <span className={styles.mono}>
          {test.failureLocation ?? test.location?.text ?? "—"}
        </span>
      ),
    },
    {
      title: "耗时 / 通过断言",
      dataIndex: "duration",
      width: 132,
      render: (duration: number | null, test) => (
        <div className={styles.durationCell}>
          <span>{formatDuration(duration)}</span>
          <small>
            {test.passingAsserts === null
              ? "断言数未提供"
              : `通过断言 ${test.passingAsserts}`}
          </small>
        </div>
      ),
    },
  ];

  const suiteColumns: TableColumnsType<SuiteResult> = [
    {
      title: "套件路径",
      dataIndex: "name",
      render: (name: string) => <span className={styles.mono}>{name}</span>,
    },
    {
      title: "状态",
      dataIndex: "status",
      width: 116,
      render: (status: JestTestStatus, suite) => (
        <div className={styles.statusCell}>
          <StatusTag status={status} />
          {!suite.statusProvided ? <small>由断言推导</small> : null}
        </div>
      ),
    },
    {
      title: "通过 / 失败 / 跳过 / pending / TODO",
      key: "counts",
      width: 250,
      render: (_, suite) =>
        `${suite.counts.passed} / ${suite.counts.failed} / ${suite.counts.skipped} / ${suite.counts.pending} / ${suite.counts.todo}`,
    },
    {
      title: "耗时",
      dataIndex: "duration",
      width: 116,
      render: (duration: number | null) => formatDuration(duration),
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        解析 <code>jest --json</code> 的单次运行结果，汇总套件、用例、耗时与快照，并定位失败消息和堆栈。
        仅在浏览器本地处理，不启动 Jest、不上传报告，也不提供历史趋势。
      </Typography.Paragraph>

      <Card
        size="small"
        title="1. 输入 Jest JSON 报告"
        extra={<span className={styles.privacy}>支持 .json / .txt / .log · 上限 {JEST_LIMITS.maxFileBytes / 1024 / 1024} MB</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,.log,application/json,text/plain"
            className={styles.fileInput}
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
            选择报告文件
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => updateInput(DEFAULT_SAMPLE_INPUT)}
          >
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === "" && !parseError}
            onClick={() => updateInput("")}
          >
            清空
          </Button>
          <span className={styles.limitHint}>
            粘贴最多 {JEST_LIMITS.maxInputChars.toLocaleString()} 字符；混杂控制台文本仅在 JSON 解析失败时尝试提取首个完整对象。
          </span>
        </div>
        <Input.TextArea
          aria-label="Jest JSON 报告输入"
          value={input}
          onChange={(event) => updateInput(event.target.value)}
          placeholder='粘贴 Jest --json 输出，例如 {"success":false,"testResults":[...]}'
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {isParsing ? (
        <div className={styles.parsing}>
          <Spin size="small" />
          <Typography.Text type="secondary">正在解析并统计…</Typography.Text>
        </div>
      ) : null}
      {parseError ? (
        <Alert
          type="error"
          showIcon
          message="无法生成摘要"
          description={parseError}
        />
      ) : null}
      {!input.trim() && !parseError ? (
        <Alert
          type="info"
          showIcon
          message="等待 Jest JSON 报告"
          description="建议使用 jest --json --outputFile=jest-results.json，再粘贴或选择该文件。普通彩色控制台输出、JUnit XML 和覆盖率 JSON 不受支持。"
        />
      ) : null}

      {report ? (
        <>
          {report.warnings.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`已解析，但有 ${report.warnings.length} 条兼容性提示`}
              description={
                <ul className={styles.warningList}>
                  {report.warnings.slice(0, 8).map((warning, index) => (
                    <li key={`${index}-${warning}`}>{warning}</li>
                  ))}
                  {report.warnings.length > 8 ? (
                    <li>其余 {report.warnings.length - 8} 条提示未在页面展开；导出的完整 JSON 会保留全部提示。</li>
                  ) : null}
                </ul>
              }
            />
          ) : null}
          {report.suites.length === 0 ? (
            <Alert
              type="warning"
              showIcon
              message="空报告不能视为通过"
              description="testResults 为空，可能是没有匹配到测试、配置或命令提前结束。请结合 Jest 退出码与控制台输出确认。"
            />
          ) : null}

          <Card
            size="small"
            title="2. 状态与耗时总览"
            extra={
              <Space wrap>
                <Tag color={report.success === true ? "green" : report.success === false ? "red" : "default"}>
                  success: {report.success === null ? "未提供" : String(report.success)}
                </Tag>
                <Typography.Text type="secondary">
                  主线程解析 {parseMs === null ? "—" : `${parseMs.toFixed(1)} ms`}
                </Typography.Text>
              </Space>
            }
          >
            <CountSummary title="套件" counts={report.suiteCounts} />
            <CountSummary title="用例" counts={report.testCounts} />
            <ReportedCounts report={report} />
            <div className={styles.durationGrid}>
              <div>
                <span>端到端耗时</span>
                <strong>{formatDuration(report.totalDuration)}</strong>
                <small>
                  {report.durationSource === "top-level"
                    ? "来自 totalDuration / duration"
                    : report.durationSource === "start-end"
                      ? "按顶层 endTime - startTime 计算"
                      : report.durationSource === "suite-range"
                        ? "顶层缺少完整起止时间，按套件最早开始至最晚结束估算"
                        : report.durationSource === "suite-sum"
                          ? "仅有各套件耗时，按求和显示；并行时不是墙钟时间"
                          : "报告未提供可靠的顶层总耗时"}
                </small>
              </div>
              <div>
                <span>套件耗时合计</span>
                <strong>{formatDuration(report.suiteDurationSum)}</strong>
                <small>
                  {report.suiteDurationSum === null
                    ? "至少一个套件缺少耗时，不以 0 补齐"
                    : "各套件 runtime / duration / 起止时间求和；并行时不等于端到端耗时"}
                </small>
              </div>
              <div>
                <span>报告开始时间</span>
                <strong className={styles.timeValue}>{formatStartTime(report.startTime)}</strong>
                <small>统一显示为 UTC ISO 时间</small>
              </div>
            </div>
          </Card>

          <SnapshotSummary report={report} />

          <Card size="small" title="3. 搜索、筛选与导出">
            <div className={styles.filterBar}>
              <Input.Search
                aria-label="搜索套件、fullName 或失败消息"
                allowClear
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索套件路径、fullName、祖先标题或失败消息"
                className={styles.searchInput}
              />
              <Select
                aria-label="按状态筛选"
                value={status}
                onChange={setStatus}
                className={styles.statusSelect}
                options={Object.entries(FILTER_STATUS_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <Button
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                }}
              >
                重置筛选
              </Button>
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">
                当前筛选用例 {filtered.tests.length.toLocaleString()} 个，失败详情{" "}
                {filtered.failures.length.toLocaleString()} 项；完整报告共有{" "}
                {report.failures.length.toLocaleString()} 项失败详情。
              </Typography.Text>
              <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => void copyJson()} disabled={filtered.failures.length === 0}>
                  复制失败 JSON
                </Button>
                <Button icon={<CopyOutlined />} onClick={() => void copyText()} disabled={filtered.failures.length === 0}>
                  复制文本摘要
                </Button>
                <Button icon={<CopyOutlined />} onClick={() => void copyCsv()} disabled={filtered.failures.length === 0}>
                  复制失败 CSV
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={filtered.failures.length === 0}
                  onClick={() => downloadTextFile("jest-failures.csv", `\uFEFF${failuresToCsv(filtered.failures)}`, "text/csv;charset=utf-8")}
                >
                  失败 CSV
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={filtered.failures.length === 0}
                  onClick={() => downloadTextFile("jest-failures.json", failuresToJson(report, filtered.failures), "application/json;charset=utf-8")}
                >
                  失败 JSON
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={filtered.tests.length === 0}
                  onClick={() => downloadTextFile("jest-tests.csv", `\uFEFF${testsToCsv(filtered.tests)}`, "text/csv;charset=utf-8")}
                >
                  筛选用例 CSV
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() => downloadTextFile("jest-report.json", reportToJson(report), "application/json;charset=utf-8")}
                >
                  完整报告 JSON
                </Button>
              </Space>
            </div>
          </Card>

          <Card
            size="small"
            title="4. 失败套件 / 用例详情"
            extra={<Tag color="red">{filtered.failures.length} 项</Tag>}
          >
            <Table<FailureItem>
              rowKey="id"
              size="small"
              columns={failureColumns}
              dataSource={filtered.failures}
              pagination={{
                pageSize: FAILURE_PAGE_SIZE,
                showSizeChanger: false,
                hideOnSinglePage: true,
                showTotal: (total) => `共 ${total} 项`,
              }}
              expandable={{
                defaultExpandedRowKeys: filtered.failures[0] ? [filtered.failures[0].id] : [],
                expandedRowRender: (failure) => (
                  <div
                    className={styles.failureDetail}
                    data-testid="jest-failure-detail"
                    data-full-name={failure.fullName}
                    data-suite-name={failure.suiteName}
                  >
                    <dl className={styles.detailMeta}>
                      <div><dt>完整名称 fullName</dt><dd>{failure.fullName || "未提供"}</dd></div>
                      <div><dt>所属套件 suiteName</dt><dd className={styles.mono}>{failure.suiteName || "未提供"}</dd></div>
                      <div><dt>用例标题 title</dt><dd>{failure.title || "未提供"}</dd></div>
                      <div><dt>状态 / 类型</dt><dd>{failure.status} / {failure.kind === "suite" ? "testExecError 或套件级失败" : "assertion failure"}</dd></div>
                      <div><dt>耗时 duration</dt><dd>{formatDuration(failure.duration)}</dd></div>
                      <div><dt>位置 location</dt><dd className={styles.mono}>{failure.failureLocation ?? failure.location?.text ?? "未提供"}</dd></div>
                    </dl>
                    <div className={styles.failureMessageHeading}>
                      <Typography.Text strong>失败消息与完整堆栈</Typography.Text>
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={() => void copyFailure(failure)}
                      >
                        复制该条错误
                      </Button>
                    </div>
                    {failure.failureMessages.length > 0 ? (
                      failure.failureMessages.map((message, index) => (
                        <pre className={styles.stackPre} data-testid="jest-failure-message" key={`${failure.id}:message:${index}`}>
                          {message}
                        </pre>
                      ))
                    ) : (
                      <Typography.Paragraph type="secondary">
                        报告未提供 failureMessages / testExecError.message；请结合 Jest 控制台输出确认原因。
                      </Typography.Paragraph>
                    )}
                  </div>
                ),
              }}
              locale={{ emptyText: "当前筛选条件下没有失败详情" }}
            />
          </Card>

          <Card size="small" title="5. 用例明细" extra={<Tag>{filtered.tests.length} 个</Tag>}>
            <Table<AssertionResult>
              rowKey="id"
              size="small"
              columns={testColumns}
              dataSource={filtered.tests}
              scroll={{ x: 900 }}
              pagination={{ pageSize: 15, showSizeChanger: false, showTotal: (total) => `共 ${total} 个用例` }}
              locale={{ emptyText: "没有符合搜索 / 状态条件的用例" }}
            />
          </Card>

          <Card size="small" title="6. 套件汇总" extra={<Tag>{visibleSuites.length} 个</Tag>}>
            <Table<SuiteResult>
              rowKey="id"
              size="small"
              columns={suiteColumns}
              dataSource={visibleSuites}
              scroll={{ x: 800 }}
              pagination={{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }}
              expandable={{
                rowExpandable: (suite) => Boolean(suite.message),
                expandedRowRender: (suite) => (
                  <div className={styles.failureDetail}>
                    <Typography.Text strong>套件级 message</Typography.Text>
                    <pre className={styles.stackPre}>{suite.message}</pre>
                  </div>
                ),
              }}
              locale={{ emptyText: "没有包含当前筛选用例的套件" }}
            />
            <Typography.Text type="secondary">
              套件计数始终表示整个套件，不随用例搜索条件重新计算；筛选只决定显示哪些套件。
            </Typography.Text>
          </Card>

          <Card
            size="small"
            title="7. 最慢排行"
            extra={
              <Select
                aria-label="慢速排行数量"
                value={topN}
                onChange={setTopN}
                options={TOP_N_OPTIONS.map((value) => ({ value, label: `前 ${value} 项` }))}
                style={{ width: 104 }}
              />
            }
          >
            <div className={styles.rankingGrid}>
              <div>
                <Typography.Title level={5}>最慢套件</Typography.Title>
                {rankingSuites.length ? rankingSuites.map(({ item, duration }, index) => (
                  <div className={styles.rankRow} key={item.id}>
                    <span>{index + 1}</span>
                    <code title={item.name}>{item.name}</code>
                    <strong>{formatDuration(duration)}</strong>
                  </div>
                )) : <Typography.Text type="secondary">没有可用的套件耗时。</Typography.Text>}
              </div>
              <div>
                <Typography.Title level={5}>最慢用例</Typography.Title>
                {rankingTests.length ? rankingTests.map(({ item, duration }, index) => (
                  <div className={styles.rankRow} key={item.id}>
                    <span>{index + 1}</span>
                    <code title={item.fullName}>{item.fullName}</code>
                    <strong>{formatDuration(duration)}</strong>
                  </div>
                )) : <Typography.Text type="secondary">没有可用的用例耗时（pending / todo 通常为 null）。</Typography.Text>}
              </div>
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
}
