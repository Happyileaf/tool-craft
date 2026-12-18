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
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useI18n } from "@/lib/i18n";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_FILTERS,
  DETAIL_PAGE_SIZE,
  SAMPLE_INPUT,
  TSC_LIMITS,
} from "./constants";
import { diagnosticsToCsv, diagnosticsToJson } from "./utils/exporters";
import { filterDiagnostics, parseTscDiagnostics } from "./utils/parser";
import type {
  AggregateRow,
  ParseResult,
  TscDiagnostic,
  TscFilters,
  WorkerResponse,
} from "./utils/types";
import { getToolMessages, warningText } from "./i18n";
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

function firstLine(message: string): string {
  return message.split("\n", 1)[0] ?? message;
}

export default function TscDiagnosticSummary({
  defaultInput,
}: ToolComponentProps) {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = useState(defaultInput ?? SAMPLE_INPUT);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [workerFallback, setWorkerFallback] = useState(false);
  const [fileTruncated, setFileTruncated] = useState(false);
  const [filters, setFilters] = useState<TscFilters>({ ...DEFAULT_FILTERS });
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (input.trim() === "") {
      setResult(null);
      setParseError(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    setParseError(null);
    let disposed = false;
    let worker: Worker | null = null;

    const parseOnMainThread = () => {
      try {
        setWorkerFallback(true);
        const parsed = parseTscDiagnostics(input);
        if (disposed) return;
        setResult(parsed);
        setParseError(null);
      } catch (error) {
        if (!disposed) {
          setParseError(
            error instanceof Error ? error.message : text.unknownParseError,
          );
        }
      } finally {
        if (!disposed) setIsParsing(false);
      }
    };

    const finish = (response: WorkerResponse) => {
      if (disposed || response.id !== requestId) return;
      if (response.error) {
        worker?.terminate();
        worker = null;
        parseOnMainThread();
        return;
      }
      if (response.result) setResult(response.result);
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
          parseOnMainThread();
        };
        worker.postMessage({ id: requestId, input });
      } catch {
        worker?.terminate();
        worker = null;
        if (!disposed) parseOnMainThread();
      }
    }, 140);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input, text.unknownParseError]);

  useEffect(() => () => {
    fileReadIdRef.current += 1;
  }, []);

  useEffect(() => {
    if (!result) return;
    setFilters((current) => {
      let next = current;
      if (
        current.code !== "all" &&
        !result.codeGroups.some((group) => group.key === current.code)
      ) {
        next = { ...next, code: "all" };
      }
      if (
        current.file !== "all" &&
        !result.fileGroups.some((group) => group.key === current.file)
      ) {
        next = { ...next, file: "all" };
      }
      return next === current ? current : next;
    });
  }, [result]);

  const filtered = useMemo(
    () => filterDiagnostics(result?.diagnostics ?? [], filters),
    [result, filters],
  );

  const resetFilters = () => setFilters({ ...DEFAULT_FILTERS });

  const updateFilter = <K extends keyof TscFilters>(
    key: K,
    value: TscFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const replaceInput = (nextInput: string) => {
    fileReadIdRef.current += 1;
    setInput(nextInput);
    setFileTruncated(false);
    resetFilters();
  };

  const readFile = async (file: File | undefined) => {
    const readId = ++fileReadIdRef.current;
    if (!file) return;
    try {
      const oversized = file.size > TSC_LIMITS.maxInputChars;
      const readable = oversized
        ? file.slice(0, TSC_LIMITS.maxInputChars)
        : file;
      const nextInput = await readable.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(nextInput);
      setFileTruncated(oversized);
      resetFilters();
    } catch {
      if (readId !== fileReadIdRef.current) return;
      messageApi.error(text.fileReadFailed);
    }
  };

  const jsonForExport = () => {
    if (!result) return "";
    return diagnosticsToJson(result, filters, filtered.diagnostics);
  };

  const handleCopyJson = async () => {
    if (!result || filtered.diagnostics.length === 0) return;
    try {
      await navigator.clipboard.writeText(jsonForExport());
      messageApi.success(text.copySuccess);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const handleExportCsv = () => {
    if (!result || filtered.diagnostics.length === 0) return;
    downloadFile(
      `\uFEFF${diagnosticsToCsv(filtered.diagnostics)}`,
      "tsc-diagnostics.csv",
      "text/csv;charset=utf-8",
    );
    messageApi.success(text.exportSuccess(filtered.diagnostics.length));
  };

  const codeOptions = [
    { value: "all", label: text.codeAll },
    ...(result?.codeGroups ?? []).map((group) => ({
      value: group.key,
      label: group.key,
    })),
  ];
  const fileOptions = [
    { value: "all", label: text.fileAll },
    ...(result?.fileGroups ?? []).map((group) => ({
      value: group.key,
      label: group.key === "" ? text.globalFile : group.key,
    })),
  ];
  const severityOptions = [
    { value: "all", label: text.severityAll },
    { value: "error", label: "error" },
    { value: "warning", label: "warning" },
  ];

  const aggregateColumns = (
    kind: "code" | "file",
  ): TableColumnsType<AggregateRow> => [
    {
      title: kind === "code" ? text.columnCode : text.columnFile,
      dataIndex: "key",
      ellipsis: true,
      render: (key: string) =>
        kind === "file" ? (
          <span className={styles.mono} title={key || text.globalFile}>
            {key || text.globalFile}
          </span>
        ) : (
          <Tag className={styles.codeTag}>{key}</Tag>
        ),
    },
    {
      title: text.columnTotal,
      dataIndex: "total",
      width: 76,
      sorter: (a, b) => a.total - b.total,
      defaultSortOrder: "descend",
    },
    {
      title: text.columnErrors,
      dataIndex: "error",
      width: 76,
      render: (count: number) => (
        <span className={styles.errorText}>{count}</span>
      ),
    },
    {
      title: text.columnWarnings,
      dataIndex: "warning",
      width: 84,
      render: (count: number) => (
        <span className={styles.warningText}>{count}</span>
      ),
    },
    {
      title: text.columnAction,
      width: 82,
      render: (_, row) => (
        <Button
          type="link"
          size="small"
          onClick={() => updateFilter(kind, row.key)}
        >
          {text.filterBy}
        </Button>
      ),
    },
  ];

  const detailColumns: TableColumnsType<TscDiagnostic> = [
    {
      title: text.columnSeverity,
      dataIndex: "severity",
      width: 100,
      render: (severity: TscDiagnostic["severity"]) => (
        <Tag color={severity === "error" ? "red" : "orange"}>{severity}</Tag>
      ),
    },
    {
      title: text.columnCode,
      dataIndex: "code",
      width: 112,
      render: (code: string) => <Tag>{code}</Tag>,
    },
    {
      title: text.columnLocation,
      width: 280,
      ellipsis: true,
      render: (_, diagnostic) => {
        if (!diagnostic.file) {
          return (
            <Typography.Text type="secondary">
              {text.noLocation}
            </Typography.Text>
          );
        }
        const position =
          diagnostic.line === null
            ? ""
            : `(${diagnostic.line}${diagnostic.column === null ? "" : `,${diagnostic.column}`})`;
        const location = `${diagnostic.file}${position}`;
        return (
          <span className={styles.mono} title={location}>
            {location}
          </span>
        );
      },
    },
    {
      title: text.columnMessage,
      dataIndex: "message",
      ellipsis: true,
      render: (messageValue: string, diagnostic) => (
        <span title={messageValue}>
          <span className={styles.messageFirstLine}>
            {firstLine(messageValue)}
          </span>
          {diagnostic.truncated ? (
            <Tag color="orange" className={styles.truncatedTag}>
              {text.truncated}
            </Tag>
          ) : null}
        </span>
      ),
    },
    {
      title: text.columnStartLine,
      dataIndex: "startLine",
      width: 88,
    },
  ];

  const warningDescriptions = result?.warnings
    .map((warning) => warningText(warning, text))
    .filter((item): item is string => item !== null);

  const stats = result
    ? [
        { label: text.total, value: result.summary.diagnosticCount, tone: "total" },
        { label: text.errors, value: result.summary.counts.error, tone: "error" },
        { label: text.warningsCount, value: result.summary.counts.warning, tone: "warning" },
        { label: text.files, value: result.summary.fileCount, tone: "files" },
        { label: text.ignored, value: result.summary.unrecognizedLines, tone: "ignored" },
      ]
    : [];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph type="secondary" className={styles.intro}>
        {text.intro}
      </Typography.Paragraph>

      <Card
        size="small"
        title={text.inputTitle}
        extra={<span className={styles.privacy}>{text.inputExtra}</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.log,.out,.tsbuildinfo,text/plain"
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
            {text.openLog}
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => replaceInput(SAMPLE_INPUT)}
          >
            {text.loadSample}
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input === ""}
            onClick={() => replaceInput("")}
          >
            {text.clear}
          </Button>
          <span className={styles.limitHint}>
            {text.inputLimit(TSC_LIMITS.maxInputChars, TSC_LIMITS.maxLines)}
          </span>
        </div>
        <Input.TextArea
          aria-label={text.inputAria}
          value={input}
          onChange={(event) => {
            fileReadIdRef.current += 1;
            setInput(event.target.value);
            setFileTruncated(false);
          }}
          placeholder={text.inputPlaceholder}
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          className={styles.editor}
        />
        <Typography.Text type="secondary" className={styles.privacyNote}>
          {text.privacy}
        </Typography.Text>
      </Card>

      {isParsing ? (
        <div className={styles.parsing}>
          <Spin size="small" />
          <Typography.Text type="secondary">{text.parsing}</Typography.Text>
        </div>
      ) : null}
      {workerFallback ? (
        <Alert type="info" showIcon message={text.workerFallback} />
      ) : null}
      {parseError ? (
        <Alert
          type="error"
          showIcon
          message={text.parseErrorTitle}
          description={parseError}
        />
      ) : null}

      {fileTruncated ? (
        <Alert
          type="warning"
          showIcon
          message={text.fileTruncated(TSC_LIMITS.maxInputChars)}
        />
      ) : null}
      {warningDescriptions && warningDescriptions.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={text.warningTitle}
          description={
            <ul className={styles.warningList}>
              {warningDescriptions.map((description) => (
                <li key={description}>{description}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      {input.trim() === "" ? (
        <Alert
          type="info"
          showIcon
          message={text.emptyTitle}
          description={text.emptyDescription}
        />
      ) : null}

      {result && !result.hasDiagnostics && input.trim() !== "" ? (
        <Alert
          type="warning"
          showIcon
          message={text.noDiagnosticsTitle}
          description={text.noDiagnosticsDescription}
        />
      ) : null}

      {result?.hasDiagnostics ? (
        <>
          <Card size="small" title={text.overviewTitle}>
            <div className={styles.statsGrid}>
              {stats.map((item) => (
                <div
                  className={styles.statCard}
                  key={item.label}
                  data-tone={item.tone}
                >
                  <span>{item.label}</span>
                  <strong>{item.value.toLocaleString()}</strong>
                </div>
              ))}
            </div>
            <div className={styles.parseMeta}>
              {text.parseMeta(
                result.summary.processedLines,
                result.summary.totalLines,
                result.summary.recognizedLines,
              )}
            </div>
          </Card>

          <Card
            size="small"
            title={text.filterTitle}
            extra={
              <Button size="small" onClick={resetFilters}>
                {text.resetFilters}
              </Button>
            }
          >
            <div className={styles.filterBar}>
              <Select
                aria-label={text.codeLabel}
                value={filters.code}
                onChange={(value) => updateFilter("code", value)}
                options={codeOptions}
                showSearch
                optionFilterProp="label"
                className={styles.codeSelect}
              />
              <Select
                aria-label={text.fileLabel}
                value={filters.file}
                onChange={(value) => updateFilter("file", value)}
                options={fileOptions}
                showSearch
                optionFilterProp="label"
                className={styles.fileSelect}
              />
              <Select
                aria-label={text.severityLabel}
                value={filters.severity}
                onChange={(value) => updateFilter("severity", value)}
                options={severityOptions}
                className={styles.severitySelect}
              />
              <Input.Search
                aria-label={text.searchLabel}
                allowClear
                value={filters.query}
                onChange={(event) => updateFilter("query", event.target.value)}
                placeholder={text.searchPlaceholder}
                className={styles.searchInput}
              />
            </div>
            <div className={styles.exportBar}>
              <Typography.Text type="secondary">
                {text.filteredSummary(
                  filtered.diagnostics.length,
                  filtered.counts.error,
                  filtered.counts.warning,
                )}
              </Typography.Text>
              <Space wrap>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  disabled={filtered.diagnostics.length === 0}
                  onClick={() => void handleCopyJson()}
                >
                  {text.copyJson}
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  disabled={filtered.diagnostics.length === 0}
                  onClick={handleExportCsv}
                >
                  {text.exportCsv}
                </Button>
              </Space>
            </div>
          </Card>

          <div className={styles.twoColumns}>
            <Card
              size="small"
              title={text.codeGroupsTitle}
              extra={<Tag>{text.groupCount(result.codeGroups.length)}</Tag>}
            >
              <Table<AggregateRow>
                rowKey="key"
                size="small"
                columns={aggregateColumns("code")}
                dataSource={result.codeGroups}
                pagination={{
                  pageSize: 8,
                  showSizeChanger: false,
                  showTotal: (total) => text.groupTotal(total),
                }}
                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
              />
            </Card>
            <Card
              size="small"
              title={text.fileGroupsTitle}
              extra={<Tag>{text.groupCount(result.fileGroups.length)}</Tag>}
            >
              <Table<AggregateRow>
                rowKey="key"
                size="small"
                columns={aggregateColumns("file")}
                dataSource={result.fileGroups}
                pagination={{
                  pageSize: 8,
                  showSizeChanger: false,
                  showTotal: (total) => text.groupTotal(total),
                }}
                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
              />
            </Card>
          </div>

          <Card
            size="small"
            title={text.detailsTitle}
            extra={
              <Tag>
                {text.detailsCount(
                  filtered.diagnostics.length,
                  result.diagnostics.length,
                )}
              </Tag>
            }
          >
            <Table<TscDiagnostic>
              rowKey="id"
              size="small"
              columns={detailColumns}
              dataSource={filtered.diagnostics}
              scroll={{ x: 820 }}
              pagination={{
                pageSize: DETAIL_PAGE_SIZE,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50, 100],
                showTotal: (total) => text.detailTotal(total),
              }}
              locale={{ emptyText: text.noFiltered }}
              expandable={{
                expandedRowRender: (diagnostic) => (
                  <div>
                    <Typography.Text type="secondary">
                      {text.rawTitle}
                    </Typography.Text>
                    <pre className={styles.rawPre}>{diagnostic.raw}</pre>
                  </div>
                ),
              }}
            />
          </Card>
        </>
      ) : null}

      {result && result.unrecognizedExamples.length > 0 ? (
        <Card
          size="small"
          title={text.unrecognizedTitle}
          extra={
            <span className={styles.parseMeta}>
              {text.unrecognizedMeta(
                result.summary.unrecognizedLines,
                result.unrecognizedExamples.length,
              )}
            </span>
          }
        >
          <div className={styles.unrecognizedList}>
            {result.unrecognizedExamples.map((example) => (
              <details
                key={`${example.line}-${example.raw.slice(0, 12)}`}
                className={styles.unrecognizedItem}
              >
                <summary>
                  <Tag>{text.lineNumber(example.line)}</Tag>
                  <span className={styles.mono}>{firstLine(example.raw)}</span>
                </summary>
                <pre className={styles.rawPre}>{example.raw}</pre>
              </details>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
