'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileTextOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { SAMPLE_INPUT } from './constants';
import { buildCsvExport, buildJsonExport } from './utils/exporters';
import {
  filterAnalysis,
  getScopeOptions,
  parseMavenDependencyTree,
} from './utils/parser';
import type {
  ConflictPath,
  DepthFilter,
  GaGroup,
  MavenFilters,
  MavenNode,
  StatusFilter,
} from './utils/types';
import styles from './index.module.css';

const STATUS_LABELS: Record<MavenNode['status'], string> = {
  effective: '生效节点（未标记 omitted）',
  'omitted-conflict': '因冲突省略',
  'omitted-duplicate': '重复省略',
  'omitted-other': '其他省略',
};

const STATUS_COLORS: Record<MavenNode['status'], string> = {
  effective: 'green',
  'omitted-conflict': 'red',
  'omitted-duplicate': 'orange',
  'omitted-other': 'default',
};

function downloadFile(content: string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('copy failed');
}

function VersionList({
  label,
  versions,
  color,
}: {
  label: string;
  versions: string[];
  color: string;
}) {
  return (
    <div className={styles.versionLine}>
      <span className={styles.versionLabel}>{label}</span>
      {versions.length > 0 ? (
        <Space size={4} wrap>
          {versions.map((version) => (
            <Tag key={version} color={color} className={styles.mono}>
              {version}
            </Tag>
          ))}
        </Space>
      ) : (
        <span className={styles.muted}>—</span>
      )}
    </div>
  );
}

