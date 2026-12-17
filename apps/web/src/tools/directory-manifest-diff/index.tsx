'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Radio,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  DownloadOutlined,
  FolderOpenOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_MTIME_TOLERANCE_MS,
  MAX_FILES_PER_SIDE,
  MODIFIED_KIND_LABELS,
  MTIME_OPTIONS,
  PATH_EXAMPLE,
  STATUS_FILTER_OPTIONS,
  STATUS_META,
  type MtimeComparisonSetting,
} from './constants';
import {
  buildManifestDiffCsv,
  compareManifests,
  filterManifestEntries,
  summarizeManifestEntries,
  toManifestFile,
  type ManifestEntry,
  type ManifestFile,
  type ManifestStatus,
  type ManifestStatusFilter,
} from './utils/manifest';
import styles from './index.module.css';

interface DirectorySideState {
  selected: boolean;
  directoryName: string;
  files: ManifestFile[];
  totalCount: number;
  invalidCount: number;
  unsupportedRelativePath: boolean;
}

const numberFormatter = new Intl.NumberFormat('zh-CN');

function createEmptySide(): DirectorySideState {
  return {
    selected: false,
    directoryName: '',
    files: [],
    totalCount: 0,
    invalidCount: 0,
    unsupportedRelativePath: false,
  };
}

function setDirectoryAttributes(input: HTMLInputElement | null): void {
  if (!input) {
    return;
  }
  input.setAttribute('webkitdirectory', '');
  input.setAttribute('directory', '');
}

function formatInteger(value: number): string {
  return numberFormatter.format(value);
}

function formatBytes(value: number | null): string {
  if (value === null) {
    return '—';
  }
  if (value === 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1,
  );
  const amount = value / 1024 ** unitIndex;
  const digits = unitIndex === 0 || amount >= 100 ? 0 : 1;
  return `${amount.toFixed(digits)} ${units[unitIndex]}`;
}

