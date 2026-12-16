'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Progress,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ClearOutlined,
  CloseOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  FolderOpenOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  type DuplicateGroup,
  type HashFailure,
  type HashedFile,
  type FileIdentity,
  findHashCandidates,
  formatFileSize,
  generateDuplicateCsv,
  getFilePath,
  groupDuplicates,
  hashCandidates,
  summarizeDuplicates,
} from './utils/duplicates';
import styles from './index.module.css';

interface SelectedFile extends FileIdentity {
  file: File;
}

interface ScanProgress {
  processed: number;
  total: number;
}

const directoryInputAttributes: React.InputHTMLAttributes<HTMLInputElement> & {
  webkitdirectory?: string;
  directory?: string;
} = {
  webkitdirectory: '',
  directory: '',
};

/** 本地重复文件查找：只读取同大小候选文件，绝不删除或修改源文件。 */
const DuplicateFileFinder: React.FC<ToolComponentProps> = () => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const folderInputRef = React.useRef<HTMLInputElement>(null);
  const nextIdRef = React.useRef(0);
  const runIdRef = React.useRef(0);

  const [selectedFiles, setSelectedFiles] = React.useState<SelectedFile[]>([]);
  const [groups, setGroups] = React.useState<DuplicateGroup<SelectedFile>[]>([]);
  const [failures, setFailures] = React.useState<HashFailure<SelectedFile>[]>([]);
  const [scanStatus, setScanStatus] = React.useState<'idle' | 'scanning' | 'done'>('idle');
  const [progress, setProgress] = React.useState<ScanProgress | null>(null);
  const [scanError, setScanError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const isScanning = scanStatus === 'scanning';
  const summary = React.useMemo(() => summarizeDuplicates(groups), [groups]);
  const candidateCount = findHashCandidates(selectedFiles).length;
  const skippedCount = selectedFiles.length - candidateCount;

  /** 使旧一轮异步任务失效，并清空与其对应的结果。 */
  function invalidateRun() {
    runIdRef.current += 1;
    setGroups([]);
    setFailures([]);
    setProgress(null);
    setScanError(null);
    setScanStatus('idle');
  }

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    invalidateRun();
    const additions = incoming.map((file) => {
      const id = String(nextIdRef.current);
      nextIdRef.current += 1;
      return {
        id,
        file,
        path: getFilePath(file),
        name: file.name,
        size: file.size,
      };
    });
    setSelectedFiles((current) => [...current, ...additions]);
  }

  function removeFile(id: string) {
    invalidateRun();
    setSelectedFiles((current) => current.filter((file) => file.id !== id));
  }

  function clearAll() {
    invalidateRun();
    setSelectedFiles([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  }

  function cancelScan() {
    runIdRef.current += 1;
    setProgress(null);
    setScanStatus('idle');
    message.info('已取消本次查找');
  }

  async function startScan() {
    if (isScanning || selectedFiles.length < 2) return;

    const candidates = findHashCandidates(selectedFiles);
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;

    setGroups([]);
    setFailures([]);
    setScanError(null);
    setProgress({ processed: 0, total: candidates.length });
    setScanStatus('scanning');

    if (candidates.length === 0) {
      setProgress(null);
      setScanStatus('done');
      return;
    }

    try {
      const result = await hashCandidates(
        candidates,
        (selected) => selected.file.arrayBuffer(),
        undefined,
        {
          isCancelled: () => runIdRef.current !== runId,
          onProgress: (processed, total) => {
            if (runIdRef.current === runId) setProgress({ processed, total });
          },
        },
      );

      if (runIdRef.current !== runId || result.cancelled) return;
      setGroups(groupDuplicates(result.hashes));
      setFailures(result.failures);
      setScanStatus('done');
    } catch {
      if (runIdRef.current !== runId) return;
      setScanError('查找过程中出现意外错误，请重新发起查找。');
      setScanStatus('done');
    } finally {
      if (runIdRef.current === runId) setProgress(null);
    }
  }

  function exportCsv() {
    if (groups.length === 0) return;
    const csv = `\uFEFF${generateDuplicateCsv(groups)}`;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'duplicate-files.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message.success('重复文件 CSV 已导出');
  }

  const selectedColumns: TableColumnsType<SelectedFile> = [
    {
      title: '路径',
      dataIndex: 'path',
      key: 'path',
      ellipsis: true,
      render: (path: string) => <span title={path}>{path}</span>,
    },
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      ellipsis: true,
      render: (name: string) => <span title={name}>{name}</span>,
    },
    {
      title: '大小',
      dataIndex: 'size',
      key: 'size',
      width: 130,
      align: 'right',
      render: (size: number) => (
        <span className={styles.nowrap} title={`${size.toLocaleString()} 字节`}>
          {formatFileSize(size)}
        </span>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      render: (_, file) => (
        <Button type="text" danger size="small" onClick={() => removeFile(file.id)}>
          移除
        </Button>
      ),
    },
  ];

  const duplicateColumns: TableColumnsType<HashedFile<SelectedFile>> = [
    {
      title: '路径',
      dataIndex: 'path',
      key: 'path',
      ellipsis: true,
      render: (path: string) => <span title={path}>{path}</span>,
    },
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      width: 220,
      ellipsis: true,
      render: (name: string) => <span title={name}>{name}</span>,
    },
    {
      title: '大小',
      dataIndex: 'size',
      key: 'size',
      width: 140,
      align: 'right',
      render: (size: number) => (
        <span className={styles.nowrap} title={`${size.toLocaleString()} 字节`}>
          {formatFileSize(size)}
        </span>
      ),
    },
  ];

  const progressPercent = progress
    ? Math.round((progress.processed / Math.max(progress.total, 1)) * 100)
    : 0;

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">SHA-256 · 同大小预筛 · 浏览器本地处理</Tag>
          <Alert
            type="info"
            showIcon
            message="文件不会上传。工具只读取文件内容用于计算摘要，绝不删除、移动或修改任何源文件。"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              addFiles(event.dataTransfer.files);
            }}
            className={isDragging ? styles.dropzoneActive : styles.dropzone}
          >
            <FileSearchOutlined className={styles.dropIcon} />
            <span>点击选择多个文件，或将文件拖拽到此处</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className={styles.hiddenInput}
            onChange={(event) => {
              addFiles(event.target.files ?? []);
              event.target.value = '';
            }}
          />

          <div className={styles.folderRow}>
            <Button
              icon={<FolderOpenOutlined />}
              onClick={() => folderInputRef.current?.click()}
            >
              选择文件夹
            </Button>
            <span className={styles.muted}>
              支持文件夹相对路径；不支持时显示文件名。添加或移除文件会取消正在进行的查找。
            </span>
          </div>
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className={styles.hiddenInput}
            {...directoryInputAttributes}
            onChange={(event) => {
              addFiles(event.target.files ?? []);
              event.target.value = '';
            }}
          />

          <Space wrap>
            <Button
              type="primary"
              icon={<SearchOutlined />}
              loading={isScanning}
              disabled={selectedFiles.length < 2}
              onClick={() => void startScan()}
            >
              {scanStatus === 'done' ? '重新查找' : '开始查找'}
            </Button>
            {isScanning ? (
              <Button icon={<CloseOutlined />} onClick={cancelScan}>
                取消查找
              </Button>
            ) : null}
            <Button
              icon={<ClearOutlined />}
              disabled={selectedFiles.length === 0}
              onClick={clearAll}
            >
              清空列表
            </Button>
            <Button
              icon={<DownloadOutlined />}
              disabled={groups.length === 0 || isScanning}
              onClick={exportCsv}
            >
              导出 CSV
            </Button>
          </Space>

          {selectedFiles.length > 0 ? (
            <div className={styles.selectionMeta}>
              <strong>待比较文件（{selectedFiles.length}）</strong>
              <span className={styles.muted}>
                {candidateCount} 个同大小候选需要哈希，{skippedCount} 个大小唯一的文件将跳过
              </span>
            </div>
          ) : null}

          {isScanning && progress ? (
            <div className={styles.progressBox}>
              <Progress percent={progressPercent} status="active" />
              <span className={styles.muted}>
                正在逐个读取并计算 SHA-256：{progress.processed} / {progress.total}
                。大文件不会同时全部读入内存，可随时取消。
              </span>
            </div>
          ) : null}

          {scanError ? <Alert type="error" showIcon message={scanError} /> : null}

          {failures.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`${failures.length} 个文件读取或哈希失败，未参与重复判定`}
              description={
                <ul className={styles.failureList}>
                  {failures.map(({ file }) => (
                    <li key={file.id} title={file.path}>
                      {file.path}：请确认文件仍可读取后重试。
                    </li>
                  ))}
                </ul>
              }
            />
          ) : null}

          {scanStatus === 'done' && groups.length === 0 && !scanError ? (
            <Alert
              type="info"
              showIcon
              message={
                candidateCount === 0
                  ? '没有大小相同的候选文件，因此无需读取文件内容。'
                  : failures.length > 0
                    ? '未发现可确认的重复组；读取失败的文件无法参与判定。'
                    : '本次未发现 SHA-256 相同的重复文件。'
              }
            />
          ) : null}

          {groups.length > 0 ? (
            <>
              <div className={styles.summaryGrid}>
                <div className={styles.stat}>
                  <span>重复组</span>
                  <strong>{summary.groupCount}</strong>
                </div>
                <div className={styles.stat}>
                  <span>涉及重复文件</span>
                  <strong>{summary.fileCount}</strong>
                </div>
                <div className={styles.stat}>
                  <span>冗余份数</span>
                  <strong>{summary.redundantCount}</strong>
                </div>
                <div className={`${styles.stat} ${styles.statHighlight}`}>
                  <span>总可释放空间（理论估算）</span>
                  <strong>{formatFileSize(summary.reclaimableBytes)}</strong>
                  <small>{summary.reclaimableBytes.toLocaleString()} 字节 · 不会实际删除</small>
                </div>
              </div>

              <div className={styles.groupList}>
                {groups.map((group) => (
                  <Card
                    key={`${group.sha256}-${group.group}`}
                    size="small"
                    className={styles.groupCard}
                    title={
                      <div className={styles.groupTitle}>
                        <Space size={8} wrap>
                          <Tag color="blue">组 {group.group}</Tag>
                          <strong>{group.fileCount} 个文件</strong>
                          <span>重复 {group.redundantCount} 份</span>
                          <span className={styles.muted}>
                            每个 {formatFileSize(group.size)}
                          </span>
                          <Tag color="green">
                            可释放 {formatFileSize(group.reclaimableBytes)}
                          </Tag>
                        </Space>
                        <span className={styles.hash} title={group.sha256}>
                          SHA-256: {group.sha256}
                        </span>
                      </div>
                    }
                  >
                    <Table
                      rowKey="id"
                      size="small"
                      columns={duplicateColumns}
                      dataSource={group.files}
                      pagination={false}
                      scroll={{ x: 560 }}
                    />
                  </Card>
                ))}
              </div>
            </>
          ) : null}

          {selectedFiles.length > 0 ? (
            <Table
              rowKey="id"
              size="small"
              columns={selectedColumns}
              dataSource={selectedFiles}
              pagination={{ pageSize: 6, hideOnSinglePage: true }}
              scroll={{ x: 600 }}
            />
          ) : null}
        </Space>
      </Card>
    </div>
  );
};

export default DuplicateFileFinder;
