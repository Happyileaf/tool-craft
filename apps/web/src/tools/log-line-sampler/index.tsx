'use client';

import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Input,
  InputNumber,
  Segmented,
  Space,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import { useMemo, useState } from 'react';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_SAMPLE_COUNT,
  DEFAULT_SAMPLE_INPUT,
  DEFAULT_SEED,
  MAX_INPUT_CHARACTERS,
  MAX_SEED_LENGTH,
} from './constants';
import {
  prepareLogLines,
  samplePreparedLines,
  type OutputFormat,
  type SamplingMode,
} from './utils/sampler';
import styles from './index.module.css';

const monoStyle = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 13,
  lineHeight: 1.7,
};

export default function LogLineSampler({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [count, setCount] = useState<number | null>(DEFAULT_SAMPLE_COUNT);
  const [seed, setSeed] = useState(DEFAULT_SEED);
  const [mode, setMode] = useState<SamplingMode>('random');
  const [includeBlankLines, setIncludeBlankLines] = useState(false);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('raw');
  const [messageApi, contextHolder] = message.useMessage();

  const prepared = useMemo(
    () => prepareLogLines(input, includeBlankLines),
    [input, includeBlankLines],
  );

  const sampling = useMemo(() => {
    if (count === null) {
      return { result: null, error: '请输入抽样数量' };
    }

    try {
      return {
        result: samplePreparedLines(prepared, {
          count,
          seed,
          mode,
          outputFormat,
        }),
        error: null,
      };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : '抽样参数无效',
      };
    }
  }, [prepared, count, seed, mode, outputFormat]);

  const result = sampling.result;
  const hasSamples = (result?.sampledCount ?? 0) > 0;

  const handleCopy = async () => {
    if (!result || !hasSamples) {
      messageApi.warning('没有可复制的抽样结果');
      return;
    }

    try {
      await copyToClipboard(result.output);
      messageApi.success(`已复制 ${result.sampledCount} 行抽样结果`);
    } catch {
      messageApi.error('复制失败，请手动选择结果复制');
    }
  };

  const handleDownload = () => {
    if (!result || !hasSamples) {
      messageApi.warning('没有可下载的抽样结果');
      return;
    }

    const blob = new Blob([result.output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'log-sample.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={styles.container}>
      {contextHolder}

      <Card size="small" title="抽样设置">
        <div className={styles.controls}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>抽样数量</span>
            <InputNumber
              min={1}
              precision={0}
              value={count}
              onChange={setCount}
              placeholder="正整数"
              aria-label="抽样数量"
              style={{ width: 150 }}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>固定种子（字符串或整数）</span>
            <Input
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
              maxLength={MAX_SEED_LENGTH}
              placeholder="输入可复现的种子"
              aria-label="固定种子"
              style={{ width: 230 }}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>抽样模式</span>
            <Segmented<SamplingMode>
              value={mode}
              onChange={setMode}
              options={[
                { label: '随机无放回', value: 'random' },
                { label: '系统 / 等距', value: 'systematic' },
              ]}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>输出格式</span>
            <Segmented<OutputFormat>
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { label: '仅原始日志行', value: 'raw' },
                { label: '带原始行号', value: 'numbered' },
              ]}
            />
          </label>

          <label className={styles.switchField}>
            <Switch checked={includeBlankLines} onChange={setIncludeBlankLines} />
            <span>将空白行也作为候选</span>
          </label>
        </div>
        <Typography.Text type="secondary" className={styles.hint}>
          默认排除仅含空白字符的行；行号始终对应原始输入，从 1 开始。结果按原行号升序输出，相同输入与参数可完整复现。
        </Typography.Text>
      </Card>

      {sampling.error && <Alert type="error" showIcon message={sampling.error} />}

      {!sampling.error && prepared.totalLines === 0 && (
        <Alert type="info" showIcon message="输入为空，请粘贴日志或载入示例。" />
      )}

      {!sampling.error && prepared.totalLines > 0 && prepared.candidates.length === 0 && (
        <Alert
          type="warning"
          showIcon
          message="当前策略下没有候选行"
          description="输入只有空白行。可开启“将空白行也作为候选”后重新抽样。"
        />
      )}

      {!sampling.error && result?.isCapped && result.candidateCount > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`请求 ${result.requestedCount} 行，但只有 ${result.candidateCount} 个候选行`}
          description="已抽取全部候选行，不会重复补足数量。"
        />
      )}

      <div className={styles.editors}>
        <Card
          size="small"
          title="原始日志"
          extra={
            <Space wrap>
              <Button
                size="small"
                icon={<ExperimentOutlined />}
                onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}
              >
                示例
              </Button>
              <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>
                清空
              </Button>
            </Space>
          }
        >
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={MAX_INPUT_CHARACTERS}
            showCount
            placeholder="在此粘贴大文本日志，每行一条记录…"
            aria-label="原始日志输入"
            spellCheck={false}
            autoSize={{ minRows: 14, maxRows: 26 }}
            style={monoStyle}
          />
        </Card>

        <Card
          size="small"
          title="抽样结果"
          extra={
            <Space wrap>
              <Button
                size="small"
                icon={<CopyOutlined />}
                disabled={!hasSamples}
                onClick={() => void handleCopy()}
              >
                复制
              </Button>
              <Button
                size="small"
                icon={<DownloadOutlined />}
                disabled={!hasSamples}
                onClick={handleDownload}
              >
                下载 .txt
              </Button>
            </Space>
          }
        >
          <Space wrap className={styles.stats}>
            <Tag>总行数 {prepared.totalLines}</Tag>
            <Tag>空行 {prepared.blankLineCount}</Tag>
            <Tag color="blue">候选 {prepared.candidates.length}</Tag>
            <Tag color="geekblue">已抽取 {result?.sampledCount ?? 0}</Tag>
            <Tag color={result?.duplicateLineNumbers ? 'red' : 'green'}>
              重复行号 {result?.duplicateLineNumbers ?? 0}
            </Tag>
          </Space>
          <Input.TextArea
            value={result?.output ?? ''}
            readOnly
            placeholder="抽样结果将显示在这里"
            aria-label="抽样结果（只读）"
            spellCheck={false}
            autoSize={{ minRows: 14, maxRows: 26 }}
            style={monoStyle}
          />
        </Card>
      </div>
    </div>
  );
}
