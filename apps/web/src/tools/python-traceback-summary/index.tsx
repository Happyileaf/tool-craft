'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Empty,
  Input,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import { ClearOutlined, CopyOutlined, FileTextOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_LIMITS,
  DEFAULT_SAMPLE_INPUT,
  FRAME_PAGE_SIZE,
  SYNTAX_SAMPLE_INPUT,
} from './constants';
import type {
  ExceptionRelation,
  ExceptionSegment,
  FrameCategory,
  TracebackFrame,
  TracebackParseResult,
} from './types';
import styles from './index.module.css';

const RELATION_LABEL: Record<ExceptionRelation, string> = {
  initial: '异常链起点',
  'direct-cause': 'direct cause',
  'during-handling': 'during handling',
  unrelated: '关系未识别',
};

const RELATION_DESCRIPTION: Record<ExceptionRelation, string> = {
  initial: '第一份 Traceback；若存在后续段，它是异常链的起点。',
  'direct-cause': '上一段异常是本段异常的直接原因（__cause__）。',
  'during-handling': '在处理上一段异常时发生了本段异常（__context__）。',
  unrelated: '相邻段之间没有可识别的关系提示，未推断因果关系。',
};

const CATEGORY_LABEL: Record<FrameCategory, string> = {
  user: '用户 / 其他',
  'standard-library': '标准库',
  'third-party': '第三方',
  unknown: '未知来源',
};

const CATEGORY_COLOR: Record<FrameCategory, string> = {
  user: 'green',
  'standard-library': 'blue',
  'third-party': 'purple',
  unknown: 'default',
};

interface FrameTableProps {
  segment: ExceptionSegment;
  hideStandardLibrary: boolean;
  hideThirdParty: boolean;
  filterGeneration: number;
}

function FrameTable({ segment, hideStandardLibrary, hideThirdParty, filterGeneration }: FrameTableProps) {
  const frames = segment.frames.filter((frame) => (
    !(hideStandardLibrary && frame.category === 'standard-library')
    && !(hideThirdParty && frame.category === 'third-party')
  ));

  const columns: ColumnsType<TracebackFrame> = [
    {
      title: '#',
      dataIndex: 'index',
      key: 'index',
      width: 58,
      render: (index: number) => <span className={styles.muted}>{index + 1}</span>,
    },
    {
      title: '函数',
      dataIndex: 'function',
      key: 'function',
      width: 170,
      render: (name: string | null, frame) => (
        <div className={styles.functionCell}>
          <span className={styles.mono}>{name ?? <span className={styles.muted}>未知函数</span>}</span>
          {frame === segment.frames.at(-1) ? (
            <Tag color={segment.isRoot ? 'red' : 'orange'} className={styles.endTag}>
              {segment.isRoot ? '失败 / 末帧' : '本段末帧'}
            </Tag>
          ) : null}
          {frame.isSyntaxLocation ? <Tag color="volcano">Syntax 位置</Tag> : null}
        </div>
      ),
    },
    {
      title: '文件 / 行',
      key: 'file',
      width: 280,
      render: (_, frame) => (
        <div className={styles.fileCell}>
          <span className={`${styles.mono} ${styles.filePath}`} title={frame.file}>{frame.file}</span>
          <Space size={4} wrap>
            <Tag className={styles.compactTag}>line {frame.line ?? '?'}</Tag>
            {frame.column !== null ? <Tag className={styles.compactTag}>col {frame.column}</Tag> : null}
            <span className={styles.inputLine}>输入 L{frame.inputLine}</span>
          </Space>
        </div>
      ),
    },
    {
      title: '源码（去展示缩进）',
      key: 'source',
      render: (_, frame) => frame.sourceLines.length > 0 ? (
        <div className={styles.sourceCell}>
          <code>{frame.source}</code>
          {frame.sourceLines.length > 1 ? <Tag bordered={false}>+{frame.sourceLines.length - 1} 行</Tag> : null}
        </div>
      ) : <span className={styles.muted}>未提供 / 无法识别</span>,
    },
    {
      title: '分类（启发式）',
      dataIndex: 'category',
      key: 'category',
      width: 132,
      render: (category: FrameCategory) => (
        <Tooltip title="仅根据 site-packages、Python 安装路径、vendor 等特征判断，未读取本地文件。">
          <Tag color={CATEGORY_COLOR[category]}>{CATEGORY_LABEL[category]}</Tag>
        </Tooltip>
      ),
    },
  ];

  if (frames.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={segment.frames.length === 0 ? '该段没有调用帧' : '筛选后无可见帧'} />;
  }

  return (
    <Table<TracebackFrame>
      key={filterGeneration}
      size="small"
      rowKey="index"
      columns={columns}
      dataSource={frames}
      pagination={{ pageSize: FRAME_PAGE_SIZE, hideOnSinglePage: true, showSizeChanger: false }}
      scroll={{ x: 900 }}
      rowClassName={(frame) => frame === segment.frames.at(-1) ? (styles.failureRow ?? '') : ''}
      expandable={{
        expandedRowRender: (frame) => <pre className={styles.sourcePre}>{frame.sourceLines.join('\n')}</pre>,
        rowExpandable: (frame) => frame.sourceLines.length > 1,
      }}
    />
  );
}

