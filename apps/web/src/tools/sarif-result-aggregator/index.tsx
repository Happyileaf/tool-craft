'use client';

import React from 'react';
import { Alert, Button, Card, Input, Select, Space, Statistic, Table, Tag, Typography, message } from 'antd';
import { CopyOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_SAMPLE_INPUT,
  SEVERITIES,
  countFilterValues,
  countSeverities,
  filterIssues,
  groupIssues,
  issuesToCsv,
  issuesToJson,
  parseSarif,
  type SarifFilters,
  type SarifGroup,
  type SarifIssue,
  type SeverityFilter,
} from './utils/sarif';
import styles from './index.module.css';

const severityColors: Record<string, string> = {
  error: 'red',
  warning: 'orange',
  note: 'blue',
  none: 'default',
};

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const SarifResultAggregator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [severity, setSeverity] = React.useState<SeverityFilter>('all');
  const [ruleId, setRuleId] = React.useState('all');
  const [uri, setUri] = React.useState('all');
  const [tool, setTool] = React.useState('all');
  const [query, setQuery] = React.useState('');

  const parsed = React.useMemo(() => parseSarif(input), [input]);
  const analysis = parsed.ok ? parsed.analysis : null;
  const issues = React.useMemo(() => analysis?.issues ?? [], [analysis]);
  const filters = React.useMemo<SarifFilters>(
    () => ({ severity, ruleId, uri, tool, query }),
    [query, ruleId, severity, tool, uri],
  );
  const filtered = React.useMemo(() => filterIssues(issues, filters), [issues, filters]);
  const filteredCounts = React.useMemo(() => countSeverities(filtered), [filtered]);
  const facetCounts = React.useMemo(() => ({
    severity: countFilterValues(issues, filters, 'severity'),
    ruleId: countFilterValues(issues, filters, 'ruleId'),
    uri: countFilterValues(issues, filters, 'uri'),
    tool: countFilterValues(issues, filters, 'tool'),
  }), [issues, filters]);
  const ruleGroups = React.useMemo(() => groupIssues(issues, 'ruleId'), [issues]);
  const fileGroups = React.useMemo(() => groupIssues(issues, 'uri'), [issues]);
  const toolGroups = React.useMemo(() => groupIssues(issues, 'tool'), [issues]);

  function resetFilters() {
    setSeverity('all');
    setRuleId('all');
    setUri('all');
    setTool('all');
    setQuery('');
  }

  async function readFile(file: File) {
    try {
      setInput(await file.text());
      resetFilters();
    } catch {
      message.error('文件读取失败，请重新选择');
    }
    return false;
  }

  async function copy(content: string) {
    try {
      await copyToClipboard(content);
      message.success('已复制到剪贴板');
    } catch {
      message.error('复制失败，请手动选择文本');
    }
  }

  const selectOptions = (
    values: SarifGroup[],
    allLabel: string,
    counts: Map<string, number>,
  ) => [
    { value: 'all', label: allLabel },
    ...values.map((group) => ({
      value: group.key,
      label: `${group.key} (${counts.get(group.key) ?? 0})`,
    })),
  ];

  return (
    <div className={styles.container}>
      <Typography.Paragraph type="secondary">
        本地汇总 SARIF 2.1.0 的多个扫描 run。支持级别、规则、文件和工具筛选，报告不会上传或触发新的扫描。
      </Typography.Paragraph>

      <Card
        title="SARIF JSON"
        extra={
          <Space wrap>
            <input
              id="sarif-file"
              type="file"
              accept=".json,.sarif,application/json"
              className={styles.fileInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
                event.target.value = '';
              }}
            />
            <Button icon={<UploadOutlined />} onClick={() => document.getElementById('sarif-file')?.click()}>
              打开报告
            </Button>
            <Button onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>载入示例</Button>
          </Space>
        }
      >
        <Input.TextArea
          aria-label="SARIF JSON 输入"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={10}
          spellCheck={false}
          className={styles.editor}
        />
      </Card>

      {!parsed.ok && <Alert type="error" showIcon message="无法解析报告" description={parsed.error} />}

      {analysis && (
        <>
          <div className={styles.stats}>
            <Card><Statistic title="结果总数" value={filtered.length} /></Card>
            {SEVERITIES.map((level) => (
              <Card key={level}><Statistic title={level} value={filteredCounts[level]} valueStyle={{ color: level === 'error' ? '#cf1322' : undefined }} /></Card>
            ))}
          </div>

          <Card title="筛选与聚合" extra={<Button size="small" onClick={resetFilters}>重置筛选</Button>}>
            <div className={styles.filters}>
              <Select
                aria-label="级别筛选"
                value={severity}
                onChange={setSeverity}
                options={[
                  { value: 'all', label: '全部级别' },
                  ...SEVERITIES.map((level) => ({
                    value: level,
                    label: `${level} (${facetCounts.severity.get(level) ?? 0})`,
                  })),
                ]}
              />
              <Select
                aria-label="规则筛选"
                value={ruleId}
                onChange={setRuleId}
                showSearch
                options={selectOptions(ruleGroups, '全部规则', facetCounts.ruleId)}
              />
              <Select
                aria-label="文件筛选"
                value={uri}
                onChange={setUri}
                showSearch
                options={selectOptions(fileGroups, '全部文件', facetCounts.uri)}
              />
              <Select
                aria-label="工具筛选"
                value={tool}
                onChange={setTool}
                options={selectOptions(toolGroups, '全部工具', facetCounts.tool)}
              />
              <Input.Search
                aria-label="关键字筛选"
                placeholder="搜索消息、规则或位置"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                allowClear
              />
            </div>
            <Space className={styles.exportBar} wrap>
              <Typography.Text type="secondary">当前 {filtered.length} 条 / 共 {issues.length} 条</Typography.Text>
              <Button icon={<CopyOutlined />} onClick={() => void copy(issuesToJson(filtered, filters))}>复制 JSON</Button>
              <Button icon={<DownloadOutlined />} onClick={() => download(issuesToCsv(filtered), 'sarif-filtered.csv', 'text/csv;charset=utf-8')}>导出 CSV</Button>
              <Button icon={<DownloadOutlined />} onClick={() => download(issuesToJson(filtered, filters), 'sarif-filtered.json', 'application/json')}>导出 JSON</Button>
            </Space>
          </Card>

          <Card title="扫描结果" className={styles.results}>
            <Table<SarifIssue>
              rowKey="id"
              size="small"
              dataSource={filtered}
              pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (total) => `共 ${total} 条` }}
              locale={{ emptyText: '没有符合当前筛选条件的结果' }}
              expandable={{
                expandedRowRender: (issue) => (
                  <div className={styles.detail}>
                    <div><strong>Run：</strong>#{issue.runIndex + 1} / {issue.tool}；结果序号 #{issue.resultIndex + 1}</div>
                    <div><strong>消息：</strong>{issue.message}</div>
                    <div><strong>全部物理位置：</strong></div>
                    {issue.physicalLocations.length ? (
                      <ul className={styles.locations}>
                        {issue.physicalLocations.map((location, index) => (
                          <li key={`${location.uri}:${location.startLine ?? ''}:${location.startColumn ?? ''}:${index}`}>
                            <span>URI：{location.uri}</span>
                            <span>startLine：{location.startLine ?? ''}</span>
                            <span>startColumn：{location.startColumn ?? ''}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className={styles.emptyLocation}>未提供物理位置</div>
                    )}
                  </div>
                ),
              }}
              columns={[
                { title: '级别', dataIndex: 'severity', width: 100, render: (level: string) => <Tag color={severityColors[level]}>{level}</Tag> },
                { title: '规则', dataIndex: 'ruleId', width: 150, ellipsis: true },
                { title: '消息', dataIndex: 'message', ellipsis: true },
                { title: '位置', dataIndex: 'locations', width: 260, ellipsis: true, render: (locations: string[]) => locations[0] || '暂无物理位置' },
                { title: '工具', dataIndex: 'tool', width: 140, ellipsis: true },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
};

export default SarifResultAggregator;
