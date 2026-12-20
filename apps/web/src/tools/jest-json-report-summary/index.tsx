"use client";

import React, {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  Button,
  Card,
  Dropdown,
  Empty,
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
  DEFAULT_FILTERS,
  DEFAULT_SAMPLE_INPUT,
  STATUS_COLORS,
  STATUS_LABELS,
} from "./constants";
import {
  assertionsToCsv,
  failureTextSummary,
  failuresToJson,
  summaryToJson,
} from "./utils/exporters";
import { filterReport, suiteOptions, topSlowest } from "./utils/filter";
import {
  durationSourceLabel,
  formatDuration,
  formatNumber,
  formatTimestamp,
} from "./utils/format";
import { parseJestReport } from "./utils/parser";
import type {
  Assertion,
  Diagnostic,
  JestFilters,
  JestReport,
  JestStatus,
  ParseResult,
  Suite,
} from "./utils/types";
import styles from "./index.module.css";

function downloadFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("copy failed");
}

function statusTag(status: JestStatus, rawStatus: string | null = null) {
  return (
    <Tag color={STATUS_COLORS[status]} title={rawStatus ?? undefined}>
      {STATUS_LABELS[status]}
    </Tag>
  );
}

function parseSafely(input: string): ParseResult {
  try {
    return parseJestReport(input);
  } catch (error) {
    return {
      isEmpty: false,
      report: null,
      fatal: `解析已中止，未生成可信摘要：${error instanceof Error ? error.message : String(error)}`,
      diagnostics: [],
      diagnosticCounts: { error: 1, warning: 0 },
      diagnosticsTruncated: false,
    };
  }
}

function StatCards({ report }: { report: JestReport }) {
  const { overview, assertionCounts } = report;
  const items = [
    {
      label: "总断言数",
      value: overview.numTotalTests,
      tone: "total",
      hint: `递归解析 ${assertionCounts.total}`,
    },
    {
      label: "通过",
      value: overview.numPassedTests,
      tone: "passed",
      hint: `递归 ${assertionCounts.passed}`,
    },
    {
      label: "失败",
      value: overview.numFailedTests,
      tone: "failed",
      hint: `递归 ${assertionCounts.failed}`,
    },
    {
      label: "Pending",
      value: overview.numPendingTests,
      tone: "pending",
      hint: `递归 pending ${assertionCounts.pending}`,
    },
    {
      label: "Todo",
      value: overview.numTodoTests,
      tone: "todo",
      hint: `递归 ${assertionCounts.todo}`,
    },
    {
      label: "测试套件",
      value: overview.numTotalTestSuites,
      tone: "suite",
      hint: `有效 testResults ${report.suites.length}`,
    },
  ];

  return (
    <div className={styles.statsGrid}>
      {items.map((item) => (
        <div className={styles.statCard} key={item.label} data-tone={item.tone}>
          <span>{item.label}</span>
          <strong>{formatNumber(item.value)}</strong>
          <small>{item.hint}</small>
        </div>
      ))}
    </div>
  );
}

