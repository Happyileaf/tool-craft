'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  FileSearchOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_FILTERS, SAMPLE_INPUT, TRACEBACK_LIMITS } from './constants';
import { getToolMessages, warningText } from './i18n';
import { exceptionsToJson, exceptionsToMarkdown } from './utils/exporters';
import { filterExceptions, parsePythonTraceback } from './utils/parser';
import type {
  ExceptionFilters,
  ParseErrorCode,
  ParseResult,
  SourceFrame,
  TracebackException,
} from './utils/types';
import styles from './index.module.css';

function getFrameLocation(frame: SourceFrame): string {
  const line = frame.lineNumber ?? '?';
  const column = frame.columnNumber === null ? '' : `:${frame.columnNumber}`;
  return `${frame.filePath}:${line}${column}`;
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
  if (!copied) throw new Error('Clipboard unavailable');
}

interface FrameCardProps {
  frame: SourceFrame;
  index: number;
  isLastFailure: boolean;
  lastFrameBadge: string;
  text: ReturnType<typeof getToolMessages>;
}

function FrameCard({ frame, index, isLastFailure, lastFrameBadge, text }: FrameCardProps) {
  const hasSource = frame.sourceLine !== '' || frame.caret !== '';
  const location = getFrameLocation(frame);
  return (
    <div className={styles.frame} data-last={isLastFailure}>
      <div className={styles.frameSummary}>
        <div className={styles.frameMain}>
          <span className={styles.frameIndex}>{text.frameTitle(index)}</span>
          <span className={`${styles.frameLocation} ${styles.mono}`}>{location}</span>
          {isLastFailure ? <Tag color="error">{lastFrameBadge}</Tag> : null}
        </div>
        <div className={styles.frameMeta}>
          <span className={styles.frameFunction}>
            {frame.functionName ?? text.unknownFunction}
          </span>
          {frame.lineNumber !== null ? <span className={styles.meta}>{text.line(frame.lineNumber)}</span> : null}
          {frame.columnNumber !== null ? (
            <span className={styles.meta}>{text.column(frame.columnNumber)}</span>
          ) : null}
        </div>
        {hasSource ? (
          <details>
            <summary className={styles.expandButton}>
              <span className={styles.whenClosed}>{text.showSource}</span>
              <span className={styles.whenOpen}>{text.hideSource}</span>
            </summary>
            <div className={styles.sourcePanel}>
              {frame.sourceLine ? (
                <>
                  <span className={styles.sourceLabel}>{text.sourceCode}</span>
                  <pre className={styles.sourcePre}>{frame.sourceLine}</pre>
                </>
              ) : null}
              {frame.caret ? (
                <>
                  <span className={styles.sourceLabel}>{text.caret}</span>
                  <pre className={styles.caretPre}>{frame.caret}</pre>
                </>
              ) : null}
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}

export default function PythonTracebackSummary({ defaultInput }: ToolComponentProps) {
  const { language } = useI18n();
  const text = getToolMessages(language);
  const [input, setInput] = useState(defaultInput ?? SAMPLE_INPUT);
  const [filters, setFilters] = useState<ExceptionFilters>({ ...DEFAULT_FILTERS });
  const [fileTruncated, setFileTruncated] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parsePythonTraceback(input), [input]);
  const result: ParseResult | null = parsed.ok ? parsed.result : null;
  const errorCode = !parsed.ok ? parsed.code : null;

  const filtered = useMemo(
    () => (result ? filterExceptions(result.exceptions, filters.query, filters.onlyWithFrames) : []),
    [result, filters],
  );

  const stats = useMemo(() => {
    const exceptions = result?.exceptions ?? [];
    const frames = exceptions.reduce((total, exception) => total + exception.frames.length, 0);
    const files = new Set(
      exceptions.flatMap((exception) => exception.frames.map((frame) => frame.filePath)),
    );
    return { exceptions: exceptions.length, frames, files: files.size };
  }, [result]);

  const finalException = result?.exceptions.at(-1) ?? null;
  const finalFrame = finalException?.frames.at(-1) ?? null;
  const visibleExceptions = filtered.slice(0, TRACEBACK_LIMITS.renderedExceptions);
  const lastExceptionId = finalException?.id;
  const lastFrameId = finalFrame?.id;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const shouldTruncate = file.size > TRACEBACK_LIMITS.inputChars * 4;
      const fileToRead = shouldTruncate
        ? file.slice(0, TRACEBACK_LIMITS.inputChars * 4)
        : file;
      const content = await fileToRead.text();
      setInput(content.slice(0, TRACEBACK_LIMITS.inputChars));
      setFileTruncated(shouldTruncate || content.length > TRACEBACK_LIMITS.inputChars);
    } catch {
      messageApi.error(text.fileReadFailed);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopy = async (format: 'JSON' | 'Markdown') => {
    if (!result || filtered.length === 0) return;
    const content =
      format === 'JSON'
        ? exceptionsToJson(filtered, result, filters)
        : exceptionsToMarkdown(filtered, filters);
    try {
      await copyText(content);
      messageApi.success(text.copySuccess(format));
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const resetFilters = () => setFilters({ ...DEFAULT_FILTERS });

  const relationColor = (exception: TracebackException) => {
    if (exception.relation === 'cause') return 'purple';
    if (exception.relation === 'context') return 'warning';
    if (exception.relation === 'group') return 'default';
    return 'blue';
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <Typography.Paragraph className={styles.intro}>{text.intro}</Typography.Paragraph>

      <Card title={text.inputTitle} size="small">
        <div className={styles.inputActions}>
          <Space wrap>
            <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
              {text.openFile}
            </Button>
            <Button
              icon={<FileSearchOutlined />}
              onClick={() => {
                setInput(SAMPLE_INPUT);
                setFileTruncated(false);
              }}
            >
              {text.loadSample}
            </Button>
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setInput('');
                setFileTruncated(false);
              }}
            >
              {text.clear}
            </Button>
          </Space>
          <span className={styles.inputHint}>
            {text.inputHint(TRACEBACK_LIMITS.inputChars, TRACEBACK_LIMITS.inputLines)}
          </span>
          <input
            ref={fileInputRef}
            className={styles.fileInput}
            type="file"
            accept=".txt,.log,.out,.err,text/plain"
            aria-label={text.fileInputAria}
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>
        <Input.TextArea
          className={styles.editor}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setFileTruncated(false);
          }}
          placeholder={text.placeholder}
          aria-label={text.inputAria}
          autoSize={{ minRows: 10, maxRows: 24 }}
          spellCheck={false}
        />
        <Typography.Text type="secondary" className={styles.privacy}>
          {text.privacy}
        </Typography.Text>
        {fileTruncated ? (
          <Alert
            type="warning"
            showIcon
            message={text.fileTruncated(TRACEBACK_LIMITS.inputChars)}
            style={{ marginTop: 10 }}
          />
        ) : null}
      </Card>

      {errorCode ? (
        <Alert
          type="error"
          showIcon
          message={text.errorTitle}
          description={text.errors[errorCode as ParseErrorCode]}
        />
      ) : null}

      {!result && input.trim() === '' ? (
        <Card size="small">
          <Empty description={text.emptyDescription} />
        </Card>
      ) : null}

      {result ? (
        <>
          <Card title={text.overviewTitle} size="small">
            <div className={styles.statsGrid}>
              <div className={styles.statCard}>
                <span>{text.exceptions}</span>
                <strong>{stats.exceptions}</strong>
              </div>
              <div className={styles.statCard}>
                <span>{text.frames}</span>
                <strong>{stats.frames}</strong>
              </div>
              <div className={styles.statCard}>
                <span>{text.files}</span>
                <strong>{stats.files}</strong>
              </div>
              <div className={styles.statCard} data-tone={result.unrecognizedCount > 0 ? 'warning' : undefined}>
                <span>{text.unrecognized}</span>
                <strong>{result.unrecognizedCount}</strong>
              </div>
            </div>
            <Typography.Text className={styles.meta}>
              {text.lines(result.processedLines, result.totalLines)}
            </Typography.Text>

            {finalException ? (
              <Alert
                className={styles.finalAlert}
                type="error"
                showIcon
                message={
                  <div className={styles.finalHeading}>
                    <span>{text.finalException}</span>
                    <Tag color="error">{finalException.type || text.incompleteType}</Tag>
                  </div>
                }
                description={
                  <>
                    {finalException.message ? (
                      <p className={styles.finalMessage}>{finalException.message.split('\n', 1)[0]}</p>
                    ) : null}
                    <span className={styles.location}>
                      {finalFrame
                        ? text.finalLocation(getFrameLocation(finalFrame))
                        : text.noFrames}
                    </span>
                  </>
                }
              />
            ) : null}

            {result.warnings.length > 0 ? (
              <Alert
                style={{ marginTop: 12 }}
                type="warning"
                showIcon
                message={text.warningTitle}
                description={
                  <ul className={styles.warningList}>
                    {result.warnings.map((warning) => (
                      <li key={warning.code}>{warningText(warning, text)}</li>
                    ))}
                  </ul>
                }
              />
            ) : null}

            {result.unrecognized.length > 0 ? (
              <details style={{ marginTop: 12 }}>
                <summary>
                  {text.unrecognizedTitle} · {result.unrecognizedCount}
                </summary>
                <Typography.Paragraph type="secondary" style={{ marginTop: 8 }}>
                  {text.unrecognizedMeta(
                    result.unrecognizedCount,
                    result.unrecognized.length,
                  )}
                </Typography.Paragraph>
                <div className={styles.unrecognizedList}>
                  {result.unrecognized.slice(0, TRACEBACK_LIMITS.unrecognizedExamples).map((item) => (
                    <div className={styles.unrecognizedItem} key={`${item.line}-${item.text}`}>
                      <span className={styles.unrecognizedLine}>{text.lineNumber(item.line)}</span>
                      <span className={`${styles.unrecognizedText} ${styles.mono}`}>{item.text}</span>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </Card>

          <Card title={text.filterTitle} size="small">
            <div className={styles.filterBar}>
              <Input
                allowClear
                className={styles.searchInput}
                prefix={<SearchOutlined />}
                value={filters.query}
                onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))}
                placeholder={text.searchPlaceholder}
                aria-label={text.searchPlaceholder}
              />
              <Checkbox
                checked={filters.onlyWithFrames}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, onlyWithFrames: event.target.checked }))
                }
              >
                {text.onlyWithFrames}
              </Checkbox>
              <Button onClick={resetFilters}>{text.resetFilters}</Button>
            </div>
            <div className={styles.exportBar}>
              <Typography.Text className={styles.meta}>
                {text.shownSummary(filtered.length, result.exceptions.length)}
              </Typography.Text>
              <div className={styles.exportButtons}>
                <Button
                  icon={<CopyOutlined />}
                  disabled={filtered.length === 0}
                  onClick={() => void handleCopy('JSON')}
                >
                  {text.copyJson}
                </Button>
                <Button
                  icon={<CopyOutlined />}
                  disabled={filtered.length === 0}
                  onClick={() => void handleCopy('Markdown')}
                >
                  {text.copyMarkdown}
                </Button>
              </div>
            </div>
          </Card>

          <Card title={text.detailsTitle} size="small">
            <Typography.Text className={styles.meta}>
              {text.detailsMeta(
                Math.min(visibleExceptions.length, filtered.length),
                filtered.length,
              )}
            </Typography.Text>
            {filtered.length > TRACEBACK_LIMITS.renderedExceptions ? (
              <Alert
                style={{ marginTop: 10 }}
                type="info"
                showIcon
                message={text.renderExceptionLimit(TRACEBACK_LIMITS.renderedExceptions)}
              />
            ) : null}
            {filtered.length === 0 ? (
              <Empty style={{ marginTop: 20 }} description={text.noFiltered} />
            ) : (
              <div className={styles.chainList} style={{ marginTop: 14 }}>
                {visibleExceptions.map((exception) => {
                  const isFinal = exception.id === lastExceptionId;
                  const visibleFrames = exception.frames.slice(
                    0,
                    TRACEBACK_LIMITS.renderedFramesPerException,
                  );
                  return (
                    <section
                      key={exception.id}
                      className={styles.exceptionCard}
                      data-final={isFinal}
                      data-relation={exception.relation}
                    >
                      <div className={styles.exceptionHeader}>
                        <div>
                          <div className={styles.exceptionTitleRow}>
                            <span className={styles.exceptionIndex}>
                              {text.exceptionNumber(exception.index)}
                            </span>
                            <h3 className={`${styles.exceptionType} ${styles.mono}`}>
                              {exception.type || text.incompleteType}
                            </h3>
                            <Tag color={relationColor(exception)}>
                              {text.relation[exception.relation]}
                            </Tag>
                            {isFinal ? <Tag color="error">{text.finalBadge}</Tag> : null}
                          </div>
                          {exception.groupLabel ? (
                            <Typography.Text className={styles.meta}>
                              {text.groupLabel(exception.groupLabel, exception.groupDepth)}
                            </Typography.Text>
                          ) : null}
                        </div>
                      </div>

                      {exception.message ? (
                        <pre className={styles.messagePre}>{exception.message}</pre>
                      ) : (
                        <p className={styles.emptyMessage}>{text.emptyMessage}</p>
                      )}
                      {exception.truncated ? (
                        <Typography.Text type="warning" className={styles.meta}>
                          {text.messageTruncated}
                        </Typography.Text>
                      ) : null}

                      {exception.frames.length > 0 ? (
                        <div className={styles.frameList}>
                          {visibleFrames.map((frame, frameIndex) => (
                            <FrameCard
                              key={frame.id}
                              frame={frame}
                              index={frameIndex}
                              isLastFailure={isFinal && frame.id === lastFrameId}
                              lastFrameBadge={text.lastFrameBadge}
                              text={text}
                            />
                          ))}
                          {exception.frames.length > visibleFrames.length ? (
                            <Typography.Text className={styles.meta}>
                              +{exception.frames.length - visibleFrames.length}
                            </Typography.Text>
                          ) : null}
                        </div>
                      ) : (
                        <Typography.Text className={styles.noFrames}>
                          {text.noFrames}
                        </Typography.Text>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

export { SAMPLE_INPUT, SAMPLE_TRACEBACK } from './sample';
export { parsePythonTraceback, filterExceptions } from './utils/parser';
export { exceptionsToJson, exceptionsToMarkdown } from './utils/exporters';
export type {
  ParseResult,
  ParsePythonTracebackResult,
  TracebackException,
  SourceFrame,
} from './utils/types';
