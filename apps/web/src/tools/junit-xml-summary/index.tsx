'use client';

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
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
import { DEFAULT_SAMPLE_INPUT, STATUS_LABELS } from "./constants";
import {
  analysisToJson,
  analysisToMarkdown,
  downloadTextFile,
  testCasesToCsv,
} from "./utils/exporters";
import {
  DEFAULT_LIMITS,
  analyzeXmlInputs,
  filterTestCases,
  formatDuration,
} from "./utils/parser";
import type {
  ClassSummary,
  FileSummary,
  ReportSummary,
  SuiteSummary,
  TestCase,
  TestStatus,
} from "./utils/types";
import styles from "./index.module.css";

const STATUS_COLORS: Record<TestStatus, string> = {
  passed: "green",
  failed: "red",
  error: "volcano",
  skipped: "orange",
  unknown: "default",
};

const DURATION_SOURCE_LABELS: Record<string, string> = {
  report: "报告 / testsuite 的 time",
  suites: "套件 time",
  testcases: "testcase time",
  mixed: "不同层级的 time 混合求和",
  none: "没有可用 time",
};

function StatusTag({ status }: { status: TestStatus }) {
  return <Tag color={STATUS_COLORS[status]}>{STATUS_LABELS[status]}</Tag>;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to a temporary selection below.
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

function Counts({ record }: { record: { passed: number; failures: number; errors: number; skipped: number } }) {
  return (
    <span className={styles.mono}>
      {record.passed} / {record.failures} / {record.errors} / {record.skipped}
    </span>
  );
}

interface JunitXmlSummaryProps {
  defaultInput?: string;
}

export default function JunitXmlSummary({ defaultInput }: JunitXmlSummaryProps) {
  const [pasted, setPasted] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [files, setFiles] = useState<Array<{ name: string; content: string; size: number; readError?: string }>>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | TestStatus>("all");
  const [suiteId, setSuiteId] = useState("");
  const [analysis, setAnalysis] = useState(() => analyzeXmlInputs([{ content: defaultInput ?? DEFAULT_SAMPLE_INPUT }]));
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const readSequence = useRef(0);

  const hasInput = pasted.trim().length > 0 || files.length > 0;
  const pasteBytes = new TextEncoder().encode(pasted).byteLength;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const inputs = [
        ...(pasted.trim() ? [{ content: pasted }] : []),
        ...files,
      ];
      setAnalysis(analyzeXmlInputs(inputs));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [pasted, files]);

  useEffect(() => () => { readSequence.current += 1; }, []);

  const filteredCases = useMemo(
    () => filterTestCases(analysis.testCases, { query, status, suiteId }),
    [analysis.testCases, query, status, suiteId],
  );

  const suiteOptions = useMemo(() => analysis.suites.map((suite) => ({
    value: suite.id,
    label: `${suite.path || "(未命名套件)"} · ${suite.fileName}`,
  })), [analysis.suites]);

  function resetFilters() {
    setQuery("");
    setStatus("all");
    setSuiteId("");
  }

  function loadSample() {
    readSequence.current += 1;
    setPasted(DEFAULT_SAMPLE_INPUT);
    setFiles([]);
    resetFilters();
  }

  function clearAll() {
    readSequence.current += 1;
    setPasted("");
    setFiles([]);
    setAnalysis(analyzeXmlInputs([]));
    resetFilters();
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function selectFiles(selected: FileList | null) {
    if (!selected?.length) return;
    const sequence = ++readSequence.current;
    const chosen = Array.from(selected).slice(0, DEFAULT_LIMITS.maxFiles);
    const loaded = await Promise.all(chosen.map(async (file) => {
      if (file.size > DEFAULT_LIMITS.maxFileBytes) {
        return {
          name: file.name,
          content: "",
          size: file.size,
          readError: `文件大小 ${(file.size / 1024 / 1024).toFixed(2)} MiB，超过单文件 ${DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MiB 上限，已跳过。`,
        };
      }
      try {
        return { name: file.name, content: await file.text(), size: file.size };
      } catch {
        return { name: file.name, content: "", size: file.size, readError: "文件读取失败，请改用 UTF-8 文本或直接粘贴。" };
      }
    }));
    if (sequence !== readSequence.current) return;
    setFiles(loaded);
    if (selected.length > chosen.length) {
      messageApi.warning(`一次最多选择 ${DEFAULT_LIMITS.maxFiles} 个文件，其余文件未载入。`);
    }
  }

  async function copy(content: string, label: string) {
    if (await copyToClipboard(content)) messageApi.success(`已复制${label}`);
    else messageApi.error("复制失败，请使用下载按钮或检查剪贴板权限。");
  }

  function exportJson() {
    downloadTextFile("junit-summary.json", analysisToJson(analysis), "application/json;charset=utf-8");
  }

  function exportMarkdown() {
    downloadTextFile("junit-summary.md", analysisToMarkdown(analysis), "text/markdown;charset=utf-8");
  }

  const caseColumns: TableColumnsType<TestCase> = [
    {
      title: "状态",
      dataIndex: "status",
      width: 92,
      render: (value: TestStatus) => <StatusTag status={value} />,
    },
    {
      title: "用例 / classname",
      key: "name",
      render: (_, testCase) => (
        <div className={styles.nameCell}>
          <strong>{testCase.name || "(未命名用例)"}</strong>
          <span className={styles.mono}>{testCase.classname || "未提供 classname"}</span>
        </div>
      ),
    },
    {
      title: "套件 / 报告文件",
      key: "suite",
      width: 280,
      render: (_, testCase) => (
        <div className={styles.nameCell}>
          <span>{testCase.suitePath || "—"}</span>
          <span className={styles.mono}>{testCase.fileName}</span>
        </div>
      ),
    },
    {
      title: "源码 file",
      dataIndex: "file",
      width: 190,
      ellipsis: true,
      render: (value: string) => <span className={styles.mono} title={value}>{value || "—"}</span>,
    },
    {
      title: "time（秒）",
      dataIndex: "time",
      width: 112,
      sorter: (a, b) => (a.time ?? -1) - (b.time ?? -1),
      render: (value: number | null) => value === null ? "—" : value,
    },
    {
      title: "消息 / 跳过",
      key: "message",
      width: 260,
      ellipsis: true,
      render: (_, testCase) => testCase.issues[0]?.message || testCase.skipReason || "—",
    },
  ];

  const suiteColumns: TableColumnsType<SuiteSummary> = [
    { title: "套件路径（含嵌套）", dataIndex: "path", render: (value: string, suite) => <span className={styles.mono} title={suite.fileName}>{value || "(未命名套件)"}<br /><small>{suite.fileName}</small></span> },
    { title: "tests", dataIndex: "tests", width: 72 },
    { title: "通过/失败/错误/跳过", key: "counts", width: 190, render: (_, suite) => <Counts record={suite} /> },
    { title: "通过率", dataIndex: "passRate", width: 92, render: (value: number | null) => value === null ? "—" : `${value.toFixed(1)}%` },
    { title: "耗时合计（非墙钟）", dataIndex: "durationMs", width: 150, sorter: (a, b) => (a.durationMs ?? -1) - (b.durationMs ?? -1), render: (value: number | null) => formatDuration(value) },
  ];

  const classColumns: TableColumnsType<ClassSummary> = [
    { title: "classname / 套件", key: "classname", render: (_, item) => <div className={styles.nameCell}><strong className={styles.mono}>{item.classname}</strong><span>{item.suiteNames.join(" · ")}</span></div> },
    { title: "tests", dataIndex: "tests", width: 72 },
    { title: "通过/失败/错误/跳过", key: "counts", width: 190, render: (_, item) => <Counts record={item} /> },
    { title: "通过率", dataIndex: "passRate", width: 92, render: (value: number | null) => value === null ? "—" : `${value.toFixed(1)}%` },
    { title: "用例 time 求和", dataIndex: "durationMs", width: 140, render: (value: number | null) => formatDuration(value) },
  ];

  const fileColumns: TableColumnsType<FileSummary> = [
    { title: "文件 / 报告数", key: "name", render: (_, file) => <div className={styles.nameCell}><strong>{file.name}</strong><span>{file.reports} 份报告 · {file.suiteCount} 个套件</span></div> },
    { title: "tests", dataIndex: "tests", width: 72 },
    { title: "通过/失败/错误/跳过", key: "counts", width: 190, render: (_, file) => <Counts record={file} /> },
    { title: "通过率", dataIndex: "passRate", width: 92, render: (value: number | null) => value === null ? "—" : `${value.toFixed(1)}%` },
    { title: "报告耗时求和（非墙钟）", dataIndex: "durationMs", width: 170, render: (value: number | null) => formatDuration(value) },
  ];

  const reportColumns: TableColumnsType<ReportSummary> = [
    { title: "报告来源", dataIndex: "sourceName", render: (value: string) => <span className={styles.mono}>{value}</span> },
    { title: "根节点", dataIndex: "rootName", width: 120 },
    { title: "tests / passed", key: "tests", width: 120, render: (_, report) => `${report.tests} / ${report.passed}` },
    { title: "failures / errors / skipped", key: "problems", width: 210, render: (_, report) => `${report.failures} / ${report.errors} / ${report.skipped}` },
    { title: "time 求和（非墙钟）", dataIndex: "durationMs", width: 160, render: (value: number | null) => formatDuration(value) },
  ];

  const stats: Array<[string, keyof typeof analysis, string]> = [
    ["tests 总数", "tests", "total"],
    ["passed 实际通过", "passed", "passed"],
    ["failures 失败", "failures", "failed"],
    ["errors 错误", "errors", "error"],
    ["skipped 跳过", "skipped", "skipped"],
    ["未知状态", "unknown", "unknown"],
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        在浏览器本地汇总一份或多份 JUnit XML：按文件、套件和 classname 查看分布，定位 failure/error 消息与堆栈，并比较最慢用例。
        不执行测试、不连接 CI，也不上传报告。
      </Typography.Paragraph>

      <Card
        size="small"
        title="1. 输入 JUnit XML"
        extra={<span className={styles.privacy}>最多 {DEFAULT_LIMITS.maxFiles} 个文件 · 单文件/合计 {DEFAULT_LIMITS.maxFileBytes / 1024 / 1024} MiB</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            multiple
            className={styles.fileInput}
            onChange={(event) => {
              void selectFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>选择多个 .xml 文件</Button>
          <Button icon={<FileSearchOutlined />} onClick={loadSample}>加载样例</Button>
          <Button icon={<ClearOutlined />} disabled={!hasInput} onClick={clearAll}>清空</Button>
          <span className={styles.limitHint}>可在同一文本框连续粘贴多份 XML；文件会与粘贴内容一起分析。</span>
        </div>
        <Input.TextArea
          aria-label="粘贴一份或多份 JUnit XML"
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
          placeholder={'粘贴 <testsuites>…</testsuites> 或 <testsuite>…</testsuite>；支持多份 XML 文档'}
          autoSize={{ minRows: 8, maxRows: 20 }}
          spellCheck={false}
          className={styles.editor}
        />
        <div className={styles.fileTags} style={{ marginTop: 10 }}>
          {files.map((file, index) => (
            <Tag
              key={`${file.name}-${index}`}
              closable
              color={file.readError ? "error" : undefined}
              onClose={() => setFiles((current) => current.filter((_, i) => i !== index))}
            >
              {file.name} · {(file.size / 1024).toFixed(1)} KiB
            </Tag>
          ))}
          {files.length > 0 ? <Typography.Text type="secondary">移除文件标签即可排除该文件；同名同内容文件自动去重。</Typography.Text> : null}
        </div>
        <div className={styles.privacy} style={{ marginTop: 8 }}>
          本地隐私：XML 仅在当前浏览器页面解析。system-out / system-err 正文不会进入导出，只记录是否存在；失败堆栈仍可能包含路径或业务信息，分享前请自行检查。
          粘贴内容 {new Intl.NumberFormat().format(pasteBytes)} / {DEFAULT_LIMITS.maxTotalBytes} 字节。
        </div>
      </Card>

      {!hasInput ? <Alert type="info" showIcon message="等待 JUnit XML" description="可粘贴 Surefire、JUnit、pytest、Go 或其他兼容 JUnit 格式的报告，也可一次选择多个 .xml 文件。空报告不会被视为通过。" /> : null}

      {analysis.issues.length > 0 ? (
        <Alert
          type={analysis.issues.some((issue) => issue.severity === "error") ? "warning" : "info"}
          showIcon
          message={`${analysis.issues.filter((issue) => issue.severity === "error").length} 个错误，${analysis.warnings.length} 条兼容性提示；其他有效报告仍已汇总`}
          description={
            <ul className={styles.issueList}>
              {analysis.issues.map((issue, index) => (
                <li key={`${issue.source}-${index}`}>
                  <Tag color={issue.severity === "error" ? "red" : "gold"}>{issue.severity === "error" ? "错误" : "提示"}</Tag>
                  <strong>{issue.source}</strong>：{issue.message}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}

      {analysis.reports.length > 0 ? (
        <>
          <Card size="small" title="2. 总体汇总" extra={<span className={styles.parseMeta}>{analysis.reports.length} 份报告 · {analysis.suites.length} 个套件 · {analysis.testCases.length} 个用例</span>}>
            <div className={styles.statsGrid}>
              {stats.map(([label, key, tone]) => (
                <div className={styles.statCard} data-tone={tone} key={key}><span>{label}</span><strong>{Number(analysis[key]).toLocaleString()}</strong></div>
              ))}
              <div className={styles.statCard} data-tone="passed"><span>通过率 passed / tests</span><strong>{analysis.passRate === null ? "—" : `${analysis.passRate.toFixed(2)}%`}</strong></div>
              <div className={styles.statCard} data-tone="passed"><span>执行通过率（排除 skipped）</span><strong>{analysis.executedPassRate === null ? "—" : `${analysis.executedPassRate.toFixed(2)}%`}</strong></div>
              <div className={styles.statCard} data-tone="duration"><span>耗时合计 · 非墙钟</span><strong>{formatDuration(analysis.durationMs)}</strong></div>
            </div>
            <Alert
              className={styles.durationNote}
              type="info"
              showIcon
              message="多套件 / 多报告耗时是声明值的算术求和，不是墙钟时间"
              description={`并行执行、重复套件和多份报告不能直接相加得到真实运行时长。来源：${DURATION_SOURCE_LABELS[analysis.durationSource]}；${analysis.durationComplete ? "本次汇总的所有条目均有耗时。" : "存在缺失或被忽略的 time，缺失值未按 0 补齐；合计只覆盖已提供的耗时。"} time 原始单位按 JUnit 惯例视为秒。`}
            />
          </Card>

          <Card size="small" title="3. 搜索、状态 / 套件筛选与导出">
            <div className={styles.filterBar}>
              <Input.Search
                allowClear
                aria-label="搜索套件、类名、用例、文件或失败堆栈"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索套件、classname、用例、file、消息或堆栈"
                className={styles.searchInput}
              />
              <Select
                aria-label="按状态筛选"
                value={status}
                onChange={setStatus}
                className={styles.statusSelect}
                options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
              />
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                aria-label="按套件筛选（包含子套件）"
                value={suiteId || undefined}
                onChange={(value) => setSuiteId(value ?? "")}
                placeholder="全部套件（含嵌套）"
                className={styles.suiteSelect}
                options={suiteOptions}
              />
              <Button onClick={resetFilters}>重置筛选</Button>
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">当前筛选用例 {filteredCases.length} / {analysis.testCases.length}；套件、类和文件分布表始终展示完整报告统计。</Typography.Text>
              <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => void copy(analysisToJson(analysis), "完整 JSON")}>复制完整 JSON</Button>
                <Button icon={<DownloadOutlined />} onClick={exportJson}>导出完整 JSON</Button>
                <Button icon={<CopyOutlined />} onClick={() => void copy(analysisToMarkdown(analysis), "Markdown 摘要")}>复制 Markdown</Button>
                <Button icon={<DownloadOutlined />} onClick={exportMarkdown}>导出 Markdown</Button>
                <Button icon={<CopyOutlined />} disabled={analysis.testCases.length === 0} onClick={() => void copy(testCasesToCsv(analysis.testCases), "完整 CSV")}>复制完整 CSV</Button>
                <Button icon={<DownloadOutlined />} disabled={analysis.testCases.length === 0} onClick={() => downloadTextFile("junit-all-cases.csv", testCasesToCsv(analysis.testCases), "text/csv;charset=utf-8")}>导出完整 CSV</Button>
                <Button icon={<DownloadOutlined />} disabled={filteredCases.length === 0} onClick={() => downloadTextFile("junit-filtered-cases.csv", testCasesToCsv(filteredCases), "text/csv;charset=utf-8")}>导出筛选 CSV</Button>
              </Space>
            </div>
          </Card>

          <Card size="small" title="4. 失败 / 错误与用例明细" extra={<Tag color="red">{filteredCases.filter((item) => item.issues.length).length} 个失败/错误用例</Tag>}>
            <Table<TestCase>
              rowKey="id"
              size="small"
              columns={caseColumns}
              dataSource={filteredCases}
              scroll={{ x: 1100 }}
              pagination={{ pageSize: 12, showSizeChanger: false, showTotal: (total) => `共 ${total} 个用例` }}
              expandable={{
                rowExpandable: (testCase) => testCase.issues.length > 0 || Boolean(testCase.skipReason) || testCase.hasSystemOut || testCase.hasSystemErr,
                expandedRowRender: (testCase) => (
                  <div className={styles.detail} data-testid="junit-case-detail">
                    <dl className={styles.detailMeta}>
                      <div><dt>报告文件 / 来源</dt><dd>{testCase.fileName} / {testCase.sourceName}</dd></div>
                      <div><dt>套件路径</dt><dd>{testCase.suitePath || "—"}</dd></div>
                      <div><dt>classname / name</dt><dd className={styles.mono}>{testCase.classname || "—"} / {testCase.name || "—"}</dd></div>
                      <div><dt>file / time</dt><dd className={styles.mono}>{testCase.file || "—"} / {testCase.time === null ? "未提供" : `${testCase.time} s`}</dd></div>
                    </dl>
                    {testCase.issues.map((issue, index) => (
                      <div key={`${issue.kind}-${index}`}>
                        <div className={styles.failureHeading}>
                          <Typography.Text strong>{issue.kind} · {issue.type || "未提供 type"} · {issue.message || "未提供 message"}</Typography.Text>
                          <Button size="small" icon={<CopyOutlined />} onClick={() => void copy(`${issue.message}\n${issue.text}`, "错误消息与堆栈")}>复制堆栈</Button>
                        </div>
                        <pre className={styles.stackPre}>{issue.text || issue.message || "报告未提供堆栈正文"}</pre>
                      </div>
                    ))}
                    {testCase.skipReason ? <pre className={styles.stackPre}>skipped：{testCase.skipReason}</pre> : null}
                    {testCase.hasSystemOut || testCase.hasSystemErr ? <Typography.Text type="secondary">该用例包含 system-out / system-err；为避免泄露敏感日志，页面与导出均不展示其正文。</Typography.Text> : null}
                  </div>
                ),
              }}
              locale={{ emptyText: "没有符合当前状态、套件和关键字条件的用例" }}
            />
          </Card>

          <Card size="small" title="5. 按文件聚合" extra={<span className={styles.privacy}>报告耗时求和不等于墙钟</span>}>
            <Table<FileSummary> rowKey="name" size="small" columns={fileColumns} dataSource={analysis.files} pagination={false} scroll={{ x: 850 }} />
          </Card>

          <Card size="small" title="6. 按套件聚合（含全部嵌套子套件）">
            <Table<SuiteSummary> rowKey="id" size="small" columns={suiteColumns} dataSource={analysis.suites} pagination={{ pageSize: 12, showSizeChanger: false }} scroll={{ x: 850 }} />
            <Typography.Text type="secondary">父套件计数包含其全部子套件，因此父/子行不能再次相加；耗时优先使用各层声明的 time，缺失时回退到后代或 testcase 求和。</Typography.Text>
          </Card>

          <Card size="small" title="7. 按 classname 聚合" extra={<span className={styles.privacy}>缺少 classname 时回退到所属套件名</span>}>
            <Table<ClassSummary> rowKey="classname" size="small" columns={classColumns} dataSource={analysis.classes} pagination={{ pageSize: 12, showSizeChanger: false }} scroll={{ x: 850 }} />
          </Card>

          <Card size="small" title="8. 报告来源">
            <Table<ReportSummary> rowKey="id" size="small" columns={reportColumns} dataSource={analysis.reports} pagination={false} scroll={{ x: 760 }} />
          </Card>

          <Slowest analysis={analysis} />
        </>
      ) : null}
    </div>
  );
}

function Slowest({ analysis }: { analysis: ReturnType<typeof analyzeXmlInputs> }) {
  const tests = useMemo(() => analysis.testCases.filter((testCase) => testCase.timeMs !== null).sort((a, b) => (b.timeMs ?? 0) - (a.timeMs ?? 0)).slice(0, 10), [analysis.testCases]);
  const suites = useMemo(() => analysis.suites.filter((suite) => suite.durationMs !== null).sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0)).slice(0, 10), [analysis.suites]);
  return (
    <Card size="small" title="9. 最慢排行（前 10）" extra={<span className={styles.privacy}>按声明 time 排序；求和不是墙钟时间</span>}>
      <div className={styles.rankingGrid}>
        <section>
          <Typography.Title level={5}>最慢套件</Typography.Title>
          {suites.length ? suites.map((suite, index) => <div className={styles.rankRow} key={suite.id}><span>{index + 1}</span><code title={suite.path}>{suite.path || "(未命名套件)"}</code><strong>{formatDuration(suite.durationMs)}</strong></div>) : <Typography.Text type="secondary">没有可用的套件耗时。</Typography.Text>}
        </section>
        <section>
          <Typography.Title level={5}>最慢用例</Typography.Title>
          {tests.length ? tests.map((testCase, index) => <div className={styles.rankRow} key={testCase.id}><span>{index + 1}</span><code title={`${testCase.classname} / ${testCase.name}`}>{testCase.classname ? `${testCase.classname} / ` : ""}{testCase.name}</code><strong>{formatDuration(testCase.timeMs)}</strong></div>) : <Typography.Text type="secondary">没有可用的 testcase time。</Typography.Text>}
        </section>
      </div>
    </Card>
  );
}
