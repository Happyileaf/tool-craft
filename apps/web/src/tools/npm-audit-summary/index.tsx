'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  message,
} from 'antd';
import {
  ClearOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  AUDIT_LIMITS,
  DEFAULT_AUDIT_SAMPLE,
  DEFAULT_FILTERS,
  DEFAULT_SORT,
  DIRECT_OPTIONS,
  FIX_OPTIONS,
  SEVERITY_LABELS,
  SEVERITY_OPTIONS,
  SORT_OPTIONS,
} from './constants';
import {
  AuditParseError,
  formatSeverity,
  getFixGuidance,
  parseAuditReport,
} from './utils/audit';
import { filterAudit, parseDependencyPath } from './utils/filters';
import { toCsv, toFilteredJson, toMarkdown } from './utils/exporters';
import type {
  AuditFilters,
  AuditReport,
  AuditSort,
  AuditVulnerability,
  SortDirection,
  SortField,
} from './utils/types';
import styles from './index.module.css';

const { TextArea } = Input;

interface ParsedState {
  report: AuditReport | null;
  error: string | null;
}

function parseInput(value: string): ParsedState {
  if (value.trim() === '') {
    return { report: null, error: null };
  }
  try {
    return { report: parseAuditReport(value), error: null };
  } catch (error) {
    return {
      report: null,
      error:
        error instanceof AuditParseError
          ? error.message
          : '无法读取该 audit 报告，请检查输入。',
    };
  }
}

function fixText(vulnerability: AuditVulnerability): string {
  const fix = vulnerability.fixAvailable;
  if (fix === null) return '修复状态未知';
  if (fix === false) return '无可用修复';
  if (fix === true) return '有修复 · 版本未知';
  const name = fix.name ?? '修复包名未知';
  if (!fix.version) return `${name} · 目标版本未知`;
  return `${name}@${fix.version}`;
}

