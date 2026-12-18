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
  FileTextOutlined,
  SearchOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useI18n } from "@/lib/i18n";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_FILTERS,
  DEFAULT_SAMPLE_INPUT,
  JSTACK_LIMITS,
  MAX_RENDERED_THREADS,
  PARSE_DEBOUNCE_MS,
  STATE_COLORS,
  STATE_ORDER,
  THREAD_PAGE_SIZE,
} from "./constants";
import { buildCsvExport, buildJsonExport } from "./utils/exporters";
import { filterThreads, parseJstackThreadDump } from "./utils/parser";
import type {
  LockAction,
  ParseWarning,
  StateFilter,
  ThreadFilters,
  ThreadInfo,
  ThreadState,
} from "./utils/types";
import { toolText } from "./i18n";
import type { ToolMessageKey } from "./i18n";
import styles from "./index.module.css";

const STATE_HINT_KEYS: Record<ThreadState, ToolMessageKey> = {
  NEW: "stateNEW",
  RUNNABLE: "stateRUNNABLE",
  BLOCKED: "stateBLOCKED",
  WAITING: "stateWAITING",
  TIMED_WAITING: "stateTIMED_WAITING",
  TERMINATED: "stateTERMINATED",
  UNKNOWN: "stateUNKNOWN",
};

const LOCK_LABEL_KEYS: Record<LockAction, ToolMessageKey> = {
  waiting_to_lock: "lockWaitingToLock",
  parking_to_wait_for: "lockParkingToWaitFor",
  waiting_on: "lockWaitingOn",
  locked: "lockLocked",
};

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

function warningMessage(
  language: Parameters<typeof toolText>[0],
  warning: ParseWarning,
): string {
  switch (warning.code) {
    case "input-limit":
      return toolText(language, "inputLimit", { limit: warning.limit ?? 0 });
    case "thread-limit":
      return toolText(language, "threadLimit", { limit: warning.limit ?? 0 });
    case "frame-limit":
      return toolText(language, "frameLimit", { limit: warning.limit ?? 0 });
    case "frame-chars":
      return toolText(language, "frameChars");
    case "header-chars":
      return toolText(language, "headerChars");
    case "preamble-limit":
      return toolText(language, "preambleLimit", {
        limit: warning.limit ?? 0,
      });
  }
}

