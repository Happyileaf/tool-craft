"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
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
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_FILTERS,
  DEFAULT_SAMPLE_INPUT,
  GO_TEST_LIMITS,
  STATUS_COLORS,
  STATUS_LABELS,
} from "./constants";
import { summaryToJson, testsToCsv } from "./utils/exporters";
import { filterTests, parseGoTestJson } from "./utils/parser";
import type {
  Diagnostic,
  GoTestFilters,
  PackageSummary,
  ParseResult,
  StatusCounts,
  StatusFilter,
  TestCase,
  WorkerResponse,
} from "./utils/types";
import styles from "./index.module.css";

const FAILURE_PREVIEW_LIMIT = 20;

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

function elapsedText(value: number | null): string {
  return value === null ? "未知" : `${value.toFixed(3)} s`;
}

function statusTag(status: string) {
  return (
    <Tag color={STATUS_COLORS[status] ?? "default"}>
      {STATUS_LABELS[status] ?? status}
    </Tag>
  );
}

function OutputPreview({
  output,
  emptyText,
}: {
  output: string;
  emptyText: string;
}) {
  if (!output)
    return <Typography.Text type="secondary">{emptyText}</Typography.Text>;
  return <pre className={styles.outputPre}>{output}</pre>;
}

function StatCards({ counts, total }: { counts: StatusCounts; total: number }) {
  const items: Array<{
    label: string;
    value: number;
    tone: string;
    hint?: string;
  }> = [
    {
      label: "测试用例",
      value: total,
      tone: "total",
      hint: "不含无 Test 的包级事件",
    },
    { label: "通过 pass", value: counts.pass, tone: "pass" },
    { label: "失败 fail", value: counts.fail, tone: "fail" },
    { label: "跳过 skip", value: counts.skip, tone: "skip" },
    { label: "运行中", value: counts.running, tone: "running" },
    { label: "未知 / 未结束", value: counts.unknown, tone: "unknown" },
    { label: "Benchmark", value: counts.bench, tone: "bench" },
  ];
  return (
    <div className={styles.statsGrid}>
      {items.map((item) => (
        <div className={styles.statCard} key={item.label} data-tone={item.tone}>
          <span>{item.label}</span>
          <strong>{item.value.toLocaleString()}</strong>
          {item.hint ? <small>{item.hint}</small> : null}
        </div>
      ))}
    </div>
  );
}

function Diagnostics({ diagnostics }: { diagnostics: readonly Diagnostic[] }) {
  if (diagnostics.length === 0) return null;
  return (
    <Card
      size="small"
      title="逐行诊断"
      extra={<Tag color="red">{diagnostics.length} 条展示</Tag>}
    >
      <div className={styles.diagnosticList}>
        {diagnostics.map((diagnostic, index) => (
          <details
            className={styles.diagnostic}
            key={`${diagnostic.line}-${diagnostic.code}-${index}`}
            open={index < 3}
          >
            <summary>
              <Tag color={diagnostic.severity === "error" ? "red" : "orange"}>
                第 {diagnostic.line} 行
              </Tag>
              <span>{diagnostic.message}</span>
            </summary>
            {diagnostic.raw ? (
              <pre className={styles.rawPre}>{diagnostic.raw}</pre>
            ) : null}
          </details>
        ))}
      </div>
    </Card>
  );
}

