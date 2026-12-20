'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
  type TableColumnsType,
} from 'antd';
import { copyToClipboard } from '@/lib/utils';
import { SAMPLE_HISTORY } from './constants';
import {
  INSTRUCTION_TYPES,
  filterLayers,
  formatBytes,
  getSizeShare,
  instructionColor,
  layersToCsv,
  layersToJson,
  parseHistoryInput,
  sortLayers,
  summarizeLayers,
  type HistoryDiagnostic,
  type HistoryLayer,
  type InstructionType,
  type SizeFilter,
  type SortDirection,
  type SortField,
} from './utils/dockerHistory';
import styles from './index.module.css';

function StatCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={styles.statCard}>
      <div className={styles.statValue}>{value}</div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  );
}

function shortId(id: string): string {
  if (!id) return '—';
  const withoutPrefix = id.replace(/^sha256:/, '');
  return withoutPrefix.length > 16 ? `${withoutPrefix.slice(0, 16)}…` : withoutPrefix;
}

function diagnosticDescription(items: HistoryDiagnostic[]): React.ReactNode {
  const visible = items.slice(0, 6);
  return (
    <>
      <ul className={styles.diagnosticList}>
        {visible.map((item, index) => (
          <li key={`${item.code}-${item.lineNumber}-${item.position}-${index}`}>{item.message}</li>
        ))}
      </ul>
      {items.length > visible.length && <div>另有 {items.length - visible.length} 条诊断，请检查原始输入。</div>}
    </>
  );
}

