'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  InputNumber,
  Radio,
  Segmented,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  computeS3MultipartETag,
  evaluateIfMatch,
  evaluateIfNoneMatch,
  generateETag,
  parseMultilineParts,
  splitIntoParts,
  type ConditionalResult,
  type ETagAlgorithm,
  type ETagStrength,
} from './utils/etag';
import {
  ALGORITHM_OPTIONS,
  CONDITIONAL_SAMPLES,
  DEFAULT_BODY,
  DEFAULT_CONDITIONAL_HEADER,
  DEFAULT_CURRENT_ETAG,
  DEFAULT_PART_SIZE,
  DEFAULT_S3_PARTS,
  STRENGTH_OPTIONS,
} from './constants';
import styles from './index.module.css';

const { Paragraph, Text } = Typography;

/**
 * 复制文本到剪贴板，剪贴板不可用时静默失败
 *
 * @param text - 待复制文本
 */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 用户仍可手动选择复制
  }
}

/**
 * 渲染带复制按钮的等宽输出块
 *
 * @param props - 节点属性
 * @param props.label - 输出标签
 * @param props.value - 输出值
 * @returns 输出块节点
 */
function OutputBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.resultBlock}>
      <Text type="secondary">{label}</Text>
      <div className={styles.output}>{value}</div>
      <Button size="small" icon={<CopyOutlined />} onClick={() => copyText(value)}>
        复制
      </Button>
    </div>
  );
}

/**
 * ETag 生成区：正文 + 算法 + 强度，异步计算裸摘要与完整验证器
 *
 * @returns 生成功能区节点
 */
function GeneratorPanel() {
  const [body, setBody] = React.useState<string>(DEFAULT_BODY);
  const [algorithm, setAlgorithm] = React.useState<ETagAlgorithm>('md5');
  const [strength, setStrength] = React.useState<ETagStrength>('strong');
  const [digest, setDigest] = React.useState<string>('');
  const [etag, setEtag] = React.useState<string>('');
  const [error, setError] = React.useState<string>('');

  React.useEffect(() => {
    let cancelled = false;
    generateETag(body, algorithm, strength)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setDigest(result.digest);
        setEtag(result.etag);
        setError('');
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : '摘要计算失败');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [body, algorithm, strength]);

  return (
    <div className={styles.panels}>
      <Card title="响应正文与选项" className={styles.card}>
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <textarea
            className={styles.editor}
            rows={8}
            value={body}
            placeholder="输入响应正文，按 UTF-8 编码计算摘要"
            onChange={(event) => setBody(event.target.value)}
          />
          <div className={styles.controls}>
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              value={algorithm}
              options={ALGORITHM_OPTIONS}
              onChange={(event) => setAlgorithm(event.target.value as ETagAlgorithm)}
            />
          </div>
          <div className={styles.controls}>
            <Radio.Group
              optionType="button"
              value={strength}
              options={STRENGTH_OPTIONS}
              onChange={(event) => setStrength(event.target.value as ETagStrength)}
            />
          </div>
        </Space>
      </Card>
      <Card title="生成结果" className={styles.card}>
        {error ? (
          <Alert type="error" showIcon message="生成失败" description={error} />
        ) : (
          <>
            <OutputBlock label="完整 ETag 验证器" value={etag} />
            <OutputBlock label={`裸摘要（${algorithm}）`} value={digest} />
          </>
        )}
      </Card>
    </div>
  );
}

/**
 * 条件请求判定区：当前 ETag + If-Match / If-None-Match 头，按 RFC 9110 给出结论
 *
 * @returns 条件判定功能区节点
 */
function ConditionalPanel() {
  const [currentETag, setCurrentETag] = React.useState<string>(DEFAULT_CURRENT_ETAG);
  const [headerType, setHeaderType] = React.useState<'if-none-match' | 'if-match'>(
    'if-none-match',
  );
  const [header, setHeader] = React.useState<string>(DEFAULT_CONDITIONAL_HEADER);
  const [resourceExists, setResourceExists] = React.useState<boolean>(true);

  const result: ConditionalResult = React.useMemo(() => {
    if (currentETag.trim() === '' || header.trim() === '') {
      return { passed: false, message: '请填写当前 ETag 与条件请求头' };
    }
    return headerType === 'if-match'
      ? evaluateIfMatch(currentETag, header, resourceExists)
      : evaluateIfNoneMatch(currentETag, header, resourceExists);
  }, [currentETag, header, headerType, resourceExists]);

  return (
    <div className={styles.panels}>
      <Card title="资源与请求头" className={styles.card}>
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <div>
            <Text type="secondary">资源当前 ETag</Text>
            <textarea
              className={styles.editor}
              rows={2}
              value={currentETag}
              placeholder={'例如 "5eb8a1f7..." 或 W/"weak"'}
              onChange={(event) => setCurrentETag(event.target.value)}
            />
          </div>
          <Segmented
            value={headerType}
            options={[
              { label: 'If-None-Match', value: 'if-none-match' },
              { label: 'If-Match', value: 'if-match' },
            ]}
            onChange={(value) => setHeaderType(value as typeof headerType)}
          />
          <div>
            <Text type="secondary">条件头取值（支持 * 与逗号分隔多值）</Text>
            <textarea
              className={styles.editor}
              rows={2}
              value={header}
              placeholder={'* 或 "etag1", "etag2"'}
              onChange={(event) => setHeader(event.target.value)}
            />
            <div className={styles.sampleRow}>
              {CONDITIONAL_SAMPLES.map((sample) => (
                <Button
                  key={sample.label}
                  size="small"
                  onClick={() => setHeader(sample.value)}
                >
                  {sample.label}
                </Button>
              ))}
            </div>
          </div>
          <Space>
            <Text type="secondary">资源是否存在（影响 * 语义）：</Text>
            <Radio.Group
              optionType="button"
              value={resourceExists ? 'yes' : 'no'}
              options={[
                { label: '存在', value: 'yes' },
                { label: '不存在', value: 'no' },
              ]}
              onChange={(event) => setResourceExists(event.target.value === 'yes')}
            />
          </Space>
        </Space>
      </Card>
      <Card title="判定结果" className={styles.card}>
        <Alert
          type={result.passed ? 'success' : 'warning'}
          showIcon
          message={result.passed ? '前置条件通过' : '前置条件未通过'}
          description={result.message}
        />
        <Paragraph style={{ marginTop: 12 }} type="secondary">
          强比较要求两侧均为强验证器且 opaque-tag 逐字符相同；弱比较剥除
          W/ 前缀后比较 opaque-tag，If-None-Match 采用弱比较。
        </Paragraph>
      </Card>
    </div>
  );
}