function NodePath({ node }: { node: MavenNode }) {
  return (
    <ol className={styles.pathList} aria-label="从模块根到当前节点的依赖路径">
      {node.path.map((item, index) => (
        <li key={`${node.pathLineNumbers[index]}-${item}`}>
          <span className={styles.pathLine}>L{node.pathLineNumbers[index]}</span>
          <span className={styles.mono}>{item}</span>
          {index < node.path.length - 1 ? <span aria-hidden="true">→</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Maven dependency:tree 本地摘要；不执行 Maven，也不发起网络请求。 */
export default function MavenDependencyTreeSummary({
  defaultInput,
}: ToolComponentProps) {
  const [input, setInput] = React.useState(defaultInput || SAMPLE_INPUT);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [filters, setFilters] = React.useState<MavenFilters>({
    query: '',
    module: 'all',
    depth: 'all',
    scope: 'all',
    status: 'all',
    onlyMultiVersion: false,
  });
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = React.useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileReadIdRef = React.useRef(0);

  const analysis = React.useMemo(() => parseMavenDependencyTree(input), [input]);
  const filtered = React.useMemo(() => filterAnalysis(analysis, filters), [analysis, filters]);
  const scopeOptions = React.useMemo(() => getScopeOptions(analysis), [analysis]);

  React.useEffect(() => {
    if (
      filters.module !== 'all' &&
      !analysis.modules.some((module) => String(module.index) === filters.module)
    ) {
      setFilters((current) => ({ ...current, module: 'all' }));
    }
  }, [analysis.modules, filters.module]);

  const selectedNode = selectedNodeId
    ? analysis.nodes.find((node) => node.id === selectedNodeId)
    : undefined;
  const selectedGroup = selectedGroupKey
    ? analysis.groups.find((group) => group.key === selectedGroupKey)
    : undefined;
  const firstGroupNodeId = selectedGroup?.nodeIds[0];
  const detailNode =
    selectedNode ??
    (firstGroupNodeId
      ? analysis.nodes.find((node) => node.id === firstGroupNodeId)
      : undefined);
  const detailGroup =
    selectedGroup ??
    (selectedNode
      ? analysis.groups.find(
          (group) =>
            group.groupId === selectedNode.coordinate.groupId &&
            group.artifactId === selectedNode.coordinate.artifactId,
        )
      : undefined);

  const replaceInput = (value: string): void => {
    fileReadIdRef.current += 1;
    setInput(value);
    setFileName(null);
    setSelectedNodeId(null);
    setSelectedGroupKey(null);
  };

  const handleFile = async (file: File): Promise<void> => {
    const readId = ++fileReadIdRef.current;
    try {
      const text = await file.text();
      if (readId !== fileReadIdRef.current) return;
      setInput(text);
      setFileName(file.name);
      setSelectedNodeId(null);
      setSelectedGroupKey(null);
    } catch {
      if (readId === fileReadIdRef.current) {
        messageApi.error('读取文件失败，请重试或直接粘贴文本');
      }
    }
  };

  const ensureExportable = (): boolean => {
    if (analysis.nodes.length === 0) {
      messageApi.warning('当前没有可导出的已确认节点');
      return false;
    }
    return true;
  };

  const handleDownload = (format: 'json' | 'csv'): void => {
    if (!ensureExportable()) return;
    if (format === 'json') {
      downloadFile(buildJsonExport(analysis), 'maven-dependency-tree.json', 'application/json;charset=utf-8');
    } else {
      downloadFile(buildCsvExport(analysis), 'maven-dependency-tree.csv', 'text/csv;charset=utf-8');
    }
    messageApi.success('已导出完整解析结果（不受筛选影响）');
  };

  const handleCopy = async (format: 'json' | 'csv'): Promise<void> => {
    if (!ensureExportable()) return;
    try {
      await copyText(format === 'json' ? buildJsonExport(analysis) : buildCsvExport(analysis));
      messageApi.success(`已复制完整 ${format.toUpperCase()}（不受筛选影响）`);
    } catch {
      messageApi.error('复制失败，请使用下载按钮或检查浏览器剪贴板权限');
    }
  };

  const openNode = (node: MavenNode): void => {
    setSelectedGroupKey(null);
    setSelectedNodeId(node.id);
  };

  const openGroup = (group: GaGroup): void => {
    setSelectedNodeId(null);
    setSelectedGroupKey(group.key);
  };

  const groupColumns: TableColumnsType<GaGroup> = [
    {
      title: 'groupId:artifactId',
      key: 'ga',
      width: 280,
      render: (_, group) => (
        <Button type="link" className={styles.gaButton} onClick={() => openGroup(group)}>
          <span className={styles.mono}>{group.key}</span>
        </Button>
      ),
    },
    {
      title: '版本集合',
      key: 'versions',
      width: 330,
      render: (_, group) => (
        <div className={styles.versionStack}>
          <VersionList label="生效" versions={group.effectiveVersions} color="green" />
          <VersionList label="省略" versions={group.omittedVersions} color="red" />
          <VersionList label="managed-from" versions={group.managedFromVersions} color="purple" />
        </div>
      ),
    },
    {
      title: '节点 / 生效 / 省略',
      key: 'counts',
      width: 150,
      render: (_, group) => (
        <Space size={4} wrap>
          <Tag>{group.nodeCount}</Tag>
          <Tag color="green">{group.effectiveCount}</Tag>
          <Tag color="red">{group.omittedCount}</Tag>
        </Space>
      ),
    },
    {
      title: '冲突 / 重复 / 托管',
      key: 'reasons',
      width: 165,
      render: (_, group) => (
        <Space size={4} wrap>
          <Tag color="red">冲突 {group.conflictCount}</Tag>
          <Tag color="orange">重复 {group.duplicateCount}</Tag>
          <Tag color="purple">托管 {group.managedCount}</Tag>
        </Space>
      ),
    },
    {
      title: '来源模块',
      dataIndex: 'moduleNames',
      key: 'modules',
      render: (modules: string[]) => (
        <Space size={4} wrap>
          {modules.map((module) => (
            <Tag key={module}>{module}</Tag>
          ))}
        </Space>
      ),
    },
  ];

  const conflictColumns: TableColumnsType<ConflictPath> = [
    {
      title: 'GA / 显示版本',
      key: 'ga',
      width: 260,
      render: (_, conflict) => (
        <Button type="link" className={styles.gaButton} onClick={() => setSelectedNodeId(conflict.nodeId)}>
          <span className={styles.mono}>
            {conflict.groupId}:{conflict.artifactId}:{conflict.displayedVersion}
          </span>
        </Button>
      ),
    },
    {
      title: '原因',
      key: 'reason',
      width: 210,
      render: (_, conflict) => (
        <Space direction="vertical" size={2}>
          <Tag color={STATUS_COLORS[conflict.status]}>{STATUS_LABELS[conflict.status]}</Tag>
          {conflict.conflictWith ? (
            <span className={styles.mono}>with {conflict.conflictWith}</span>
          ) : null}
        </Space>
      ),
    },
    {
      title: '模块 / 原始行',
      key: 'source',
      width: 180,
      render: (_, conflict) => (
        <span>
          {conflict.moduleName} <Tag>L{conflict.line}</Tag>
        </span>
      ),
    },
    {
      title: '冲突路径',
      dataIndex: 'path',
      key: 'path',
      render: (path: string[]) => <span className={`${styles.mono} ${styles.pathText}`}>{path.join(' > ')}</span>,
    },
  ];

  const annotationColumns: TableColumnsType<MavenNode> = [
    {
      title: 'GA / 显示版本',
      key: 'ga',
      width: 280,
      render: (_, node) => (
        <Button type="link" className={styles.gaButton} onClick={() => openNode(node)}>
          <span className={styles.mono}>
            {node.coordinate.groupId}:{node.coordinate.artifactId}:{node.coordinate.version}
          </span>
        </Button>
      ),
    },
    {
      title: '版本托管改写',
      key: 'managed',
      width: 210,
      render: (_, node) => node.managedFrom
        ? `${node.managedFrom} → ${node.coordinate.version}`
        : '—',
    },
    {
      title: 'scope 变化',
      key: 'scope',
      width: 200,
      render: (_, node) => node.scopeChange
        ? `${node.scopeChange.from} → ${node.scopeChange.to}`
        : '—',
    },
    {
      title: '模块 / 行号',
      key: 'source',
      width: 190,
      render: (_, node) => `${node.moduleName} · L${node.line}`,
    },
    {
      title: '完整路径',
      key: 'path',
      render: (_, node) => (
        <span className={`${styles.mono} ${styles.pathText}`}>{node.path.join(' > ')}</span>
      ),
    },
  ];

  const hasTree = analysis.nodes.length > 0;
  const summary = analysis.summary;
  const annotationNodes = filtered.nodes.filter(
    (node) => node.managedFrom !== null || node.scopeChange !== null,
  );

  return (
    <div className={styles.container}>
      {contextHolder}
      <Alert
        type="info"
        showIcon
        message="只读取粘贴的 Maven dependency:tree 文本"
        description="不执行 Maven、不访问仓库或网络，也不根据最大版本等规则推荐修复。omitted 与 version managed from 中的版本不会被当作实际生效版本。"
      />

      <Card
        size="small"
        title="dependency:tree 输出（支持多模块与 [INFO] 前缀）"
        extra={
          <Space wrap>
            {fileName ? <Tag>{fileName}</Tag> : null}
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.log,.out,text/plain"
              hidden
              aria-label="上传 Maven 依赖树文本文件"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
                event.target.value = '';
              }}
            />
            <Button
              size="small"
              icon={<UploadOutlined />}
              onClick={() => fileInputRef.current?.click()}
            >
              上传文本
            </Button>
            <Button size="small" icon={<FileTextOutlined />} onClick={() => replaceInput(SAMPLE_INPUT)}>
              示例
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => replaceInput('')}>
              清空
            </Button>
          </Space>
        }
      >
        <Input.TextArea
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setFileName(null);
          }}
          autoSize={{ minRows: 10, maxRows: 26 }}
          spellCheck={false}
          className={`${styles.mono} ${styles.editor}`}
          placeholder="在此粘贴 mvn dependency:tree -Dverbose 的完整输出…"
          aria-label="Maven 依赖树文本输入"
        />
      </Card>

      {analysis.message ? (
        <Alert
          type={analysis.status === 'partial' ? 'warning' : 'error'}
          showIcon
          message={analysis.status === 'partial' ? '已生成可确认的部分报告' : '未生成依赖树报告'}
          description={analysis.message}
        />
      ) : null}

      {analysis.warnings.length > 0 ? (
        <Card size="small" title={`解析警告（${analysis.warnings.length}，均保留原始行号）`}>
          <ul className={styles.warningList}>
            {analysis.warnings.map((warning, index) => (
              <li key={`${warning.code}-${warning.line}-${index}`}>
                <Tag color="orange">{warning.line === null ? '全局' : `L${warning.line}`}</Tag>
                <span>{warning.message}</span>
                {warning.rawLine ? (
                  <Tooltip title={warning.rawLine}>
                    <code className={styles.warningRaw}>{warning.rawLine.trim()}</code>
                  </Tooltip>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {hasTree ? (
        <>
          <div className={styles.statsGrid}>
            <Card size="small"><Statistic title="依赖节点（不含根）" value={summary.dependencyNodeCount} /></Card>
            <Card size="small"><Statistic title="生效节点" value={summary.effectiveCount} valueStyle={{ color: '#389e0d' }} /></Card>
            <Card size="small"><Statistic title="省略 / 冲突 / 重复" value={summary.omittedCount} suffix={`/ ${summary.conflictOmittedCount} / ${summary.duplicateOmittedCount}`} /></Card>
            <Card size="small"><Statistic title="多版本 GA（含省略/托管）" value={summary.multiVersionGaCount} /></Card>
            <Card size="small"><Statistic title="存在多个生效版本的 GA" value={summary.multipleEffectiveVersionGaCount} valueStyle={{ color: '#d4380d' }} /></Card>
            <Card size="small"><Statistic title="版本托管 / scope 变化" value={summary.managedCount} suffix={`/ ${summary.scopeChangeCount}`} /></Card>
          </div>

          <Card size="small" title="筛选、搜索与完整导出">
            <div className={styles.filterBar}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                value={filters.query}
                onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))}
                placeholder="搜索 GA、版本、路径、模块、原始行…"
                aria-label="搜索依赖"
                className={styles.searchInput}
              />
              <Select
                aria-label="按模块筛选"
                value={filters.module}
                className={styles.filterSelect}
                onChange={(module) => setFilters((current) => ({ ...current, module }))}
                options={[
                  { value: 'all', label: '全部模块' },
                  ...analysis.modules.map((module) => ({
                    value: String(module.index),
                    label: `${module.name}（L${module.rootLine}）`,
                  })),
                ]}
              />
              <Select<DepthFilter>
                aria-label="按依赖深度筛选"
                value={filters.depth}
                className={styles.filterSelect}
                onChange={(depth) => setFilters((current) => ({ ...current, depth }))}
                options={[
                  { value: 'all', label: '全部深度' },
                  { value: 'direct', label: '直接依赖（depth=1）' },
                  { value: 'transitive', label: '传递依赖（depth>1）' },
                ]}
              />
              <Select
                aria-label="按 scope 筛选"
                value={filters.scope}
                className={styles.filterSelect}
                onChange={(scope) => setFilters((current) => ({ ...current, scope }))}
                options={[
                  { value: 'all', label: '全部 scope' },
                  ...scopeOptions.map((scope) => ({
                    value: scope,
                    label: scope === 'none' ? '未记录 scope' : scope,
                  })),
                ]}
              />
              <Select<StatusFilter>
                aria-label="按冲突状态筛选"
                value={filters.status}
                className={styles.filterSelect}
                onChange={(status) => setFilters((current) => ({ ...current, status }))}
                options={[
                  { value: 'all', label: '全部状态' },
                  { value: 'effective', label: '生效节点' },
                  { value: 'omitted', label: '全部省略' },
                  { value: 'conflict', label: '冲突省略' },
                  { value: 'duplicate', label: '重复省略' },
                  { value: 'managed', label: 'version managed from' },
                  { value: 'scope-changed', label: 'scope 变化' },
                ]}
              />
              <Space size={6}>
                <Switch
                  size="small"
                  checked={filters.onlyMultiVersion}
                  onChange={(onlyMultiVersion) => setFilters((current) => ({ ...current, onlyMultiVersion }))}
                  aria-label="仅显示多版本 GA"
                />
                <span>仅多版本 GA</span>
              </Space>
              <Button
                onClick={() =>
                  setFilters({ query: '', module: 'all', depth: 'all', scope: 'all', status: 'all', onlyMultiVersion: false })
                }
              >
                重置筛选
              </Button>
            </div>

            <div className={styles.exportBar}>
              <span>
                当前视图：{filtered.gaCount} 个 GA / {filtered.nodeCount} 个节点 / {filtered.conflictCount} 条省略路径。
                所有导出始终包含完整原始解析结果，不受搜索和筛选影响。
              </span>
              <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => void handleCopy('json')}>复制完整 JSON</Button>
                <Button icon={<DownloadOutlined />} onClick={() => handleDownload('json')}>下载 JSON</Button>
                <Button icon={<CopyOutlined />} onClick={() => void handleCopy('csv')}>复制完整 CSV</Button>
                <Button icon={<DownloadOutlined />} onClick={() => handleDownload('csv')}>下载 CSV</Button>
              </Space>
            </div>

            {filtered.groups.length === 0 ? (
              <Empty description="没有符合当前筛选条件的依赖；完整导出仍可使用" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            ) : (
              <Table<GaGroup>
                rowKey="key"
                size="small"
                columns={groupColumns}
                dataSource={filtered.groups}
                scroll={{ x: 1080 }}
                pagination={{ pageSize: 10, showSizeChanger: false, showTotal: (total) => `共 ${total} 个 GA` }}
                expandable={{
                  expandedRowRender: (group) => (
                    <ul className={styles.occurrenceList}>
                      {group.nodeIds.map((id) => {
                        const node = analysis.nodes.find((item) => item.id === id);
                        if (!node) return null;
                        return (
                          <li key={id}>
                            <Button type="link" size="small" onClick={() => openNode(node)}>
                              L{node.line} · depth {node.depth} · {node.moduleName}
                            </Button>
                            <Tag color={STATUS_COLORS[node.status]}>{node.status}</Tag>
                            {node.managedFrom ? <Tag color="purple">from {node.managedFrom}</Tag> : null}
                            <code className={styles.occurrencePath}>{node.path.join(' > ')}</code>
                          </li>
                        );
                      })}
                    </ul>
                  ),
                }}
              />
            )}
          </Card>

          <Card size="small" title={`省略与冲突路径（当前 ${filtered.conflicts.length} 条）`}>
            <Table<ConflictPath>
              rowKey="nodeId"
              size="small"
              columns={conflictColumns}
              dataSource={filtered.conflicts}
              scroll={{ x: 900 }}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              locale={{ emptyText: <Empty description="当前筛选下没有省略节点" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
            />
          </Card>

          <Card size="small" title={`版本托管与 scope 变化（当前 ${annotationNodes.length} 条）`}>
            <Table<MavenNode>
              rowKey="id"
              size="small"
              columns={annotationColumns}
              dataSource={annotationNodes}
              scroll={{ x: 900 }}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              locale={{ emptyText: <Empty description="当前筛选下没有版本托管或 scope 变化" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
            />
          </Card>
        </>
      ) : null}

      {!input.trim() ? (
        <Card><Empty description="输入为空：粘贴依赖树、上传文本或载入示例后开始分析" /></Card>
      ) : null}

      <p className={styles.footerHint}>
        限制：按常见 ASCII 树缩进和括号标注解析；无法识别的行只产生警告。不同 Maven 版本、本地化输出或被截断的日志可能缺少信息。
        不下载 POM、不验证依赖是否存在、不判断漏洞，也不把“省略”解释为从所有报告中彻底消失。
      </p>

      <Drawer
        open={Boolean(detailNode || detailGroup)}
        width={680}
        title="依赖节点与完整路径详情"
        onClose={() => {
          setSelectedNodeId(null);
          setSelectedGroupKey(null);
        }}
      >
        {detailNode ? (
          <div className={styles.detail}>
            <Space wrap>
              <Tag color={STATUS_COLORS[detailNode.status]}>{STATUS_LABELS[detailNode.status]}</Tag>
              <Tag>L{detailNode.line}</Tag>
              <Tag>depth {detailNode.depth}</Tag>
              {detailNode.optional ? <Tag color="purple">optional</Tag> : null}
            </Space>
            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label="模块">{detailNode.moduleName}</Descriptions.Item>
              <Descriptions.Item label="坐标">
                <code className={styles.mono}>
                  {detailNode.coordinate.groupId}:{detailNode.coordinate.artifactId}:{detailNode.coordinate.type}
                  {detailNode.coordinate.classifier ? `:${detailNode.coordinate.classifier}` : ''}
                  :{detailNode.coordinate.version}:{detailNode.coordinate.scope ?? 'scope 未记录'}
                </code>
              </Descriptions.Item>
              <Descriptions.Item label="managed-from">{detailNode.managedFrom ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="冲突对象">{detailNode.conflictWith ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="scope 变化">
                {detailNode.scopeChange
                  ? `${detailNode.scopeChange.from} → ${detailNode.scopeChange.to}`
                  : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="原因代码">{detailNode.reasonCodes.join(', ')}</Descriptions.Item>
              <Descriptions.Item label="原始行号">{detailNode.line}</Descriptions.Item>
            </Descriptions>
            <section>
              <h3>从模块根到当前节点</h3>
              <NodePath node={detailNode} />
            </section>
            <section>
              <h3>原始行</h3>
              <pre className={styles.rawBlock}>{detailNode.rawLine}</pre>
            </section>
          </div>
        ) : null}

        {detailGroup ? (
          <section className={styles.groupOccurrences}>
            <h3>该 GA 的全部出现位置（完整报告）</h3>
            <p className={styles.muted}>{detailGroup.key}</p>
            <ul className={styles.occurrenceList}>
              {detailGroup.nodeIds.map((id) => {
                const node = analysis.nodes.find((item) => item.id === id);
                if (!node) return null;
                return (
                  <li key={id}>
                    <Button type="link" size="small" onClick={() => setSelectedNodeId(id)}>
                      L{node.line} · {node.coordinate.version} · {node.moduleName}
                    </Button>
                    <Tag color={STATUS_COLORS[node.status]}>{node.status}</Tag>
                    <code className={styles.occurrencePath}>{node.path.join(' > ')}</code>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </Drawer>
    </div>
  );
}

export { SAMPLE_INPUT };
