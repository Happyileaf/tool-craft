"use client";

import React from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  LockOutlined,
  ReloadOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { copyToClipboard } from "@/lib/utils";
import {
  DEFAULT_CURRENT_INPUT,
  DEFAULT_TEMPLATE_INPUT,
  FILTER_OPTIONS,
  MAX_INPUT_CHARS,
  MAX_INPUT_LINES,
  PAGE_SIZE,
  STATUS_META,
} from "./constants";
import { EnvContractInputError } from "./types";
import type {
  ContractEntry,
  ContractReport,
  ContractStatus,
  EnvSide,
  ParseIssue,
  StatusFilter,
} from "./types";
import { compareEnvContracts, entriesToCsv, reportToJson } from "./utils/env";
import styles from "./index.module.css";

const { Text } = Typography;

const INVALID_REASON_LABEL = {
  invalid_syntax: "语法不完整",
  invalid_key: "键名非法",
} as const;

function downloadText(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function inputErrorMessage(error: unknown): string {
  if (error instanceof EnvContractInputError) {
    const side = error.side === "template" ? "模板" : "当前";
    if (error.code === "too_many_chars") {
      return `${side}输入超过 ${error.limit.toLocaleString()} 字符上限，请删减后重试。`;
    }
    return `${side}输入超过 ${error.limit.toLocaleString()} 行上限，请拆分后重试。`;
  }
  return "处理输入时发生错误。请检查文本后重试；页面不会展示或导出字段值。";
}

const LineNumbers: React.FC<{ occurrences: number[]; side: EnvSide }> = ({
  occurrences,
  side,
}) => {
  if (occurrences.length === 0) return <span className={styles.dash}>—</span>;
  const lastLine = occurrences[occurrences.length - 1];
  const label = side === "template" ? "模板" : "当前";
  const allLines =
    occurrences.slice(0, 30).join(", ") +
    (occurrences.length > 30
      ? ` …（共 ${occurrences.length} 行，完整行号见 JSON/CSV）`
      : "");
  return (
    <div className={styles.lineNumbers}>
      <span>{`第 ${lastLine} 行`}</span>
      {occurrences.length > 1 ? (
        <Tooltip title={`全部行号：${allLines}`}>
          <Tag
            className={styles.duplicateTag}
          >{`重复 ${occurrences.length} 次`}</Tag>
        </Tooltip>
      ) : null}
    </div>
  );
};

interface EnvContractDiffProps {
  defaultInput?: string;
}

const EnvContractDiff: React.FC<EnvContractDiffProps> = ({ defaultInput }) => {
  const [template, setTemplate] = React.useState(
    defaultInput ?? DEFAULT_TEMPLATE_INPUT,
  );
  const [current, setCurrent] = React.useState(DEFAULT_CURRENT_INPUT);
  const [filter, setFilter] = React.useState<StatusFilter>("all");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const processing = React.useMemo(() => {
    try {
      return {
        report: compareEnvContracts(template, current),
        error: null as string | null,
      };
    } catch (error) {
      return {
        report: null as ContractReport | null,
        error: inputErrorMessage(error),
      };
    }
  }, [template, current]);

  const report = processing.report;
  const summary = report?.summary;
  const hasAnyInput = template.trim() !== "" || current.trim() !== "";
  const hasReportData = Boolean(
    report && (report.entries.length > 0 || report.issues.length > 0),
  );

  const filteredEntries = React.useMemo(() => {
    if (!report || filter === "invalid") return [];
    const keyword = search.trim().toLocaleLowerCase();
    return report.entries.filter((entry) => {
      if (
        filter === "duplicate" &&
        !entry.templateDuplicate &&
        !entry.currentDuplicate
      ) {
        return false;
      }
      if (
        filter !== "all" &&
        filter !== "duplicate" &&
        entry.status !== filter
      ) {
        return false;
      }
      return keyword === "" || entry.key.toLocaleLowerCase().includes(keyword);
    });
  }, [report, filter, search]);

  const resultTotal =
    filter === "invalid"
      ? (report?.issues.length ?? 0)
      : filteredEntries.length;
  const pageCount = Math.max(1, Math.ceil(resultTotal / PAGE_SIZE));

  React.useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  const handleFilterChange = (next: StatusFilter) => {
    setFilter(next);
    setPage(1);
  };

  const handleLoadSample = () => {
    setTemplate(DEFAULT_TEMPLATE_INPUT);
    setCurrent(DEFAULT_CURRENT_INPUT);
    setFilter("all");
    setSearch("");
    setPage(1);
  };

  const handleClear = () => {
    setTemplate("");
    setCurrent("");
    setFilter("all");
    setSearch("");
    setPage(1);
  };

  const handleCopy = async () => {
    if (filter === "invalid" || filteredEntries.length === 0) {
      message.warning("当前筛选下没有可复制的键");
      return;
    }
    try {
      await copyToClipboard(
        entriesToCsv(filteredEntries, { includeBom: false }),
      );
      message.success(
        `已复制 ${filteredEntries.length} 个键的名称、状态与行号`,
      );
    } catch {
      message.error("复制失败，请使用导出 CSV");
    }
  };

  const handleCsvExport = () => {
    if (!report || filter === "invalid" || filteredEntries.length === 0) return;
    downloadText(
      entriesToCsv(filteredEntries),
      "env-contract-keys.csv",
      "text/csv;charset=utf-8",
    );
    message.success(`已导出当前筛选的 ${filteredEntries.length} 个键`);
  };

  const handleJsonExport = () => {
    if (!report || !hasReportData) return;
    downloadText(
      reportToJson(report),
      "env-contract-report.json",
      "application/json;charset=utf-8",
    );
    message.success("已导出完整 JSON（仅键名、状态与行号）");
  };

  const entryColumns: ColumnsType<ContractEntry> = [
    {
      title: "键名",
      dataIndex: "key",
      width: 230,
      fixed: "left",
      render: (key: string, entry) => (
        <div className={styles.keyCell}>
          <span className={styles.keyName}>{key}</span>
          {entry.templateDuplicate || entry.currentDuplicate ? (
            <Tag color="orange">重复</Tag>
          ) : null}
        </div>
      ),
    },
    {
      title: "契约状态",
      dataIndex: "status",
      width: 130,
      render: (status: ContractStatus) => (
        <Tag color={STATUS_META[status].tone}>{STATUS_META[status].label}</Tag>
      ),
    },
    {
      title: "模板最后位置",
      dataIndex: "templateOccurrences",
      width: 170,
      render: (occurrences: number[]) => (
        <LineNumbers occurrences={occurrences} side="template" />
      ),
    },
    {
      title: "当前最后位置",
      dataIndex: "currentOccurrences",
      width: 170,
      render: (occurrences: number[]) => (
        <LineNumbers occurrences={occurrences} side="current" />
      ),
    },
    {
      title: "空值标记",
      key: "emptyFlags",
      width: 190,
      render: (_, entry) => (
        <Space size={[4, 4]} wrap>
          {entry.templateEmpty ? <Tag>模板空</Tag> : null}
          {entry.currentEmpty ? <Tag color="orange">当前空</Tag> : null}
          {!entry.templateEmpty && !entry.currentEmpty ? (
            <span className={styles.dash}>—</span>
          ) : null}
        </Space>
      ),
    },
  ];

  const issueColumns: ColumnsType<ParseIssue> = [
    {
      title: "输入侧",
      dataIndex: "side",
      width: 120,
      render: (side: EnvSide) => (
        <Tag color={side === "template" ? "blue" : "geekblue"}>
          {side === "template" ? "模板" : "当前"}
        </Tag>
      ),
    },
    {
      title: "行号",
      dataIndex: "line",
      width: 120,
      render: (line: number) => (
        <span className={styles.lineNumbers}>{`第 ${line} 行`}</span>
      ),
    },
    {
      title: "问题类型",
      dataIndex: "reason",
      width: 160,
      render: (reason: ParseIssue["reason"]) => (
        <Tag color="red">{INVALID_REASON_LABEL[reason]}</Tag>
      ),
    },
    {
      title: "处理说明",
      key: "hint",
      render: (_, issue) => (
        <Text type="secondary">
          {issue.reason === "invalid_key"
            ? "该行已跳过；键名需以字母或下划线开头，可包含字母、数字、点、横线和下划线。"
            : "该行已跳过；请检查 KEY=VALUE、export 前缀或引号是否闭合。不会显示原始行。"}
        </Text>
      ),
    },
  ];

  const filterCount = (value: StatusFilter): number => {
    if (!report || !summary) return 0;
    switch (value) {
      case "all":
        return report.entries.length;
      case "duplicate":
        return summary.duplicateKeys;
      case "invalid":
        return summary.invalidLines;
      case "template-empty":
        return summary.templateEmpty;
      default:
        return summary[value];
    }
  };

  const summaryCards: Array<{
    filter: StatusFilter;
    label: string;
    value: number;
    hint: string;
  }> = summary
    ? [
        {
          filter: "missing",
          label: "当前缺失",
          value: summary.missing,
          hint: "模板有，当前无",
        },
        {
          filter: "extra",
          label: "当前多出",
          value: summary.extra,
          hint: "当前有，模板无",
        },
        {
          filter: "empty",
          label: "当前为空",
          value: summary.empty,
          hint:
            summary.bothEmpty > 0
              ? `含两边皆空 ${summary.bothEmpty} 项`
              : "模板非空或两边皆空",
        },
        {
          filter: "template-empty",
          label: "仅模板为空",
          value: summary.templateEmpty,
          hint: "当前已提供非空值",
        },
        {
          filter: "matched",
          label: "已匹配",
          value: summary.matched,
          hint: "不比较值是否相同",
        },
        {
          filter: "duplicate",
          label: "重复键",
          value: summary.duplicateKeys,
          hint: `重复键共 ${summary.duplicateOccurrences} 次出现`,
        },
        {
          filter: "invalid",
          label: "非法行",
          value: summary.invalidLines,
          hint: "已跳过，不覆盖有效键",
        },
      ]
    : [];

  const selectOptions = FILTER_OPTIONS.map((option) => ({
    value: option.value,
    label: `${option.label}（${filterCount(option.value)}）`,
  }));

  return (
    <div className={styles.container}>
      <div className={styles.privacyBar}>
        <span>
          <LockOutlined /> 仅在浏览器内比较键契约，不发送网络请求，不保存输入。
        </span>
        <span>结果与导出只含键名、状态和行号，绝不包含字段值或原始行。</span>
      </div>

      <div className={styles.panels}>
        {(
          [
            [
              "template",
              "模板契约",
              "作为基准的 .env 文本",
              template,
              setTemplate,
            ],
            ["current", "当前环境", "待检查的 .env 文本", current, setCurrent],
          ] as const
        ).map(([side, title, placeholder, value, setValue]) => (
          <Card
            key={side}
            className={styles.card}
            title={title}
            extra={
              <span className={styles.inputMeta}>
                {report
                  ? `${report.parsing[side].uniqueKeys} 键 · ${report.parsing[side].invalidLines} 非法行`
                  : `${value.length.toLocaleString()} 字符`}
              </span>
            }
          >
            <Input.TextArea
              value={value}
              onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
                setValue(event.target.value)
              }
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              className={styles.editor}
              autoSize={{ minRows: 13, maxRows: 24 }}
              aria-label={title}
            />
            <div className={styles.inputHint}>
              <span>支持空行、# 注释、export、引号及值内 =</span>
              <span>
                上限 {MAX_INPUT_CHARS.toLocaleString()} 字符 /{" "}
                {MAX_INPUT_LINES.toLocaleString()} 行
              </span>
            </div>
          </Card>
        ))}
      </div>

      <Space wrap>
        <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
          载入示例
        </Button>
        <Button icon={<ClearOutlined />} onClick={handleClear}>
          清空双栏
        </Button>
        <Text type="secondary" className={styles.ruleNote}>
          重复键以最后一次有效赋值判断空值，并保留全部行号；非法行不会中断比较。
        </Text>
      </Space>

      {processing.error ? (
        <Alert
          type="error"
          showIcon
          message="无法比较输入"
          description={processing.error}
        />
      ) : null}

      {report && summary ? (
        <>
          <div className={styles.summaryGrid} aria-label="契约摘要">
            {summaryCards.map((card) => (
              <button
                type="button"
                key={card.filter}
                className={`${styles.summaryCard} ${filter === card.filter ? styles.summaryCardActive : ""}`}
                onClick={() => handleFilterChange(card.filter)}
                aria-pressed={filter === card.filter}
              >
                <span className={styles.summaryLabel}>{card.label}</span>
                <span className={styles.summaryValue}>{card.value}</span>
                <span className={styles.summaryHint}>{card.hint}</span>
              </button>
            ))}
          </div>

          {summary.invalidLines > 0 && filter !== "invalid" ? (
            <Alert
              type="warning"
              showIcon
              message={`发现 ${summary.invalidLines} 行无法解析（模板 ${summary.templateInvalidLines}，当前 ${summary.currentInvalidLines}）`}
              description="这些行已跳过；其余有效键仍会完成比较。诊断只提供侧别、行号和通用原因。"
              action={
                <Button
                  size="small"
                  onClick={() => handleFilterChange("invalid")}
                >
                  查看非法行
                </Button>
              }
            />
          ) : null}

          <Card
            id="contract-results"
            className={styles.resultsCard}
            title={
              filter === "invalid"
                ? `非法行诊断（${report.issues.length}）`
                : `键契约结果（${filteredEntries.length}）`
            }
          >
            <div className={styles.toolbar}>
              <Select<StatusFilter>
                aria-label="按契约状态筛选"
                value={filter}
                options={selectOptions}
                onChange={handleFilterChange}
                className={styles.filterSelect}
              />
              {filter !== "invalid" ? (
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="搜索键名"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  className={styles.search}
                  aria-label="搜索键名"
                />
              ) : null}
              <Space wrap className={styles.actions}>
                <Button
                  icon={<CopyOutlined />}
                  onClick={handleCopy}
                  disabled={
                    filter === "invalid" || filteredEntries.length === 0
                  }
                >
                  复制键名 CSV
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={handleCsvExport}
                  disabled={
                    filter === "invalid" || filteredEntries.length === 0
                  }
                >
                  导出筛选 CSV
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={handleJsonExport}
                  disabled={!hasReportData}
                >
                  完整 JSON
                </Button>
              </Space>
            </div>

            {!hasAnyInput ? (
              <Empty description="粘贴模板和当前环境配置后，这里会显示键契约差异" />
            ) : filter === "invalid" ? (
              <Table<ParseIssue>
                rowKey={(issue) => `${issue.side}-${issue.line}`}
                columns={issueColumns}
                dataSource={report.issues}
                scroll={{ x: 760 }}
                pagination={{
                  current: page,
                  pageSize: PAGE_SIZE,
                  showSizeChanger: false,
                  onChange: setPage,
                  showTotal: (total) => `共 ${total} 行`,
                }}
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description="没有无法解析的行"
                    />
                  ),
                }}
              />
            ) : (
              <Table<ContractEntry>
                rowKey="key"
                columns={entryColumns}
                dataSource={filteredEntries}
                scroll={{ x: 900 }}
                pagination={{
                  current: page,
                  pageSize: PAGE_SIZE,
                  showSizeChanger: false,
                  onChange: setPage,
                  showTotal: (total) =>
                    `共 ${total} 个键，每页最多 ${PAGE_SIZE} 项`,
                }}
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description={
                        report.entries.length === 0
                          ? "没有有效键；请检查输入或查看非法行诊断"
                          : "没有符合当前状态和搜索条件的键"
                      }
                    />
                  ),
                }}
              />
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
};

export default EnvContractDiff;
