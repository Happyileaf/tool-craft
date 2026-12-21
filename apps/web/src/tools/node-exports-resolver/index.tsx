'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, Segmented, Select, Space, Tag, message } from 'antd';
import {
  CheckCircleOutlined,
  ClearOutlined,
  CopyOutlined,
  FileTextOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  CONDITION_SUGGESTIONS,
  DEFAULT_CUSTOM_CONDITIONS,
  DEFAULT_SUBPATH,
  FULL_PACKAGE_SAMPLE,
  MODE_OPTIONS,
  SAMPLE_INPUT,
} from './constants';
import {
  parseExportsInput,
  resolveExports,
  serializeResolutionReport,
  type ResolutionResult,
  type TraceStatus,
  type TraceStep,
} from './utils/resolveExports';
import styles from './index.module.css';

const STATUS_LABELS: Record<TraceStatus, string> = {
  pending: '尝试中',
  match: '命中',
  skip: '跳过',
  success: '有效',
  blocked: '阻断',
  error: '失败',
};

const STATUS_COLORS: Record<TraceStatus, string> = {
  pending: 'default',
  match: 'green',
  skip: 'default',
  success: 'blue',
  blocked: 'orange',
  error: 'red',
};

function resultAlertType(result: ResolutionResult): 'success' | 'warning' | 'error' {
  if (result.ok) return 'success';
  return result.status === 'blocked' ? 'warning' : 'error';
}

