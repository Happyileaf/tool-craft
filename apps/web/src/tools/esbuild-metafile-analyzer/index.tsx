'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  SearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useI18n } from '@/lib/i18n';
import { copyToClipboard } from '@/lib/utils';
import { DEFAULT_SAMPLE_INPUT } from './sample';
import { createTranslator, type MessageKey } from './i18n';
import {
  filterAndSortModules,
  filterOutputs,
  formatBytes,
  formatPercent,
  getOutput,
  MAX_INPUT_CHARS,
  parseMetafile,
} from './utils/analyzer';
import type { WorkerRequest, WorkerResponse } from './parser.worker';
import type { ToolComponentProps } from '@/tools/loaders';
import { analysisToJson, modulesToCsv } from './utils/exporters';
import type {
  AnalysisWarning,
  MetafileAnalysis,
  OutputModule,
  OutputSummary,
  ParseErrorCode,
  ParseMetafileResult,
} from './utils/types';
import styles from './index.module.css';

const { Paragraph, Text } = Typography;
const { TextArea } = Input;
const OUTPUT_RENDER_LIMIT = 100;
const MODULE_RENDER_LIMIT = 200;
const RELATION_RENDER_LIMIT = 40;

function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(language === 'en' ? 'en-US' : 'zh-CN').format(value);
}