function SegmentCard({
  segment,
  hideStandardLibrary,
  hideThirdParty,
  filterGeneration,
}: FrameTableProps & { segment: ExceptionSegment }) {
  const title = segment.exception
    ? `${segment.exception.qualifiedType}${segment.exception.message ? `: ${segment.exception.message}` : ''}`
    : '缺少异常摘要的 Traceback 段';

  return (
    <section className={`${styles.segment} ${segment.isRoot ? styles.rootSegment : ''}`}>
      <div className={styles.segmentHeading}>
        <div className={styles.segmentTitleWrap}>
          <Space size={6} wrap>
            <Tag color={segment.index === 0 ? 'default' : segment.relation === 'direct-cause' ? 'geekblue' : 'gold'}>
              {segment.index + 1}. {RELATION_LABEL[segment.relation]}
            </Tag>
            {segment.isRoot ? <Tag color="red">最终 root 展示</Tag> : null}
            {segment.tracebackInputLine !== null ? <span className={styles.inputLine}>Traceback 输入 L{segment.tracebackInputLine}</span> : null}
          </Space>
          <h3 className={segment.exception ? styles.exceptionTitle : styles.missingTitle}>{title}</h3>
          <p className={styles.relationHint}>{RELATION_DESCRIPTION[segment.relation]}</p>
        </div>
        <Tag>{segment.frames.length} 帧</Tag>
      </div>
      <FrameTable
        segment={segment}
        hideStandardLibrary={hideStandardLibrary}
        hideThirdParty={hideThirdParty}
        filterGeneration={filterGeneration}
      />
    </section>
  );
}

