'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import { CopyOutlined, SwapOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_ACTUAL_LAYOUT,
  DEFAULT_INPUT,
  DEFAULT_INTENDED_LAYOUT,
  LAYOUT_LABELS,
  LAYOUT_OPTIONS,
  QWERTY_AZERTY_SAMPLE,
  QWERTY_DVORAK_SAMPLE,
} from './constants';
import {
  convertMistype,
  type ConversionWarning,
  type LayoutId,
} from './utils/layouts';
import styles from './index.module.css';

interface SampleItem {
  label: string;
  actual: LayoutId;
  intended: LayoutId;
  input: string;
}

/** 内置示例：均为“按 QWERTY 肌肉记忆敲击、却处于其他系统布局”的误击文本 */
const SAMPLES: SampleItem[] = [
  {
    label: 'QWERTY 记忆 × Dvorak 系统',
    actual: 'dvorak',
    intended: 'qwerty',
    input: QWERTY_DVORAK_SAMPLE,
  },
  {
    label: 'QWERTY 记忆 × AZERTY 系统',
    actual: 'azerty',
    intended: 'qwerty',
    input: QWERTY_AZERTY_SAMPLE,
  },
];

const warningColumns: ColumnsType<ConversionWarning> = [
  {
    title: '位置（从 0 开始）',
    dataIndex: 'position',
    width: 140,
    render: (position: number) => <span className={styles.mono}>{position}</span>,
  },
  {
    title: '原始字符',
    dataIndex: 'char',
    width: 120,
    render: (char: string) => (
      <Tag className={styles.warnChar}>
        {char === '\t' ? '\\t' : char}
      </Tag>
    ),
  },
  {
    title: '原因',
    dataIndex: 'reason',
  },
];

/**
 * 键盘布局误击文本转换器：以物理键位为中介，把“实际系统布局”下打出的
 * 误击文本还原为“本以为布局”下本来想输入的文本，全部计算在浏览器本地完成。
 */
const KeyboardLayoutMistypeConverter: React.FC<ToolComponentProps> = ({
  defaultInput,
}) => {
  const [actualLayout, setActualLayout] = React.useState<LayoutId>(
    DEFAULT_ACTUAL_LAYOUT,
  );
  const [intendedLayout, setIntendedLayout] = React.useState<LayoutId>(
    DEFAULT_INTENDED_LAYOUT,
  );
  const [input, setInput] = React.useState<string>(defaultInput ?? DEFAULT_INPUT);

  const result = React.useMemo(
    () =>
      convertMistype(
        input,
        actualLayout,
        intendedLayout,
        LAYOUT_LABELS[actualLayout],
      ),
    [input, actualLayout, intendedLayout],
  );

  const preservedCount = (input.match(/[ \n]/g) ?? []).length;
  const mappedCount = Array.from(input).length - preservedCount - result.warnings.length;

  const swapLayouts = () => {
    setActualLayout(intendedLayout);
    setIntendedLayout(actualLayout);
  };

  const applySample = (sample: SampleItem) => {
    setActualLayout(sample.actual);
    setIntendedLayout(sample.intended);
    setInput(sample.input);
  };

  const handleCopy = async () => {
    if (!result.output) {
      message.warning('暂无可复制的内容');
      return;
    }
    await copyToClipboard(result.output);
    message.success('已复制转换结果');
  };

  return (
    <div className={styles.container}>
      <Card title="布局设置">
        <div className={styles.controls}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>实际系统布局（文本实际所用布局）</span>
            <Select<LayoutId>
              value={actualLayout}
              onChange={setActualLayout}
              options={LAYOUT_OPTIONS}
              style={{ width: 220 }}
            />
          </div>
          <div className={styles.swapWrapper}>
            <Button
              icon={<SwapOutlined />}
              onClick={swapLayouts}
              title="互换实际布局与本以为布局"
            >
              互换
            </Button>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>本以为的布局（肌肉记忆所用布局）</span>
            <Select<LayoutId>
              value={intendedLayout}
              onChange={setIntendedLayout}
              options={LAYOUT_OPTIONS}
              style={{ width: 220 }}
            />
          </div>
        </div>
      </Card>

      <Card title="误击文本">
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Input.TextArea
            className={styles.mono}
            value={input}
            onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
              setInput(event.target.value)
            }
            spellCheck={false}
            autoSize={{ minRows: 4, maxRows: 12 }}
            placeholder="粘贴在错误键盘布局下打出的误击文本，例如 jdpps w.ot"
          />
          <div className={styles.samples}>
            <span className={styles.fieldLabel}>示例：</span>
            {SAMPLES.map((sample) => (
              <Tag
                key={sample.label}
                className={styles.sampleTag}
                color="blue"
                onClick={() => applySample(sample)}
              >
                {sample.label}：{sample.input}
              </Tag>
            ))}
          </div>
        </Space>
      </Card>

      <Card
        title="还原结果"
        extra={
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={handleCopy}
            disabled={!result.output}
          >
            复制
          </Button>
        }
      >
        <div className={styles.textGrid}>
          <div className={styles.textBlock}>
            <span className={styles.blockTitle}>
              转换后文本（{LAYOUT_LABELS[intendedLayout]}）
            </span>
            {result.output ? (
              <div className={`${styles.outputBox} ${styles.mono}`}>
                {result.output}
              </div>
            ) : (
              <div className={`${styles.outputBox} ${styles.placeholder}`}>
                请输入误击文本
              </div>
            )}
          </div>
          <div className={styles.textBlock}>
            <span className={styles.blockTitle}>
              转换状态
              <Space>
                <Tag color="success">已映射 {mappedCount} 字符</Tag>
                <Tag color={result.warnings.length ? 'warning' : 'default'}>
                  警告 {result.warnings.length} 条
                </Tag>
              </Space>
            </span>
            <Alert
              type="info"
              showIcon
              message="空格与换行始终保留；无法在实际布局主键区找到的字符保持原样并汇总到下方警告表。"
            />
          </div>
        </div>
      </Card>

      <Card title="未映射字符警告">
        {result.warnings.length === 0 ? (
          <Alert type="success" showIcon message="没有未映射字符，全部字符均已按物理键位转换。" />
        ) : (
          <Table<ConversionWarning>
            columns={warningColumns}
            dataSource={result.warnings}
            rowKey="position"
            size="small"
            pagination={false}
            scroll={{ y: 320 }}
          />
        )}
      </Card>

      <Alert
        type="info"
        showIcon
        message="映射范围说明"
        description="固定静态映射覆盖主键区 47 个字符键（数字行 12 键、字母三行 34 键、反引号键），包含未按 Shift 与按住 Shift 两档共 94 个字符，支持大小写、数字行与常见标点；以物理键位为中介，任意两种布局可互转，互换两个布局即得到反向转换。修饰键组合（如 AltGr、死音符）不在本批映射范围内，相关字符会原样保留并给出警告。"
      />
    </div>
  );
};

export default KeyboardLayoutMistypeConverter;