function downloadFile(content: string, type: string, extension: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `npm-audit-filtered.${extension}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className={styles.statCard}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={styles.statValue} data-tone={tone}>
        {value}
      </strong>
      {hint ? <span className={styles.statHint}>{hint}</span> : null}
    </div>
  );
}

export default function NpmAuditSummary({ defaultInput }: ToolComponentProps) {
  const initialInput = defaultInput ?? DEFAULT_AUDIT_SAMPLE;
  const [rawInput, setRawInput] = useState(initialInput);
  const [parsed, setParsed] = useState<ParsedState>(() => parseInput(initialInput));
  const [filters, setFilters] = useState<AuditFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<AuditSort>(DEFAULT_SORT);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(
    () =>
      parsed.report
        ? filterAudit(parsed.report.vulnerabilities, filters, sort)
        : null,
    [parsed.report, filters, sort],
  );

  const activeFilterCount = [
    filters.query.trim() !== '',
    filters.severity !== 'all',
    filters.direct !== 'all',
    filters.fix !== 'all',
  ].filter(Boolean).length;

  const updateInput = (value: string) => {
    setRawInput(value);
    setParsed(parseInput(value));
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > AUDIT_LIMITS.maxInputBytes) {
      setRawInput('');
      setParsed({
        report: null,
        error: `文件超过 ${AUDIT_LIMITS.maxInputBytes.toLocaleString()} 字节上限；请缩小 audit 范围后重试。`,
      });
      return;
    }
    try {
      updateInput(await file.text());
    } catch {
      setParsed({ report: null, error: '本地文件读取失败，请重试或直接粘贴内容。' });
    }
  };

  const updateFilter = <K extends keyof AuditFilters>(
    key: K,
    value: AuditFilters[K],
  ) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const handleSortChange = (value: string) => {
    const separator = value.lastIndexOf('-');
    setSort({
      field: value.slice(0, separator) as SortField,
      direction: value.slice(separator + 1) as SortDirection,
    });
  };

  const exportPayload = () => {
    if (!parsed.report || !filtered) return null;
    return {
      report: parsed.report,
      filters,
      sort,
      filtered,
    };
  };

  const handleExport = (format: 'json' | 'csv' | 'md') => {
    const payload = exportPayload();
    if (!payload) return;
    if (format === 'json') {
      downloadFile(
        toFilteredJson(payload),
        'application/json;charset=utf-8',
        'json',
      );
    } else if (format === 'csv') {
      downloadFile(
        `\uFEFF${toCsv(filtered!.vulnerabilities)}`,
        'text/csv;charset=utf-8',
        'csv',
      );
    } else {
      downloadFile(
        toMarkdown(payload),
        'text/markdown;charset=utf-8',
        'md',
      );
    }
    messageApi.success('已导出当前筛选与排序结果');
  };

  const summary = filtered?.summary ?? null;
  const sortValue = `${sort.field}-${sort.direction}`;

  return (
    <div className={styles.container}>
      {contextHolder}
      <Card
        size="small"
        title="1. 输入 npm audit JSON"
        extra={<span className={styles.privacy}>仅本地解析，不执行 npm，不联网</span>}
      >
        <div className={styles.inputActions}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className={styles.fileInput}
            onChange={(event) => {
              void handleFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <Button
            icon={<UploadOutlined />}
            onClick={() => fileInputRef.current?.click()}
          >
            选择本地 JSON
          </Button>
          <Button
            icon={<FileSearchOutlined />}
            onClick={() => {
              updateInput(DEFAULT_AUDIT_SAMPLE);
              setFilters(DEFAULT_FILTERS);
              setSort(DEFAULT_SORT);
            }}
          >
            载入示例
          </Button>
          <Button
            icon={<ClearOutlined />}
            onClick={() => updateInput('')}
            disabled={rawInput === ''}
          >
            清空
          </Button>
          <span className={styles.commandHint}>
            数据来源：npm audit --json 的粘贴内容或本地文件
          </span>
        </div>
        <TextArea
          value={rawInput}
          onChange={(event) => updateInput(event.target.value)}
          placeholder='粘贴完整 JSON，需包含 "auditReportVersion": 2 与 "vulnerabilities"…'
          autoSize={{ minRows: 10, maxRows: 24 }}
          className={styles.editor}
          aria-label="npm audit JSON 输入"
        />
        <div className={styles.limitHint}>
          上限：{AUDIT_LIMITS.maxInputChars.toLocaleString()} 字符 /{' '}
          {AUDIT_LIMITS.maxVulnerabilities.toLocaleString()} 个漏洞包；不会上传输入内容。
        </div>
      </Card>

      {parsed.error ? (
        <Alert type="error" showIcon message="无法解析报告" description={parsed.error} />
      ) : null}
      {rawInput.trim() === '' && !parsed.error ? (
        <Alert
          type="info"
          showIcon
          message="等待输入"
          description="粘贴或选择 npm audit --json 输出后，这里会生成依赖修复优先级摘要。"
        />
      ) : null}

      {parsed.report && filtered && summary ? (
        <>
          <Card
            size="small"
            title="2. 摘要与修复优先级"
            extra={
              <span className={styles.resultHint}>
                {activeFilterCount > 0 ? '当前筛选结果' : '全部漏洞包'} ·{' '}
                {filtered.vulnerabilities.length} / {parsed.report.summary.total}
              </span>
            }
          >
            <div className={styles.statsGrid}>
              <StatCard
                label="漏洞包条目"
                value={summary.total}
                hint={`原始报告 ${parsed.report.summary.total} 个；不是 advisory 总数`}
              />
              <StatCard
                label="严重 / 高危"
                value={`${summary.severity.critical} / ${summary.severity.high}`}
                hint={`中 / 低 / 提示：${summary.severity.moderate} / ${summary.severity.low} / ${summary.severity.info}`}
              />
              <StatCard
                label="级别未知"
                value={summary.unknownSeverity}
                hint="缺失或无法识别；不按低危处理"
                tone="unknown"
              />
              <StatCard
                label="直接 / 传递"
                value={`${summary.direct} / ${summary.transitive}`}
                hint={`层级未知：${summary.unknownDirect}`}
              />
              <StatCard
                label="可修复 / 无修复"
                value={`${summary.fixAvailable} / ${summary.fixUnavailable}`}
                hint={`修复状态未知：${summary.unknownFix}；major：${summary.majorFix}`}
              />
              <StatCard
                label="路径实例"
                value={summary.pathInstances}
                hint={`via 条目 ${summary.advisories}；nodes 缺失包 ${summary.unknownNodes}`}
              />
            </div>
            {parsed.report.vulnerabilities.length === 0 ? (
              <Alert
                className={styles.emptyReportAlert}
                type="success"
                showIcon
                message="vulnerabilities 为空"
                description="这仅表示当前报告未列出漏洞包，不能据此证明整个依赖树绝对安全；请结合 npm audit 的 metadata 与项目实际情况复核。"
              />
            ) : null}
          </Card>

          <Card size="small" title="3. 筛选、排序与导出">
            <div className={styles.filterBar}>
              <Input.Search
                allowClear
                value={filters.query}
                onChange={(event) => updateFilter('query', event.target.value)}
                placeholder="搜索包名、advisory、路径…"
                className={styles.searchInput}
                aria-label="搜索漏洞详情"
              />
              <Select
                value={filters.severity}
                options={SEVERITY_OPTIONS}
                onChange={(value) => updateFilter('severity', value)}
                className={styles.filterSelect}
                aria-label="按严重级别筛选"
              />
              <Select
                value={filters.direct}
                options={DIRECT_OPTIONS}
                onChange={(value) => updateFilter('direct', value)}
                className={styles.filterSelect}
                aria-label="按依赖层级筛选"
              />
              <Select
                value={filters.fix}
                options={FIX_OPTIONS}
                onChange={(value) => updateFilter('fix', value)}
                className={styles.filterSelect}
                aria-label="按修复状态筛选"
              />
              <Select
                value={sortValue}
                options={SORT_OPTIONS}
                onChange={handleSortChange}
                className={styles.sortSelect}
                aria-label="漏洞排序方式"
              />
              <Button
                onClick={() => {
                  setFilters(DEFAULT_FILTERS);
                  setSort(DEFAULT_SORT);
                }}
                disabled={activeFilterCount === 0 && sort === DEFAULT_SORT}
              >
                重置
              </Button>
            </div>
            <div className={styles.exportBar}>
              <Space wrap>
                <span className={styles.resultHint}>
                  导出仅包含当前筛选与排序结果，缺失值会保留为“未知”。
                </span>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleExport('json')}
                >
                  JSON
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleExport('csv')}
                >
                  CSV
                </Button>
                <Button
                  size="small"
                  icon={<DownloadOutlined />}
                  onClick={() => handleExport('md')}
                >
                  Markdown
                </Button>
              </Space>
            </div>
          </Card>

          <Card
            size="small"
            title="4. 漏洞详情与依赖链"
            extra={<Tag>{filtered.vulnerabilities.length} 项</Tag>}
          >
            {filtered.vulnerabilities.length === 0 ? (
              <Empty description="没有符合当前筛选条件的漏洞包" />
            ) : (
              <div className={styles.vulnerabilityList}>
                {filtered.vulnerabilities.map((vulnerability) => {
                  const severityKey = vulnerability.severity?.toLowerCase() ?? '';
                  return (
                    <details
                      key={vulnerability.name}
                      className={styles.vulnerability}
                    >
                      <summary className={styles.vulnerabilitySummary}>
                        <span
                          className={styles.severityBadge}
                          data-severity={
                            SEVERITY_LABELS[severityKey] ? severityKey : 'unknown'
                          }
                        >
                          {SEVERITY_LABELS[severityKey] ??
                            formatSeverity(vulnerability.severity)}
                        </span>
                        <span className={styles.packageName}>
                          {vulnerability.name}
                        </span>
                        <Tag
                          color={
                            vulnerability.isDirect === null
                              ? 'default'
                              : vulnerability.isDirect
                                ? 'blue'
                                : 'geekblue'
                          }
                        >
                          {vulnerability.isDirect === null
                            ? '层级未知'
                            : vulnerability.isDirect
                              ? '直接依赖'
                              : '传递依赖'}
                        </Tag>
                        <span className={styles.fixSummary}>
                          {fixText(vulnerability)}
                        </span>
                        <span className={styles.pathCount}>
                          {vulnerability.nodes === null
                            ? '路径未知'
                            : `${vulnerability.nodes.length} 条路径`}
                        </span>
                      </summary>

                      <div className={styles.detailGrid}>
                        <section className={styles.detailSection}>
                          <h4>受影响范围</h4>
                          <p className={styles.mono}>
                            {vulnerability.range === null
                              ? '未知（range 缺失）'
                              : vulnerability.range || '空字符串'}
                          </p>
                        </section>
                        <section className={styles.detailSection}>
                          <h4>修复建议</h4>
                          <p>{getFixGuidance(vulnerability)}</p>
                          {typeof vulnerability.fixAvailable === 'object' &&
                          vulnerability.fixAvailable?.isSemVerMajor === true ? (
                            <Tag color="orange">major 破坏性版本风险</Tag>
                          ) : null}
                        </section>
                        <section className={styles.detailSection}>
                          <h4>via / advisory</h4>
                          {vulnerability.via === null ? (
                            <p className={styles.unknown}>未知（via 字段缺失）</p>
                          ) : vulnerability.via.length === 0 ? (
                            <p className={styles.muted}>空数组：未列出 via 条目</p>
                          ) : (
                            <ul className={styles.detailList}>
                              {vulnerability.via.map((entry, index) =>
                                typeof entry === 'string' ? (
                                  <li key={`${entry}-${index}`} className={styles.mono}>
                                    依赖引用：{entry}
                                  </li>
                                ) : (
                                  <li key={`${entry.source ?? 'advisory'}-${index}`}>
                                    <strong>{entry.title ?? '标题未知'}</strong>
                                    <div>
                                      来源：{entry.source ?? '未知'} · 级别：
                                      {formatSeverity(entry.severity)} · 范围：
                                      {entry.range ?? '未知'}
                                    </div>
                                    {entry.url ? (
                                      <div className={styles.urlText}>{entry.url}</div>
                                    ) : (
                                      <div className={styles.muted}>未提供 advisory URL</div>
                                    )}
                                  </li>
                                ),
                              )}
                            </ul>
                          )}
                        </section>
                        <section className={styles.detailSection}>
                          <h4>依赖链 / nodes（物理路径中可识别的包序列，不含项目根）</h4>
                          {vulnerability.nodes === null ? (
                            <p className={styles.unknown}>未知（nodes 字段缺失）</p>
                          ) : vulnerability.nodes.length === 0 ? (
                            <p className={styles.muted}>空数组：未提供安装路径实例</p>
                          ) : (
                            <ul className={styles.detailList}>
                              {vulnerability.nodes.map((node, nodeIndex) => {
                                const chain = parseDependencyPath(node);
                                return (
                                  <li key={`${node}-${nodeIndex}`}>
                                    <div className={styles.chain}>
                                      {chain
                                        ? chain.join(' › ')
                                        : '无法从该路径解析包序列'}
                                    </div>
                                    <div className={styles.rawPath}>{node}</div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          <h4 className={styles.effectsHeading}>effects</h4>
                          {vulnerability.effects === null ? (
                            <p className={styles.unknown}>未知（effects 字段缺失）</p>
                          ) : vulnerability.effects.length === 0 ? (
                            <p className={styles.muted}>空数组：未列出受影响依赖</p>
                          ) : (
                            <p className={styles.mono}>
                              {vulnerability.effects.join(', ')}
                            </p>
                          )}
                        </section>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </Card>
          <p className={styles.footerHint}>
            优先级仅依据报告中的严重级别、直接/传递标记、修复状态和路径数量排列；未知值不视为安全，也不会被当成 0。升级前请核对 advisory、破坏性变更并运行测试。
          </p>
        </>
      ) : null}
    </div>
  );
}
