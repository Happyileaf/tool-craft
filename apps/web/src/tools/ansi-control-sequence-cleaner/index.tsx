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
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  ANSI_CATEGORY_ORDER,
  cleanAnsiControlSequences,
  previewAnsiRaw,
  type AnsiCategory,
  type AnsiSequenceDetail,
  type AnsiWarningCode,
} from './utils/ansi';

const SAMPLE_INPUT = [
  '\x1b[36m[INFO]\x1b[0m build started',
  '\x1b[1;32m✓\x1b[0m 128 tests passed',
  '\x1b]8;;https://ci.example.com/build/42\x1b\\View build #42\x1b]8;;\x1b\\',
  '\x1b[2K\x1b[31m[ERROR]\x1b[0m 1 test failed',
  '\x1b[?25h',
].join('\r\n');

const monoStyle: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  fontSize: 13,
  lineHeight: 1.7,
};

const categoryLabels: Record<AnsiCategory, string> = {
  sgr: 'SGR 颜色样式',
  csi: '其他 CSI 控制',
  osc: 'OSC',
  other: '其他转义',
};

const categoryColors: Record<AnsiCategory, string> = {
  sgr: 'magenta',
  csi: 'blue',
  osc: 'cyan',
  other: 'default',
};

const warningLabels: Record<AnsiWarningCode, string> = {
  'orphan-esc': '孤立 ESC',
  'incomplete-sequence': '未完成或遇到非法字符的序列',
  'unsupported-escape': '未识别的双字节 ESC',
};

export default function AnsiControlSequenceCleaner({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? SAMPLE_INPUT);
  const [messageApi, contextHolder] = message.useMessage();
  const result = useMemo(() => cleanAnsiControlSequences(input), [input]);

  const handleCopy = async () => {
    if (!result.output) {
      messageApi.warning('没有可复制的文本');
      return;
    }
    try {
      await copyToClipboard(result.output);
      messageApi.success('清理结果已复制');
    } catch {
      messageApi.error('复制失败，请手动选择结果复制');
    }
  };

  const handleDownload = () => {
    if (!result.output) {
      messageApi.warning('没有可下载的文本');
      return;
    }
    const blob = new Blob([result.output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'ansi-cleaned.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<AnsiSequenceDetail> = [
    {
      title: '#',
      dataIndex: 'id',
      width: 64,
      render: (id: number) => <Typography.Text type="secondary">{id}</Typography.Text>,
    },
    {
      title: '类型',
      dataIndex: 'category',
      width: 150,
      render: (category: AnsiCategory) => (
        <Tag color={categoryColors[category]}>{categoryLabels[category]}</Tag>
      ),
    },
    {
      title: '结束符 / 命令',
      dataIndex: 'command',
      width: 120,
      render: (command: string) => <Typography.Text code>{command}</Typography.Text>,
    },
    {
      title: '被移除的原始序列（控制字符已可视化）',
      dataIndex: 'raw',
      render: (raw: string) => (
        <code style={{ ...monoStyle, overflowWrap: 'anywhere' }} title={previewAnsiRaw(raw, 500)}>
          {previewAnsiRaw(raw)}
        </code>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Alert
        type="info"
        showIcon
        message="只移除控制序列，不模拟终端屏幕状态"
        description="光标移动、清屏、擦除行等命令不会被执行，因此不会还原终端中被覆盖或清除的画面，只保留输出中的可见字符与换行。CRLF 会统一为 LF，单独的 CR 保留。"
      />

      <Card
        size="small"
        title="带 ANSI 转义的输入"
        extra={
          <Space wrap>
            <Button
              size="small"
              icon={<ExperimentOutlined />}
              onClick={() => setInput(SAMPLE_INPUT)}
            >
              载入示例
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
          placeholder="在此粘贴 CI 日志、CLI 输出或其他包含 ANSI 转义的文本…"
          aria-label="带 ANSI 转义的输入"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoSize={{ minRows: 9, maxRows: 22 }}
          style={monoStyle}
        />
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
          支持常见 SGR、CSI、OSC、字符集与其他 ESC 转义。孤立、未知或不完整的序列不会被大胆吞掉：其 ESC 等内容会保留，并在下方给出警告。
        </Typography.Text>
      </Card>

      <Card
        size="small"
        title="清理结果"
        extra={
          <Space wrap>
            <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopy()}>
              复制
            </Button>
            <Button size="small" icon={<DownloadOutlined />} onClick={handleDownload}>
              下载 .txt
            </Button>
          </Space>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%', marginBottom: 12 }}>
          <Space wrap>
            <Typography.Text strong>已清除 {result.totalRemoved} 个序列</Typography.Text>
            {ANSI_CATEGORY_ORDER.map((category) => (
              <Tag key={category} color={categoryColors[category]}>
                {categoryLabels[category]} {result.counts[category]}
              </Tag>
            ))}
          </Space>
        </Space>

        <Input.TextArea
          value={result.output}
          readOnly
          placeholder="清理后的可见文本会显示在这里"
          aria-label="清理结果（只读）"
          spellCheck={false}
          autoSize={{ minRows: 9, maxRows: 22 }}
          style={monoStyle}
        />

        {result.warnings.length > 0 ? (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message={`${result.warnings.length} 处 ESC 未作为完整控制序列移除`}
            description={
              <Space direction="vertical" size={2}>
                <Typography.Text>
                  为避免误删后续普通文本，相关原文已保留。请检查以下位置（从 1 开始的字符序号）：
                </Typography.Text>
                {result.warnings.slice(0, 8).map((warning) => (
                  <Typography.Text key={warning.id} style={monoStyle}>
                    #{warning.id} · 位置 {warning.index + 1} · {warningLabels[warning.code]}
                  </Typography.Text>
                ))}
                {result.warnings.length > 8 ? (
                  <Typography.Text type="secondary">
                    另有 {result.warnings.length - 8} 条警告未展开。
                  </Typography.Text>
                ) : null}
              </Space>
            }
          />
        ) : null}
      </Card>

      <Card size="small" title={`序列明细（${result.sequences.length}）`}>
        <Table<AnsiSequenceDetail>
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={result.sequences}
          pagination={
            result.sequences.length > 10 ? { pageSize: 10, hideOnSinglePage: true } : false
          }
          locale={{ emptyText: '未清除任何完整控制序列' }}
          scroll={{ x: 680 }}
        />
      </Card>
    </Space>
  );
}
