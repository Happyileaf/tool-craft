'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  FolderOpenOutlined,
  InfoCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { MAX_FILE_COUNT, MAX_FILE_SIZE } from './constants';
import type { HashWorkerRequest, HashWorkerResponse, HashWorkerFile } from './hash.worker';
import {
  buildDuplicatesCsv,
  buildHashPlan,
  buildScanResult,
  filterAndSortGroups,
  formatBytes,
  toSelectedFiles,
  type DuplicateGroup,
  type FileIssue,
  type GroupSortOption,
  type ScanResult,
} from './utils/duplicates';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

const PAGE_SIZE = 10;
const numberFormatter = new Intl.NumberFormat('zh-CN');

interface Selection {
  files: HashWorkerFile[];
  omittedCount: number;
}

type ScanPhase = 'idle' | 'hashing' | 'done';

function formatInteger(value: number): string {
  return numberFormatter.format(value);
}

function setDirectoryAttributes(input: HTMLInputElement | null): void {
  if (!input) return;
  input.setAttribute('webkitdirectory', '');
  input.setAttribute('directory', '');
}

function downloadCsv(csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'duplicate-files.csv';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exactBytes(value: number): string {
  return `${formatInteger(value)} 字节`;
}

const StatCards: React.FC<{ result: ScanResult }> = ({ result }) => {
  const items = [
    {
      label: '文件数',
      value: formatInteger(result.stats.fileCount),
      hint: result.stats.omittedCount
        ? `仅分析前 ${formatInteger(result.stats.fileCount - result.stats.omittedCount)} 个`
        : '本次选择的文件总数',
    },
    {
      label: (
        <span className={styles.statLabelWithIcon}>
          候选数
          <Tooltip title="大小至少出现两次、进入 SHA-256 计算的文件数；不含大小唯一及超限文件。">
            <InfoCircleOutlined />
          </Tooltip>
        </span>
      ),
      value: formatInteger(result.stats.candidateCount),
      hint: '同大小且需要计算哈希',
    },
    {
      label: '重复组数',
      value: formatInteger(result.stats.duplicateGroupCount),
      hint: '大小与 SHA-256 均相同',
    },
    {
      label: '冗余文件数',
      value: formatInteger(result.stats.redundantFileCount),
      hint: '每组保留 1 份后的其余副本',
    },
    {
      label: '可释放空间',
      value: formatBytes(result.stats.reclaimableBytes),
      hint: exactBytes(result.stats.reclaimableBytes),
      emphasized: true,
    },
  ];

  return (
    <div className={styles.stats}>
      {items.map((item) => (
        <div
          className={item.emphasized ? `${styles.statCard} ${styles.statCardEmphasis}` : styles.statCard}
          key={typeof item.label === 'string' ? item.label : 'candidate'}
        >
          <span className={styles.statLabel}>{item.label}</span>
          <span className={styles.statValue}>{item.value}</span>
          <span className={styles.statHint}>{item.hint}</span>
        </div>
      ))}
    </div>
  );
};

const IssueList: React.FC<{ issues: FileIssue[] }> = ({ issues }) => (
  <div className={styles.issueList}>
    {issues.map((issue) => (
      <div className={styles.issueRow} key={`${issue.kind}-${issue.file.id}`}>
        <div className={styles.issuePath} title={issue.file.path}>
          {issue.file.path}
        </div>
        <div className={styles.issueMessage}>
          {issue.kind === 'size-limit' ? '超出大小上限' : '读取失败'} · {issue.message}
        </div>
      </div>
    ))}
  </div>
);

const DuplicateFiles: React.FC<{ files: DuplicateGroup['files'] }> = ({ files }) => (
  <div className={styles.groupFiles}>
    <div className={styles.groupFilesHeader}>
      组内按路径排序；第一行仅作为导出时的保留标记，不会改动任何磁盘文件。
    </div>
    {files.map((file) => (
      <div className={styles.fileRow} key={file.id}>
        <div className={styles.fileInfo}>
          <span className={styles.fileName}>{file.name}</span>
          <span className={styles.filePath} title={file.path}>
            {file.path}
          </span>
        </div>
        <Tag color={file.redundant ? 'orange' : 'green'}>
          {file.redundant ? '冗余副本' : '保留标记'}
        </Tag>
        <span className={styles.fileSize} title={exactBytes(file.size)}>
          {formatBytes(file.size)}
        </span>
      </div>
    ))}
  </div>
);

/**
 * 本地重复文件查找器：大小预分组后在 Worker 内计算 SHA-256，只读分析，
 * 不提供删除、移动或修改文件的能力。
 */
const DuplicateFileFinder: React.FC<ToolComponentProps> = () => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const directoryInputRef = React.useRef<HTMLInputElement>(null);
  const workerRef = React.useRef<Worker | null>(null);
  const requestIdRef = React.useRef(0);

  const [selection, setSelection] = React.useState<Selection | null>(null);
  const [phase, setPhase] = React.useState<ScanPhase>('idle');
  const [result, setResult] = React.useState<ScanResult | null>(null);
  const [fatalError, setFatalError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [progress, setProgress] = React.useState({
    completed: 0,
    total: 0,
    currentPath: '',
  });
  const [query, setQuery] = React.useState('');
  const [sort, setSort] = React.useState<GroupSortOption>('reclaimable');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    setDirectoryAttributes(directoryInputRef.current);
  }, []);

  React.useEffect(
    () => () => {
      requestIdRef.current += 1;
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  const selectedBytes = React.useMemo(
    () => selection?.files.reduce((total, file) => total + file.size, 0) ?? 0,
    [selection],
  );

  const visibleGroups = React.useMemo(
    () => filterAndSortGroups(result?.groups ?? [], query, sort),
    [result, query, sort],
  );

  const handleCopy = async (text: string, successMessage: string): Promise<void> => {
    try {
      await copyToClipboard(text);
      message.success(successMessage);
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限或使用 CSV 导出。');
    }
  };

  const handleFiles = (fileList: FileList | File[]): void => {
    const allFiles = Array.from(fileList);
    if (allFiles.length === 0) return;

    requestIdRef.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;

    const acceptedFiles = allFiles.slice(0, MAX_FILE_COUNT);
    const selected = toSelectedFiles(acceptedFiles);
    const workerFiles = selected.map((item, index) => ({
      ...item,
      file: acceptedFiles[index] as File,
    }));

    setSelection({
      files: workerFiles,
      omittedCount: Math.max(0, allFiles.length - MAX_FILE_COUNT),
    });
    setResult(null);
    setFatalError(null);
    setPhase('idle');
    setProgress({ completed: 0, total: 0, currentPath: '' });
    setQuery('');
    setSort('reclaimable');
    setPage(1);
  };

  const startScan = (): void => {
    if (!selection || selection.files.length === 0) {
      setFatalError('请先选择至少一个文件。');
      return;
    }

    workerRef.current?.terminate();
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    const plan = buildHashPlan(selection.files);
    setResult(null);
    setFatalError(null);
    setQuery('');
    setSort('reclaimable');
    setPage(1);
    setProgress({ completed: 0, total: plan.candidates.length, currentPath: '' });

    if (plan.candidates.length === 0) {
      setResult(
        buildScanResult(selection.files, [], {
          oversized: plan.oversized,
          omittedCount: selection.omittedCount,
        }),
      );
      setPhase('done');
      return;
    }

    setPhase('hashing');
    let worker: Worker;
    try {
      worker = new Worker(new URL('./hash.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      setPhase('idle');
      setFatalError('无法启动本地处理线程，请更换支持 Web Worker 的浏览器后重试。');
      return;
    }

    workerRef.current = worker;
    const clearWorker = () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };

    worker.onmessage = (event: MessageEvent<HashWorkerResponse>) => {
      const response = event.data;
      if (response.requestId !== requestId) return;

      if (response.type === 'progress') {
        setProgress({
          completed: response.completed,
          total: response.total,
          currentPath: response.current.path,
        });
        return;
      }

      if (response.type === 'fatal') {
        clearWorker();
        setPhase('idle');
        setFatalError(response.error);
        return;
      }

      clearWorker();
      setResult(
        buildScanResult(selection.files, response.outcomes, {
          oversized: plan.oversized,
          omittedCount: selection.omittedCount,
        }),
      );
      setPhase('done');
    };

    worker.onerror = (event) => {
      if (requestIdRef.current !== requestId) return;
      event.preventDefault();
      clearWorker();
      setPhase('idle');
      setFatalError('本地处理线程意外停止，请重新扫描；已选文件不会被修改。');
    };

    const request: HashWorkerRequest = { requestId, files: plan.candidates };
    worker.postMessage(request);
  };

  const exportGroups = (groups: DuplicateGroup[]): void => {
    if (groups.length === 0) return;
    const csv = buildDuplicatesCsv(groups);
    downloadCsv(csv);
    message.success(`已导出当前筛选的 ${formatInteger(groups.length)} 个重复组`);
  };

  const columns: ColumnsType<DuplicateGroup> = [
    {
      title: '重复组 / SHA-256',
      dataIndex: 'sha256',
      key: 'hash',
      render: (sha256: string, group) => (
        <div className={styles.hashCell}>
          <Space size={6} wrap>
            <Tag color="blue">{group.id}</Tag>
            <span className={styles.muted}>{group.files.length} 个文件</span>
          </Space>
          <div className={styles.hashLine}>
            <span className={styles.mono}>{sha256}</span>
            <Button
              type="text"
              size="small"
              icon={<CopyOutlined />}
              aria-label={`复制 ${group.id} 的 SHA-256`}
              onClick={(event) => {
                event.stopPropagation();
                void handleCopy(sha256, 'SHA-256 已复制');
              }}
            />
          </div>
        </div>
      ),
    },
    {
      title: '单文件大小',
      dataIndex: 'size',
      key: 'size',
      width: 130,
      render: (size: number) => (
        <span title={exactBytes(size)}>{formatBytes(size)}</span>
      ),
    },
    {
      title: '冗余副本',
      dataIndex: 'redundantCount',
      key: 'redundantCount',
      width: 105,
      render: (count: number) => `${formatInteger(count)} 份`,
    },
    {
      title: '每组可释放',
      dataIndex: 'reclaimableBytes',
      key: 'reclaimableBytes',
      width: 140,
      render: (bytes: number) => (
        <strong className={styles.reclaimable} title={exactBytes(bytes)}>
          {formatBytes(bytes)}
        </strong>
      ),
    },
    {
      title: '首个路径',
      key: 'path',
      ellipsis: true,
      render: (_, group) => (
        <span className={styles.firstPath} title={group.files[0]?.path}>
          {group.files[0]?.path ?? '—'}
          {group.files.length > 1 ? ` 等 ${group.files.length} 个路径` : ''}
        </span>
      ),
    },
  ];

  const percent =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;
  const issueCount = result?.issues.length ?? 0;

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <div
          className={isDragging ? `${styles.dropzone} ${styles.dropzoneActive}` : styles.dropzone}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            handleFiles(event.dataTransfer.files);
          }}
        >
          <FileSearchOutlined className={styles.dropIcon} />
          <div className={styles.dropTitle}>拖入多个文件，或选择文件 / 目录</div>
          <div className={styles.dropHint}>
            先按大小筛选，再仅为同大小候选计算 SHA-256；最多 {formatInteger(MAX_FILE_COUNT)} 个文件，
            单文件读取上限 {formatBytes(MAX_FILE_SIZE)}
          </div>
          <Space wrap className={styles.selectionButtons}>
            <Button
              type="primary"
              icon={<UploadOutlined />}
              onClick={() => fileInputRef.current?.click()}
            >
              选择文件
            </Button>
            <Button icon={<FolderOpenOutlined />} onClick={() => directoryInputRef.current?.click()}>
              选择目录
            </Button>
          </Space>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className={styles.hiddenInput}
          onChange={(event) => {
            handleFiles(event.target.files ?? []);
            event.target.value = '';
          }}
        />
        <input
          ref={directoryInputRef}
          type="file"
          multiple
          className={styles.hiddenInput}
          onChange={(event) => {
            handleFiles(event.target.files ?? []);
            event.target.value = '';
          }}
        />

        <div className={styles.privacyNote}>
          <InfoCircleOutlined />
          文件只在本机浏览器中读取，不会上传；本工具仅生成只读报告，绝不删除、移动、重命名或修改文件。
          浏览器也不会提供磁盘绝对路径，目录选择时显示相对路径。
        </div>

        {selection ? (
          <div className={styles.selectionBar}>
            <div className={styles.selectionSummary}>
              <strong>已选择 {formatInteger(selection.files.length)} 个文件</strong>
              <span>合计 {formatBytes(selectedBytes)}</span>
              {selection.omittedCount > 0 ? (
                <Tag color="orange">另有 {formatInteger(selection.omittedCount)} 个未纳入</Tag>
              ) : null}
            </div>
            <Space wrap>
              <Button
                icon={<ReloadOutlined />}
                onClick={() => fileInputRef.current?.click()}
              >
                重新选择
              </Button>
              <Button
                type="primary"
                onClick={startScan}
                loading={phase === 'hashing'}
                disabled={phase === 'hashing'}
              >
                {phase === 'hashing' ? '正在分析' : result ? '重新扫描' : '开始查找重复'}
              </Button>
            </Space>
          </div>
        ) : null}

        {selection?.omittedCount ? (
          <Alert
            type="warning"
            showIcon
            message={`选择内容超过 ${formatInteger(MAX_FILE_COUNT)} 个文件，仅处理前 ${formatInteger(MAX_FILE_COUNT)} 个；其余 ${formatInteger(selection.omittedCount)} 个未读取、未参与统计。`}
          />
        ) : null}

        {fatalError ? (
          <Alert
            type="error"
            showIcon
            message={fatalError}
            action={
              <Button size="small" onClick={startScan}>
                重试
              </Button>
            }
          />
        ) : null}

        {phase === 'hashing' ? (
          <div className={styles.progressPanel} aria-live="polite">
            <Progress percent={percent} status="active" />
            <div className={styles.progressText}>
              正在计算 SHA-256：{formatInteger(progress.completed)} /{' '}
              {formatInteger(progress.total)} 个候选
            </div>
            {progress.currentPath ? (
              <div className={styles.currentFile} title={progress.currentPath}>
                已完成：{progress.currentPath}
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {result ? (
        <>
          <StatCards result={result} />

          {result.stats.omittedCount > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`统计中的文件总数包含未处理的 ${formatInteger(result.stats.omittedCount)} 个文件；候选、重复组和可释放空间均只来自实际处理范围。`}
            />
          ) : null}

          {result.groups.length > 0 ? (
            <Alert
              type={result.stats.reclaimableBytes > 0 ? 'success' : 'info'}
              showIcon
              message={
                result.stats.reclaimableBytes > 0
                  ? `发现 ${formatInteger(result.stats.redundantFileCount)} 份冗余副本；若每组仅保留 1 份，约可释放 ${formatBytes(result.stats.reclaimableBytes)}。这只是空间估算，未执行任何清理。`
                  : '发现零字节重复文件；删除它们不会释放实际磁盘数据块，因此可释放字节数为 0。'
              }
            />
          ) : (
            <Alert type="info" showIcon message="未发现内容完全相同的重复文件。" />
          )}

          {issueCount > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`${formatInteger(issueCount)} 个候选文件未能完成分析（读取失败 ${formatInteger(result.stats.readFailureCount)} 个，超限跳过 ${formatInteger(result.stats.oversizedCount)} 个）；其他文件的结果不受影响。`}
              description={<IssueList issues={result.issues} />}
            />
          ) : null}

          <Card className={styles.resultsCard}>
            <div className={styles.toolbar}>
              <div>
                <h2 className={styles.resultsTitle}>重复组明细</h2>
                <span className={styles.resultsMeta}>
                  当前显示 {formatInteger(visibleGroups.length)} / {formatInteger(result.groups.length)} 组
                </span>
              </div>
              <div className={styles.controls}>
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="搜索路径、文件名或 SHA-256"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  className={styles.searchInput}
                />
                <Select<GroupSortOption>
                  value={sort}
                  onChange={(value) => {
                    setSort(value);
                    setPage(1);
                  }}
                  className={styles.sortSelect}
                  options={[
                    { value: 'reclaimable', label: '按可释放空间排序' },
                    { value: 'size', label: '按单文件大小排序' },
                    { value: 'file-count', label: '按组内文件数排序' },
                    { value: 'path', label: '按首个路径排序' },
                  ]}
                />
                <Button
                  icon={<CopyOutlined />}
                  disabled={visibleGroups.length === 0}
                  onClick={() =>
                    void handleCopy(
                      `\uFEFF${buildDuplicatesCsv(visibleGroups)}`,
                      `已复制当前筛选的 ${formatInteger(visibleGroups.length)} 组 CSV`,
                    )
                  }
                >
                  复制 CSV
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  disabled={visibleGroups.length === 0}
                  onClick={() => exportGroups(visibleGroups)}
                >
                  导出 CSV
                </Button>
              </div>
            </div>

            {visibleGroups.length === 0 ? (
              <Empty
                description={query.trim() ? '没有匹配当前搜索条件的重复组' : '暂无重复组'}
              >
                {query.trim() ? (
                  <Button
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                    }}
                  >
                    清除搜索
                  </Button>
                ) : null}
              </Empty>
            ) : (
              <div className={styles.tableScroll}>
                <Table<DuplicateGroup>
                  rowKey="id"
                  size="small"
                  columns={columns}
                  dataSource={visibleGroups}
                  pagination={{
                    current: page,
                    pageSize: PAGE_SIZE,
                    showSizeChanger: false,
                    showTotal: (total) => `共 ${formatInteger(total)} 组`,
                    onChange: setPage,
                  }}
                  expandable={{
                    expandedRowRender: (group) => <DuplicateFiles files={group.files} />,
                    rowExpandable: (group) => group.files.length > 0,
                  }}
                  scroll={{ x: 860 }}
                />
              </div>
            )}
            <div className={styles.exportNote}>
              CSV 使用 UTF-8 BOM 和 CRLF，列为 group、path、size、sha256、redundant；
              导出范围为当前搜索与排序后的全部组，而非仅当前分页。
            </div>
          </Card>
        </>
      ) : null}
    </div>
  );
};

export default DuplicateFileFinder;