function AssertionDetails({
  assertion,
  onCopy,
}: {
  assertion: Assertion;
  onCopy: (text: string, label: string) => void;
}) {
  const messageText = assertion.failureMessages.join("\n\n");
  return (
    <div className={styles.assertionDetail}>
      <div className={styles.detailActions}>
        <Button
          size="small"
          icon={<CopyOutlined />}
          onClick={() =>
            onCopy(
              messageText || `${assertion.fullName}\n（未提供 failureMessages）`,
              "错误消息",
            )
          }
        >
          复制完整错误
        </Button>
        <span className={styles.mono}>{assertion.fullName}</span>
      </div>
      {assertion.failureMessages.length > 0 ? (
        <pre className={styles.outputPre}>{messageText}</pre>
      ) : (
        <Typography.Text type="secondary">
          该断言未提供 failureMessages；缺失内容不会被替换为空字符串以外的推测文本。
        </Typography.Text>
      )}
      {assertion.failureDetails !== null ? (
        <details className={styles.failureDetails}>
          <summary>failureDetails（可选结构化详情）</summary>
          <pre className={styles.outputPre}>
            {JSON.stringify(assertion.failureDetails, null, 2)}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

function SlowList({
  items,
  type,
}: {
  items: Array<Assertion | Suite>;
  type: "assertion" | "suite";
}) {
  if (items.length === 0) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="当前筛选没有带有效耗时的条目"
      />
    );
  }
  return (
    <ol className={styles.slowList}>
      {items.map((item, index) => {
        const name = type === "assertion" ? item.fullName : item.name;
        const secondary =
          type === "assertion" ? (item as Assertion).suiteName : "测试套件";
        return (
          <li key={item.id}>
            <span className={styles.rank}>{index + 1}</span>
            <div className={styles.slowMain}>
              <div className={styles.slowName} title={name}>
                {name}
              </div>
              <div className={styles.slowSecondary} title={secondary}>
                {secondary}
              </div>
            </div>
            <strong className={styles.slowTime}>
              {formatDuration(item.durationMs)}
            </strong>
          </li>
        );
      })}
    </ol>
  );
}

function DiagnosticsCard({
  diagnostics,
  total,
  truncated,
}: {
  diagnostics: readonly Diagnostic[];
  total: number;
  truncated: boolean;
}) {
  if (diagnostics.length === 0) return null;
  return (
    <Card
      size="small"
      title="结构诊断"
      extra={
        <Tag color={diagnostics.some((item) => item.severity === "error") ? "red" : "orange"}>
          {total} 条
        </Tag>
      }
    >
      <div className={styles.diagnosticList}>
        {diagnostics.map((diagnostic, index) => (
          <div
            className={styles.diagnostic}
            key={`${diagnostic.path}-${diagnostic.code}-${index}`}
          >
            <Tag color={diagnostic.severity === "error" ? "red" : "orange"}>
              {diagnostic.severity === "error" ? "错误" : "警告"}
            </Tag>
            <code>{diagnostic.path}</code>
            <span>{diagnostic.message}</span>
          </div>
        ))}
      </div>
      {truncated ? (
        <Typography.Text type="secondary" className={styles.footerHint}>
          诊断最多展示前 200 条；顶部计数保留全部诊断数量。
        </Typography.Text>
      ) : null}
    </Card>
  );
}

export default function JestJsonReportSummary({
  defaultInput,
}: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const deferredInput = useDeferredValue(input);
  const parsed = useMemo(() => parseSafely(deferredInput), [deferredInput]);
  const report = parsed.report;
  const [filters, setFilters] = useState<JestFilters>({ ...DEFAULT_FILTERS });
  const [topN, setTopN] = useState(10);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);

  useEffect(() => () => {
    fileReadIdRef.current += 1;
  }, []);

  useEffect(() => {
    if (
      report &&
      filters.suiteId !== "all" &&
      !report.suites.some((suite) => suite.id === filters.suiteId)
    ) {
      setFilters((current) => ({ ...current, suiteId: "all" }));
    }
  }, [report, filters.suiteId]);

  const filtered = useMemo(
    () => (report ? filterReport(report, filters) : null),
    [report, filters],
  );
  const options = useMemo(() => suiteOptions(report), [report]);

  const updateFilter = <K extends keyof JestFilters>(
    key: K,
    value: JestFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => setFilters({ ...DEFAULT_FILTERS });

  const replaceInput = (nextInput: string) => {
    fileReadIdRef.current += 1;
    setInput(nextInput);
    resetFilters();
  };

  const readFile = async (file: File | undefined) => {
    const readId = ++fileReadIdRef.current;
    if (!file) return;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      replaceInput(text);
    } catch {
      if (readId !== fileReadIdRef.current) return;
      messageApi.error("本地文件读取失败，请重试或直接粘贴 JSON 内容");
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await copyText(text);
      messageApi.success(`${label}已复制到剪贴板`);
    } catch {
      messageApi.error("复制失败，请选择文本手动复制");
    }
  };

  const handleExport = (key: string) => {
    if (!report || !filtered) return;
    if (key === "failure-json") {
      downloadFile(
        failuresToJson(filtered.failures),
        "jest-failures.json",
        "application/json;charset=utf-8",
      );
      messageApi.success(`已导出当前筛选的 ${filtered.failures.length} 条失败 JSON`);
    } else if (key === "failure-csv") {
      downloadFile(
        `\uFEFF${assertionsToCsv(filtered.failures)}`,
        "jest-failures.csv",
        "text/csv;charset=utf-8",
      );
      messageApi.success(`已导出当前筛选的 ${filtered.failures.length} 条失败 CSV`);
    } else if (key === "assertion-csv") {
      downloadFile(
        `\uFEFF${assertionsToCsv(filtered.assertions)}`,
        "jest-assertions.csv",
        "text/csv;charset=utf-8",
      );
      messageApi.success(`已导出当前筛选的 ${filtered.assertions.length} 条断言 CSV`);
    } else if (key === "summary-json") {
      downloadFile(
        summaryToJson(report, filters, filtered),
        "jest-summary.json",
        "application/json;charset=utf-8",
      );
      messageApi.success("已导出报告总览与当前筛选明细 JSON");
    }
  };

  const assertionColumns: TableColumnsType<Assertion> = [
    {
      title: "状态",
      dataIndex: "status",
      width: 142,
      render: (status: JestStatus, record) =>
        statusTag(status, record.rawStatus),
    },
    {
      title: "套件",
      dataIndex: "suiteName",
      width: 230,
      ellipsis: true,
      render: (name: string) => (
        <span className={styles.mono} title={name}>
          {name}
        </span>
      ),
    },
    {
      title: "完整名称",
      dataIndex: "fullName",
      ellipsis: true,
      render: (name: string) => (
        <span className={styles.mono} title={name}>
          {name}
        </span>
      ),
    },
    {
      title: "耗时",
      dataIndex: "durationMs",
      width: 116,
      sorter: (a, b) => (a.durationMs ?? -1) - (b.durationMs ?? -1),
      render: (duration: number | null) => formatDuration(duration),
    },
  ];

  const failureColumns: TableColumnsType<Assertion> = [
    ...assertionColumns.slice(0, 1),
    {
      title: "套件 / 完整名称",
      dataIndex: "fullName",
      render: (_: string, record) => (
        <div className={styles.failureNameCell}>
          <span className={styles.mono}>{record.fullName}</span>
          <small title={record.suiteName}>{record.suiteName}</small>
        </div>
      ),
    },
    assertionColumns[3] as TableColumnsType<Assertion>[number],
  ];

  const suiteColumns: TableColumnsType<Suite> = [
    {
      title: "套件文件",
      dataIndex: "name",
      ellipsis: true,
      render: (name: string) => (
        <span className={styles.mono} title={name}>
          {name}
        </span>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      width: 142,
      render: (status: JestStatus, record) =>
        statusTag(status, record.rawStatus),
    },
    {
      title: "通过 / 失败 / pending / todo / skipped / disabled",
      width: 290,
      render: (_, suite) =>
        `${suite.counts.passed} / ${suite.counts.failed} / ${suite.counts.pending} / ${suite.counts.todo} / ${suite.counts.skipped} / ${suite.counts.disabled}`,
    },
    {
      title: "套件耗时",
      dataIndex: "durationMs",
      width: 120,
      sorter: (a, b) => (a.durationMs ?? -1) - (b.durationMs ?? -1),
      render: (duration: number | null) => formatDuration(duration),
    },
  ];

  const duration = report?.duration;
  const totalDiagnostics =
    parsed.diagnosticCounts.error + parsed.diagnosticCounts.warning;

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        读取 Jest 通过 <code>--json --outputFile</code> 生成的单份报告，递归汇总断言、展开失败消息并比较耗时。
        仅在浏览器本地解析，不执行 Jest，也不上传报告。
      </Typography.Paragraph>

      <Card
        size="small"
        title="1. 输入 Jest JSON 报告"
        extra={<span className={styles.privacy}>支持单个 .json 文件</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className={styles.fileInput}
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button
            icon={<UploadOutlined />}
            onClick={() => fileInputRef.current?.click()}
          >
            上传报告
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => replaceInput(DEFAULT_SAMPLE_INPUT)}
          >
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === ""}
            onClick={() => replaceInput("")}
          >
            清空
          </Button>
          {input !== deferredInput ? (
            <span className={styles.parsing}>
              <Spin size="small" /> 正在更新摘要…
            </span>
          ) : null}
        </div>
        <Input.TextArea
          aria-label="Jest JSON 测试报告"
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
          }}
          placeholder='粘贴完整 Jest JSON；顶层应包含 "testResults": [...]'
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {parsed.fatal ? (
        <Alert type="error" showIcon message="无法生成报告摘要" description={parsed.fatal} />
      ) : null}
      {parsed.isEmpty ? (
        <Alert
          type="info"
          showIcon
          message="等待 Jest JSON 输入"
          description="粘贴报告或上传文件后，这里会显示总览、失败消息、耗时排行和导出选项。"
        />
      ) : null}
      {report && parsed.diagnosticCounts.error > 0 ? (
        <Alert
          type="error"
          showIcon
          message="部分报告结构无法识别"
          description={`${parsed.diagnosticCounts.error} 条错误、${parsed.diagnosticCounts.warning} 条警告；可读取的内容仍已展示，详见底部结构诊断。`}
        />
      ) : null}

      {report && filtered && duration ? (
        <>
          <Card size="small" title="2. 总览与耗时口径">
            <div className={styles.successLine}>
              <span>success</span>
              {report.overview.success === null ? (
                <Tag>未提供，不推断成功或失败</Tag>
              ) : (
                <Tag color={report.overview.success ? "success" : "error"}>
                  {report.overview.success ? "true · 成功" : "false · 失败"}
                </Tag>
              )}
            </div>
            <StatCards report={report} />
            <div className={styles.metaGrid}>
              <div>
                <span>开始时间</span>
                <strong>{formatTimestamp(report.overview.startTime)}</strong>
              </div>
              <div>
                <span>主耗时</span>
                <strong>{formatDuration(duration.totalMs)}</strong>
                <small>{durationSourceLabel(duration.source)}</small>
              </div>
              <div>
                <span>套件耗时合计</span>
                <strong>{formatDuration(duration.suiteSumMs)}</strong>
                <small>
                  {duration.suitesWithDuration} 个有效，{duration.suitesMissingDuration} 个缺失
                  {duration.suitesWithDuration > 0 && !duration.suiteTimingComplete
                    ? "；未将缺失项按 0 计入"
                    : ""}
                </small>
              </div>
              <div>
                <span>套件墙钟跨度</span>
                <strong>{formatDuration(duration.wallClockMs)}</strong>
                <small>最早 startTime 至最晚 endTime</small>
              </div>
              <div>
                <span>顶层全局范围</span>
                <strong>{formatDuration(duration.globalRangeMs)}</strong>
                <small>endTime - startTime；不同于并行套件耗时合计</small>
              </div>
              {report.overview.snapshot ? (
                <div>
                  <span>快照</span>
                  <strong>
                    total {formatNumber(report.overview.snapshot.total)} · matched{" "}
                    {formatNumber(report.overview.snapshot.matched)}
                  </strong>
                  <small>
                    unmatched {formatNumber(report.overview.snapshot.unmatched)} · updated{" "}
                    {formatNumber(report.overview.snapshot.updated)} · added{" "}
                    {formatNumber(report.overview.snapshot.added)}
                  </small>
                </div>
              ) : null}
            </div>
            <div className={styles.parseMeta}>
              全量递归：passed {report.assertionCounts.passed} · failed{" "}
              {report.assertionCounts.failed} · pending{" "}
              {report.assertionCounts.pending} · todo {report.assertionCounts.todo} ·
              skipped {report.assertionCounts.skipped} · disabled{" "}
              {report.assertionCounts.disabled} · unknown{" "}
              {report.assertionCounts.unknown}。顶层计数缺失时显示“未提供”，不以递归值冒充原字段。
            </div>
          </Card>

          <Card
            size="small"
            title="3. 筛选与导出"
            extra={<Button size="small" onClick={resetFilters}>重置筛选</Button>}
          >
            <div className={styles.filterBar}>
              <Select
                aria-label="按套件筛选"
                value={filters.suiteId}
                onChange={(value) => updateFilter("suiteId", value)}
                options={options}
                showSearch
                optionFilterProp="label"
                className={styles.suiteSelect}
              />
              <Select
                aria-label="按断言状态筛选"
                value={filters.status}
                onChange={(value: JestFilters["status"]) => updateFilter("status", value)}
                options={Object.entries(STATUS_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
                className={styles.statusSelect}
              />
              <Input.Search
                aria-label="搜索套件、用例或失败消息"
                allowClear
                value={filters.query}
                onChange={(event) => updateFilter("query", event.target.value)}
                placeholder="搜索套件、祖先标题、完整名称或失败消息…"
                className={styles.searchInput}
              />
              <Select
                aria-label="耗时排行前 N"
                value={topN}
                onChange={setTopN}
                options={[5, 10, 20, 50].map((value) => ({
                  value,
                  label: `耗时 Top ${value}`,
                }))}
                className={styles.topSelect}
              />
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">
                当前筛选：断言 {filtered.assertions.length} · 失败{" "}
                {filtered.failures.length} · 套件 {filtered.suites.length}。
                总览和全量计数不随筛选或 Top N 改变。
              </Typography.Text>
              <Space wrap>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={() =>
                    void handleCopy(
                      failureTextSummary(report, filters, filtered.failures),
                      "文本摘要",
                    )
                  }
                >
                  复制文本摘要
                </Button>
                <Dropdown
                  trigger={["click"]}
                  menu={{
                    onClick: ({ key }) => handleExport(key),
                    items: [
                      { key: "failure-json", label: `失败清单 JSON（${filtered.failures.length}）` },
                      { key: "failure-csv", label: `失败清单 CSV（${filtered.failures.length}）` },
                      { key: "assertion-csv", label: `当前筛选断言 CSV（${filtered.assertions.length}）` },
                      { type: "divider" },
                      { key: "summary-json", label: "总览 + 当前筛选明细 JSON" },
                    ],
                  }}
                >
                  <Button size="small" type="primary" icon={<DownloadOutlined />}>
                    下载 / 导出
                  </Button>
                </Dropdown>
              </Space>
            </div>
          </Card>

          <div className={styles.twoColumns}>
            <Card
              size="small"
              title="4. 断言耗时排行"
              extra={<Tag>Top {Math.min(topN, filtered.slowestAssertions.length)}</Tag>}
            >
              <SlowList
                type="assertion"
                items={topSlowest(filtered.slowestAssertions, topN)}
              />
            </Card>
            <Card
              size="small"
              title="5. 套件耗时排行"
              extra={<Tag>Top {Math.min(topN, filtered.slowestSuites.length)}</Tag>}
            >
              <SlowList
                type="suite"
                items={topSlowest(filtered.slowestSuites, topN)}
              />
            </Card>
          </div>

          <Card
            size="small"
            title="6. 失败用例"
            extra={<Tag color="red">{filtered.failures.length} 条</Tag>}
          >
            <Table<Assertion>
              rowKey="id"
              size="small"
              columns={failureColumns}
              dataSource={filtered.failures}
              pagination={{
                pageSize: 10,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total) => `共 ${total} 条；导出与复制包含全部筛选结果`,
              }}
              locale={{ emptyText: "当前筛选没有失败断言" }}
              expandable={{
                expandedRowRender: (assertion) => (
                  <AssertionDetails assertion={assertion} onCopy={(text, label) => void handleCopy(text, label)} />
                ),
              }}
            />
          </Card>

          <Card
            size="small"
            title="7. 套件汇总"
            extra={<Tag>{filtered.suites.length} 个</Tag>}
          >
            <Table<Suite>
              rowKey="id"
              size="small"
              columns={suiteColumns}
              dataSource={filtered.suites}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              locale={{ emptyText: "没有符合当前筛选条件的套件" }}
              expandable={{
                rowExpandable: (suite) => suite.failureMessages.length > 0,
                expandedRowRender: (suite) => (
                  <div>
                    <div className={styles.detailActions}>
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={() =>
                          void handleCopy(suite.failureMessages.join("\n\n"), "套件错误")
                        }
                      >
                        复制套件错误
                      </Button>
                    </div>
                    <pre className={styles.outputPre}>
                      {suite.failureMessages.join("\n\n")}
                    </pre>
                  </div>
                ),
              }}
            />
          </Card>

          <Card
            size="small"
            title="8. 断言明细"
            extra={<Tag>{filtered.assertions.length} 条</Tag>}
          >
            <Table<Assertion>
              rowKey="id"
              size="small"
              columns={assertionColumns}
              dataSource={filtered.assertions}
              pagination={{
                pageSize: 20,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50, 100],
                showTotal: (total) => `共 ${total} 条`,
              }}
              locale={{ emptyText: "没有符合当前筛选条件的断言；可重置筛选后查看全部" }}
              expandable={{
                rowExpandable: (assertion) =>
                  assertion.failureMessages.length > 0 ||
                  assertion.failureDetails !== null,
                expandedRowRender: (assertion) => (
                  <AssertionDetails assertion={assertion} onCopy={(text, label) => void handleCopy(text, label)} />
                ),
              }}
            />
          </Card>
        </>
      ) : null}

      <DiagnosticsCard
        diagnostics={parsed.diagnostics}
        total={totalDiagnostics}
        truncated={parsed.diagnosticsTruncated}
      />
    </div>
  );
}