function downloadText(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function outputFileName(outputPath: string, extension: string): string {
  const base = outputPath.split('/').pop() || 'output';
  return `esbuild-${base.replace(/[^a-zA-Z0-9._-]+/g, '-')}.${extension}`;
}

export default function EsbuildMetafileAnalyzer({ defaultInput }: ToolComponentProps) {
  const { language } = useI18n();
  const t = useMemo(() => createTranslator(language), [language]);
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [result, setResult] = useState<ParseMetafileResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [usedMainThreadFallback, setUsedMainThreadFallback] = useState(false);
  const [outputQuery, setOutputQuery] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>();
  const [moduleQuery, setModuleQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputVersionRef = useRef(0);
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    inputVersionRef.current += 1;
    const version = inputVersionRef.current;
    setUsedMainThreadFallback(false);

    if (input.length > MAX_INPUT_CHARS) {
      setResult(parseMetafile(input));
      setIsParsing(false);
      return;
    }
    if (!input.trim()) {
      setResult(null);
      setIsParsing(false);
      return;
    }

    setIsParsing(true);
    let worker: Worker | null = null;
    const timeout = window.setTimeout(() => {
      let settled = false;

      const finish = (nextResult: ParseMetafileResult, usedFallback: boolean) => {
        if (settled || inputVersionRef.current !== version) return;
        settled = true;
        worker?.terminate();
        worker = null;
        setResult(nextResult);
        setUsedMainThreadFallback(usedFallback);
        setIsParsing(false);
      };

      const parseOnMainThread = () => {
        if (settled || inputVersionRef.current !== version) return;
        worker?.terminate();
        worker = null;
        try {
          finish(parseMetafile(input), true);
        } catch (error) {
          finish(
            {
              ok: false,
              code: 'invalid-json',
              detail: error instanceof Error ? error.message : String(error),
            },
            true,
          );
        }
      };

      try {
        worker = new Worker(new URL('./parser.worker.ts', import.meta.url), {
          type: 'module',
        });
        const request: WorkerRequest = { id: version, input };
        worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          if (event.data.id !== version) return;
          if ('result' in event.data) {
            finish(event.data.result, false);
          } else {
            parseOnMainThread();
          }
        };
        worker.onerror = () => parseOnMainThread();
        worker.onmessageerror = () => parseOnMainThread();
        worker.postMessage(request);
      } catch {
        parseOnMainThread();
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      inputVersionRef.current += 1;
      worker?.terminate();
      worker = null;
    };
  }, [input]);

  const analysis = result?.ok ? result.analysis : null;
  const outputs = analysis?.outputs ?? [];
  const filteredOutputs = useMemo(
    () => filterOutputs(outputs, outputQuery),
    [outputs, outputQuery],
  );
  const visibleOutputs = filteredOutputs.slice(0, OUTPUT_RENDER_LIMIT);
  const selectedOutput = analysis ? getOutput(analysis, selectedPath) : null;
  const effectiveOutput = selectedOutput ?? outputs[0] ?? null;

  const filteredModules = useMemo(
    () => filterAndSortModules(effectiveOutput?.modules ?? [], moduleQuery),
    [effectiveOutput, moduleQuery],
  );
  const visibleModules = filteredModules.slice(0, MODULE_RENDER_LIMIT);

  function resetView() {
    setOutputQuery('');
    setSelectedPath(undefined);
    setModuleQuery('');
  }

  function handleClear() {
    setInput('');
    resetView();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleSample() {
    setInput(DEFAULT_SAMPLE_INPUT);
    resetView();
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      setInput(text);
      resetView();
    } catch {
      messageApi.error(t('fileReadError'));
    }
  }

  async function handleCopy(content: string) {
    try {
      await copyToClipboard(content);
      messageApi.success(t('copySuccess'));
    } catch {
      messageApi.error(t('copyError'));
    }
  }

  function currentCsv(): string {
    return effectiveOutput ? modulesToCsv([effectiveOutput], moduleQuery) : '';
  }

  function fullJson(): string {
    return analysis ? analysisToJson(analysis) : '';
  }

  function selectOutput(path: string) {
    setSelectedPath(path);
    setModuleQuery('');
  }

  const outputColumns: ColumnsType<OutputSummary> = [
    {
      title: t('outputPath'),
      dataIndex: 'path',
      key: 'path',
      render: (path: string, output) => (
        <div className={styles.pathCell}>
          <Button
            type="link"
            className={styles.pathButton}
            onClick={() => selectOutput(path)}
            title={path}
          >
            {path}
          </Button>
          <Tag>{output.kind}</Tag>
          {effectiveOutput?.path === path && <Tag color="blue">{t('selected')}</Tag>}
        </div>
      ),
    },
    {
      title: t('bytes'),
      dataIndex: 'bytes',
      key: 'bytes',
      width: 132,
      align: 'right',
      sorter: (left, right) => (left.bytes ?? -1) - (right.bytes ?? -1),
      render: (bytes: number | null) => (
        <Tooltip title={bytes === null ? t('notAvailable') : t('rawBytes', { count: formatNumber(bytes, language) })}>
          <span className={styles.number}>{formatBytes(bytes)}</span>
        </Tooltip>
      ),
    },
    {
      title: t('entryPoint'),
      dataIndex: 'entryPoint',
      key: 'entryPoint',
      width: 230,
      render: (entryPoint: string | null, output) => (
        <div className={styles.entryCell}>
          <span className={styles.mono} title={entryPoint ?? undefined}>
            {entryPoint ?? '—'}
          </span>
          {output.cssBundle && output.cssBundle !== output.path && (
            <span className={styles.subline} title={output.cssBundle}>
              {t('cssBundle')}: {output.cssBundle}
            </span>
          )}
        </div>
      ),
    },
    {
      title: t('moduleCount'),
      dataIndex: 'moduleCount',
      key: 'moduleCount',
      width: 92,
      align: 'right',
    },
    {
      title: t('mappedBytes'),
      dataIndex: 'mappedBytes',
      key: 'mappedBytes',
      width: 132,
      align: 'right',
      render: (mappedBytes: number, output) => (
        <span className={styles.number}>
          {formatBytes(mappedBytes)}
          {!output.knownBytesInOutput && <span className={styles.warningMark}> *</span>}
        </span>
      ),
    },
    {
      title: '',
      key: 'action',
      width: 96,
      render: (_, output) => (
        <Button size="small" onClick={() => selectOutput(output.path)}>
          {t('analyze')}
        </Button>
      ),
    },
  ];

  const moduleColumns: ColumnsType<OutputModule> = [
    {
      title: t('modulePath'),
      dataIndex: 'path',
      key: 'path',
      render: (path: string, module) => (
        <div className={styles.modulePath}>
          <span className={styles.mono} title={path}>{path}</span>
          {module.outputCount > 1 && (
            <Tag color="gold">{t('outputCount')}: {module.outputCount}</Tag>
          )}
        </div>
      ),
    },
    {
      title: t('bytesInOutput'),
      dataIndex: 'bytesInOutput',
      key: 'bytesInOutput',
      width: 142,
      align: 'right',
      render: (bytes: number | null) => (
        <Tooltip title={bytes === null ? t('notAvailable') : t('rawBytes', { count: formatNumber(bytes, language) })}>
          <span className={styles.number}>{formatBytes(bytes)}</span>
        </Tooltip>
      ),
    },
    {
      title: t('share'),
      dataIndex: 'percent',
      key: 'percent',
      width: 178,
      render: (percent: number | null) => (
        <div className={styles.shareCell}>
          <div className={styles.shareTrack} aria-hidden="true">
            <span
              className={styles.shareFill}
              style={{ width: `${Math.min(100, Math.max(0, percent ?? 0))}%` }}
            />
          </div>
          <span className={styles.percent}>{formatPercent(percent)}</span>
        </div>
      ),
    },
    {
      title: t('inputBytes'),
      dataIndex: 'inputBytes',
      key: 'inputBytes',
      width: 126,
      align: 'right',
      render: (bytes: number | null) => <span className={styles.number}>{formatBytes(bytes)}</span>,
    },
    {
      title: t('outputCount'),
      dataIndex: 'outputCount',
      key: 'outputCount',
      width: 104,
      align: 'right',
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Paragraph className={styles.intro}>{t('intro')}</Paragraph>

      <Card size="small">
        <div className={styles.inputActions}>
          <Text strong>{t('inputTitle')}</Text>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.map,application/json"
            className={styles.fileInput}
            onChange={(event) => void handleFile(event.target.files?.[0])}
            aria-label={t('open')}
          />
          <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
            {t('open')}
          </Button>
          <Button icon={<FileSearchOutlined />} onClick={handleSample}>{t('sample')}</Button>
          <Button icon={<ClearOutlined />} onClick={handleClear} disabled={!input}>
            {t('clear')}
          </Button>
          <Text type="secondary" className={styles.inputHint}>
            {t('inputHint', { count: formatNumber(MAX_INPUT_CHARS, language) })}
          </Text>
        </div>
        <TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={t('inputPlaceholder')}
          aria-label={t('inputAria')}
          className={styles.editor}
          autoSize={{ minRows: 8, maxRows: 20 }}
          spellCheck={false}
        />
      </Card>

      {!input.trim() && (
        <Card size="small">
          <Empty
            description={
              <div>
                <div><Text strong>{t('waitingTitle')}</Text></div>
                <Text type="secondary">{t('waitingDescription')}</Text>
              </div>
            }
          >
            <Button type="primary" onClick={handleSample}>{t('sample')}</Button>
          </Empty>
        </Card>
      )}

      {isParsing && input.trim() && (
        <div className={styles.parsing} role="status" aria-live="polite">
          <Spin size="small" />
          <Text type="secondary">{t('parsing')}</Text>
        </div>
      )}

      {usedMainThreadFallback && result && (
        <Alert type="warning" showIcon message={t('workerFallback')} />
      )}

      {result && !result.ok && (
        <Alert
          type="error"
          showIcon
          message={t('parseErrorTitle')}
          description={
            <div className={styles.errorDescription}>
              <div>
                {t(
                  `errors.${result.code as Exclude<ParseErrorCode, 'empty'>}` as MessageKey,
                  { count: formatNumber(MAX_INPUT_CHARS, language) },
                )}
              </div>
              {result.detail && (
                <details>
                  <summary>{t('rawParseDetail')}</summary>
                  <span className={styles.mono}>{result.detail}</span>
                </details>
              )}
            </div>
          }
        />
      )}

      {result?.ok && analysis && analysis.isEmpty && (
        <Alert type="info" showIcon message={t('emptyTitle')} description={t('emptyDescription')} />
      )}

      {result?.ok && analysis && !analysis.isEmpty && (
        <>
          {analysis.warnings.length > 0 && (
            <Alert
              type="warning"
              showIcon
              message={t('dataWarningTitle')}
              description={
                <div>
                  <Paragraph className={styles.warningDescription}>
                    {t('dataWarningDescription')}
                  </Paragraph>
                  <ul className={styles.warningList}>
                    {analysis.warnings.map((warning, index) => (
                      <WarningItem
                        key={`${warning.code}-${warning.path}-${index}`}
                        warning={warning}
                        t={t}
                      />
                    ))}
                  </ul>
                  {analysis.truncatedWarnings > 0 && (
                    <Text type="secondary">
                      {t('moreWarnings', { count: analysis.truncatedWarnings })}
                    </Text>
                  )}
                </div>
              }
            />
          )}

          <div className={styles.statsGrid}>
            <Stat label={t('totalOutputs')} value={formatNumber(analysis.totals.outputs, language)} />
            <Stat label={t('totalInputs')} value={formatNumber(analysis.totals.inputs, language)} />
            <Stat label={t('totalModules')} value={formatNumber(analysis.totals.modules, language)} />
            <Stat label={t('sharedInputs')} value={formatNumber(analysis.totals.sharedInputs, language)} />
            <Stat
              label={t('outputBytes')}
              value={analysis.outputs.some((output) => output.bytes !== null)
                ? formatBytes(analysis.totals.outputBytes)
                : '—'}
              hint={analysis.totals.knownOutputBytes ? t('outputBytesHint') : t('partialBytes')}
              wide
            />
          </div>

          {outputs.length === 0 ? (
            <Alert
              type="info"
              showIcon
              message={t('noValidOutputsTitle')}
              description={t('noValidOutputsDescription')}
            />
          ) : (
            <>
              <Card
                size="small"
                title={t('overviewTitle')}
                extra={
                  <Input
                    allowClear
                    prefix={<SearchOutlined />}
                    placeholder={t('outputSearch')}
                    value={outputQuery}
                    onChange={(event) => setOutputQuery(event.target.value)}
                    className={styles.outputSearch}
                  />
                }
              >
                <Table<OutputSummary>
                  rowKey="path"
                  size="small"
                  columns={outputColumns}
                  dataSource={visibleOutputs}
                  pagination={false}
                  scroll={{ x: 960 }}
                  locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noOutputs')} /> }}
                />
                {filteredOutputs.length > OUTPUT_RENDER_LIMIT && (
                  <Paragraph type="secondary" className={styles.limitHint}>
                    {t('outputRenderLimit', { count: OUTPUT_RENDER_LIMIT })}
                  </Paragraph>
                )}
                <div className={styles.exportBar}>
                  <Text type="secondary" className={styles.exportScope}>{t('exportScope')}</Text>
                  <Space wrap>
                    <Button icon={<CopyOutlined />} disabled={!effectiveOutput} onClick={() => void handleCopy(currentCsv())}>
                      {t('copyCsv')}
                    </Button>
                    <Button icon={<DownloadOutlined />} disabled={!effectiveOutput} onClick={() => downloadText(outputFileName(effectiveOutput?.path ?? 'output', 'csv'), `\uFEFF${currentCsv()}`, 'text/csv;charset=utf-8')}>
                      {t('exportCsv')}
                    </Button>
                    <Button icon={<CopyOutlined />} onClick={() => void handleCopy(fullJson())}>
                      {t('copyJson')}
                    </Button>
                    <Button type="primary" icon={<DownloadOutlined />} onClick={() => downloadText('esbuild-metafile-analysis.json', fullJson(), 'application/json;charset=utf-8')}>
                      {t('exportJson')}
                    </Button>
                  </Space>
                </div>
              </Card>

              {effectiveOutput && (
                <>
                  <Card
                    size="small"
                    title={
                      <div className={styles.detailTitle}>
                        <span>{t('moduleTitle')}</span>
                        <Text className={styles.mono} type="secondary">{effectiveOutput.path}</Text>
                      </div>
                    }
                    extra={
                      <Space wrap>
                        <Select
                          showSearch
                          value={effectiveOutput.path}
                          onChange={selectOutput}
                          options={outputs.map((output) => ({ value: output.path, label: output.path }))}
                          filterOption={(input, option) =>
                            (option?.value ?? '').toLowerCase().includes(input.toLowerCase())
                          }
                          placeholder={t('selectOutput')}
                          className={styles.outputSelect}
                          virtual
                        />
                        <Input
                          allowClear
                          prefix={<SearchOutlined />}
                          placeholder={t('moduleSearch')}
                          value={moduleQuery}
                          onChange={(event) => setModuleQuery(event.target.value)}
                          className={styles.moduleSearch}
                        />
                      </Space>
                    }
                  >
                    <Alert
                      type="info"
                      showIcon
                      className={styles.shareAlert}
                      message={t('shareWarningTitle')}
                      description={
                        <>
                          <div>{t('shareWarningDescription')}</div>
                          <div className={styles.mappedSummary}>
                            {t('mappedSummary', {
                              mapped: formatBytes(effectiveOutput.mappedBytes),
                              bytes: formatBytes(effectiveOutput.bytes),
                            })}
                          </div>
                          {!effectiveOutput.knownBytesInOutput && (
                            <div>{t('incompleteMapping')}</div>
                          )}
                        </>
                      }
                    />
                    <Table<OutputModule>
                      rowKey="path"
                      size="small"
                      className={styles.moduleTable}
                      columns={moduleColumns}
                      dataSource={visibleModules}
                      pagination={false}
                      scroll={{ x: 850 }}
                      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noModules')} /> }}
                      expandable={{
                        rowExpandable: (module) => (analysis?.inputMap[module.path]?.imports.length ?? 0) > 0,
                        expandedRowRender: (module) => (
                          <InputDependencies
                            modulePath={module.path}
                            analysis={analysis}
                            t={t}
                          />
                        ),
                      }}
                    />
                    <Paragraph type="secondary" className={styles.limitHint}>
                      {filteredModules.length > MODULE_RENDER_LIMIT
                        ? t('moduleRenderLimit', {
                            shown: visibleModules.length,
                            filtered: filteredModules.length,
                            total: effectiveOutput.moduleCount,
                            limit: MODULE_RENDER_LIMIT,
                          })
                        : t('inputRelationshipHint')}
                    </Paragraph>
                  </Card>

                  <Card size="small" title={t('relationshipsTitle')}>
                    <div className={styles.twoColumns}>
                      <div>
                        <Text strong>{t('outputImports')}</Text>
                        {effectiveOutput.imports.length === 0 ? (
                          <Paragraph type="secondary">{t('noImports')}</Paragraph>
                        ) : (
                          <ul className={styles.relationList}>
                            {effectiveOutput.imports.slice(0, RELATION_RENDER_LIMIT).map((relation, index) => (
                              <li key={`${relation.path}-${index}`}>
                                <span className={styles.mono}>{relation.path}</span>
                                <Tag>{relation.kind}</Tag>
                                {relation.external && <Tag color="purple">{t('external')}</Tag>}
                              </li>
                            ))}
                          </ul>
                        )}
                        {effectiveOutput.imports.length > RELATION_RENDER_LIMIT && (
                          <Text type="secondary">
                            {t('moreImports', { count: effectiveOutput.imports.length - RELATION_RENDER_LIMIT })}
                          </Text>
                        )}
                      </div>
                      <div>
                        <Text strong>{t('exports')}</Text>
                        {effectiveOutput.exports.length === 0 ? (
                          <Paragraph type="secondary">{t('noExports')}</Paragraph>
                        ) : (
                          <div className={styles.exportTags}>
                            {effectiveOutput.exports.slice(0, RELATION_RENDER_LIMIT).map((name) => (
                              <Tag key={name} className={styles.mono}>{name}</Tag>
                            ))}
                          </div>
                        )}
                        {effectiveOutput.exports.length > RELATION_RENDER_LIMIT && (
                          <Text type="secondary">
                            {t('moreExports', { count: effectiveOutput.exports.length - RELATION_RENDER_LIMIT })}
                          </Text>
                        )}
                      </div>
                    </div>
                  </Card>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, hint, wide = false }: { label: string; value: string; hint?: string; wide?: boolean }) {
  return (
    <div className={styles.statCard} data-wide={wide || undefined}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function WarningItem({ warning, t }: { warning: AnalysisWarning; t: ReturnType<typeof createTranslator> }) {
  return (
    <li>
      {t(`warnings.${warning.code}` as MessageKey)}
      {warning.path && <span className={styles.mono}> {warning.path}</span>}
    </li>
  );
}

function InputDependencies({
  modulePath,
  analysis,
  t,
}: {
  modulePath: string;
  analysis: MetafileAnalysis;
  t: ReturnType<typeof createTranslator>;
}) {
  const imports = analysis.inputMap[modulePath]?.imports ?? [];
  if (imports.length === 0) return <Text type="secondary">{t('noInputDependencies')}</Text>;
  return (
    <div>
      <Text type="secondary">{t('inputDependencies')}</Text>
      <ul className={styles.relationList}>
        {imports.slice(0, RELATION_RENDER_LIMIT).map((path, index) => (
          <li key={`${path}-${index}`}><span className={styles.mono}>{path}</span></li>
        ))}
      </ul>
      {imports.length > RELATION_RENDER_LIMIT && (
        <Text type="secondary">{t('moreInputImports', { count: imports.length - RELATION_RENDER_LIMIT })}</Text>
      )}
    </div>
  );
}