function ThreadDetail({
  thread,
  language,
}: {
  thread: ThreadInfo;
  language: Parameters<typeof toolText>[0];
}) {
  const t = (key: ToolMessageKey, params: Record<string, string | number> = {}) =>
    toolText(language, key, params);

  return (
    <div className={styles.detail}>
      <pre className={styles.rawHeader}>{thread.rawHeader}</pre>

      <section>
        <div className={styles.detailSectionTitle}>
          {t("lockObjects")}
          <Tag>{thread.locks.length}</Tag>
        </div>
        {thread.locks.length === 0 ? (
          <div className={styles.emptyDetail}>{t("noLocks")}</div>
        ) : (
          <ul className={styles.lockList}>
            {thread.locks.map((lock, index) => (
              <li
                className={styles.lockItem}
                key={`${lock.line}-${lock.action}-${index}`}
                data-action={lock.action}
              >
                <Tag color={lock.action === "locked" ? "green" : "orange"}>
                  {t(LOCK_LABEL_KEYS[lock.action])}
                </Tag>
                <span className={styles.lockObject}>
                  {lock.objectClass || t("lockObjectUnknown")}
                  {lock.objectId ? ` <${lock.objectId}>` : ""}
                </span>
                <span className={styles.metaText}>{lock.raw}</span>
                <span className={styles.lockLine}>{t("lockLine", { line: lock.line })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className={styles.detailSectionTitle}>
          {t("stackFrames")}
          <Tag>{thread.frames.length}</Tag>
          {thread.truncated ? <Tag color="red">{t("truncated")}</Tag> : null}
        </div>
        {thread.frames.length === 0 ? (
          <div className={styles.emptyDetail}>{t("noFrames")}</div>
        ) : (
          <ol className={styles.frameList}>
            {thread.frames.map((frame) => (
              <li className={styles.frameItem} key={`${frame.line}-${frame.text}`}>
                <span className={styles.frameLine}>{frame.line}</span>
                <span className={styles.frameText}>{frame.text}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export default function JstackThreadSummary({
  defaultInput,
}: ToolComponentProps) {
  const { language } = useI18n();
  const t = (key: ToolMessageKey, params: Record<string, string | number> = {}) =>
    toolText(language, key, params);
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [parsedInput, setParsedInput] = useState<string | null>(null);
  const [result, setResult] = useState<ReturnType<
    typeof parseJstackThreadDump
  > | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [fileTruncated, setFileTruncated] = useState(false);
  const [filters, setFilters] = useState<ThreadFilters>({ ...DEFAULT_FILTERS });
  const [page, setPage] = useState(1);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileReadIdRef = useRef(0);

  useEffect(() => {
    if (input.trim() === "") {
      setResult(null);
      setParsedInput(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    const timer = window.setTimeout(() => {
      const parsed = parseJstackThreadDump(input);
      setResult(parsed);
      setParsedInput(input);
      setIsParsing(false);
    }, PARSE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [input]);

  const currentResult = parsedInput === input ? result : null;
  const filteredThreads = useMemo(
    () => (currentResult ? filterThreads(currentResult.threads, filters) : []),
    [currentResult, filters],
  );
  const visibleThreads = filteredThreads.slice(0, MAX_RENDERED_THREADS);

  useEffect(() => {
    setPage(1);
  }, [filters, parsedInput]);

  const stateOptions = STATE_ORDER.map((state) => ({
    value: state,
    label: `${state} (${currentResult?.stats.stateCounts[state] ?? 0})`,
  }));

  const columns: TableColumnsType<ThreadInfo> = [
    {
      title: t("columnThread"),
      dataIndex: "name",
      key: "name",
      width: 280,
      render: (_, thread) => (
        <div>
          <div className={styles.threadName}>{thread.name || t("unknown")}</div>
          <div className={styles.threadSubline}>
            <span className={styles.metaText}>#{thread.index}</span>
            <span className={styles.metaText}>
              {t("threadLine", { line: thread.startLine })}
            </span>
            {thread.truncated ? <Tag color="red">{t("truncated")}</Tag> : null}
          </div>
        </div>
      ),
    },
    {
      title: t("columnState"),
      dataIndex: "state",
      key: "state",
      width: 190,
      render: (_, thread) => (
        <Space size={4} direction="vertical" align="start">
          <Tag color={STATE_COLORS[thread.state]}>{thread.state}</Tag>
          {thread.stateDetail ? (
            <span className={styles.metaText}>{thread.stateDetail}</span>
          ) : null}
        </Space>
      ),
    },
    {
      title: t("columnDaemon"),
      dataIndex: "daemon",
      key: "daemon",
      width: 90,
      render: (daemon: ThreadInfo["daemon"]) =>
        daemon === null ? "—" : daemon ? t("yes") : t("no"),
    },
    {
      title: t("columnPriority"),
      key: "priority",
      width: 130,
      render: (_, thread) => (
        <span className={styles.mono}>
          {thread.priority ?? "—"} / {thread.osPriority ?? "—"}
        </span>
      ),
    },
    {
      title: t("columnIds"),
      key: "ids",
      width: 190,
      render: (_, thread) => (
        <div className={`${styles.mono} ${styles.idText}`}>
          <div>tid: {thread.tid ?? "—"}</div>
          <div>nid: {thread.nid ?? "—"}</div>
        </div>
      ),
    },
    {
      title: t("columnLocks"),
      dataIndex: "locks",
      key: "locks",
      width: 90,
      render: (_, thread) => {
        const waiting = thread.locks.some((lock) => lock.action !== "locked");
        return (
          <Tag color={waiting ? "orange" : thread.locks.length ? "green" : "default"}>
            {thread.locks.length}
          </Tag>
        );
      },
    },
    {
      title: t("columnFrames"),
      dataIndex: "frames",
      key: "frames",
      width: 80,
      render: (frames: ThreadInfo["frames"]) => frames.length,
    },
  ];

  const updateInput = (value: string) => {
    setFileTruncated(false);
    setInput(value);
  };

  const handleFile = async (file: File) => {
    const readId = fileReadIdRef.current + 1;
    fileReadIdRef.current = readId;
    try {
      const oversized = file.size > JSTACK_LIMITS.maxInputChars;
      const bytesToRead = oversized ? JSTACK_LIMITS.maxInputChars : file.size;
      const text = await file.slice(0, bytesToRead).text();
      if (readId !== fileReadIdRef.current) return;
      setFileTruncated(oversized || text.length > JSTACK_LIMITS.maxInputChars);
      setInput(text.slice(0, JSTACK_LIMITS.maxInputChars));
    } catch {
      if (readId === fileReadIdRef.current) {
        messageApi.error(t("readFileFailed"));
      }
    }
  };

  const handleExport = (format: "json" | "csv") => {
    if (!currentResult || filteredThreads.length === 0) {
      messageApi.warning(t("exportEmpty"));
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    if (format === "json") {
      downloadFile(
        buildJsonExport(currentResult, filteredThreads),
        `jstack-threads-${stamp}.json`,
        "application/json;charset=utf-8",
      );
    } else {
      downloadFile(
        buildCsvExport(filteredThreads),
        `jstack-threads-${stamp}.csv`,
        "text/csv;charset=utf-8",
      );
    }
  };

  const formatLabel =
    currentResult?.format === "jcmd"
      ? t("formatJcmd")
      : currentResult?.format === "jstack"
        ? t("formatJstack")
        : t("formatUnknown");

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph className={styles.intro}>
        {t("intro")}
      </Typography.Paragraph>

      <Card size="small" title={t("inputTitle")}>
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            className={styles.fileInput}
            type="file"
            accept=".txt,.log,.dump,.tdump,.jstack,.out,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = "";
            }}
          />
          <Button
            icon={<UploadOutlined />}
            onClick={() => fileInputRef.current?.click()}
          >
            {t("upload")}
          </Button>
          <Button
            icon={<FileTextOutlined />}
            onClick={() => updateInput(DEFAULT_SAMPLE_INPUT)}
          >
            {t("sample")}
          </Button>
          <Button
            icon={<ClearOutlined />}
            disabled={input.length === 0}
            onClick={() => updateInput("")}
          >
            {t("clear")}
          </Button>
          <span className={styles.limitHint}>
            {t("inputExtra", { limit: JSTACK_LIMITS.maxInputChars.toLocaleString() })}
          </span>
        </div>
        <Input.TextArea
          className={styles.editor}
          value={input}
          onChange={(event) => updateInput(event.target.value)}
          placeholder={t("placeholder")}
          autoSize={{ minRows: 10, maxRows: 24 }}
          spellCheck={false}
          aria-label={t("inputTitle")}
        />
      </Card>

      {fileTruncated ? (
        <Alert
          type="warning"
          showIcon
          message={t("fileTruncated", { limit: JSTACK_LIMITS.maxInputChars })}
        />
      ) : null}

      {isParsing && input.trim() !== "" ? (
        <div className={styles.parsing}>
          <Spin size="small" />
          {t("parsing")}
        </div>
      ) : null}

      {!isParsing && currentResult && currentResult.warnings.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={t("warningsTitle")}
          description={
            <ul className={styles.warningList}>
              {currentResult.warnings.map((warning) => (
                <li key={warning.code}>{warningMessage(language, warning)}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      {!isParsing && currentResult?.hasThreads ? (
        <>
          <div className={styles.statsGrid}>
            <button
              type="button"
              className={styles.statCard}
              data-active={filters.state === "all"}
              onClick={() => setFilters((previous) => ({ ...previous, state: "all" }))}
            >
              <span>{t("statsTotal")}</span>
              <strong>{currentResult.stats.totalThreads}</strong>
            </button>
            {STATE_ORDER.map((state) => (
              <button
                type="button"
                key={state}
                className={styles.statCard}
                data-active={filters.state === state}
                data-tone={state === "BLOCKED" ? "error" : state === "WAITING" ? "warning" : undefined}
                onClick={() =>
                  setFilters((previous) => ({
                    ...previous,
                    state: previous.state === state ? "all" : state,
                  }))
                }
              >
                <span>{state}</span>
                <strong>{currentResult.stats.stateCounts[state]}</strong>
              </button>
            ))}
          </div>

          <div className={styles.metaText}>
            <Tag>{formatLabel}</Tag>
            {t("statsFrames", {
              count: currentResult.stats.totalFrames,
              locks: currentResult.stats.lockReferences,
            })}
            {" · "}
            {t("statsDaemon")}: {currentResult.stats.daemonThreads}
            {" · "}
            {t("statsLocks")}: {currentResult.stats.threadsWithLocks}
          </div>

          {filters.state !== "all" ? (
            <div className={styles.stateHint}>
              {filters.state}: {t(STATE_HINT_KEYS[filters.state])}
            </div>
          ) : null}

          <Card size="small">
            <div className={styles.toolbar}>
              <Input
                className={styles.searchInput}
                prefix={<SearchOutlined />}
                allowClear
                value={filters.query}
                onChange={(event) =>
                  setFilters((previous) => ({ ...previous, query: event.target.value }))
                }
                placeholder={t("searchPlaceholder")}
              />
              <Select<StateFilter>
                className={styles.stateSelect}
                value={filters.state}
                onChange={(state) => setFilters((previous) => ({ ...previous, state }))}
                options={[{ value: "all", label: t("allStates") }, ...stateOptions]}
                aria-label={t("allStates")}
              />
              <Select
                className={styles.lockSelect}
                value={filters.lock}
                onChange={(lock) => setFilters((previous) => ({ ...previous, lock }))}
                options={[
                  { value: "all", label: t("allLocks") },
                  { value: "with-locks", label: t("withLocks") },
                  { value: "blocked-on-lock", label: t("blockedOnLock") },
                ]}
                aria-label={t("allLocks")}
              />
            </div>

            <div className={styles.exportBar}>
              <span className={styles.exportHint}>{t("exportHint")}</span>
              <Button
                icon={<DownloadOutlined />}
                onClick={() => handleExport("json")}
              >
                {t("exportJson")}
              </Button>
              <Button
                icon={<DownloadOutlined />}
                onClick={() => handleExport("csv")}
              >
                {t("exportCsv")}
              </Button>
            </div>

            <div className={styles.metaText}>
              {t("resultCount", {
                shown: visibleThreads.length,
                matched: filteredThreads.length,
                total: currentResult.stats.totalThreads,
              })}
            </div>

            {filteredThreads.length > MAX_RENDERED_THREADS ? (
              <Alert
                style={{ marginTop: 10 }}
                type="info"
                showIcon
                message={t("renderLimit", {
                  limit: MAX_RENDERED_THREADS,
                  matched: filteredThreads.length,
                })}
              />
            ) : null}

            <Table<ThreadInfo>
              style={{ marginTop: 10 }}
              size="small"
              rowKey="id"
              columns={columns}
              dataSource={visibleThreads}
              scroll={{ x: 1050 }}
              pagination={{
                current: page,
                pageSize: THREAD_PAGE_SIZE,
                showSizeChanger: false,
                showTotal: (count) => t("totalRows", { count }),
                onChange: setPage,
              }}
              locale={{
                emptyText: <Empty description={t("noMatches")} />,
              }}
              expandable={{
                expandedRowRender: (thread) => (
                  <ThreadDetail thread={thread} language={language} />
                ),
                rowExpandable: () => true,
              }}
            />
          </Card>
        </>
      ) : null}

      {!isParsing && currentResult && !currentResult.hasThreads ? (
        <Card>
          <Empty
            description={
              <>
                <div>{t("noThreadsTitle")}</div>
                <Typography.Paragraph className={styles.metaText}>
                  {t("noThreadsDescription")}
                </Typography.Paragraph>
              </>
            }
          />
        </Card>
      ) : null}

      {!isParsing && !currentResult && input.trim() === "" ? (
        <Card>
          <Empty
            description={
              <>
                <div>{t("emptyTitle")}</div>
                <Typography.Paragraph className={styles.metaText}>
                  {t("emptyDescription")}
                </Typography.Paragraph>
              </>
            }
          />
        </Card>
      ) : null}
    </div>
  );
}

export { SAMPLE_JCMD_PRINT, SAMPLE_JSTACK_DUMP } from "./constants";
