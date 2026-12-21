'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CopyOutlined,
  DownloadOutlined,
  FileTextOutlined,
  ReloadOutlined,
  TableOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_SAMPLE_INPUT,
  EXCLUDE_SAMPLE_INPUT,
  TABLE_PAGE_SIZE,
} from './constants';
import {
  analyzeMatrixInput,
  matrixToCsv,
  matrixToJson,
  type MatrixConfiguration,
  type MatrixValue,
} from './utils/matrix';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;

interface MatrixExpanderProps {
  defaultInput?: string;
}

function displayCell(value: MatrixValue | undefined): string {
  if (value === undefined) return '—';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function downloadText(content: string, filename: string, type: string) {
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

/** GitHub Actions matrix 静态展开器：只处理直接 matrix 对象，不执行表达式。 */
const GithubActionsMatrixExpander: React.FC<MatrixExpanderProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [outputFormat, setOutputFormat] = React.useState<'json' | 'csv'>('json');
  const analysis = React.useMemo(() => analyzeMatrixInput(input), [input]);
  const result = analysis.ok ? analysis.value : null;

  const json = React.useMemo(
    () => (result ? matrixToJson(result.expanded) : ''),
    [result],
  );
  const csv = React.useMemo(
    () => (result ? matrixToCsv(result.expanded, result.columns) : ''),
    [result],
  );
  const output = outputFormat === 'json' ? json : csv;

  const handleCopy = async () => {
    if (!result || result.expanded.length === 0) {
      message.warning('当前没有可复制的组合');
      return;
    }
    await copyToClipboard(output);
    message.success(`已复制完整 ${outputFormat.toUpperCase()} 清单`);
  };

  const handleDownload = () => {
    if (!result || result.expanded.length === 0) {
      message.warning('当前没有可下载的组合');
      return;
    }
    downloadText(
      output,
      `github-actions-matrix.${outputFormat}`,
      outputFormat === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
    );
  };

  const columns: ColumnsType<MatrixConfiguration & { __row: number }> = React.useMemo(() => {
    if (!result) return [];
    return [
      {
        title: '#',
        dataIndex: '__row',
        width: 64,
        fixed: 'left',
        render: (row: number) => <span className={styles.rowNumber}>{row + 1}</span>,
      },
      ...result.columns.map((key) => ({
        title: <span className={styles.mono}>{key}</span>,
        dataIndex: key,
        key,
        ellipsis: true,
        render: (value: MatrixValue | undefined) => {
          const text = displayCell(value);
          const complex = value !== null && typeof value === 'object';
          return (
            <span className={complex ? styles.complexValue : styles.cellValue} title={text}>
              {text}
            </span>
          );
        },
      })),
    ];
  }, [result]);

  const tableData = React.useMemo(
    () => (result?.expanded ?? []).map((row, index) => ({ ...row, __row: index, key: index })),
    [result],
  );

  return (
    <div className={styles.container}>
      <section className={styles.inputPanel} aria-labelledby="matrix-input-title">
        <Card
          title={
            <span id="matrix-input-title" className={styles.cardTitle}>
              <FileTextOutlined /> strategy.matrix
            </span>
          }
          extra={
            <Space wrap size={4}>
              <Button size="small" onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
                官方 include 示例
              </Button>
              <Button size="small" onClick={() => setInput(EXCLUDE_SAMPLE_INPUT)}>
                exclude 示例
              </Button>
              <Button
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => setInput(defaultInput ?? DEFAULT_SAMPLE_INPUT)}
              >
                重置
              </Button>
            </Space>
          }
        >
          <Input.TextArea
            aria-label="matrix 对象 YAML 或 JSON"
            className={styles.editor}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            spellCheck={false}
            autoSize={{ minRows: 18, maxRows: 30 }}
            placeholder={`os: [ubuntu-latest, windows-latest]\nnode: [20, 22]\nexclude:\n  - os: windows-latest\n    node: 20\ninclude:\n  - node: 22\n    coverage: true`}
          />
          <div className={styles.inputFooter}>
            <Text type="secondary">
              粘贴 matrix 字段本身（不含 <span className={styles.mono}>strategy:</span> 或 jobs）；YAML / JSON 自动识别。
            </Text>
            <Button type="link" size="small" onClick={() => setInput('')}>
              清空
            </Button>
          </div>
        </Card>
      </section>

      <section className={styles.outputPanel} aria-labelledby="matrix-output-title">
        <Card
          title={
            <span id="matrix-output-title" className={styles.cardTitle}>
              <TableOutlined /> 展开结果
            </span>
          }
          extra={
            <Space wrap>
              <RadioFormat value={outputFormat} onChange={setOutputFormat} />
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={handleCopy}
                disabled={!result || result.expanded.length === 0}
              >
                复制
              </Button>
              <Button
                size="small"
                type="primary"
                ghost
                icon={<DownloadOutlined />}
                onClick={handleDownload}
                disabled={!result || result.expanded.length === 0}
              >
                下载
              </Button>
            </Space>
          }
        >
          {!analysis.ok ? (
            <Alert
              type="error"
              showIcon
              message="无法展开 Matrix"
              description={<span className={styles.errorText}>{analysis.error}</span>}
            />
          ) : result ? (
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <div className={styles.statsGrid} aria-label="组合统计">
                <Stat label="最终组合" value={result.stats.total} accent />
                <Stat label="基础乘积" value={result.stats.baseProduct} />
                <Stat label="exclude 删除" value={result.stats.excluded} />
                <Stat label="include 追加" value={result.stats.appended} />
              </div>

              {result.warnings.map((warning) => (
                <Alert key={warning} type="warning" showIcon message={warning} />
              ))}

              {result.expanded.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="最终为 0 组；可检查空维度、exclude 或追加 include。"
                />
              ) : (
                <Table
                  className={styles.table}
                  size="small"
                  bordered
                  columns={columns}
                  dataSource={tableData}
                  scroll={{ x: 'max-content' }}
                  pagination={
                    result.expanded.length > TABLE_PAGE_SIZE
                      ? {
                          pageSize: TABLE_PAGE_SIZE,
                          showSizeChanger: true,
                          pageSizeOptions: [10, 25, 50],
                          showTotal: (total) => `共 ${total} 组`,
                        }
                      : false
                  }
                />
              )}

              <div className={styles.outputBlock}>
                <div className={styles.outputHeading}>
                  <Text strong>{outputFormat.toUpperCase()} 完整清单</Text>
                  <Text type="secondary">
                    {outputFormat === 'json'
                      ? '保留全部条目、顺序及重复项；复杂变量以 JSON 表示。'
                      : '包含全部列；对象与数组单元格序列化为 JSON，缺失值留空。'}
                  </Text>
                </div>
                <Paragraph>
                  <pre className={styles.codeOutput} tabIndex={0}>
                    {output || (outputFormat === 'json' ? '[]' : result.columns.join(','))}
                  </pre>
                </Paragraph>
              </div>
            </Space>
          ) : null}
        </Card>
      </section>

      <Card className={styles.rulesCard} size="small">
        <Space size={[8, 8]} wrap>
          <Tag color="blue">静态字面值</Tag>
          <Tag color="cyan">exclude 先于 include</Tag>
          <Tag color="purple">include 按顺序处理</Tag>
          <Tag color="default">不执行 GitHub Actions</Tag>
        </Space>
        <Paragraph className={styles.rulesText}>
          仅实现基础 matrix 语义：维度做笛卡尔积，exclude 按叶路径部分匹配并删除原组合；include
          依次尝试合并到保留的原组合，基础键只参与筛选，额外键可覆盖此前 include
          的同名字段，无法匹配任何原组合时逐条追加。后续 include 不合并到追加项。
          不解析 <span className={styles.mono}>${'{{ }}'}</span> 表达式，也不模拟完整 workflow 的
          fromJSON、动态 matrix 或其他上下文。
        </Paragraph>
      </Card>
    </div>
  );
};

function Stat({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className={`${styles.stat} ${accent ? styles.statAccent : ''}`}>
      <span className={styles.statValue}>{value.toLocaleString()}</span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  );
}

function RadioFormat({
  value,
  onChange,
}: {
  value: 'json' | 'csv';
  onChange: (value: 'json' | 'csv') => void;
}) {
  return (
    <div className={styles.formatSwitch} role="group" aria-label="导出格式">
      {(['json', 'csv'] as const).map((format) => (
        <button
          key={format}
          type="button"
          aria-pressed={value === format}
          className={value === format ? styles.formatActive : ''}
          onClick={() => onChange(format)}
        >
          {format.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export default GithubActionsMatrixExpander;