function formatTimestamp(value: number | null): string {
  if (value === null) {
    return '—';
  }
  if (!Number.isFinite(value)) {
    return '无效时间';
  }
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function downloadCsv(content: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'directory-manifest-diff.csv';
  anchor.click();
  URL.revokeObjectURL(url);
}

const statusCards = [
  { status: 'only-left', countKey: 'onlyLeft' },
  { status: 'only-right', countKey: 'onlyRight' },
  { status: 'modified', countKey: 'modified' },
  { status: 'unchanged', countKey: 'unchanged' },
] as const satisfies ReadonlyArray<{
  status: ManifestStatus;
  countKey: keyof ReturnType<typeof summarizeManifestEntries>;
}>;

/**
 * 本地目录清单差异比较器：只读取文件元数据，按剥离首层根目录后的相对路径对齐。
 * 不调用 file.text()、arrayBuffer()，也不读取或上传文件内容。
 */
const DirectoryManifestDiff: React.FC<ToolComponentProps> = () => {
  const [left, setLeft] = React.useState<DirectorySideState>(createEmptySide);
  const [right, setRight] = React.useState<DirectorySideState>(createEmptySide);
  const [mtimeSetting, setMtimeSetting] =
    React.useState<MtimeComparisonSetting>(DEFAULT_MTIME_TOLERANCE_MS);
  const [statusFilter, setStatusFilter] = React.useState<ManifestStatusFilter>('all');
  const [search, setSearch] = React.useState('');

  const comparison = React.useMemo(() => {
    if (!left.selected || !right.selected) {
      return null;
    }
    return compareManifests(left.files, right.files, {
      mtimeToleranceMs: mtimeSetting === 'ignore' ? 0 : mtimeSetting,
      ignoreMtime: mtimeSetting === 'ignore',
    });
  }, [left, right, mtimeSetting]);

  const filteredEntries = React.useMemo(
    () => filterManifestEntries(comparison?.entries ?? [], { status: statusFilter, search }),
    [comparison, statusFilter, search],
  );
  const filteredSummary = React.useMemo(
    () => summarizeManifestEntries(filteredEntries),
    [filteredEntries],
  );

  const filterActive = statusFilter !== 'all' || search.trim().length > 0;
  const truncatedSides = [
    left.totalCount > MAX_FILES_PER_SIDE ? '左侧' : null,
    right.totalCount > MAX_FILES_PER_SIDE ? '右侧' : null,
  ].filter((side): side is string => side !== null);

  const handleDirectoryChange = (
    side: 'left' | 'right',
    event: React.ChangeEvent<HTMLInputElement>,
  ): void => {
    const selectedFiles = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';

    const consideredFiles = selectedFiles.slice(0, MAX_FILES_PER_SIDE);
    const files: ManifestFile[] = [];
    let invalidCount = 0;
    let directoryName = '';

    for (const file of consideredFiles) {
      if (!directoryName && file.webkitRelativePath.includes('/')) {
        directoryName = file.webkitRelativePath.split('/')[0] ?? '';
      }
      const manifestFile = toManifestFile(file);
      if (manifestFile) {
        files.push(manifestFile);
      } else {
        invalidCount += 1;
      }
    }

    const nextState: DirectorySideState = {
      selected: true,
      directoryName: directoryName || '已选择目录',
      files,
      totalCount: selectedFiles.length,
      invalidCount,
      unsupportedRelativePath:
        consideredFiles.length > 0 && invalidCount === consideredFiles.length,
    };

    if (side === 'left') {
      setLeft(nextState);
    } else {
      setRight(nextState);
    }
  };

  const handleClearSide = (side: 'left' | 'right'): void => {
    if (side === 'left') {
      setLeft(createEmptySide());
    } else {
      setRight(createEmptySide());
    }
  };

  const handleSwap = (): void => {
    setLeft(right);
    setRight(left);
  };

  const handleClearAll = (): void => {
    setLeft(createEmptySide());
    setRight(createEmptySide());
    setStatusFilter('all');
    setSearch('');
  };

  const handleExport = (): void => {
    if (!comparison || filteredEntries.length === 0) {
      return;
    }
    downloadCsv(buildManifestDiffCsv(filteredEntries));
    message.success(`已导出当前筛选的 ${filteredEntries.length} 条路径`);
  };

  const columns: ColumnsType<ManifestEntry> = [
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: ManifestStatus) => (
        <Tag color={STATUS_META[status].color}>{STATUS_META[status].label}</Tag>
      ),
    },
    {
      title: '相对路径',
      dataIndex: 'relativePath',
      key: 'relativePath',
      render: (relativePath: string) => (
        <span className={styles.pathCell}>{relativePath}</span>
      ),
    },
    {
      title: '大小：左 → 右',
      key: 'size',
      width: 190,
      render: (_, entry) => (
        <div
          className={styles.valuePair}
          title={`左侧 ${entry.left?.size ?? '—'} B；右侧 ${entry.right?.size ?? '—'} B`}
        >
          <span className={entry.sizeChanged ? styles.changedValue : undefined}>
            {formatBytes(entry.left?.size ?? null)}
          </span>
          <span className={styles.arrow}>→</span>
          <span className={entry.sizeChanged ? styles.changedValue : undefined}>
            {formatBytes(entry.right?.size ?? null)}
          </span>
        </div>
      ),
    },
    {
      title: '最后修改：左 → 右',
      key: 'mtime',
      width: 330,
      render: (_, entry) => (
        <div
          className={styles.timePair}
          title={`左侧 ${entry.left?.lastModified ?? '—'} ms；右侧 ${entry.right?.lastModified ?? '—'} ms`}
        >
          <span className={entry.mtimeChanged ? styles.changedValue : undefined}>
            {formatTimestamp(entry.left?.lastModified ?? null)}
          </span>
          <span className={styles.arrow}>→</span>
          <span className={entry.mtimeChanged ? styles.changedValue : undefined}>
            {formatTimestamp(entry.right?.lastModified ?? null)}
          </span>
        </div>
      ),
    },
    {
      title: '修改类型',
      dataIndex: 'modifiedKind',
      key: 'modifiedKind',
      width: 170,
      render: (kind: ManifestEntry['modifiedKind'], entry) => {
        if (entry.status !== 'modified' || !kind) {
          return <span className={styles.muted}>—</span>;
        }
        return <Tag color="orange">{MODIFIED_KIND_LABELS[kind]}</Tag>;
      },
    },
  ];

  const renderDirectoryPanel = (side: 'left' | 'right', state: DirectorySideState) => {
    const inputId = `directory-manifest-${side}`;
    const truncated = state.totalCount > MAX_FILES_PER_SIDE;
    const ignoredByLimit = Math.max(0, state.totalCount - MAX_FILES_PER_SIDE);

    return (
      <div className={styles.inputPanel}>
        <div className={styles.inputHeader}>
          <div>
            <div className={styles.inputLabel}>{side === 'left' ? '左侧目录（基准）' : '右侧目录（对比）'}</div>
            {state.selected ? (
              <div className={styles.directoryName}>{state.directoryName}</div>
            ) : null}
          </div>
          {state.selected ? (
            <Button
              size="small"
              type="text"
              icon={<ClearOutlined />}
              onClick={() => handleClearSide(side)}
            >
              清空
            </Button>
          ) : null}
        </div>

        <input
          id={inputId}
          ref={setDirectoryAttributes}
          className={styles.hiddenInput}
          type="file"
          multiple
          aria-label={`选择${side === 'left' ? '左侧' : '右侧'}目录`}
          onChange={(event) => handleDirectoryChange(side, event)}
        />
        <label htmlFor={inputId} className={styles.chooseArea}>
          <FolderOpenOutlined className={styles.folderIcon} />
          <span>{state.selected ? '重新选择目录' : `选择${side === 'left' ? '左侧' : '右侧'}目录`}</span>
          <span className={styles.chooseHint}>
            仅读取相对路径、大小和修改时间，不读取文件内容
          </span>
        </label>

        {state.selected ? (
          <div className={styles.inputMeta}>
            <Tag color="blue">{formatInteger(state.files.length)} 条有效清单</Tag>
            <span>共选择 {formatInteger(state.totalCount)} 个文件</span>
          </div>
        ) : (
          <div className={styles.inputMeta}>尚未选择目录</div>
        )}

        {state.selected && state.totalCount === 0 ? (
          <Alert
            className={styles.sideAlert}
            type="warning"
            showIcon
            message="文件列表为空：所选目录可能为空，或浏览器未返回文件"
          />
        ) : null}
        {state.invalidCount > 0 ? (
          <Alert
            className={styles.sideAlert}
            type="warning"
            showIcon
            message={
              state.unsupportedRelativePath
                ? '当前浏览器未提供 webkitRelativePath，无法生成去掉首层根目录的相对路径；请换用支持目录选择的现代浏览器'
                : `${formatInteger(state.invalidCount)} 个条目缺少有效的 webkitRelativePath，已忽略`
            }
          />
        ) : null}
        {truncated ? (
          <Alert
            className={styles.sideAlert}
            type="warning"
            showIcon
            message={`文件数超过每侧 ${formatInteger(MAX_FILES_PER_SIDE)} 条上限：仅处理前 ${formatInteger(MAX_FILES_PER_SIDE)} 个，另有 ${formatInteger(ignoredByLimit)} 个未参与比较`}
          />
        ) : null}
      </div>
    );
  };

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="只比较文件清单，不读取内容"
        description="工具不会调用 file.text()、arrayBuffer() 或其他内容读取接口。两侧均在当前浏览器本地解析，相对路径会去掉各自第一层根目录；空目录和重复相对路径会明确提示。"
      />

      <Card>
        <div className={styles.toolbar}>
          <div>
            <div className={styles.title}>本地目录清单差异比较器</div>
            <div className={styles.subtitle}>
              按相对路径对齐两侧文件，识别独有、大小变化、修改时间变化与未变化条目。
            </div>
          </div>
          <Space wrap>
            <Button icon={<SwapOutlined />} onClick={handleSwap}>
              交换左右
            </Button>
            <Button icon={<ClearOutlined />} onClick={handleClearAll}>
              清空两侧
            </Button>
          </Space>
        </div>

        <div className={styles.inputGrid}>
          {renderDirectoryPanel('left', left)}
          {renderDirectoryPanel('right', right)}
        </div>

        <div className={styles.options}>
          <div className={styles.optionRow}>
            <span className={styles.optionLabel}>修改时间规则</span>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              size="small"
              value={mtimeSetting}
              onChange={(event) =>
                setMtimeSetting(event.target.value as MtimeComparisonSetting)
              }
              options={MTIME_OPTIONS}
            />
          </div>
          <div className={styles.toleranceHint}>
            {mtimeSetting === 'ignore'
              ? '当前完全忽略 lastModified；文件大小仍逐字节精确比较。'
              : `当前允许左右 lastModified 相差不超过 ±${formatInteger(mtimeSetting)}ms（含边界）；文件大小始终精确比较。`}
            此容差用于兼容文件系统精度，不代表文件内容相同。
          </div>
          <div className={styles.pathHint}>路径示例：{PATH_EXAMPLE}</div>
        </div>
      </Card>

      {truncatedSides.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`${truncatedSides.join('、')}文件数超过 ${formatInteger(MAX_FILES_PER_SIDE)} 条，结果不是完整目录清单`}
          description="为避免主线程长时间阻塞，每侧最多采集前 50,000 个文件元数据。未纳入的文件不会出现在统计、筛选或 CSV 中；请缩小目录范围后重新选择。"
        />
      ) : null}

      {comparison ? (
        <>
          <div className={styles.stats}>
            {statusCards.map(({ status, countKey }) => (
              <div className={styles.statCard} key={status} data-status={status}>
                <span className={styles.statLabel}>{STATUS_META[status].label}</span>
                <span className={styles.statCount}>{comparison.summary[countKey]}</span>
                {status === 'modified' ? (
                  <span className={styles.statDetail}>
                    大小 {comparison.summary.sizeOnly} · 时间 {comparison.summary.mtimeOnly} ·
                    两者 {comparison.summary.both}
                  </span>
                ) : null}
              </div>
            ))}
          </div>

          {comparison.duplicates.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`${comparison.duplicates.length} 个相对路径在至少一侧重复，已从对齐中排除`}
              description={
                <div>
                  <div>
                    同名相对路径无法唯一确定应比较哪一条，因此不会静默取第一条。请检查目录中是否存在重复挂载、特殊文件或浏览器枚举异常。
                  </div>
                  <ul className={styles.duplicateList}>
                    {comparison.duplicates.slice(0, 5).map((duplicate) => (
                      <li key={duplicate.relativePath}>
                        <span className={styles.pathCell}>{duplicate.relativePath}</span>
                        （左 {duplicate.leftCount} / 右 {duplicate.rightCount}）
                      </li>
                    ))}
                  </ul>
                  {comparison.duplicates.length > 5 ? (
                    <div>另有 {comparison.duplicates.length - 5} 个重复路径未展开。</div>
                  ) : null}
                </div>
              }
            />
          ) : null}

          <Card
            title={`差异明细（${formatInteger(comparison.entries.length)} 条唯一对齐路径）`}
            extra={
              <Button
                size="small"
                type="primary"
                icon={<DownloadOutlined />}
                disabled={filteredEntries.length === 0}
                onClick={handleExport}
              >
                导出当前筛选 CSV
              </Button>
            }
          >
            <div className={styles.filterBar}>
              <Radio.Group
                optionType="button"
                buttonStyle="solid"
                size="small"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as ManifestStatusFilter)
                }
                options={STATUS_FILTER_OPTIONS}
              />
              <Input.Search
                className={styles.searchInput}
                allowClear
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索相对路径，不区分大小写"
              />
            </div>

            <div className={styles.filterSummary}>
              {filterActive
                ? `当前筛选 ${formatInteger(filteredEntries.length)} 条：仅左 ${filteredSummary.onlyLeft}、仅右 ${filteredSummary.onlyRight}、修改 ${filteredSummary.modified}、未变 ${filteredSummary.unchanged}。CSV 仅导出当前筛选结果，不受分页影响。`
                : `全量汇总：仅左 ${comparison.summary.onlyLeft}、仅右 ${comparison.summary.onlyRight}、修改 ${comparison.summary.modified}、未变 ${comparison.summary.unchanged}。CSV 导出当前全部结果，不受分页影响。`}
            </div>

            <Table<ManifestEntry>
              className={styles.diffTable}
              columns={columns}
              dataSource={filteredEntries}
              rowKey="relativePath"
              size="small"
              scroll={{ x: 980 }}
              pagination={{
                pageSize: 20,
                showSizeChanger: true,
                pageSizeOptions: [20, 50, 100],
                showTotal: (total) => `筛选后共 ${formatInteger(total)} 条`,
              }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      comparison.entries.length === 0
                        ? '没有可对齐的唯一相对路径，请查看重复路径或空目录提示'
                        : '没有符合当前状态与搜索条件的路径'
                    }
                  />
                ),
              }}
            />
          </Card>
        </>
      ) : (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="请分别选择左右两个目录；两侧都选择后自动比较"
          />
        </Card>
      )}

      <div className={styles.hint}>
        每侧最多处理前 {formatInteger(MAX_FILES_PER_SIDE)} 个文件；大量路径时搜索、筛选和导出仍在主线程执行，建议缩小目录范围。
        时间差按绝对值计算，恰好等于容差不算修改；未变化仅表示路径、大小和当前时间规则下一致，不校验文件内容。
      </div>
    </div>
  );
};

export default DirectoryManifestDiff;