/** S3 分段输入模式 */
type S3Mode = 'multiline' | 'split';

/**
 * S3 分段 ETag 区：多行分段或按固定字节切分，计算 hex-段数 形式验证器
 *
 * @returns S3 分段功能区节点
 */
function S3Panel() {
  const [mode, setMode] = React.useState<S3Mode>('multiline');
  const [multiline, setMultiline] = React.useState<string>(DEFAULT_S3_PARTS);
  const [singleBody, setSingleBody] = React.useState<string>(DEFAULT_BODY);
  const [partSize, setPartSize] = React.useState<number>(DEFAULT_PART_SIZE);
  const [error, setError] = React.useState<string>('');
  const [etag, setEtag] = React.useState<string>('');
  const [partCount, setPartCount] = React.useState<number>(0);

  React.useEffect(() => {
    try {
      const parts =
        mode === 'multiline'
          ? parseMultilineParts(multiline)
          : splitIntoParts(singleBody, partSize);
      if (parts.length === 0) {
        setError('没有可用的非空分段');
        setEtag('');
        setPartCount(0);
        return;
      }
      const result = computeS3MultipartETag(parts);
      setError('');
      setEtag(result.etag);
      setPartCount(result.partCount);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '分段 ETag 计算失败');
      setEtag('');
      setPartCount(0);
    }
  }, [mode, multiline, singleBody, partSize]);

  return (
    <div className={styles.panels}>
      <Card title="分段内容" className={styles.card}>
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <Segmented
            value={mode}
            options={[
              { label: '每行一个分段', value: 'multiline' },
              { label: '按字节大小切分', value: 'split' },
            ]}
            onChange={(value) => setMode(value as S3Mode)}
          />
          {mode === 'multiline' ? (
            <textarea
              className={styles.editor}
              rows={8}
              value={multiline}
              placeholder="每行作为一个独立分段，空行会被忽略"
              onChange={(event) => setMultiline(event.target.value)}
            />
          ) : (
            <>
              <textarea
                className={styles.editor}
                rows={6}
                value={singleBody}
                placeholder="完整正文，按下方段大小在 UTF-8 字节层面切分"
                onChange={(event) => setSingleBody(event.target.value)}
              />
              <Space>
                <Text type="secondary">每段字节数：</Text>
                <InputNumber
                  min={1}
                  precision={0}
                  value={partSize}
                  onChange={(value) => setPartSize(Number(value) || 1)}
                />
              </Space>
            </>
          )}
        </Space>
      </Card>
      <Card title="S3 ETag 结果" className={styles.card}>
        {error ? (
          <Alert type="warning" showIcon message="无法计算" description={error} />
        ) : etag ? (
          <>
            <OutputBlock label="S3 分段 ETag" value={etag} />
            <div className={styles.resultBlock}>
              <Space>
                <Tag color="blue">分段数：{partCount}</Tag>
                {partCount === 1 ? (
                  <Tag color="green">单段，退化为普通 MD5（无 -1 后缀）</Tag>
                ) : (
                  <Tag color="purple">MD5(各段 MD5 二进制拼接) + -{partCount}</Tag>
                )}
              </Space>
            </div>
          </>
        ) : (
          <Empty description="等待输入" />
        )}
      </Card>
    </div>
  );
}

/**
 * HTTP ETag 生成与条件请求判定器：集 ETag 生成、If-Match / If-None-Match
 * 判定与 AWS S3 分段 ETag 于一体，全部计算在浏览器本地完成。
 *
 * @returns ETag 工具交互界面
 */
const HttpETagTool: React.FC<ToolComponentProps> = () => (
  <div className={styles.container}>
    <Tabs
      items={[
        { key: 'generator', label: 'ETag 生成', children: <GeneratorPanel /> },
        {
          key: 'conditional',
          label: '条件请求判定',
          children: <ConditionalPanel />,
        },
        { key: 's3', label: 'S3 分段 ETag', children: <S3Panel /> },
      ]}
    />
  </div>
);

export default HttpETagTool;
