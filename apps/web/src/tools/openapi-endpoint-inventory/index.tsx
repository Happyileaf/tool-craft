'use client';

import React from 'react';
import { Alert, Button, Card, Empty, Input, Select, Space, Table, Tag, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_SAMPLE_INPUT,
  EMPTY_FILTERS,
  HTTP_METHODS,
  MAX_INPUT_CHARACTERS,
  MAX_UPLOAD_BYTES,
  METHOD_COLORS,
  UNTAGGED_FILTER_VALUE,
} from './constants';
import {
  calculateInventoryStats,
  filterOperations,
  parseOpenApiInventory,
} from './utils/openapi';
import { operationsToCsv, operationsToJson, operationsToMarkdown } from './utils/exporters';
import type { EndpointOperation, HttpMethod, InventoryParameter, InventoryResponse } from './utils/types';
import styles from './index.module.css';

const responseGroups = ['1xx', '2xx', '3xx', '4xx', '5xx'];

function download(content: string, filename: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function requiredLabel(required: boolean | null) {
  if (required === true) return '必填';
  if (required === false) return '可选';
  return '未知';
}

const ParameterTable: React.FC<{ parameters: InventoryParameter[] }> = ({ parameters }) => {
  if (parameters.length === 0) return <Typography.Text type="secondary">无参数</Typography.Text>;
  return (
    <div className={styles.detailTableWrap}>
      <table className={styles.detailTable}>
        <thead>
          <tr>
            <th>名称</th>
            <th>位置</th>
            <th>必填</th>
            <th>类型 / Schema</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody>
          {parameters.map((parameter, index) => (
            <tr key={`${parameter.in}-${parameter.name}-${index}`}>
              <td className={styles.mono}>{parameter.name}</td>
              <td><Tag>{parameter.in}</Tag></td>
              <td>{requiredLabel(parameter.required)}</td>
              <td className={styles.mono}>{parameter.schema || '—'}</td>
              <td>
                {parameter.description || '—'}
                {parameter.ref && <div className={styles.refText}>{parameter.ref}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ResponseTable: React.FC<{ responses: InventoryResponse[] }> = ({ responses }) => {
  if (responses.length === 0) return <Typography.Text type="secondary">未声明响应</Typography.Text>;
  return (
    <div className={styles.detailTableWrap}>
      <table className={styles.detailTable}>
        <thead>
          <tr>
            <th>状态码</th>
            <th>说明</th>
            <th>Content Types</th>
          </tr>
        </thead>
        <tbody>
          {responses.map((response) => (
            <tr key={response.statusCode}>
              <td><Tag color={response.statusCode.startsWith('2') ? 'green' : /^[45]/.test(response.statusCode) ? 'red' : 'default'}>{response.statusCode}</Tag></td>
              <td>
                {response.description || '—'}
                {response.ref && <div className={styles.refText}>{response.ref}</div>}
              </td>
              <td>{response.contentTypes.length > 0 ? response.contentTypes.join(', ') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const OpenapiEndpointInventory: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [query, setQuery] = React.useState(EMPTY_FILTERS.query);
  const [method, setMethod] = React.useState<HttpMethod | 'all'>(EMPTY_FILTERS.method);
  const [tag, setTag] = React.useState(EMPTY_FILTERS.tag);
  const [response, setResponse] = React.useState(EMPTY_FILTERS.response);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const parsed = React.useMemo(() => parseOpenApiInventory(input), [input]);
  const inventory = parsed.ok ? parsed.inventory : null;
  const warnings = parsed.ok ? parsed.inventory.warnings : parsed.warnings;
  const operations = inventory?.operations ?? [];

  const filters = React.useMemo(() => ({ query, method, tag, response }), [query, method, tag, response]);
  const filtered = React.useMemo(() => filterOperations(operations, filters), [operations, filters]);
  const stats = React.useMemo(() => calculateInventoryStats(filtered), [filtered]);
  const allStats = React.useMemo(() => calculateInventoryStats(operations), [operations]);

  const selected = filtered.find((operation) => operation.id === selectedId) ?? filtered[0] ?? null;

  const responseOptions = React.useMemo(() => {
    const codes = [...new Set(operations.flatMap((operation) => operation.responses.map((item) => item.statusCode)))];
    const groups = responseGroups.filter((group) => codes.some((code) => code.startsWith(group[0] ?? '')));
    return [
      { value: 'all', label: '全部响应码' },
      ...groups.map((group) => ({ value: group, label: `${group} 响应` })),
      ...codes.sort((a, b) => a.localeCompare(b)).map((code) => ({ value: code, label: code })),
    ];
  }, [operations]);

  function resetFilters() {
    setQuery(EMPTY_FILTERS.query);
    setMethod(EMPTY_FILTERS.method);
    setTag(EMPTY_FILTERS.tag);
    setResponse(EMPTY_FILTERS.response);
  }

  function replaceInput(next: string) {
    setInput(next);
    resetFilters();
    setSelectedId(null);
  }

  async function readFile(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      message.error(`文件超过 ${MAX_UPLOAD_BYTES / 1024 / 1024} MB 上限，请拆分后重试`);
      return;
    }
    try {
      replaceInput(await file.text());
    } catch {
      message.error('文件读取失败，请重新选择');
    }
  }

  function exportFile(format: 'markdown' | 'csv' | 'json') {
    if (!inventory || filtered.length === 0) return;
    const context = {
      title: inventory.title,
      version: inventory.version,
      openapi: inventory.openapi,
    };
    if (format === 'markdown') {
      download(operationsToMarkdown(operations, filters, context), 'openapi-inventory.md', 'text/markdown;charset=utf-8');
    } else if (format === 'csv') {
      download(operationsToCsv(operations, filters), 'openapi-inventory.csv', 'text/csv;charset=utf-8');
    } else {
      download(operationsToJson(operations, filters, context), 'openapi-inventory.json', 'application/json;charset=utf-8');
    }
  }

  const columns: ColumnsType<EndpointOperation> = [
    {
      title: '方法',
      dataIndex: 'method',
      width: 92,
      render: (value: HttpMethod) => <Tag color={METHOD_COLORS[value]} className={styles.methodTag}>{value.toUpperCase()}</Tag>,
    },
    {
      title: '路径 / 摘要',
      dataIndex: 'path',
      render: (_, operation) => (
        <button type="button" className={styles.pathButton} onClick={() => setSelectedId(operation.id)}>
          <span className={styles.pathText}>{operation.path}</span>
          <span className={styles.summaryText}>{operation.summary || operation.description || '未提供摘要'}</span>
        </button>
      ),
    },
    {
      title: 'Operation ID',
      dataIndex: 'operationId',
      width: 180,
      render: (value: string) => <span className={styles.operationId}>{value || '—'}</span>,
    },
    {
      title: '标签',
      dataIndex: 'tags',
      width: 180,
      render: (tags: string[]) => tags.length > 0
        ? <Space size={[4, 4]} wrap>{tags.map((item) => <Tag key={item}>{item}</Tag>)}</Space>
        : <Typography.Text type="secondary">未分组</Typography.Text>,
    },
    {
      title: '请求体',
      dataIndex: 'requestBody',
      width: 82,
      render: (body: EndpointOperation['requestBody']) => body ? (body.required ? '必填' : '可选') : '—',
    },
    {
      title: '响应码',
      dataIndex: 'responses',
      width: 190,
      render: (responses: EndpointOperation['responses']) => (
        <Space size={[4, 4]} wrap>
          {responses.slice(0, 5).map((item) => <Tag key={item.statusCode}>{item.statusCode}</Tag>)}
          {responses.length > 5 && <Tag>+{responses.length - 5}</Tag>}
          {responses.length === 0 && '—'}
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Typography.Paragraph type="secondary" className={styles.intro}>
        在浏览器本地把 OpenAPI 3.x JSON 整理为可搜索的端点清单，提取参数、请求体和响应，并导出 Markdown、CSV 或 JSON。不会拉取外部 $ref，也不会上传文档。
      </Typography.Paragraph>

      <Card
        title="OpenAPI 3.x JSON"
        extra={
          <Space wrap>
            <input
              id="openapi-inventory-file"
              type="file"
              accept=".json,application/json"
              className={styles.hiddenInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
                event.target.value = '';
              }}
            />
            <Button icon={<UploadOutlined />} onClick={() => document.getElementById('openapi-inventory-file')?.click()}>
              打开 JSON
            </Button>
            <Button onClick={() => replaceInput(DEFAULT_SAMPLE_INPUT)}>载入示例</Button>
            <Button onClick={() => replaceInput('')}>清空</Button>
          </Space>
        }
      >
        <Input.TextArea
          aria-label="OpenAPI 3.x JSON 输入"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={12}
          spellCheck={false}
          className={styles.editor}
          placeholder={'粘贴 OpenAPI 3.x JSON，例如 {"openapi":"3.0.3", ...}'}
        />
        <div className={styles.inputMeta}>
          <span>仅支持单文件 JSON；YAML、Swagger 2.0、外部 $ref 解析和 schema diff 不在支持范围。</span>
          <span className={input.length > MAX_INPUT_CHARACTERS ? styles.overLimit : ''}>{input.length.toLocaleString()} 字符</span>
        </div>
      </Card>

      {!parsed.ok && (
        <Alert
          type="error"
          showIcon
          message="无法生成端点清单"
          description={parsed.error}
        />
      )}

      {warnings.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`诊断与兼容性提示（${warnings.length}）`}
          description={(
            <ul className={styles.warningList}>
              {warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}
            </ul>
          )}
        />
      )}

      {inventory && (
        <>
          <div className={styles.apiHeading}>
            <div>
              <Typography.Title level={4}>{inventory.title}</Typography.Title>
              <Typography.Text type="secondary">
                {inventory.version || '未提供版本'} · OpenAPI {inventory.openapi}
              </Typography.Text>
            </div>
            <Typography.Text type="secondary">
              当前 {filtered.length} / 全部 {allStats.operations} 个操作 · {allStats.paths} 个路径
            </Typography.Text>
          </div>

          <div className={styles.metricGrid}>
            <Card><span>筛选后操作</span><strong>{stats.operations}</strong><small>{stats.paths} 个路径</small></Card>
            <Card><span>标签 / 未分组</span><strong>{stats.tags} / {stats.untagged}</strong><small>当前结果</small></Card>
            <Card><span>请求体 / 已弃用</span><strong>{stats.withRequestBody} / {stats.deprecated}</strong><small>当前结果</small></Card>
            <Card><span>参数总数</span><strong>{stats.parameters}</strong><small>含路径级参数合并</small></Card>
            <Card><span>响应声明</span><strong>{stats.responses}</strong><small>{stats.responseCodes} 种状态码</small></Card>
            <Card><span>ID 提醒</span><strong>{stats.missingOperationIds + stats.duplicateOperationIds}</strong><small>缺失 {stats.missingOperationIds} · 重复组 {stats.duplicateOperationIds}</small></Card>
          </div>

          <Card
            title="端点清单"
            extra={(
              <Space wrap>
                <Button size="small" icon={<DownloadOutlined />} disabled={!selected || filtered.length === 0} onClick={() => exportFile('markdown')}>Markdown</Button>
                <Button size="small" icon={<DownloadOutlined />} disabled={filtered.length === 0} onClick={() => exportFile('csv')}>CSV</Button>
                <Button size="small" icon={<DownloadOutlined />} disabled={filtered.length === 0} onClick={() => exportFile('json')}>JSON</Button>
              </Space>
            )}
          >
            <div className={styles.filters}>
              <Input.Search
                aria-label="搜索端点"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索路径、ID、摘要、参数、响应码…"
                allowClear
              />
              <Select
                aria-label="HTTP 方法筛选"
                value={method}
                onChange={setMethod}
                options={[
                  { value: 'all', label: '全部方法' },
                  ...HTTP_METHODS.map((item) => ({ value: item, label: item.toUpperCase() })),
                ]}
              />
              <Select
                aria-label="标签筛选"
                value={tag}
                onChange={setTag}
                showSearch
                options={[
                  { value: 'all', label: '全部标签' },
                  ...allStats.tagCounts.map((item) => ({ value: item.tag, label: `${item.tag} (${item.count})` })),
                  ...(allStats.untagged > 0 ? [{ value: UNTAGGED_FILTER_VALUE, label: `未分组 (${allStats.untagged})` }] : []),
                ]}
              />
              <Select
                aria-label="响应码筛选"
                value={response}
                onChange={setResponse}
                showSearch
                options={responseOptions}
              />
              <Button onClick={resetFilters}>重置</Button>
            </div>

            <Table<EndpointOperation>
              rowKey="id"
              columns={columns}
              dataSource={filtered}
              size="middle"
              scroll={{ x: 980 }}
              pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 25, 50, 100], showTotal: (total) => `共 ${total} 个操作` }}
              rowClassName={(operation) => operation.id === selected?.id ? styles.selectedRow ?? '' : ''}

              locale={{ emptyText: <Empty description="没有符合筛选条件的操作" /> }}
            />
          </Card>

          <Card
            title="操作详情"
            extra={selected ? <span className={styles.detailId}>{selected.operationId || selected.id}</span> : null}
          >
            {selected ? (
              <div className={styles.detailContent}>
                <div className={styles.detailTitleRow}>
                  <Tag color={METHOD_COLORS[selected.method]} className={styles.methodTag}>{selected.method.toUpperCase()}</Tag>
                  <code>{selected.path}</code>
                  {selected.deprecated && <Tag color="volcano">已弃用</Tag>}
                </div>
                <p className={styles.operationSummary}>{selected.summary || selected.description || '未提供摘要或描述'}</p>
                {selected.summary && selected.description && <p className={styles.operationDescription}>{selected.description}</p>}
                <div className={styles.detailMeta}>
                  <span><strong>Operation ID：</strong>{selected.operationId || '—'}</span>
                  <span><strong>标签：</strong>{selected.tags.join(', ') || '未分组'}</span>
                </div>

                <section className={styles.detailSection}>
                  <h4>参数（{selected.parameters.length}）</h4>
                  <ParameterTable parameters={selected.parameters} />
                </section>

                <section className={styles.detailSection}>
                  <h4>请求体</h4>
                  {selected.requestBody ? (
                    <div className={styles.requestBody}>
                      <Space wrap>
                        <Tag color={selected.requestBody.required ? 'orange' : 'default'}>{requiredLabel(selected.requestBody.required)}</Tag>
                        {selected.requestBody.contentTypes.map((contentType) => <Tag key={contentType} color="blue">{contentType}</Tag>)}
                        {selected.requestBody.contentTypes.length === 0 && <Typography.Text type="secondary">未声明 content</Typography.Text>}
                      </Space>
                      {selected.requestBody.description && <p>{selected.requestBody.description}</p>}
                      {selected.requestBody.ref && <code className={styles.refText}>{selected.requestBody.ref}</code>}
                    </div>
                  ) : <Typography.Text type="secondary">无请求体</Typography.Text>}
                </section>

                <section className={styles.detailSection}>
                  <h4>响应（{selected.responses.length}）</h4>
                  <ResponseTable responses={selected.responses} />
                </section>
              </div>
            ) : <Empty description="选择一个操作查看详情" />}
          </Card>
        </>
      )}
    </div>
  );
};

export default OpenapiEndpointInventory;