export default function GoTestJsonSummary({
  defaultInput,
}: ToolComponentProps) {
  const initialInput = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [input, setInput] = useState(initialInput);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [workerFallback, setWorkerFallback] = useState(false);
  const [filters, setFilters] = useState<GoTestFilters>(DEFAULT_FILTERS);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const fileReadIdRef = useRef(0);

  useEffect(() => () => {
    fileReadIdRef.current += 1;
  }, []);

  useEffect(() => {
    const trimmed = input.trim();
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (!trimmed) {
      setResult(null);
      setParseError(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    setParseError(null);
    let disposed = false;
    let worker: Worker | null = null;

    const finish = (response: WorkerResponse) => {
      if (disposed || response.id !== requestId) return;
      if (response.result) setResult(response.result);
      if (response.error) setParseError(response.error);
      setIsParsing(false);
    };

    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL("./parser.worker.ts", import.meta.url), {
          type: "module",
        });
        worker.onmessage = (event: MessageEvent<WorkerResponse>) =>
          finish(event.data);
        worker.onerror = (event) => {
          event.preventDefault();
          if (disposed) return;
          worker?.terminate();
          worker = null;
          try {
            setWorkerFallback(true);
            const parsed = parseGoTestJson(input);
            if (!disposed) {
              setResult(parsed);
              setParseError(null);
            }
          } catch (error) {
            if (!disposed) {
              setParseError(
                error instanceof Error ? error.message : "解析失败",
              );
            }
          } finally {
            if (!disposed) setIsParsing(false);
          }
        };
        worker.postMessage({ id: requestId, input });
      } catch {
        worker?.terminate();
        worker = null;
        try {
          setWorkerFallback(true);
          const parsed = parseGoTestJson(input);
          if (!disposed) setResult(parsed);
        } catch (error) {
          if (!disposed) {
            setParseError(
              error instanceof Error ? error.message : "无法解析输入",
            );
          }
        } finally {
          if (!disposed) setIsParsing(false);
        }
      }
    }, 180);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const packageOptions = useMemo(
    () => [
      { value: "all", label: "全部 package" },
      ...(result?.packages ?? []).map((pkg) => ({
        value: pkg.name,
        label: pkg.name,
      })),
    ],
    [result],
  );

  useEffect(() => {
    if (
      filters.packageName !== "all" &&
      result &&
      !result.packages.some((pkg) => pkg.name === filters.packageName)
    ) {
      setFilters((current) => ({ ...current, packageName: "all" }));
    }
  }, [filters.packageName, result]);

  const filtered = useMemo(
    () => filterTests(result?.tests ?? [], filters),
    [result, filters],
  );
  const failureTests = useMemo(
    () => filtered.tests.filter((test) => test.status === "fail"),
    [filtered.tests],
  );
  const visibleFailures = failureTests.slice(0, FAILURE_PREVIEW_LIMIT);

  const packageRows = useMemo(() => {
    if (!result) return [];
    if (filters.packageName === "all") return result.packages;
    return result.packages.filter((pkg) => pkg.name === filters.packageName);
  }, [result, filters.packageName]);

  const updateFilter = <K extends keyof GoTestFilters>(
    key: K,
    value: GoTestFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const loadSample = () => {
    fileReadIdRef.current += 1;
    setInput(DEFAULT_SAMPLE_INPUT);
    resetFilters();
  };

  const readFile = async (file: File | undefined) => {
    const readId = ++fileReadIdRef.current;
    if (!file) return;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(text);
      resetFilters();
    } catch {
      if (readId !== fileReadIdRef.current) return;
      messageApi.error("本地文件读取失败，请重试或直接粘贴内容");
    }
  };

  const handleExportCsv = () => {
    if (!result) return;
    downloadFile(
      `\uFEFF${testsToCsv(filtered.tests)}`,
      "go-test-tests.csv",
      "text/csv;charset=utf-8",
    );
    messageApi.success(`已导出当前筛选的 ${filtered.tests.length} 条测试明细`);
  };

  const handleExportJson = () => {
    if (!result) return;
    downloadFile(
      summaryToJson(result, filters),
      "go-test-summary.json",
      "application/json;charset=utf-8",
    );
    messageApi.success("已导出完整摘要 JSON（包含全部测试与诊断）");
  };

  const testColumns: TableColumnsType<TestCase> = [
    {
      title: "状态",
      dataIndex: "status",
      width: 104,
      render: (status: TestCase["status"]) => statusTag(status),
    },
    {
      title: "Package",
      dataIndex: "packageName",
      width: 250,
      ellipsis: true,
      render: (name: string) => (
        <span className={styles.mono} title={name}>
          {name}
        </span>
      ),
    },
    {
      title: "Test",
      dataIndex: "name",
      ellipsis: true,
      render: (name: string) => (
        <span className={styles.mono} title={name}>
          {name}
        </span>
      ),
    },
    {
      title: "耗时",
      dataIndex: "elapsed",
      width: 112,
      sorter: (a, b) => (a.elapsed ?? -1) - (b.elapsed ?? -1),
      render: (elapsed: number | null) => elapsedText(elapsed),
    },
    {
      title: "输出",
      dataIndex: "outputEvents",
      width: 110,
      render: (events: number, test) => (
        <span title={`${test.outputChars} 个保留字符`}>
          {events} 段{test.truncatedOutputEvents > 0 ? " · 已截断" : ""}
        </span>
      ),
    },
  ];

  const packageColumns: TableColumnsType<PackageSummary> = [
    {
      title: "Package",
      dataIndex: "name",
      ellipsis: true,
      render: (name: string) => <span className={styles.mono}>{name}</span>,
    },
    {
      title: "包级状态",
      dataIndex: "status",
      width: 112,
      render: (status: TestCase["status"]) => statusTag(status),
    },
    {
      title: "通过 / 失败 / 跳过",
      width: 156,
      render: (_, pkg) =>
        `${pkg.counts.pass} / ${pkg.counts.fail} / ${pkg.counts.skip}`,
    },
    {
      title: "包耗时",
      dataIndex: "elapsed",
      width: 112,
      render: (elapsed: number | null) => elapsedText(elapsed),
    },
    {
      title: "包级输出",
      dataIndex: "outputEvents",
      width: 110,
      render: (events: number, pkg) => (
        <span>
          {events} 段{pkg.truncatedOutputEvents > 0 ? " · 已截断" : ""}
        </span>
      ),
    },
  ];

  const slowest = filtered.slowest.slice(0, 10);
  const hasValidEvents = result?.hasValidEvents ?? false;

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        逐行读取 <code>go test -json</code> 事件，按 package 与 Test
        归并状态、耗时和输出。 仅在浏览器本地解析，不执行 go
        test，也不上传日志。
      </Typography.Paragraph>

      <Card
        size="small"
        title="1. 输入事件流"
        extra={<span className={styles.privacy}>支持 .txt / .json / .log</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.json,.log,text/plain,application/json"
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
            打开日志
          </Button>
          <Button icon={<FileSearchOutlined />} onClick={loadSample}>
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === ""}
            onClick={() => {
              fileReadIdRef.current += 1;
              setInput("");
            }}
          >
            清空
          </Button>
          <span className={styles.limitHint}>
            最多 {GO_TEST_LIMITS.maxLines.toLocaleString()} 行 /{" "}
            {GO_TEST_LIMITS.maxEvents.toLocaleString()} 条有效事件；单条 Output
            保留 {GO_TEST_LIMITS.maxOutputCharsPerEvent.toLocaleString()} 字符
          </span>
        </div>
        <Input.TextArea
          aria-label="go test -json 事件流"
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
          }}
          placeholder={
            '每行一个 JSON 事件，例如：\n{"Action":"pass","Package":"example/pkg","Test":"TestOK","Elapsed":0.12}'
          }
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {isParsing ? (
        <div className={styles.parsing}>
          <Spin size="small" />
          <Typography.Text type="secondary">正在解析事件流…</Typography.Text>
        </div>
      ) : null}
      {workerFallback ? (
        <Alert
          type="info"
          showIcon
          message="当前环境未能启动 Web Worker，已使用主线程解析；输入上限仍然生效。"
        />
      ) : null}
      {parseError ? (
        <Alert
          type="error"
          showIcon
          message="解析失败"
          description={parseError}
        />
      ) : null}
      {input.trim() === "" ? (
        <Alert
          type="info"
          showIcon
          message="等待 go test -json 输入"
          description="粘贴事件流或打开本地日志后，这里会显示包摘要、测试状态和失败输出。"
        />
      ) : null}
      {result?.isEmpty ? (
        <Alert
          type="info"
          showIcon
          message="输入为空白"
          description="未读取到任何非空行，请粘贴至少一条 go test JSON 事件。"
        />
      ) : null}
      {result && !result.isEmpty && !hasValidEvents ? (
        <Alert
          type="warning"
          showIcon
          message="未识别到有效 go test 事件"
          description={`已检查 ${result.summary.processedLines} 行；请确认输入是逐行 JSON，而不是完整 JSON 数组、JUnit XML 或覆盖率报告。${result.summary.diagnosticCount} 条异常详见下方诊断。`}
        />
      ) : null}

      {result && hasValidEvents ? (
        <>
          {result.warnings.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message="已达到处理限制"
              description={
                <ul className={styles.warningList}>
                  {result.warnings.map((warning) => (
                    <li key={warning.code}>{warning.message}</li>
                  ))}
                </ul>
              }
            />
          ) : null}

          <Card size="small" title="2. 测试状态总览">
            <StatCards
              counts={result.summary.counts}
              total={result.summary.tests}
            />
            <div className={styles.parseMeta}>
              有效事件 {result.summary.validEvents.toLocaleString()} 条 ·
              package {result.summary.packages.toLocaleString()} 个 · 已处理{" "}
              {result.summary.processedLines.toLocaleString()} /{" "}
              {result.summary.totalLines.toLocaleString()} 行 · 异常{" "}
              {result.summary.rejectedEvents.toLocaleString()} 行
              {result.summary.truncatedOutputEvents > 0
                ? ` · ${result.summary.truncatedOutputEvents} 段输出被截断`
                : ""}
            </div>
            {result.summary.tests === 0 ? (
              <Alert
                className={styles.innerAlert}
                type="info"
                showIcon
                message="没有测试级事件"
                description="当前只看到包级事件；它们会显示在包摘要中，但不会被误算成测试用例。"
              />
            ) : null}
          </Card>

          <Card
            size="small"
            title="3. 筛选与导出"
            extra={
              <Button size="small" onClick={resetFilters}>
                重置筛选
              </Button>
            }
          >
            <div className={styles.filterBar}>
              <Select
                aria-label="按 package 筛选"
                value={filters.packageName}
                onChange={(value) => updateFilter("packageName", value)}
                options={packageOptions}
                showSearch
                optionFilterProp="label"
                className={styles.packageSelect}
              />
              <Select
                aria-label="按测试状态筛选"
                value={filters.status}
                onChange={(value: StatusFilter) =>
                  updateFilter("status", value)
                }
                className={styles.statusSelect}
                options={Object.entries(STATUS_LABELS).map(
                  ([value, label]) => ({ value, label }),
                )}
              />
              <Input.Search
                aria-label="搜索测试名称或输出"
                allowClear
                value={filters.query}
                onChange={(event) => updateFilter("query", event.target.value)}
                placeholder="搜索 package、Test 或 Output…"
                className={styles.searchInput}
              />
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">
                当前筛选：{filtered.tests.length} 个测试；包级摘要仅随 package
                条件变化。
              </Typography.Text>
              <Space wrap>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={handleExportCsv}
                >
                  测试明细 CSV
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={handleExportJson}
                >
                  完整摘要 JSON
                </Button>
              </Space>
            </div>
          </Card>

          <Card
            size="small"
            title="4. Package 摘要"
            extra={<Tag>{packageRows.length} 个</Tag>}
          >
            <Table<PackageSummary>
              rowKey="name"
              size="small"
              columns={packageColumns}
              dataSource={packageRows}
              pagination={{ pageSize: 8, showSizeChanger: false }}
              locale={{ emptyText: "没有符合 package 条件的包" }}
              expandable={{
                rowExpandable: (pkg) => pkg.outputEvents > 0,
                expandedRowRender: (pkg) => (
                  <div>
                    <OutputPreview
                      output={pkg.output}
                      emptyText="无包级 Output"
                    />
                    {pkg.truncatedOutputEvents > 0 ? (
                      <Typography.Text type="warning">
                        部分包级输出已按长度限制截断。
                      </Typography.Text>
                    ) : null}
                  </div>
                ),
              }}
            />
          </Card>

          <div className={styles.twoColumns}>
            <Card
              size="small"
              title="5. 慢测试排行"
              extra={<Tag>Top {slowest.length}</Tag>}
            >
              {slowest.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="当前筛选没有带有效耗时的测试"
                />
              ) : (
                <ol className={styles.slowList}>
                  {slowest.map((test, index) => (
                    <li key={test.id}>
                      <span className={styles.rank}>{index + 1}</span>
                      <div className={styles.slowMain}>
                        <div
                          className={styles.slowName}
                          title={`${test.packageName} / ${test.name}`}
                        >
                          {test.name}
                        </div>
                        <div className={styles.slowPackage}>
                          {test.packageName}
                        </div>
                      </div>
                      <strong className={styles.slowTime}>
                        {elapsedText(test.elapsed)}
                      </strong>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card
              size="small"
              title="6. 失败用例输出"
              extra={<Tag color="red">{failureTests.length} 个失败</Tag>}
            >
              {failureTests.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="当前筛选没有失败用例"
                />
              ) : (
                <>
                  <div className={styles.failureList}>
                    {visibleFailures.map((test) => (
                      <details className={styles.failure} key={test.id}>
                        <summary>
                          <span className={styles.mono}>{test.name}</span>
                          <span className={styles.failurePackage}>
                            {test.packageName}
                          </span>
                        </summary>
                        <OutputPreview
                          output={test.output}
                          emptyText="该测试没有独立 Output；请展开上方对应 package 查看包级失败输出。"
                        />
                      </details>
                    ))}
                  </div>
                  {failureTests.length > FAILURE_PREVIEW_LIMIT ? (
                    <Alert
                      className={styles.innerAlert}
                      type="info"
                      showIcon
                      message={`仅预览前 ${FAILURE_PREVIEW_LIMIT} 个失败用例；CSV 与筛选测试 JSON 包含全部 ${failureTests.length} 个失败用例。`}
                    />
                  ) : null}
                </>
              )}
            </Card>
          </div>

          <Card
            size="small"
            title="7. 测试明细"
            extra={<Tag>{filtered.tests.length} 条</Tag>}
          >
            <Table<TestCase>
              rowKey="id"
              size="small"
              columns={testColumns}
              dataSource={filtered.tests}
              pagination={{
                pageSize: 20,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50, 100],
                showTotal: (total) => `共 ${total} 条`,
              }}
              locale={{
                emptyText: "没有符合当前筛选条件的测试；可重置筛选后查看全部",
              }}
              expandable={{
                rowExpandable: (test) => test.outputEvents > 0,
                expandedRowRender: (test) => (
                  <div>
                    <OutputPreview
                      output={test.output}
                      emptyText="无测试 Output"
                    />
                    {test.truncatedOutputEvents > 0 ? (
                      <Typography.Text type="warning">
                        部分输出已按长度限制截断。
                      </Typography.Text>
                    ) : null}
                  </div>
                ),
              }}
            />
          </Card>
        </>
      ) : null}

      <Diagnostics diagnostics={result?.diagnostics ?? []} />
      {result && result.summary.diagnosticCount > result.diagnostics.length ? (
        <Typography.Text type="secondary" className={styles.footerHint}>
          共记录 {result.summary.diagnosticCount} 条异常，当前仅展示前{" "}
          {result.diagnostics.length} 条； 异常行不会中断其他有效事件的解析。
        </Typography.Text>
      ) : null}
    </div>
  );
}
