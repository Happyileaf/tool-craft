'use client';

import React from 'react';
import { Alert, Button, Card, Empty, Input, Radio, Space, Spin, Switch, Tag, message } from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  ClearOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_SAMPLE_FILE_NAME,
  DEFAULT_SAMPLE_INPUT,
  PASTED_SOURCE_NAME,
  PREVIEW_ROW_LIMIT,
} from './constants';
import {
  getCsvFileBaseName,
  normalizeRowsPerChunk,
  type CsvChunk,
  type CsvLineEnding,
  type MergedCsvResult,
  type SplitCsvResult,
} from './utils/csv';
import type { CsvWorkerResponse } from './csv.worker';
import styles from './index.module.css';

type ToolMode = 'split' | 'merge';

interface SplitOutcome {
  result: SplitCsvResult | null;
  error: string | null;
  empty: boolean;
}

interface MergeOutcome {
  result: MergedCsvResult | null;
  error: string | null;
}

const EMPTY_SPLIT_OUTCOME: SplitOutcome = { result: null, error: null, empty: true };
const EMPTY_MERGE_OUTCOME: MergeOutcome = { result: null, error: null };

interface MergeFileItem {
  id: number;
  name: string;
  size: number;
  text: string;
}

interface OutputSettingsProps {
  lineEnding: CsvLineEnding;
  includeBom: boolean;
  onLineEndingChange: (value: CsvLineEnding) => void;
  onIncludeBomChange: (value: boolean) => void;
}

