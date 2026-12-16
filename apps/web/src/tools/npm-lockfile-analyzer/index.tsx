'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  ClearOutlined,
  DownloadOutlined,
  FileTextOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import {
  parseLockfileText,
  filterAnalysis,
  serializeExport,
  type PackageGroup,
  type PackageInstance,
  type SortBy,
  type SortOrder,
} from './utils/npmLockfile';
import styles from './index.module.css';

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'instances', label: '按实例数' },
  { value: 'versions', label: '按版本数' },
  { value: 'name', label: '按包名' },
];

/** 展开行中的实例明细列。 */
const INSTANCE_COLUMNS: ColumnsType<PackageInstance> = [
  {
    title: '完整安装路径',
    dataIndex: 'path',
    width: '42%',
    render: (path: string) => <span className={styles.mono}>{path}</span>,
  },
  {
    title: '版本',
    dataIndex: 'version',
    width: 130,
    render: (version: string) => <Tag color="blue">{version}</Tag>,
  },
  {
    title: '标记',
    dataIndex: 'flags',
    width: 190,
    render: (_: unknown, instance: PackageInstance) => (
      <Space size={4} wrap>
        {instance.dev ? <Tag color="orange">dev</Tag> : null}
        {instance.optional ? <Tag color="purple">optional</Tag> : null}
        {instance.peer ? <Tag color="cyan">peer</Tag> : null}
        {!instance.dev && !instance.optional && !instance.peer ? (
          <span className={styles.muted}>—</span>
        ) : null}
      </Space>
    ),
  },
  {
    title: 'resolved',
    dataIndex: 'resolved',
    render: (resolved: string | null) =>
      resolved ? (
        <span className={`${styles.mono} ${styles.resolved}`} title={resolved}>
          {resolved}
        </span>
      ) : (
        <span className={styles.muted}>—</span>
      ),
  },
];

/**
 * npm package-lock.json 重复版本分析器：只在浏览器本地读取 packages，
 * 聚合依赖实例、版本分布与完整安装路径，不执行 npm，也不访问 registry。
 */