function downloadText(content: string, filename: string, mime: string, withBom = false): void {
  const blob = new Blob([withBom ? `\uFEFF${content}` : content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Docker history 本地分析器：不连接 daemon，也不拉取镜像或读取层 tar。 */
const DockerHistoryAnalyzer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_HISTORY);
  const deferredInput = React.useDeferredValue(input);
  const [query, setQuery] = React.useState('');
  const [instruction, setInstruction] = React.useState<InstructionType | 'ALL'>('ALL');
  const [sizeFilter, setSizeFilter] = React.useState<SizeFilter>('all');
  const [sortField, setSortField] = React.useState<SortField>('order');
  const [sortDirection, setSortDirection] = React.useState<SortDirection>('asc');
  const [messageApi, contextHolder] = message.useMessage();

  const parsed = React.useMemo(() => parseHistoryInput(deferredInput), [deferredInput]);
  const summary = React.useMemo(() => summarizeLayers(parsed.layers), [parsed.layers]);
  const filtered = React.useMemo(
    () => filterLayers(parsed.layers, { query, instruction, sizeFilter }),
    [parsed.layers, query, instruction, sizeFilter],
  );
  const visibleLayers = React.useMemo(
    () => sortLayers(filtered, sortField, sortDirection),
    [filtered, sortField, sortDirection],
  );

  const jsonDiagnostics = parsed.diagnostics.filter(
    (item) => item.code === 'invalid-json' || item.code === 'invalid-record',
  );
  const sizeDiagnostics = parsed.diagnostics.filter(
    (item) => item.code === 'missing-size' || item.code === 'invalid-size',
  );
  const largestLayers = React.useMemo(
    () =>
      sortLayers(parsed.layers, 'size', 'desc')
        .filter((layer) => layer.bytes !== null && layer.bytes > 0)
        .slice(0, 5),
    [parsed.layers],
  );
  const maxTypeCount = Math.max(1, ...summary.typeDistribution.map((item) => item.count));
  const hasFilters = query.trim() !== '' || instruction !== 'ALL' || sizeFilter !== 'all';

  const resetFilters = () => {
    setQuery('');
    setInstruction('ALL');
    setSizeFilter('all');
  };

  const changeSortField = (field: SortField) => {
    setSortField(field);
    if (field === 'order') {
      setSortDirection('asc');
    } else {
      setSortDirection('desc');
    }
  };

  const handleCopy = async (format: 'json' | 'csv') => {
    if (visibleLayers.length === 0) return;
    const content = format === 'json' ? layersToJson(visibleLayers) : layersToCsv(visibleLayers, summary.totalBytes);
    try {
      await copyToClipboard(content);
      messageApi.success(`已复制当前结果 ${format.toUpperCase()}`);
    } catch {
      messageApi.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const handleDownload = (format: 'json' | 'csv') => {
    if (visibleLayers.length === 0) return;
    if (format === 'json') {
      downloadText(layersToJson(visibleLayers), 'docker-history-layers.json', 'application/json;charset=utf-8');
    } else {
      downloadText(layersToCsv(visibleLayers, summary.totalBytes), 'docker-history-layers.csv', 'text/csv;charset=utf-8', true);
    }
    messageApi.success(`已导出当前结果 ${format.toUpperCase()}`);
  };

  const columns: TableColumnsType<HistoryLayer> = [
    {
      title: '#',
      dataIndex: 'position',
      width: 58,
      fixed: 'left',
    },
    {
      title: 'ID',
      dataIndex: 'id',
      width: 154,
      render: (id: string) => (
        <Tooltip title={id || '该记录没有 ID；构建指令层缺少 ID 很常见'}>
          <span className={styles.mono}>{shortId(id)}</span>
        </Tooltip>
      ),
    },
    {
      title: '指令',
      dataIndex: 'instruction',
      width: 102,
      render: (type: InstructionType) => <Tag color={instructionColor(type)}>{type}</Tag>,
    },
    {
      title: '完整 CreatedBy / 标签 / 注释',
      dataIndex: 'createdBy',
      render: (_: string, layer) => (
        <div className={styles.createdBy}>
          <span className={styles.mono}>{layer.createdBy || '—'}</span>
          {layer.tags.length > 0 && (
            <span className={styles.cellSub}>
              {layer.tags.map((tag) => (
                <Tag key={tag} style={{ marginInlineEnd: 4 }}>
                  {tag}
                </Tag>
              ))}
            </span>
          )}
          {layer.comment && <span className={styles.cellSub}>Comment：{layer.comment}</span>}
        </div>
      ),
    },
    {
      title: '大小 / 占已知总量',
      dataIndex: 'bytes',
      width: 172,
      render: (_: number | null, layer) => {
        if (layer.bytes === null) {
          return (
            <div>
              <Tag color={layer.sizeStatus === 'invalid' ? 'red' : 'orange'}>
                {layer.sizeStatus === 'invalid' ? '大小非法' : '缺少 Size'}
              </Tag>
              <span className={styles.cellSub}>{layer.sizeRaw ?? '字段缺失'}</span>
            </div>
          );
        }
        const share = getSizeShare(layer.bytes, summary.totalBytes);
        return (
          <div>
            <span className={styles.sizeValue}>{formatBytes(layer.bytes)}</span>
            <span className={styles.cellSub}>
              {layer.sizeRaw ?? '—'} · {(share * 100).toFixed(1)}%
            </span>
            {layer.bytes > 0 && (
              <span className={styles.shareTrack}>
                <span className={styles.shareFill} style={{ width: `${Math.max(1, share * 100)}%` }} />
              </span>
            )}
          </div>
        );
      },
    },
    {
      title: '创建时间',
      dataIndex: 'createdAtIso',
      width: 202,
      render: (_: string | null, layer) => (
        <Tooltip title={layer.createdAtRaw ?? '缺少 Created 字段'}>
          <span className={styles.mono}>{layer.createdAtIso ?? layer.createdAtRaw ?? '—'}</span>
          {layer.createdAtRaw && layer.createdAtIso === null && <span className={styles.cellSub}>时间无法解析</span>}
        </Tooltip>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Card
        title="docker history 原始输出"
        extra={
          <Space wrap>
            <Button size="small" onClick={() => setInput(SAMPLE_HISTORY)}>
              载入示例
            </Button>
            <Button size="small" onClick={() => setInput('')}>
              清空
            </Button>
          </Space>
        }
      >
        <p className={styles.hint}>
          执行 <code className={styles.mono}>docker history --no-trunc --format {'{{json .}}'}</code>
          ，将 stdout 原样粘贴到这里。支持 JSON Lines、JSON 数组及单个对象；字段名大小写不敏感，坏行与异常 Size
          会产生诊断而不会中断其他记录。所有处理均在浏览器本地完成。
        </p>
        <Input.TextArea
          className={styles.editor}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          autoSize={{ minRows: 9, maxRows: 22 }}
          spellCheck={false}
          placeholder={'每行一个 JSON 对象，例如：\n{"CreatedBy":"/bin/sh -c #(nop) WORKDIR /app","Size":"0B","ID":"sha256:..."}'}
        />
      </Card>

      {(jsonDiagnostics.length > 0 || sizeDiagnostics.length > 0) && (
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          {jsonDiagnostics.length > 0 && (
            <Alert
              type="error"
              showIcon
              message={`${jsonDiagnostics.length} 条输入 / 记录错误`}
              description={diagnosticDescription(jsonDiagnostics)}
            />
          )}
          {sizeDiagnostics.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message={`${sizeDiagnostics.length} 条 Size 缺失或非法`}
              description={diagnosticDescription(sizeDiagnostics)}
            />
          )}
        </Space>
      )}

      <Card title="统计汇总" size="small">
        <div className={styles.statGrid}>
          <StatCard label="history 层数（不去重 ID）" value={summary.totalLayers} />
          <StatCard label="非零层" value={summary.nonzeroLayers} />
          <StatCard label="0B 层" value={summary.zeroLayers} />
          <StatCard label="大小缺失 / 非法" value={summary.unknownSizeLayers} />
          <StatCard label="已知大小合计（近似）" value={formatBytes(summary.totalBytes)} />
          <StatCard label="最大层（近似）" value={summary.maxBytes === null ? '—' : formatBytes(summary.maxBytes)} />
          <StatCard label="指令类型" value={summary.typeDistribution.length} />
        </div>

        <div className={styles.analysisGrid} style={{ marginTop: 18 }}>
          <div>
            <strong className={styles.panelTitle}>指令类型分布（层数 / 已知大小）</strong>
            {summary.typeDistribution.length === 0 ? (
              <span className={styles.hint}>暂无数据</span>
            ) : (
              summary.typeDistribution.map((item) => (
                <div key={item.type} className={styles.distributionRow}>
                  <Tag color={instructionColor(item.type)} style={{ justifySelf: 'start', marginInlineEnd: 0 }}>
                    {item.type}
                  </Tag>
                  <span className={styles.distributionBar}>
                    <span
                      className={styles.distributionFill}
                      style={{ width: `${Math.max(2, (item.count / maxTypeCount) * 100)}%` }}
                    />
                  </span>
                  <span className={styles.distributionMeta}>
                    {item.count} 层 · {formatBytes(item.bytes)}
                  </span>
                </div>
              ))
            )}
          </div>
          <div>
            <strong className={styles.panelTitle}>大层 Top 5</strong>
            {largestLayers.length === 0 ? (
              <span className={styles.hint}>暂无已知的非零大小层</span>
            ) : (
              <ol className={styles.topList}>
                {largestLayers.map((layer, index) => (
                  <li key={layer.key} className={styles.topItem}>
                    <span>{index + 1}</span>
                    <Tooltip title={layer.createdBy || layer.id}>
                      <span className={styles.topCommand}>
                        <Tag color={instructionColor(layer.instruction)} style={{ marginInlineEnd: 4 }}>
                          {layer.instruction}
                        </Tag>
                        <span className={styles.mono}>{layer.createdBy || layer.id || '—'}</span>
                      </span>
                    </Tooltip>
                    <span className={styles.topSize}>{formatBytes(layer.bytes ?? 0)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <Alert
          style={{ marginTop: 16 }}
          type="info"
          showIcon
          message="统计口径：history 大小之和不是镜像压缩大小，也不是实际新增磁盘占用"
          description="Size 来自 Docker 已格式化的历史记录，换算为字节只能得到近似值；基础层、共享层及重复 ID 的 history 行均按原记录保留。不同层可能共享相同文件，总和未扣除共享内容、层元数据、压缩差异或拉取后的解压开销。本工具不连接 Docker daemon，不拉取镜像，也不检查层 tar 内容。占比的分母是当前所有可解析 Size 的总和，不含缺失或非法记录。"
        />
      </Card>

      <Card
        title={`层明细（${visibleLayers.length} / ${summary.totalLayers}）`}
        size="small"
        extra={
          <Space wrap>
            <Button size="small" disabled={visibleLayers.length === 0} onClick={() => void handleCopy('json')}>
              复制 JSON
            </Button>
            <Button size="small" disabled={visibleLayers.length === 0} onClick={() => handleDownload('json')}>
              下载 JSON
            </Button>
            <Button size="small" disabled={visibleLayers.length === 0} onClick={() => void handleCopy('csv')}>
              复制 CSV
            </Button>
            <Button size="small" type="primary" disabled={visibleLayers.length === 0} onClick={() => handleDownload('csv')}>
              下载 CSV
            </Button>
          </Space>
        }
      >
        <div className={styles.toolbar}>
          <Input.Search
            className={styles.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            allowClear
            placeholder="搜索 ID、CreatedBy、标签、注释"
          />
          <Select<InstructionType | 'ALL'>
            aria-label="按指令类型筛选"
            value={instruction}
            style={{ width: 142 }}
            onChange={setInstruction}
            options={[
              { value: 'ALL', label: '全部指令' },
              ...INSTRUCTION_TYPES.map((type) => ({ value: type, label: type })),
            ]}
          />
          <Select<SizeFilter>
            aria-label="按大小状态筛选"
            value={sizeFilter}
            style={{ width: 156 }}
            onChange={setSizeFilter}
            options={[
              { value: 'all', label: '全部大小' },
              { value: 'nonzero', label: '仅非零层' },
              { value: 'zero', label: '仅 0B 层' },
              { value: 'unknown', label: '大小缺失 / 非法' },
            ]}
          />
          <Select<SortField>
            aria-label="排序字段"
            className={styles.sortSelect}
            value={sortField}
            onChange={changeSortField}
            options={[
              { value: 'order', label: '原始顺序' },
              { value: 'size', label: '按大小排序' },
              { value: 'time', label: '按时间排序' },
            ]}
          />
          <Button onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}>
            {sortDirection === 'asc' ? '升序' : '降序'}
          </Button>
          {hasFilters && <Button type="link" onClick={resetFilters}>重置筛选</Button>}
        </div>

        <Table<HistoryLayer>
          size="small"
          rowKey="key"
          columns={columns}
          dataSource={visibleLayers}
          scroll={{ x: 1120 }}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total) => `共 ${total} 条`,
          }}
          locale={{ emptyText: parsed.layers.length === 0 ? '粘贴 history JSON 后开始分析' : '没有符合筛选条件的层' }}
        />
      </Card>
    </div>
  );
};

export default DockerHistoryAnalyzer;