function downloadText(content: string, fileName: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

const PreviewTable: React.FC<{ headers: string[]; rows: string[][] }> = ({ headers, rows }) => {
  const visibleRows = rows.slice(0, PREVIEW_ROW_LIMIT);
  return (
    <div className={styles.preview}>
      <div className={styles.tableScroll}>
        <table className={styles.previewTable}>
          <thead>
            <tr>
              {headers.map((header, index) => (
                <th key={`${index}-${header}`} scope="col">
                  {header || `第 ${index + 1} 列`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>
                    {cell.length > 0 ? cell : <span className={styles.emptyCell}>（空）</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <div className={styles.noRows}>没有数据记录，仅显示表头。</div> : null}
      {rows.length > PREVIEW_ROW_LIMIT ? (
        <div className={styles.previewMore}>
          预览前 {PREVIEW_ROW_LIMIT} 条，共 {rows.length} 条数据；下载包含全部记录。
        </div>
      ) : null}
    </div>
  );
};

const OutputSettings: React.FC<OutputSettingsProps> = ({
  lineEnding,
  includeBom,
  onLineEndingChange,
  onIncludeBomChange,
}) => (
  <div className={styles.outputSettings}>
    <div className={styles.settingItem}>
      <span className={styles.settingLabel}>输出换行</span>
      <Radio.Group
        size="small"
        optionType="button"
        buttonStyle="solid"
        value={lineEnding}
        onChange={(event) => onLineEndingChange(event.target.value as CsvLineEnding)}
        options={[
          { label: 'CRLF（RFC 4180）', value: 'crlf' },
          { label: 'LF（Unix）', value: 'lf' },
        ]}
      />
    </div>
    <div className={styles.settingItem}>
      <span className={styles.settingLabel}>UTF-8 BOM</span>
      <Switch
        size="small"
        checked={includeBom}
        onChange={onIncludeBomChange}
        aria-label="输出包含 UTF-8 BOM"
      />
      <span className={styles.settingHint}>开启后便于部分表格软件识别中文</span>
    </div>
    <div className={styles.outputNote}>仅规范记录间换行，引号字段内部的原始换行保持不变。</div>
  </div>
);

const StatGrid: React.FC<{ items: Array<{ label: string; value: React.ReactNode }> }> = ({
  items,
}) => (
  <div className={styles.stats}>
    {items.map((item) => (
      <div className={styles.statCard} key={item.label}>
        <span className={styles.statLabel}>{item.label}</span>
        <span className={styles.statValue}>{item.value}</span>
      </div>
    ))}
  </div>
);

const CsvSplitMerge: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialSample = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [mode, setMode] = React.useState<ToolMode>('split');

  const [splitText, setSplitText] = React.useState(initialSample);
  const [splitSource, setSplitSource] = React.useState(DEFAULT_SAMPLE_FILE_NAME);
  const [rowsPerChunk, setRowsPerChunk] = React.useState('3');
  const [splitReading, setSplitReading] = React.useState(false);
  const [splitReadError, setSplitReadError] = React.useState<string | null>(null);
  const [expandedChunks, setExpandedChunks] = React.useState<Record<number, boolean>>({});
  const splitFileInputRef = React.useRef<HTMLInputElement>(null);

  const [mergeFiles, setMergeFiles] = React.useState<MergeFileItem[]>([]);
  const [mergeReading, setMergeReading] = React.useState(false);
  const [mergeReadError, setMergeReadError] = React.useState<string | null>(null);
  const mergeFileInputRef = React.useRef<HTMLInputElement>(null);
  const nextFileId = React.useRef(1);

  const [lineEnding, setLineEnding] = React.useState<CsvLineEnding>('crlf');
  const [includeBom, setIncludeBom] = React.useState(false);

  const rowsPerChunkError = React.useMemo(() => {
    try {
      normalizeRowsPerChunk(rowsPerChunk);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : '每片数据行数无效';
    }
  }, [rowsPerChunk]);

  const [splitOutcome, setSplitOutcome] = React.useState<SplitOutcome>(EMPTY_SPLIT_OUTCOME);
  const [splitting, setSplitting] = React.useState(false);
  const [mergeOutcome, setMergeOutcome] = React.useState<MergeOutcome>(EMPTY_MERGE_OUTCOME);
  const [merging, setMerging] = React.useState(false);

  React.useEffect(() => {
    if (splitText.length === 0) {
      setSplitOutcome(EMPTY_SPLIT_OUTCOME);
      setSplitting(false);
      return;
    }
    if (rowsPerChunkError) {
      setSplitOutcome({ result: null, error: rowsPerChunkError, empty: false });
      setSplitting(false);
      return;
    }

    let active = true;
    let worker: Worker | null = null;
    setSplitting(true);
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./csv.worker.ts', import.meta.url), { type: 'module' });
      } catch (error) {
        if (!active) return;
        setSplitting(false);
        setSplitOutcome({
          result: null,
          error: error instanceof Error ? error.message : '无法启动本地处理线程',
          empty: false,
        });
        return;
      }
      worker.onmessage = (event: MessageEvent<CsvWorkerResponse>) => {
        if (!active || event.data.operation !== 'split') return;
        const response = event.data;
        setSplitting(false);
        setSplitOutcome(
          response.ok
            ? { result: response.result, error: null, empty: false }
            : { result: null, error: response.error, empty: false },
        );
        worker?.terminate();
        worker = null;
      };
      worker.onerror = (event) => {
        if (!active) return;
        setSplitting(false);
        setSplitOutcome({
          result: null,
          error: event.message || 'Worker 处理失败，请缩小输入后重试',
          empty: false,
        });
        worker?.terminate();
        worker = null;
      };
      worker.postMessage({
        operation: 'split',
        text: splitText,
        rowsPerChunk,
        source: splitSource,
        lineEnding,
        includeBom,
      });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [splitText, rowsPerChunk, rowsPerChunkError, splitSource, lineEnding, includeBom]);

  React.useEffect(() => {
    if (mergeFiles.length === 0) {
      setMergeOutcome(EMPTY_MERGE_OUTCOME);
      setMerging(false);
      return;
    }

    let active = true;
    let worker: Worker | null = null;
    setMerging(true);
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./csv.worker.ts', import.meta.url), { type: 'module' });
      } catch (error) {
        if (!active) return;
        setMerging(false);
        setMergeOutcome({
          result: null,
          error: error instanceof Error ? error.message : '无法启动本地处理线程',
        });
        return;
      }
      worker.onmessage = (event: MessageEvent<CsvWorkerResponse>) => {
        if (!active || event.data.operation !== 'merge') return;
        const response = event.data;
        setMerging(false);
        setMergeOutcome(
          response.ok
            ? { result: response.result, error: null }
            : { result: null, error: response.error },
        );
        worker?.terminate();
        worker = null;
      };
      worker.onerror = (event) => {
        if (!active) return;
        setMerging(false);
        setMergeOutcome({
          result: null,
          error: event.message || 'Worker 处理失败，请缩小输入后重试',
        });
        worker?.terminate();
        worker = null;
      };
      worker.postMessage({
        operation: 'merge',
        files: mergeFiles.map(({ name, text }) => ({ name, text })),
        lineEnding,
        includeBom,
      });
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [mergeFiles, lineEnding, includeBom]);

  const handleSplitFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setSplitReading(true);
    setSplitReadError(null);
    try {
      const text = await file.text();
      setSplitText(text);
      setSplitSource(file.name);
      setExpandedChunks({});
      message.success(`已读取 ${file.name}`);
    } catch {
      setSplitReadError(`读取 ${file.name} 失败，请确认浏览器有权访问该文件后重试`);
    } finally {
      setSplitReading(false);
    }
  };

  const handleMergeFiles = async (fileList: FileList | null) => {
    const selected = Array.from(fileList ?? []);
    if (selected.length === 0) {
      return;
    }

    setMergeReading(true);
    setMergeReadError(null);
    try {
      const loaded: MergeFileItem[] = [];
      for (const file of selected) {
        let text: string;
        try {
          text = await file.text();
        } catch {
          throw new Error(`读取 ${file.name} 失败，未加入任何本批文件，请重试`);
        }
        loaded.push({
          id: nextFileId.current,
          name: file.name,
          size: file.size,
          text,
        });
        nextFileId.current += 1;
      }
      setMergeFiles((previous) => [...previous, ...loaded]);
      message.success(`已按选择顺序添加 ${loaded.length} 个文件`);
    } catch (error) {
      setMergeReadError(error instanceof Error ? error.message : '读取 CSV 文件失败');
    } finally {
      setMergeReading(false);
    }
  };

  const handleLoadSample = () => {
    setSplitText(initialSample);
    setSplitSource(DEFAULT_SAMPLE_FILE_NAME);
    setRowsPerChunk('3');
    setSplitReadError(null);
    setExpandedChunks({});
  };

  const handleClearSplit = () => {
    setSplitText('');
    setSplitSource(PASTED_SOURCE_NAME);
    setSplitReadError(null);
    setExpandedChunks({});
  };

  const moveMergeFile = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= mergeFiles.length) {
      return;
    }
    setMergeFiles((previous) => {
      const next = [...previous];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  };

  const handleChunkDownload = (chunk: CsvChunk) => {
    downloadText(chunk.content, chunk.fileName);
    message.success(`已生成 ${chunk.fileName}`);
  };

  const mergedFileName = `${getCsvFileBaseName(mergeFiles[0]?.name, 'csv')}_merged.csv`;

  return (
    <div className={styles.container}>
      <Card>
        <div className={styles.toolbar}>
          <div>
            <div className={styles.title}>CSV 拆分与合并</div>
            <div className={styles.subtitle}>
              按数据行数拆分单个 CSV，或按选择顺序合并多个同构 CSV；全部解析和下载均在浏览器本地完成。
            </div>
          </div>
          <Space wrap>
            <Tag color="green">本地处理，不上传文件</Tag>
            {mode === 'split' ? (
              <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
                载入示例
              </Button>
            ) : null}
          </Space>
        </div>

        <Radio.Group
          className={styles.modeSwitch}
          value={mode}
          onChange={(event) => setMode(event.target.value as ToolMode)}
          optionType="button"
          buttonStyle="solid"
          options={[
            { label: '按行数拆分', value: 'split' },
            { label: '多文件顺序合并', value: 'merge' },
          ]}
        />

        <input
          ref={splitFileInputRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(event) => {
            void handleSplitFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <input
          ref={mergeFileInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          hidden
          onChange={(event) => {
            void handleMergeFiles(event.target.files);
            event.target.value = '';
          }}
        />

        {mode === 'split' ? (
          <div className={styles.workspace}>
            <section className={styles.inputPanel}>
              <div className={styles.panelHeader}>
                <div>
                  <div className={styles.panelTitle}>1. 提供单个 CSV</div>
                  <div className={styles.panelDescription}>首行必须是非空且不重复的表头，支持 UTF-8 文本。</div>
                </div>
                <Space wrap>
                  <Button
                    size="small"
                    icon={<UploadOutlined />}
                    loading={splitReading}
                    onClick={() => splitFileInputRef.current?.click()}
                  >
                    导入 CSV
                  </Button>
                  <Button size="small" type="text" icon={<ClearOutlined />} onClick={handleClearSplit}>
                    清空
                  </Button>
                </Space>
              </div>
              <Input.TextArea
                className={styles.textArea}
                value={splitText}
                onChange={(event) => {
                  setSplitText(event.target.value);
                  setSplitReadError(null);
                }}
                placeholder={'在此粘贴 CSV，例如：\nid,name\n1,张三\n2,李四'}
                autoSize={{ minRows: 10, maxRows: 24 }}
                spellCheck={false}
                aria-label="待拆分的 CSV 文本"
              />
              <div className={styles.inputMeta}>
                <span>来源：{splitSource}</span>
                <span>{splitText.length.toLocaleString()} 个字符</span>
              </div>
              {splitReadError ? (
                <Alert type="error" showIcon message={splitReadError} className={styles.alert} />
              ) : null}
            </section>

            <section className={styles.inputPanel}>
              <div className={styles.panelHeader}>
                <div>
                  <div className={styles.panelTitle}>2. 设置拆分与输出</div>
                  <div className={styles.panelDescription}>N 只统计数据记录，不把每个分片重复的表头计入。</div>
                </div>
              </div>
              <label className={styles.countField}>
                <span>每片数据行数 N</span>
                <Input
                  value={rowsPerChunk}
                  onChange={(event) => setRowsPerChunk(event.target.value)}
                  inputMode="numeric"
                  status={rowsPerChunkError ? 'error' : undefined}
                  placeholder="例如 1000"
                  aria-label="每片数据行数 N"
                  aria-invalid={Boolean(rowsPerChunkError)}
                />
                {rowsPerChunkError ? (
                  <span className={styles.fieldError} role="alert">
                    {rowsPerChunkError}
                  </span>
                ) : null}
              </label>
              <OutputSettings
                lineEnding={lineEnding}
                includeBom={includeBom}
                onLineEndingChange={setLineEnding}
                onIncludeBomChange={setIncludeBom}
              />
            </section>
          </div>
        ) : (
          <section className={styles.inputPanel}>
            <div className={styles.panelHeader}>
              <div>
                <div className={styles.panelTitle}>1. 按目标顺序添加 CSV 文件</div>
                <div className={styles.panelDescription}>
                  第一份文件提供表头；后续文件必须具有完全相同的列数、表头文本和顺序。可使用箭头调整顺序。
                </div>
              </div>
              <Space wrap>
                <Button
                  type="primary"
                  ghost
                  icon={<PlusOutlined />}
                  loading={mergeReading}
                  onClick={() => mergeFileInputRef.current?.click()}
                >
                  添加 CSV 文件
                </Button>
                {mergeFiles.length > 0 ? (
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => {
                      setMergeFiles([]);
                      setMergeReadError(null);
                    }}
                  >
                    清空列表
                  </Button>
                ) : null}
              </Space>
            </div>

            {mergeReadError ? (
              <Alert type="error" showIcon message={mergeReadError} className={styles.alert} />
            ) : null}

            {mergeFiles.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="尚未添加文件；可一次选择多个 CSV，它们会按系统返回的选择顺序加入"
              >
                <Button icon={<UploadOutlined />} onClick={() => mergeFileInputRef.current?.click()}>
                  选择多个 CSV
                </Button>
              </Empty>
            ) : (
              <ol className={styles.fileList}>
                {mergeFiles.map((file, index) => (
                  <li className={styles.fileRow} key={file.id}>
                    <span className={styles.fileOrder}>{index + 1}</span>
                    <div className={styles.fileInfo}>
                      <span className={styles.fileName} title={file.name}>
                        {file.name}
                      </span>
                      <span className={styles.fileSize}>{formatFileSize(file.size)}</span>
                    </div>
                    <Space size={2}>
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowUpOutlined />}
                        disabled={index === 0}
                        onClick={() => moveMergeFile(index, -1)}
                        aria-label={`将 ${file.name} 上移`}
                      />
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowDownOutlined />}
                        disabled={index === mergeFiles.length - 1}
                        onClick={() => moveMergeFile(index, 1)}
                        aria-label={`将 ${file.name} 下移`}
                      />
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => setMergeFiles((previous) => previous.filter((item) => item.id !== file.id))}
                        aria-label={`移除 ${file.name}`}
                      />
                    </Space>
                  </li>
                ))}
              </ol>
            )}

            <div className={styles.mergeOutput}>
              <div className={styles.panelTitle}>2. 设置合并输出</div>
              <OutputSettings
                lineEnding={lineEnding}
                includeBom={includeBom}
                onLineEndingChange={setLineEnding}
                onIncludeBomChange={setIncludeBom}
              />
            </div>
          </section>
        )}
      </Card>

      {mode === 'split' ? (
        <>
          {splitOutcome.result ? (
            <StatGrid
              items={[
                { label: '数据记录', value: splitOutcome.result.totalRows.toLocaleString() },
                { label: '表头列数', value: splitOutcome.result.headers.length },
                { label: '每片上限', value: splitOutcome.result.rowsPerChunk.toLocaleString() },
                { label: '生成片段', value: splitOutcome.result.chunks.length },
              ]}
            />
          ) : null}

          <Card title="拆分结果" className={styles.resultCard}>
            {splitting ? (
              <div className={styles.resultSummary}>
                <Spin size="small" /> 正在本地解析并生成碎片...
              </div>
            ) : null}
            {splitOutcome.empty ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="等待 CSV 输入；粘贴文本或导入文件后，将在这里显示分片"
              />
            ) : splitOutcome.error ? (
              <Alert
                type="error"
                showIcon
                message="未生成任何可下载分片"
                description={splitOutcome.error}
              />
            ) : splitOutcome.result && splitOutcome.result.totalRows === 0 ? (
              <div>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="表头有效，但没有数据记录；无需拆分，也不生成空分片"
                />
                <PreviewTable headers={splitOutcome.result.headers} rows={[]} />
              </div>
            ) : splitOutcome.result ? (
              <div className={styles.chunkList}>
                <div className={styles.resultSummary}>
                  共 {splitOutcome.result.totalRows} 条数据，按每片最多{' '}
                  {splitOutcome.result.rowsPerChunk} 条生成 {splitOutcome.result.chunks.length} 个文件。
                  每个文件均包含同一份完整表头，请逐个下载。
                </div>
                {splitOutcome.result.chunks.map((chunk) => {
                  const expanded = Boolean(expandedChunks[chunk.index]);
                  return (
                    <section className={styles.chunkCard} key={chunk.index}>
                      <div className={styles.chunkHeader}>
                        <div className={styles.chunkIdentity}>
                          <Tag color="blue">分片 {chunk.index}</Tag>
                          <div>
                            <div className={styles.chunkName}>{chunk.fileName}</div>
                            <div className={styles.chunkMeta}>
                              原数据第 {chunk.startRecord}–{chunk.endRecord} 条 · {chunk.rowCount} 条数据
                            </div>
                          </div>
                        </div>
                        <Space wrap>
                          <Button
                            size="small"
                            icon={expanded ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                            onClick={() =>
                              setExpandedChunks((previous) => ({
                                ...previous,
                                [chunk.index]: !expanded,
                              }))
                            }
                            aria-expanded={expanded}
                          >
                            {expanded ? '收起预览' : '预览'}
                          </Button>
                          <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={<DownloadOutlined />}
                            onClick={() => handleChunkDownload(chunk)}
                          >
                            下载 CSV
                          </Button>
                        </Space>
                      </div>
                      {expanded ? (
                        <PreviewTable headers={splitOutcome.result!.headers} rows={chunk.rows} />
                      ) : null}
                    </section>
                  );
                })}
              </div>
            ) : null}
          </Card>
        </>
      ) : (
        <>
          {mergeOutcome.result ? (
            <StatGrid
              items={[
                { label: '合并文件', value: mergeOutcome.result.files.length },
                { label: '数据记录', value: mergeOutcome.result.totalRows.toLocaleString() },
                { label: '表头列数', value: mergeOutcome.result.headers.length },
              ]}
            />
          ) : null}

          <Card
            title="合并结果"
            className={styles.resultCard}
            extra={
              mergeOutcome.result ? (
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={() => {
                    downloadText(mergeOutcome.result!.content, mergedFileName);
                    message.success(`已生成 ${mergedFileName}`);
                  }}
                >
                  下载合并 CSV
                </Button>
              ) : null
            }
          >
            {merging ? (
              <div className={styles.resultSummary}>
                <Spin size="small" /> 正在本地校验并合并 CSV...
              </div>
            ) : null}
            {mergeFiles.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="等待 CSV 文件；添加后将在此校验表头并预览合并记录"
              />
            ) : mergeOutcome.error ? (
              <Alert
                type="error"
                showIcon
                message="合并已停止，未生成下载文件"
                description={mergeOutcome.error}
              />
            ) : mergeOutcome.result ? (
              <div>
                <div className={styles.resultSummary}>
                  已按 {mergeOutcome.result.files.map((file) => file.name).join(' → ')} 的顺序合并。
                  仅跳过后续文件的表头，数据区中与表头相同的普通记录仍会保留。
                </div>
                <PreviewTable headers={mergeOutcome.result.headers} rows={mergeOutcome.result.rows} />
              </div>
            ) : null}
          </Card>
        </>
      )}

      <div className={styles.hint}>
        严格支持 RFC 4180 常见规则：引号内逗号与换行、转义双引号、CRLF / LF、可选 UTF-8 BOM。
        空表头、重复表头、异常列数、未闭合引号或非法引号都会指明文件与行号；错误未修复前不会生成下载。
      </div>
    </div>
  );
};

export { DEFAULT_SAMPLE_INPUT };
export default CsvSplitMerge;