function ResultSummary({ result }: { result: ResolutionResult }) {
  return (
    <div className={styles.resultSummary} aria-live="polite" aria-atomic="true">
      <div className={styles.resultHeading}>
        <span className={styles.resultLabel}>
          {result.ok ? '最终 target' : result.status === 'blocked' ? '解析被阻断' : '解析失败'}
        </span>
        {result.matchedEntry ? <Tag color="cyan">{result.matchedEntry}</Tag> : null}
      </div>
      {result.ok ? (
        <code className={styles.target}>{result.target}</code>
      ) : (
        <p className={styles.errorText}>{result.error}</p>
      )}
      <div className={styles.resultMeta}>
        <span>
          请求：<code>{result.requestedSubpath}</code>
        </span>
        <span>
          模式：<code>{result.mode}</code>
        </span>
        {result.pattern ? (
          <span>
            捕获：<code>{JSON.stringify(result.capture)}</code>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function TraceList({ traces }: { traces: TraceStep[] }) {
  if (traces.length === 0) {
    return <p className={styles.emptyTrace}>修正请求或 exports 后，这里会显示逐步匹配路径。</p>;
  }

  return (
    <ol className={styles.traceList} aria-label="逐步匹配路径">
      {traces.map((step) => (
        <li key={step.id} className={`${styles.traceItem} ${styles[`trace_${step.status}`]}`}>
          <span className={styles.traceMarker} aria-hidden="true" />
          <div className={styles.traceContent}>
            <div className={styles.traceTopline}>
              <code className={styles.tracePath}>{step.path}</code>
              <Tag color={STATUS_COLORS[step.status]} className={styles.statusTag}>
                {STATUS_LABELS[step.status]}
              </Tag>
            </div>
            <p className={styles.traceMessage}>{step.message}</p>
            {step.detail ? <p className={styles.traceDetail}>{step.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Node.js exports 条件与子路径 pattern 的纯浏览器模拟器。 */
const NodeExportsResolver: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialInput = defaultInput || SAMPLE_INPUT;
  const [input, setInput] = React.useState(initialInput);
  const [subpath, setSubpath] = React.useState(DEFAULT_SUBPATH);
  const [mode, setMode] = React.useState<'import' | 'require'>('import');
  const [customConditions, setCustomConditions] = React.useState<string[]>(DEFAULT_CUSTOM_CONDITIONS);
  const [copying, setCopying] = React.useState<'target' | 'report' | null>(null);

  const parsed = React.useMemo(() => parseExportsInput(input), [input]);
  const result = React.useMemo<ResolutionResult | null>(() => {
    if (!parsed.ok) return null;
    return resolveExports(parsed.value, { subpath, mode, customConditions });
  }, [parsed, subpath, mode, customConditions]);

  const loadSample = (value: string): void => {
    setInput(value);
  };

  const resetAll = (): void => {
    setInput(initialInput);
    setSubpath(DEFAULT_SUBPATH);
    setMode('import');
    setCustomConditions(DEFAULT_CUSTOM_CONDITIONS);
  };

  const handleCopy = async (kind: 'target' | 'report'): Promise<void> => {
    if (!result) return;
    const text = kind === 'target' && result.ok ? result.target : serializeResolutionReport(result);
    setCopying(kind);
    try {
      await copyToClipboard(text);
      message.success(kind === 'target' ? '已复制最终 target' : '已复制完整解析路径 JSON');
    } catch {
      message.error('复制失败，请手动选择文本或检查浏览器剪贴板权限');
    } finally {
      setCopying(null);
    }
  };

  return (
    <div className={styles.container}>
      <section className={styles.intro} aria-labelledby="node-exports-title">
        <div>
          <h2 id="node-exports-title">看清每一次 exports 匹配</h2>
          <p>
            按 Node.js 的键顺序模拟条件、子路径 pattern、数组 fallback 与 null 阻断。
            不读取 <code>node_modules</code>，也不验证文件是否真实存在。
          </p>
        </div>
        <Tag className={styles.localTag}>本地解析 · 零请求</Tag>
      </section>

      <div className={styles.workspace}>
        <Card
          className={styles.inputCard}
          title="exports JSON"
          extra={
            <Tag color={parsed.ok ? 'success' : 'error'}>
              {parsed.ok ? (parsed.source === 'package-json' ? '已提取 exports' : 'exports 值') : 'JSON 待修正'}
            </Tag>
          }
        >
          <div className={styles.inputToolbar}>
            <Space wrap size={8}>
              <Button size="small" icon={<FileTextOutlined />} onClick={() => loadSample(SAMPLE_INPUT)}>
                条件与 pattern 示例
              </Button>
              <Button size="small" icon={<FileTextOutlined />} onClick={() => loadSample(FULL_PACKAGE_SAMPLE)}>
                完整 package.json
              </Button>
              <Button size="small" icon={<ReloadOutlined />} onClick={resetAll}>
                重置全部
              </Button>
            </Space>
            <Button
              size="small"
              type="text"
              danger
              icon={<ClearOutlined />}
              onClick={() => setInput('')}
            >
              清空
            </Button>
          </div>
          <Input.TextArea
            id="node-exports-input"
            aria-label="exports 字段值或完整 package.json"
            className={styles.codeInput}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={'{\n  ".": "./index.js",\n  "./features/*.js": "./src/*.js"\n}'}
            autoSize={{ minRows: 18, maxRows: 32 }}
            spellCheck={false}
          />
          {!parsed.ok ? (
            <Alert
              className={styles.parseError}
              type="error"
              showIcon
              message={parsed.code === 'EMPTY_INPUT' ? '等待输入' : 'JSON 格式错误'}
              description={parsed.error}
            />
          ) : (
            <p className={styles.inputFootnote}>
              支持直接粘贴 exports 字段值；若粘贴含 <code>name</code> / <code>version</code>{' '}
              等字段的完整 package.json，会自动读取其中的 <code>exports</code>。
            </p>
          )}
        </Card>

        <div className={styles.rightColumn}>
          <Card title="解析请求" size="small" className={styles.requestCard}>
            <div className={styles.field}>
              <label htmlFor="node-exports-subpath">子路径 subpath</label>
              <Input
                id="node-exports-subpath"
                className={styles.monoInput}
                value={subpath}
                onChange={(event) => setSubpath(event.target.value)}
                placeholder=". 或 ./features/auth.js"
                spellCheck={false}
                status={subpath && subpath !== '.' && !subpath.startsWith('./') ? 'error' : undefined}
              />
              <span className={styles.fieldHint}>包根入口为 <code>.</code>；其他请求必须以 <code>./</code> 开头。</span>
            </div>
            <div className={styles.field}>
              <span id="node-exports-mode-label">模块加载模式</span>
              <Segmented
                aria-labelledby="node-exports-mode-label"
                value={mode}
                onChange={(value) => setMode(value as 'import' | 'require')}
                options={MODE_OPTIONS}
                block
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="node-exports-conditions">自定义条件</label>
              <Select
                id="node-exports-conditions"
                mode="tags"
                value={customConditions}
                onChange={setCustomConditions}
                options={CONDITION_SUGGESTIONS.map((condition) => ({ value: condition, label: condition }))}
                placeholder="输入后回车，例如 browser、development"
                tokenSeparators={[',', '，', ' ']}
                className={styles.conditionSelect}
                aria-label="自定义条件，输入后回车添加"
              />
              <span className={styles.fieldHint}>
                自动启用 <code>node</code>、<code>node-addons</code> 和 <code>{mode}</code>；不会改变 JSON 中的键顺序。
              </span>
            </div>
          </Card>

          <Card
            className={styles.resultCard}
            title="匹配结果与路径"
            extra={
              <Space size={6} wrap>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  disabled={!result?.ok || copying !== null}
                  loading={copying === 'target'}
                  onClick={() => void handleCopy('target')}
                >
                  复制 target
                </Button>
                <Button
                  size="small"
                  type="primary"
                  ghost
                  icon={<CopyOutlined />}
                  disabled={!result || copying !== null}
                  loading={copying === 'report'}
                  onClick={() => void handleCopy('report')}
                >
                  复制路径 JSON
                </Button>
              </Space>
            }
          >
            {!result ? (
              <div className={styles.invalidState}>
                <StopOutlined />
                <p>{!parsed.ok ? parsed.error : '无法生成解析结果，请检查输入。'}</p>
              </div>
            ) : (
              <>
                <Alert
                  className={styles.resultAlert}
                  type={resultAlertType(result)}
                  showIcon
                  icon={result.ok ? <CheckCircleOutlined /> : undefined}
                  message={
                    result.ok
                      ? `已按 ${JSON.stringify(result.matchedEntry)} 完成解析`
                      : result.code === 'UNKNOWN_SUBPATH'
                        ? '未找到对应导出'
                        : result.code === 'ALL_FALLBACKS_FAILED'
                          ? '数组回退已耗尽'
                          : result.code === 'INVALID_TARGET' || result.code === 'INVALID_EXPORTS'
                            ? 'exports 配置存在错误'
                            : result.code === 'INVALID_SUBPATH'
                              ? '请检查 subpath'
                              : '没有可用条件或目标'
                  }
                />
                <ResultSummary result={result} />
                <div className={styles.traceHeading}>
                  <h3>逐步路径</h3>
                  <span>{result.traces.length} 个判断记录</span>
                </div>
                <TraceList traces={result.traces} />
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default NodeExportsResolver;
