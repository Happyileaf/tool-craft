'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  Radio,
  Select,
  Space,
  Tag,
  message,
} from 'antd';
import {
  ArrowRightOutlined,
  CheckOutlined,
  CopyOutlined,
  FileOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  ALGORITHM_OPTIONS,
  DEFAULT_CURRENT_ETAG,
  DEFAULT_IF_NONE_MATCH,
  DEFAULT_TEXT,
  LARGE_FILE_WARNING_BYTES,
  METHOD_OPTIONS,
  PART_SIZE_OPTIONS,
} from './constants';
import {
  type GeneratedETag,
  type HashAlgorithm,
  type HttpMethod,
  evaluateConditionals,
  formatETag,
  generateETag,
} from './utils/etag';
import styles from './index.module.css';

type SourceMode = 'text' | 'file';

interface LoadedFile {
  name: string;
  size: number;
  data: Uint8Array;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(exponent === 0 ? 0 : 2)} ${units[exponent]}`;
}

const EtagConditionals: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [sourceMode, setSourceMode] = React.useState<SourceMode>('text');
  const [text, setText] = React.useState(defaultInput ?? DEFAULT_TEXT);
  const [algorithm, setAlgorithm] = React.useState<HashAlgorithm>('MD5');
  const [multipart, setMultipart] = React.useState(false);
  const [partSize, setPartSize] = React.useState(8 * 1024 * 1024);
  const [file, setFile] = React.useState<LoadedFile | null>(null);
  const [fileReading, setFileReading] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [calculating, setCalculating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<GeneratedETag | null>(null);

  const [method, setMethod] = React.useState<HttpMethod>('GET');
  const [currentETag, setCurrentETag] = React.useState(DEFAULT_CURRENT_ETAG);
  const [ifMatch, setIfMatch] = React.useState('');
  const [ifNoneMatch, setIfNoneMatch] = React.useState(DEFAULT_IF_NONE_MATCH);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const fileSelectionId = React.useRef(0);

  React.useEffect(() => {
    let cancelled = false;

    async function calculate() {
      if (sourceMode === 'file' && !file) {
        setResult(null);
        setCalculating(false);
        return;
      }

      setCalculating(true);
      setError(null);
      try {
        const data = sourceMode === 'text' ? new TextEncoder().encode(text) : file!.data;
        const generated = await generateETag(data, multipart ? 'MD5' : algorithm, {
          multipart,
          partSize,
        });
        if (!cancelled) setResult(generated);
      } catch (caught) {
        if (!cancelled) {
          setResult(null);
          setError(caught instanceof Error ? caught.message : 'ETag 计算失败，请重试。');
        }
      } finally {
        if (!cancelled) setCalculating(false);
      }
    }

    void calculate();
    return () => {
      cancelled = true;
    };
  }, [algorithm, file, multipart, partSize, sourceMode, text]);

  const condition = React.useMemo(() => {
    try {
      return {
        evaluation: evaluateConditionals({ ifMatch, ifNoneMatch, currentETag, method }),
        error: null,
      };
    } catch (caught) {
      return {
        evaluation: null,
        error: caught instanceof Error ? caught.message : '条件请求头解析失败。',
      };
    }
  }, [currentETag, ifMatch, ifNoneMatch, method]);

  async function handleFile(selected: File) {
    const selectionId = ++fileSelectionId.current;
    setFile(null);
    setFileReading(true);
    setError(null);
    try {
      const buffer = await selected.arrayBuffer();
      if (selectionId !== fileSelectionId.current) return;
      setFile({ name: selected.name, size: selected.size, data: new Uint8Array(buffer) });
    } catch {
      if (selectionId === fileSelectionId.current) {
        setError('本地文件读取失败，请重新选择文件。');
      }
    } finally {
      if (selectionId === fileSelectionId.current) setFileReading(false);
    }
  }

  function clearFile() {
    fileSelectionId.current += 1;
    setFile(null);
    setFileReading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function copy(value: string) {
    try {
      await copyToClipboard(value);
      message.success('已复制到剪贴板');
    } catch {
      message.error('复制失败，请手动选择并复制');
    }
  }

  function useGeneratedAsCurrent() {
    if (result) setCurrentETag(result.etag);
  }

  function applyPreset(kind: '304' | '412' | 'priority') {
    const opaque = result?.opaque ?? DEFAULT_CURRENT_ETAG.slice(1, -1);
    const strong = formatETag(opaque);
    const weak = formatETag(opaque, true);

    if (kind === '304') {
      setMethod('GET');
      setCurrentETag(strong);
      setIfMatch('');
      setIfNoneMatch(weak);
    } else if (kind === '412') {
      setMethod('PUT');
      setCurrentETag(strong);
      setIfMatch(weak);
      setIfNoneMatch('');
    } else {
      setMethod('GET');
      setCurrentETag(strong);
      setIfMatch('"stale-version"');
      setIfNoneMatch('*');
    }
  }

  const strongETag = result ? formatETag(result.opaque) : '';
  const weakETag = result ? formatETag(result.opaque, true) : '';
  const evaluation = condition.evaluation;
  const statusAlertType =
    evaluation?.suggestedStatus === 304
      ? 'success'
      : evaluation?.suggestedStatus === 412
        ? 'error'
        : 'info';

  return (
    <div className={styles.container}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>ENTITY-TAG LAB</span>
        <p>
          在本机计算内容指纹，并逐步检查 <code>If-Match</code> / <code>If-None-Match</code>。
          文本与文件不会上传，条件判定也不会发出任何网络请求。
        </p>
      </div>

      <div className={styles.generateGrid}>
        <Card
          title="1. 选择 Body 与摘要规则"
          extra={
            <Radio.Group
              size="small"
              value={sourceMode}
              onChange={(event) => setSourceMode(event.target.value as SourceMode)}
              options={[
                { label: '文本 UTF-8', value: 'text' },
                { label: '本地文件', value: 'file' },
              ]}
            />
          }
        >
          {sourceMode === 'text' ? (
            <div className={styles.field}>
              <label className={styles.label} htmlFor="etag-body">Body 文本（按 UTF-8 编码）</label>
              <Input.TextArea
                id="etag-body"
                value={text}
                onChange={(event) => setText(event.target.value)}
                autoSize={{ minRows: 6, maxRows: 14 }}
                className={styles.mono}
                spellCheck={false}
                placeholder="输入要计算 ETag 的文本；空文本也可计算普通摘要"
              />
              <span className={styles.hint}>
                当前 UTF-8 长度：{new TextEncoder().encode(text).byteLength.toLocaleString()} 字节
              </span>
            </div>
          ) : (
            <div className={styles.fileArea}>
              <button
                type="button"
                className={dragging ? styles.dropzoneActive : styles.dropzone}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  const selected = event.dataTransfer.files[0];
                  if (selected) void handleFile(selected);
                }}
              >
                <FileOutlined className={styles.fileIcon} />
                <span>{fileReading ? '正在读取本地文件……' : '点击选择，或将文件拖到此处'}</span>
                <span className={styles.hint}>文件仅通过浏览器 File API 读取，不设固定大小上限</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className={styles.hiddenInput}
                onChange={(event) => {
                  const selected = event.target.files?.[0];
                  if (selected) void handleFile(selected);
                }}
              />
              {file ? (
                <div className={styles.fileMeta}>
                  <div>
                    <strong className={styles.wordBreak}>{file.name}</strong>
                    <span className={styles.hint}>
                      {' '}· {formatBytes(file.size)}（{file.size.toLocaleString()} 字节）
                    </span>
                  </div>
                  <Button size="small" onClick={clearFile}>移除</Button>
                </div>
              ) : null}
              {file && file.size > LARGE_FILE_WARNING_BYTES ? (
                <Alert
                  type="warning"
                  showIcon
                  message="这是一个大文件"
                  description="工具会一次性读入内存并在主线程计算，界面可能暂时无响应；没有 Worker，也没有强制大小上限。请确认设备内存足够。"
                />
              ) : null}
            </div>
          )}

          <div className={styles.ruleRow}>
            <div className={styles.ruleControl}>
              <label className={styles.label} htmlFor="etag-algorithm">摘要算法</label>
              <Select
                id="etag-algorithm"
                value={multipart ? 'MD5' : algorithm}
                options={ALGORITHM_OPTIONS}
                disabled={multipart}
                onChange={(value: HashAlgorithm) => setAlgorithm(value)}
              />
            </div>
            <div className={styles.ruleControl}>
              <span className={styles.label}>S3 multipart</span>
              <Radio.Group
                value={multipart ? 'on' : 'off'}
                onChange={(event) => setMultipart(event.target.value === 'on')}
                optionType="button"
                buttonStyle="solid"
                options={[
                  { label: '关闭', value: 'off' },
                  { label: '开启', value: 'on' },
                ]}
              />
            </div>
            {multipart ? (
              <div className={styles.ruleControl}>
                <label className={styles.label} htmlFor="etag-part-size">分段大小</label>
                <Select
                  id="etag-part-size"
                  value={partSize}
                  options={PART_SIZE_OPTIONS}
                  onChange={setPartSize}
                />
              </div>
            ) : null}
          </div>

          {multipart ? (
            <Alert
              type="info"
              showIcon
              message="MD5(拼接各段原始 16 字节 MD5) + -partCount"
              description="按字节切分，最后一段可较小。此规则仅模拟常见 S3 multipart ETag；实际上传的分段边界、加密方式、对象标签及其他 S3 兼容存储可能不同，不能据此推断所有服务端结果。"
            />
          ) : null}
        </Card>

        <Card
          title="生成的 ETag"
          extra={calculating ? <Tag icon={<ReloadOutlined />}>计算中</Tag> : null}
        >
          {error ? <Alert type="error" showIcon message="无法生成 ETag" description={error} /> : null}
          {!error && !result && !calculating ? (
            <Alert type="info" showIcon message={sourceMode === 'file' ? '请先选择一个本地文件' : '等待输入'} />
          ) : null}
          {result ? (
            <div className={styles.resultStack}>
              <div>
                <div className={styles.resultLabel}>
                  <span>强 ETag 形式</span>
                  <Tag color="blue">{result.algorithm}</Tag>
                </div>
                <div className={styles.etagBox}>
                  <code>{strongETag}</code>
                  <Button
                    type="text"
                    size="small"
                    aria-label="复制强 ETag"
                    icon={<CopyOutlined />}
                    onClick={() => void copy(strongETag)}
                  />
                </div>
              </div>
              <div>
                <div className={styles.resultLabel}>
                  <span>弱 ETag 形式</span>
                  <Tag>W/ 前缀</Tag>
                </div>
                <div className={styles.etagBox}>
                  <code>{weakETag}</code>
                  <Button
                    type="text"
                    size="small"
                    aria-label="复制弱 ETag"
                    icon={<CopyOutlined />}
                    onClick={() => void copy(weakETag)}
                  />
                </div>
              </div>

              <Space wrap>
                <Button size="small" icon={<CheckOutlined />} onClick={useGeneratedAsCurrent}>
                  用作当前 ETag
                </Button>
                <Button
                  size="small"
                  icon={<ArrowRightOutlined />}
                  onClick={() => setIfNoneMatch(weakETag)}
                >
                  填入 If-None-Match
                </Button>
              </Space>

              {result.multipart ? (
                <div className={styles.partSummary}>
                  <strong>{result.multipart.partCount} 个非空分段</strong>
                  <span className={styles.hint}>
                    每段最多 {formatBytes(result.multipart.partSize)}；最终值为{' '}
                    <code>{result.multipart.digest}</code>
                  </span>
                  <details>
                    <summary>查看前 {Math.min(8, result.multipart.parts.length)} 段明细</summary>
                    <ol className={styles.partList}>
                      {result.multipart.parts.slice(0, 8).map((part) => (
                        <li key={part.index} className={styles.mono}>
                          #{part.index} · {part.byteLength.toLocaleString()} B · {part.md5}
                        </li>
                      ))}
                    </ol>
                    {result.multipart.parts.length > 8 ? (
                      <span className={styles.hint}>其余分段未展开。</span>
                    ) : null}
                  </details>
                </div>
              ) : null}
            </div>
          ) : null}
          <p className={styles.secureNote}>
            SHA-1 / SHA-256 使用 <code>crypto.subtle.digest</code>，要求安全上下文；MD5 使用本地字节实现。
          </p>
        </Card>
      </div>

      <Card
        title="2. 条件请求判定（仅模拟，不发送请求）"
        extra={
          <Space wrap>
            <Button size="small" onClick={() => applyPreset('304')}>304 示例</Button>
            <Button size="small" onClick={() => applyPreset('412')}>If-Match 412 示例</Button>
            <Button size="small" onClick={() => applyPreset('priority')}>条件优先级示例</Button>
          </Space>
        }
      >
        <div className={styles.methodRow}>
          <div className={styles.methodControl}>
            <label className={styles.label} htmlFor="condition-method">请求方法</label>
            <Select
              id="condition-method"
              value={method}
              options={METHOD_OPTIONS}
              onChange={(value: HttpMethod) => setMethod(value)}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="current-etag">当前资源 ETag（只能一个；留空表示资源不存在）</label>
            <Input
              id="current-etag"
              value={currentETag}
              onChange={(event) => setCurrentETag(event.target.value)}
              className={styles.mono}
              spellCheck={false}
              placeholder={DEFAULT_CURRENT_ETAG}
            />
          </div>
        </div>

        <div className={styles.conditionGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="if-match">If-Match（强比较，可填 *）</label>
            <Input.TextArea
              id="if-match"
              value={ifMatch}
              onChange={(event) => setIfMatch(event.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
              className={styles.mono}
              spellCheck={false}
              placeholder='"900150983cd24fb0d6963f7d28e17f72" 或 *；留空表示未提供'
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="if-none-match">If-None-Match（弱比较，可填 *）</label>
            <Input.TextArea
              id="if-none-match"
              value={ifNoneMatch}
              onChange={(event) => setIfNoneMatch(event.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
              className={styles.mono}
              spellCheck={false}
              placeholder='W/"900150983cd24fb0d6963f7d28e17f72", "other" 或 *'
            />
          </div>
        </div>

        {condition.error ? (
          <Alert type="error" showIcon message="ETag 输入无效" description={condition.error} />
        ) : evaluation ? (
          <div className={styles.evaluation}>
            <Alert
              type={statusAlertType}
              showIcon
              message={evaluation.summary}
              description={
                <div className={styles.evaluationMeta}>
                  <Tag color={evaluation.shouldProceed ? 'processing' : evaluation.suggestedStatus === 304 ? 'success' : 'error'}>
                    {evaluation.shouldProceed ? '继续请求' : `建议 ${evaluation.suggestedStatus}`}
                  </Tag>
                  {evaluation.activeHeader ? <Tag>生效：{evaluation.activeHeader}</Tag> : null}
                  {evaluation.comparison ? <Tag>{evaluation.comparison === 'strong' ? '强比较' : '弱比较'}</Tag> : null}
                </div>
              }
            />
            <div className={styles.process}>
              <span className={styles.label}>匹配过程</span>
              <ol>
                {evaluation.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
          </div>
        ) : null}
      </Card>

      <Alert
        type="info"
        showIcon
        message="判定边界"
        description="若 If-Match 字段非空，RFC 9110 要求先评估它：失败直接建议 412，通过后继续评估 If-None-Match。If-None-Match 使用弱比较：GET/HEAD 匹配建议 304，其他方法匹配建议 412；If-Match 使用强比较，* 仅要求当前资源存在。本工具不实现 If-Modified-Since、缓存新鲜度或完整服务器状态机，实际响应仍需结合资源是否存在及服务端语义。"
      />
    </div>
  );
};

export default EtagConditionals;
