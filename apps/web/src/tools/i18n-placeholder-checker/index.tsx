"use client";

import React from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
  type TableColumnsType,
} from "antd";
import {
  ClearOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import { copyToClipboard } from "@/lib/utils";
import {
  MAX_LANGUAGES,
  createJsonReport,
  createTextReport,
  formatPlaceholder,
  analyzeMessages,
  type I18nIssue,
  type LanguageAnalysis,
  type MessageKeyAnalysis,
} from "./checker";
import {
  DEFAULT_SAMPLE_INPUT,
  DEFAULT_ZH_CN_SAMPLE,
  LANGUAGE_SUGGESTIONS,
} from "./constants";
import styles from "./index.module.css";

interface TargetEditor {
  id: string;
  code: string;
  text: string;
}

interface KeyRow {
  key: string;
  pointer: string;
  cells: Array<MessageKeyAnalysis | null>;
}

type SeverityFilter = "all" | I18nIssue["severity"];

const SEVERITY_LABELS: Record<I18nIssue["severity"], string> = {
  error: "错误",
  warning: "警告",
  info: "提示",
};

const SEVERITY_COLORS: Record<I18nIssue["severity"], string> = {
  error: "red",
  warning: "gold",
  info: "blue",
};

function downloadReport(content: string, extension: "txt" | "json"): void {
  const blob = new Blob([content], {
    type:
      extension === "json"
        ? "application/json;charset=utf-8"
        : "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `i18n-placeholder-report.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function languageStatus(language: LanguageAnalysis): string {
  if (language.parseStatus === "empty") {
    return "等待输入";
  }
  if (language.parseStatus === "error") {
    return "JSON 或顶层结构有误";
  }
  return `${language.keyCount} 个键 · ${language.placeholderCount} 个占位符`;
}

const I18nPlaceholderChecker: React.FC<ToolComponentProps> = ({
  defaultInput,
}) => {
  const [baselineCode, setBaselineCode] = React.useState("en-US");
  const [baselineText, setBaselineText] = React.useState(
    defaultInput ?? DEFAULT_SAMPLE_INPUT,
  );
  const [targets, setTargets] = React.useState<TargetEditor[]>([
    { id: "target-1", code: "zh-CN", text: DEFAULT_ZH_CN_SAMPLE },
  ]);
  const nextTargetId = React.useRef(2);
  const [severity, setSeverity] = React.useState<SeverityFilter>("all");
  const [languageFilter, setLanguageFilter] = React.useState("all");
  const [search, setSearch] = React.useState("");

  const report = React.useMemo(
    () =>
      analyzeMessages({
        baselineLanguage: baselineCode,
        baselineText,
        comparisons: targets.map((target) => ({
          language: target.code,
          text: target.text,
        })),
      }),
    [baselineCode, baselineText, targets],
  );

  const invalidTargetIds = React.useMemo(() => {
    const invalid = new Set<string>();
    const seen = new Set<string>();
    if (baselineCode.trim()) {
      seen.add(baselineCode.trim().toLowerCase());
    }
    for (const target of targets) {
      const code = target.code.trim().toLowerCase();
      if (!code || seen.has(code)) {
        invalid.add(target.id);
      }
      if (code) {
        seen.add(code);
      }
    }
    return invalid;
  }, [baselineCode, targets]);

  const updateTarget = (
    id: string,
    patch: Partial<Omit<TargetEditor, "id">>,
  ) => {
    setTargets((current) =>
      current.map((target) =>
        target.id === id ? { ...target, ...patch } : target,
      ),
    );
  };

  const addTarget = () => {
    if (targets.length >= MAX_LANGUAGES - 1) {
      return;
    }
    const id = `target-${nextTargetId.current}`;
    nextTargetId.current += 1;
    const used = new Set([
      baselineCode.trim().toLowerCase(),
      ...targets.map((item) => item.code.trim().toLowerCase()),
    ]);
    const suggestion =
      LANGUAGE_SUGGESTIONS.find((code) => !used.has(code.toLowerCase())) ?? "";
    setTargets((current) => [...current, { id, code: suggestion, text: "" }]);
  };

  const removeTarget = (id: string) => {
    setTargets((current) =>
      current.length > 1 ? current.filter((item) => item.id !== id) : current,
    );
  };

  const loadSample = () => {
    setBaselineCode("en-US");
    setBaselineText(DEFAULT_SAMPLE_INPUT);
    setTargets([
      { id: "target-sample", code: "zh-CN", text: DEFAULT_ZH_CN_SAMPLE },
    ]);
    setLanguageFilter("all");
    setSeverity("all");
    setSearch("");
  };

  const clearInputs = () => {
    setBaselineText("");
    setTargets((current) => current.map((target) => ({ ...target, text: "" })));
  };

  const copyReport = async (format: "text" | "json") => {
    const content =
      format === "text" ? createTextReport(report) : createJsonReport(report);
    try {
      await copyToClipboard(content);
      message.success(`已复制${format === "text" ? "文本" : " JSON"}报告`);
    } catch {
      message.error("复制失败，请手动选择并复制报告");
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filteredIssues = React.useMemo(
    () =>
      report.issues.filter((issue) => {
        if (severity !== "all" && issue.severity !== severity) {
          return false;
        }
        if (languageFilter !== "all" && issue.language !== languageFilter) {
          return false;
        }
        if (!normalizedSearch) {
          return true;
        }
        return [
          issue.language,
          issue.key,
          issue.pointer,
          issue.code,
          issue.message,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      }),
    [languageFilter, normalizedSearch, report.issues, severity],
  );

  const visibleLanguageIndexes = React.useMemo(
    () =>
      report.languages.flatMap((language, index) =>
        languageFilter === "all" || language.language === languageFilter
          ? [index]
          : [],
      ),
    [languageFilter, report.languages],
  );

  const keyMaps = React.useMemo(
    () =>
      report.languages.map(
        (language) => new Map(language.keys.map((key) => [key.key, key])),
      ),
    [report.languages],
  );

  const keyRows = React.useMemo<KeyRow[]>(() => {
    const keys = new Set<string>();
    for (const language of report.languages) {
      for (const key of language.keys) {
        keys.add(key.key);
      }
    }
    return [...keys]
      .sort()
      .filter(
        (key) =>
          !normalizedSearch || key.toLowerCase().includes(normalizedSearch),
      )
      .map((key) => {
        const cells = keyMaps.map(
          (languageKeys) => languageKeys.get(key) ?? null,
        );
        const first = cells.find((item) => item !== null);
        return { key, pointer: first?.pointer ?? `/${key}`, cells };
      });
  }, [keyMaps, normalizedSearch, report.languages]);

  const issueColumns: TableColumnsType<I18nIssue> = [
    {
      title: "严重级别",
      dataIndex: "severity",
      width: 92,
      render: (severityValue: I18nIssue["severity"]) => (
        <Tag color={SEVERITY_COLORS[severityValue]}>
          {SEVERITY_LABELS[severityValue]}
        </Tag>
      ),
    },
    {
      title: "语言",
      dataIndex: "language",
      width: 110,
      ellipsis: true,
      render: (language: string) => <code>{language || "全局"}</code>,
    },
    {
      title: "键 / JSON Pointer",
      width: 210,
      render: (_, issue) => (
        <div className={styles.keyCell}>
          <span>{issue.key ?? "—"}</span>
          <code>
            {issue.pointer === null
              ? "无 Pointer（JSON 语法错误）"
              : issue.pointer || "（根路径）"}
          </code>
        </div>
      ),
    },
    {
      title: "问题",
      dataIndex: "message",
      render: (_, issue) => (
        <div className={styles.issueMessage}>
          <code className={styles.issueCode}>{issue.code}</code>
          <span>{issue.message}</span>
        </div>
      ),
    },
  ];

  const keyColumns: TableColumnsType<KeyRow> = [
    {
      title: "键 / Pointer",
      key: "key",
      fixed: "left",
      width: 230,
      render: (_, row) => (
        <div className={styles.keyCell}>
          <strong>{row.key}</strong>
          <code>{row.pointer}</code>
        </div>
      ),
    },
    ...visibleLanguageIndexes.map((languageIndex) => {
      const language = report.languages[languageIndex];
      return {
        title: language?.language ?? `语言 ${languageIndex + 1}`,
        key: `language-${languageIndex}`,
        width: 250,
        render: (_, row) => {
          const cell = row.cells[languageIndex];
          if (!cell) {
            return <span className={styles.missingKey}>缺少键</span>;
          }
          if (cell.valueType !== "string") {
            return <Tag color="red">{cell.valueType}（不比较占位符）</Tag>;
          }
          if (cell.placeholders.length === 0) {
            return <span className={styles.noPlaceholders}>无占位符</span>;
          }
          return (
            <div className={styles.placeholderTags}>
              {cell.placeholders.map((placeholder) => (
                <Tooltip
                  key={placeholder.id}
                  title={`${placeholder.kind} · ${placeholder.syntax} · 出现 ${placeholder.count} 次`}
                >
                  <Tag
                    color={placeholder.kind === "named" ? "cyan" : "geekblue"}
                  >
                    <code>{formatPlaceholder(placeholder)}</code>
                    <span className={styles.placeholderKind}>
                      {placeholder.kind} ×{placeholder.count}
                    </span>
                  </Tag>
                </Tooltip>
              ))}
            </div>
          );
        },
      } satisfies TableColumnsType<KeyRow>[number];
    }),
  ];

  const languageOptions = [
    { value: "all", label: "全部语言" },
    ...report.languages.map((language) => ({
      value: language.language,
      label: `${language.language}${language.isBaseline ? "（基准）" : ""}`,
    })),
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅比较扁平 JSON 字符串消息，不合并嵌套资源，也不校验翻译语义。"
        description={
          <span>
            支持 <code>{"{name}"}</code>、<code>{"{{name}}"}</code> 与基础
            printf；
            <code>%%</code> 不计为参数，<code>%1$s</code> 等位置参数按索引核对。
            ICU plural/select
            嵌套分支和数组/对象值会明确提示，所有分析均在浏览器主线程完成。
          </span>
        }
      />

      <div className={styles.toolbar}>
        <Space wrap>
          <Button type="primary" icon={<ReloadOutlined />} onClick={loadSample}>
            载入示例
          </Button>
          <Button icon={<ClearOutlined />} onClick={clearInputs}>
            清空消息
          </Button>
        </Space>
        <Space wrap>
          <Button
            icon={<CopyOutlined />}
            onClick={() => void copyReport("text")}
          >
            复制文本报告
          </Button>
          <Button
            icon={<CopyOutlined />}
            onClick={() => void copyReport("json")}
          >
            复制 JSON
          </Button>
          <Button
            icon={<DownloadOutlined />}
            onClick={() => downloadReport(createTextReport(report), "txt")}
          >
            下载报告
          </Button>
        </Space>
      </div>

      <section className={styles.stats} aria-label="检查统计">
        <div className={styles.statCard}>
          <span>基准键数</span>
          <strong>{report.totals.baselineKeys}</strong>
          <small>{report.baselineLanguage}</small>
        </div>
        <div className={styles.statCard}>
          <span>各语言键总数</span>
          <strong>{report.totals.keys}</strong>
          <small>{report.totals.languages} 种语言</small>
        </div>
        <div className={styles.statCard}>
          <span>占位符出现次数</span>
          <strong>{report.totals.placeholders}</strong>
          <small>不含 %%</small>
        </div>
        <div className={`${styles.statCard} ${styles.errorStat}`}>
          <span>错误</span>
          <strong>{report.totals.errors}</strong>
          <small>缺失、类型或结构问题</small>
        </div>
        <div className={`${styles.statCard} ${styles.warningStat}`}>
          <span>警告</span>
          <strong>{report.totals.warnings}</strong>
          <small>新增键、次数与限制提示</small>
        </div>
        <div className={styles.statCard}>
          <span>问题总数（错误 + 警告）</span>
          <strong>{report.totals.issues}</strong>
          <small>另有 {report.totals.infos} 条输入提示</small>
        </div>
      </section>

      <div className={styles.languageGrid}>
        <Card
          className={`${styles.editorCard} ${styles.baselineCard}`}
          title={
            <div className={styles.languageTitle}>
              <span>基准语言</span>
              <Input
                aria-label="基准语言代码"
                value={baselineCode}
                status={!baselineCode.trim() ? "error" : undefined}
                onChange={(event) => setBaselineCode(event.target.value)}
                className={styles.languageCodeInput}
                placeholder="en-US"
              />
            </div>
          }
        >
          <Input.TextArea
            aria-label="基准语言扁平 JSON"
            value={baselineText}
            onChange={(event) => setBaselineText(event.target.value)}
            placeholder={'{\n  "messages.welcome": "Hello {name}"\n}'}
            autoSize={{ minRows: 10, maxRows: 22 }}
            spellCheck={false}
            className={styles.editor}
          />
          <div className={styles.editorFooter}>
            <span>{languageStatus(report.languages[0]!)}</span>
            <span>
              {(report.languages[0]?.bytes ?? 0).toLocaleString()} / 1,048,576
              字节
            </span>
          </div>
        </Card>

        {targets.map((target, index) => {
          const analysis = report.languages[index + 1];
          const invalidCode = invalidTargetIds.has(target.id);
          return (
            <Card
              key={target.id}
              className={styles.editorCard}
              title={
                <div className={styles.languageTitle}>
                  <span>对照语言</span>
                  <Input
                    aria-label={`对照语言 ${index + 1} 代码`}
                    value={target.code}
                    status={invalidCode ? "error" : undefined}
                    onChange={(event) =>
                      updateTarget(target.id, { code: event.target.value })
                    }
                    className={styles.languageCodeInput}
                    placeholder="语言代码，如 zh-CN"
                  />
                </div>
              }
              extra={
                <Button
                  type="text"
                  danger
                  aria-label={`删除对照语言 ${target.code || index + 1}`}
                  icon={<DeleteOutlined />}
                  disabled={targets.length === 1}
                  onClick={() => removeTarget(target.id)}
                />
              }
            >
              <Input.TextArea
                aria-label={`${target.code || `对照语言 ${index + 1}`} 扁平 JSON`}
                value={target.text}
                onChange={(event) =>
                  updateTarget(target.id, { text: event.target.value })
                }
                placeholder="粘贴扁平 JSON 消息表..."
                autoSize={{ minRows: 10, maxRows: 22 }}
                spellCheck={false}
                className={styles.editor}
              />
              <div className={styles.editorFooter}>
                <span className={invalidCode ? styles.invalidCode : undefined}>
                  {invalidCode
                    ? "语言代码必填且不能与其他语言重复"
                    : languageStatus(analysis!)}
                </span>
                <span>{(analysis?.bytes ?? 0).toLocaleString()} / 1 MB</span>
              </div>
            </Card>
          );
        })}
      </div>

      <Button
        icon={<PlusOutlined />}
        disabled={targets.length >= MAX_LANGUAGES - 1}
        onClick={addTarget}
        className={styles.addLanguage}
      >
        添加对照语言（最多 {MAX_LANGUAGES - 1} 个）
      </Button>

      <Card
        title="诊断问题"
        extra={
          <Tag>
            {filteredIssues.length} 条显示 / 共 {report.issues.length} 条
          </Tag>
        }
        className={styles.resultsCard}
      >
        <div className={styles.filters}>
          <Segmented
            value={severity}
            onChange={(value) => setSeverity(value as SeverityFilter)}
            options={[
              { value: "all", label: "全部" },
              { value: "error", label: `错误 ${report.totals.errors}` },
              { value: "warning", label: `警告 ${report.totals.warnings}` },
              { value: "info", label: "提示" },
            ]}
          />
          <Select
            aria-label="按语言筛选"
            value={languageFilter}
            onChange={setLanguageFilter}
            options={languageOptions}
            className={styles.languageSelect}
            showSearch={{ optionFilterProp: "label" }}
          />
          <Input.Search
            aria-label="按语言、键或 JSON Pointer 搜索"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索语言、键、Pointer 或问题"
            allowClear
            className={styles.searchInput}
          />
        </div>

        {filteredIssues.length > 0 ? (
          <Table<I18nIssue>
            rowKey={(issue) =>
              `${issue.language}-${issue.code}-${issue.pointer}-${issue.message}`
            }
            columns={issueColumns}
            dataSource={filteredIssues}
            size="small"
            pagination={{
              pageSize: 8,
              showSizeChanger: false,
              hideOnSinglePage: true,
            }}
            scroll={{ x: 820 }}
          />
        ) : (
          <Alert
            type="success"
            showIcon
            message={
              report.totals.errors + report.totals.warnings === 0
                ? "未发现错误或警告"
                : "当前筛选条件下没有问题"
            }
            description="空输入与不支持语法的提示仍可在“全部 / 提示”中查看。"
          />
        )}
      </Card>

      <Card
        title="键集合与占位符集合"
        extra={
          <span className={styles.tableHint}>
            悬停标签可查看 named/printf 与语法类型
          </span>
        }
        className={styles.resultsCard}
      >
        <div className={styles.filters}>
          <Input.Search
            aria-label="按键搜索集合"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="按键名搜索；上方语言筛选同时生效"
            allowClear
            className={styles.searchInput}
          />
        </div>
        {keyRows.length > 0 ? (
          <Table<KeyRow>
            rowKey="key"
            columns={keyColumns}
            dataSource={keyRows}
            size="small"
            bordered
            pagination={{
              pageSize: 6,
              showSizeChanger: false,
              hideOnSinglePage: true,
            }}
            scroll={{ x: "max-content" }}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="暂无可展示的字符串键"
          />
        )}
      </Card>
    </div>
  );
};

export default I18nPlaceholderChecker;