const PythonTracebackSummary: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [result, setResult] = React.useState<TracebackParseResult | null>(null);
  const [analyzing, setAnalyzing] = React.useState(false);
  const [workerError, setWorkerError] = React.useState<string | null>(null);
  const [hideStandardLibrary, setHideStandardLibrary] = React.useState(false);
  const [hideThirdParty, setHideThirdParty] = React.useState(false);

  React.useEffect(() => {
    if (input.trim() === '') {
      setResult(null);
      setWorkerError(null);
      setAnalyzing(false);
      return;
    }

    let active = true;
    let worker: Worker | null = null;
    setAnalyzing(true);
    setWorkerError(null);
    const timer = window.setTimeout(() => {
      worker = new Worker(new URL('./parser.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<TracebackParseResult>) => {
        if (!active) return;
        setResult(event.data);
        setAnalyzing(false);
        worker?.terminate();
      };
      worker.onerror = (event) => {
        if (!active) return;
        setWorkerError(event.message || 'Worker 处理失败，请缩小输入后重试。');
        setResult(null);
        setAnalyzing(false);
        worker?.terminate();
      };
      worker.postMessage({ text: input });
    }, 120);

    return () => {
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [input]);

  const handleCopyJson = async () => {
    if (!result || result.segments.length === 0) {
      message.warning('暂无可复制的结构化解析结果');
      return;
    }
    try {
      await copyToClipboard(JSON.stringify(result, null, 2));
      message.success('已复制完整 JSON（未应用帧筛选）');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const hasVisibleResult = result !== null && result.segments.length > 0;
  const filterGeneration = Number(hideStandardLibrary) * 2 + Number(hideThirdParty);

  return (
    <div className={styles.container}>
      <Card className={styles.inputCard}>
        <div className={styles.pageHeading}>
          <div>
            <h2 className={styles.title}>Python Traceback 摘要</h2>
            <p className={styles.hint}>
              粘贴单份 Python 错误输出，识别异常链、调用帧与 SyntaxError 位置。仅在浏览器本地解析，不执行 Python、不读取源码文件，也不发送网络请求。
            </p>
          </div>
          <Space wrap>
            <Button size="small" onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>异常链示例</Button>
            <Button size="small" onClick={() => setInput(SYNTAX_SAMPLE_INPUT)}>SyntaxError 示例</Button>
            <Button size="small" icon={<ClearOutlined />} onClick={() => setInput('')}>清空</Button>
          </Space>
        </div>

        <Input.TextArea
          className={styles.textarea}
          rows={11}
          value={input}
          spellCheck={false}
          onChange={(event) => setInput(event.target.value)}
          placeholder={'在此粘贴完整 Traceback，例如：\nTraceback (most recent call last):\n  File "...", line 10, in main\nValueError: ...'}
          aria-label="Python Traceback 原文"
        />
        <div className={styles.inputMeta}>
          <span className={input.length > DEFAULT_LIMITS.maxCharacters ? styles.overLimit : ''}>
            {input.length.toLocaleString()} / {DEFAULT_LIMITS.maxCharacters.toLocaleString()} 字符
          </span>
          <span>最多 {DEFAULT_LIMITS.maxLines.toLocaleString()} 行、{DEFAULT_LIMITS.maxSegments} 段、{DEFAULT_LIMITS.maxFrames.toLocaleString()} 帧；超限不生成部分结果。</span>
        </div>
      </Card>

      {input.trim() === '' ? (
        <Alert type="info" showIcon message="请粘贴 Traceback，或载入示例。" />
      ) : null}

      {workerError ? <Alert type="error" showIcon message="解析失败" description={workerError} /> : null}

      {result && !result.ok && result.error ? (
        <Alert
          type="warning"
          showIcon
          message={result.error.message}
          description="普通说明文字不会被包装成解析成功。请确认复制了完整的 Traceback，包括最后的异常类型与 message。"
        />
      ) : null}

      {result?.ok && result.finalException ? (
        <Card className={styles.summaryCard}>
          <div className={styles.summaryTop}>
            <div className={styles.finalException}>
              <span className={styles.summaryLabel}>FINAL EXCEPTION / 最终异常</span>
              <h2>{result.finalException.qualifiedType}</h2>
              <p>{result.finalException.message || <span className={styles.muted}>（异常 message 为空）</span>}</p>
            </div>
            <Space direction="vertical" align="end">
              <Spin spinning={analyzing} size="small" />
              <Button icon={<CopyOutlined />} onClick={handleCopyJson}>复制完整 JSON</Button>
            </Space>
          </div>
          {result.syntaxPosition ? (
            <Alert
              className={styles.syntaxAlert}
              type="error"
              showIcon
              icon={<FileTextOutlined />}
              message="SyntaxError 最终位置"
              description={
                <span className={styles.mono}>
                  {result.syntaxPosition.file ?? '未知文件'} : line {result.syntaxPosition.line ?? '?'}
                  {result.syntaxPosition.column !== null ? ` : column ${result.syntaxPosition.column}` : ''}
                  <span className={styles.positionNote}>（列号相对于去展示缩进后的源码行，并非原始文件绝对列号；无法确认时省略）</span>
                </span>
              }
            />
          ) : null}
          <div className={styles.statRow}>
            <Tag color="red">{result.stats.segments} 个异常段</Tag>
            <Tag>{result.stats.frames} 帧</Tag>
            <Tag color="green">用户 / 其他 {result.stats.userFrames}</Tag>
            <Tag color="blue">标准库 {result.stats.standardLibraryFrames}</Tag>
            <Tag color="purple">第三方 {result.stats.thirdPartyFrames}</Tag>
            {result.stats.unknownFrames > 0 ? <Tag>未知 {result.stats.unknownFrames}</Tag> : null}
          </div>
        </Card>
      ) : null}

      {result && result.warnings.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`解析警告（共 ${result.warningCount} 条${result.warningCount > result.warnings.length ? `，仅展示前 ${result.warnings.length} 条` : ''}）`}
          description={
            <ul className={styles.warningList}>
              {result.warnings.map((warning, index) => (
                <li key={`${warning.inputLine ?? 'global'}-${index}`}>
                  {warning.inputLine !== null ? <strong>L{warning.inputLine}: </strong> : null}
                  {warning.message}
                  {warning.raw ? <code>{warning.raw}</code> : null}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}

      {hasVisibleResult ? (
        <Card
          title="异常链与调用帧"
          extra={analyzing ? <Tag color="processing">更新中</Tag> : <Tag>root = 最后一段</Tag>}
        >
          <div className={styles.filterBar}>
            <Checkbox checked={hideStandardLibrary} onChange={(event) => setHideStandardLibrary(event.target.checked)}>
              隐藏标准库帧
            </Checkbox>
            <Checkbox checked={hideThirdParty} onChange={(event) => setHideThirdParty(event.target.checked)}>
              隐藏第三方帧
            </Checkbox>
            <Tooltip title="识别基于 site-packages、dist-packages、Python 安装目录、vendor、冻结模块等路径特征，可能不适用于自定义安装。">
              <span className={styles.heuristicNote}>路径分类为启发式结果，不读取本地源码。</span>
            </Tooltip>
            {!result?.ok ? <Button size="small" onClick={handleCopyJson}>复制部分 JSON</Button> : null}
          </div>
          <div className={styles.chain}>
            {result?.segments.map((segment) => (
              <SegmentCard
                key={segment.index}
                segment={segment}
                hideStandardLibrary={hideStandardLibrary}
                hideThirdParty={hideThirdParty}
                filterGeneration={filterGeneration}
              />
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
};

export default PythonTracebackSummary;