const NpmLockfileAnalyzer: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState<string>(defaultInput || DEFAULT_SAMPLE_INPUT);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [includeDev, setIncludeDev] = React.useState(true);
  const [onlyMultipleVersions, setOnlyMultipleVersions] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<SortBy>('instances');
  const [sortOrder, setSortOrder] = React.useState<SortOrder>('desc');
  const [dragging, setDragging] = React.useState(false);
  const [readingFile, setReadingFile] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const parsed = React.useMemo(() => parseLockfileText(input), [input]);

  const filtered = React.useMemo(() => {
    if (!parsed.ok) {
      return null;
    }
    return filterAnalysis(parsed.analysis, {
      query,
      includeDev,
      onlyMultipleVersions,
      sortBy,
      sortOrder,
    });
  }, [parsed, query, includeDev, onlyMultipleVersions, sortBy, sortOrder]);

  const handleLoadSample = (): void => {
    setInput(defaultInput || DEFAULT_SAMPLE_INPUT);
    setFileName(null);
  };

  const handleClear = (): void => {
    setInput('');
    setFileName(null);
  };

  const handleFile = async (file: File): Promise<void> => {
    setReadingFile(true);
    try {
      const text = await file.text();
      setInput(text);
      setFileName(file.name);
    } catch {
      message.error('读取文件失败，请重试或直接粘贴锁文件内容');
    } finally {
      setReadingFile(false);
    }
  };

  const handleExport = (): void => {
    if (!filtered || filtered.groups.length === 0) {
      message.warning('当前筛选结果为空，暂无可导出的分组');
      return;
    }

    const blob = new Blob([serializeExport(filtered)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `npm-lockfile-analysis-v${filtered.lockfileVersion}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    message.success('已导出当前筛选结果 JSON');
  };

  const columns: ColumnsType<PackageGroup> = [
    {
      title: '包名',
      dataIndex: 'name',
      width: 250,
      render: (name: string) => <span className={styles.packageName}>{name}</span>,
    },
    {
      title: '实例数',
      dataIndex: 'instanceCount',
      width: 90,
      render: (count: number) => <Tag>{count}</Tag>,
    },
    {
      title: '不同版本数',
      dataIndex: 'versionCount',
      width: 110,
      render: (count: number) => (
        <Tag color={count > 1 ? 'volcano' : 'green'}>{count}</Tag>
      ),
    },
    {
      title: '版本分布（版本 × 实例数）',
      dataIndex: 'versions',
      render: (versions: PackageGroup['versions']) => (
        <Space size={[4, 4]} wrap>
          {versions.map((version) => (
            <Tag key={version.version} color="blue">
              {version.version} × {version.count}
            </Tag>
          ))}
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="纯本地分析，不执行 npm，不访问 registry"
        description="实例仅来自顶层 packages；根路径“”不计入。v2 的 dependencies 树不参与递归补全，optional / peer 实例默认保留。"
      />

      <Card
        size="small"
        title={
          <Space size={8} wrap>
            <FileTextOutlined />
            <span>package-lock.json（支持 lockfileVersion 2 / 3）</span>
            {fileName ? <Tag>{fileName}</Tag> : null}
          </Space>
        }
        extra={
          <Space wrap>
            <Button size="small" icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </Space>
        }
      >
        <div
          className={`${styles.dropzone} ${dragging ? styles.dropzoneDragging : ''}`}
          role="button"
          tabIndex={0}
          aria-label="选择或拖入 package-lock.json"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) {
              void handleFile(file);
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void handleFile(file);
              }
              event.target.value = '';
            }}
          />
          <UploadOutlined />
          <span>{readingFile ? '正在读取文件…' : '点击选择或拖入单个 package-lock.json 文件'}</span>
          <span className={styles.dropzoneHint}>文件只在当前浏览器标签页内读取</span>
        </div>

        <Input.TextArea
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setFileName(null);
          }}
          autoSize={{ minRows: 12, maxRows: 26 }}
          spellCheck={false}
          className={`${styles.mono} ${styles.editor}`}
          placeholder="在此粘贴 package-lock.json 内容..."
          aria-label="锁文件 JSON 输入"
        />
      </Card>

      {!parsed.ok ? (
        <Alert type="error" showIcon message="无法分析锁文件" description={parsed.error} />
      ) : null}

      <div className={styles.statsGrid}>
        <Card size="small">
          <Statistic
            title="总体包实例数"
            value={parsed.ok ? parsed.analysis.summary.totalInstances : '—'}
          />
          <div className={styles.statHint}>packages 中可识别的依赖路径</div>
        </Card>
        <Card size="small">
          <Statistic
            title="唯一名"
            value={parsed.ok ? parsed.analysis.summary.uniqueNames : '—'}
          />
          <div className={styles.statHint}>按 unscoped / scoped 包名合并</div>
        </Card>
        <Card size="small">
          <Statistic
            title="多版本包数"
            value={parsed.ok ? parsed.analysis.summary.multiVersionPackageCount : '—'}
            valueStyle={{ color: '#d4380d' }}
          />
          <div className={styles.statHint}>不同 version 数量大于 1</div>
        </Card>
      </div>

      <Card
        size="small"
        title={
          filtered
            ? `分析结果（当前 ${filtered.summary.uniqueNames} 个包 / ${filtered.summary.totalInstances} 个实例）`
            : '分析结果'
        }
        extra={
          <Button
            type="primary"
            size="small"
            icon={<DownloadOutlined />}
            disabled={!filtered || filtered.groups.length === 0}
            onClick={handleExport}
          >
            导出筛选后 JSON
          </Button>
        }
      >
        <div className={styles.filterBar}>
          <Input
            allowClear
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="按包名搜索，不区分大小写"
            className={styles.searchInput}
            aria-label="按包名搜索"
          />
          <Space size={6}>
            <Switch
              size="small"
              checked={includeDev}
              onChange={setIncludeDev}
              aria-label="包含 dev 实例"
            />
            <span>包含 dev</span>
          </Space>
          <Space size={6}>
            <Switch
              size="small"
              checked={onlyMultipleVersions}
              onChange={setOnlyMultipleVersions}
              aria-label="仅看多版本"
            />
            <span>仅看多版本</span>
          </Space>
          <div className={styles.sortControls}>
            <Select<SortBy>
              size="middle"
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={setSortBy}
              aria-label="排序字段"
              className={styles.sortSelect}
            />
            <Button
              icon={sortOrder === 'desc' ? <ArrowDownOutlined /> : <ArrowUpOutlined />}
              onClick={() => setSortOrder((order) => (order === 'desc' ? 'asc' : 'desc'))}
              title={sortOrder === 'desc' ? '当前降序，点击切换升序' : '当前升序，点击切换降序'}
            >
              {sortOrder === 'desc' ? '降序' : '升序'}
            </Button>
          </div>
        </div>

        <div className={styles.resultHint}>
          点击行首展开查看完整路径、版本、dev / optional / peer 标记与 resolved。
          筛选后的实例和版本分布会重新汇总并用于导出。
        </div>

        {filtered && filtered.groups.length === 0 ? (
          <Empty
            description={
              parsed.ok && parsed.analysis.summary.totalInstances === 0
                ? '未在 packages 中找到 node_modules 依赖实例'
                : '没有符合当前筛选条件的包'
            }
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        ) : null}

        {filtered && filtered.groups.length > 0 ? (
          <Table<PackageGroup>
            rowKey="name"
            size="small"
            columns={columns}
            dataSource={filtered.groups}
            pagination={{
              pageSize: 10,
              showSizeChanger: false,
              showTotal: (total) => `共 ${total} 个包`,
            }}
            expandable={{
              expandedRowRender: (group) => (
                <Table<PackageInstance>
                  rowKey="path"
                  size="small"
                  columns={INSTANCE_COLUMNS}
                  dataSource={group.instances}
                  pagination={false}
                  className={styles.instanceTable}
                />
              ),
              rowExpandable: (group) => group.instances.length > 0,
            }}
          />
        ) : null}
      </Card>

      <p className={styles.footerHint}>
        缺少 version 的实例归入“未记录”，不会根据 semver 范围或目录猜测版本。
        resolved 仅作为文本展示，工具不会请求该地址。
      </p>
    </div>
  );
};

export { DEFAULT_SAMPLE_INPUT };
export default NpmLockfileAnalyzer;
