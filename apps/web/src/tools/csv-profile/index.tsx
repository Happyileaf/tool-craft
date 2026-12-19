'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tag,
  Tooltip,
  Upload,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BarChartOutlined,
  ClearOutlined,
  FileTextOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  DEFAULT_SAMPLE_INPUT,
  DELIMITER_OPTIONS,
  TYPE_COLORS,
  TYPE_LABELS,
} from './constants';
import {
  DEFAULT_PROFILE_LIMITS,
  profileCsv,
  type ColumnProfile,
  type CsvDelimiter,
  type CsvProfileResult,
} from './utils/profile';
import type { ProfileResponse } from './profile.worker';
import styles from './index.module.css';

export { DEFAULT_SAMPLE_INPUT } from './constants';

interface AnalysisState {
  result: CsvProfileResult | null;
  error: string | null;
}

const numberFormatter = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 6,
});
const percentFormatter = new Intl.NumberFormat('zh-CN', {
  style: 'percent',
  maximumFractionDigits: 2,
});

function formatNumber(value: number | null): string {
  return value === null ? '—' : numberFormatter.format(value);
}

function formatPercent(value: number): string {
  return percentFormatter.format(value);
}

function displayValue(value: string): string {
  return value.replace(/\r\n|\n|\r/g, ' ⏎ ');
}

function initialAnalysis(input: string): AnalysisState {
  if (input.length === 0) {
    return { result: null, error: null };
  }
  try {
    return { result: profileCsv(input), error: null };
  } catch (error) {
    return {
      result: null,
      error: error instanceof Error ? error.message : 'CSV 画像生成失败',
    };
  }
}

/**
 * CSV 列画像：本地解析、质量摘要、逐列类型/缺失/唯一值/数值统计与高频值。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认 CSV 文本
 * @returns CSV 数据画像界面
 */
const CsvProfile: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialInput = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [text, setText] = React.useState(initialInput);
  const [delimiter, setDelimiter] = React.useState<CsvDelimiter>('auto');
  const [strict, setStrict] = React.useState(true);
  const [sourceName, setSourceName] = React.useState<string | null>(null);
  const [analysis, setAnalysis] = React.useState<AnalysisState>(() =>
    initialAnalysis(initialInput),
  );
  const [analyzing, setAnalyzing] = React.useState(false);
  const workerRef = React.useRef<Worker | null>(null);

  const cancelWorker = React.useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setAnalyzing(false);
  }, []);

  React.useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  const analyze = (
    nextText: string,
    options?: {
      delimiter?: CsvDelimiter;
      strict?: boolean;
      sourceName?: string | null;
    },
  ) => {
    const nextDelimiter = options?.delimiter ?? delimiter;
    const nextStrict = options?.strict ?? strict;
    const nextSourceName =
      options?.sourceName === undefined ? sourceName : options.sourceName;

    cancelWorker();
    if (nextText.length === 0 && !nextSourceName) {
      setAnalysis({ result: null, error: null });
      return;
    }

    setAnalysis({ result: null, error: null });
    setAnalyzing(true);
    let worker: Worker;
    try {
      worker = new Worker(new URL('./profile.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (error) {
      setAnalyzing(false);
      setAnalysis({
        result: null,
        error: error instanceof Error ? error.message : '无法启动本地分析线程',
      });
      return;
    }
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<ProfileResponse>) => {
      if (workerRef.current !== worker) return;
      workerRef.current = null;
      worker.terminate();
      setAnalyzing(false);
      const response = event.data;
      setAnalysis(
        response.ok
          ? { result: response.result, error: null }
          : { result: null, error: response.error },
      );
    };
    worker.onerror = (event) => {
      if (workerRef.current !== worker) return;
      workerRef.current = null;
      worker.terminate();
      setAnalyzing(false);
      setAnalysis({
        result: null,
        error: event.message || 'Worker 处理失败，请缩小输入后重试',
      });
    };
    worker.postMessage({
      text: nextText,
      delimiter: nextDelimiter,
      strict: nextStrict,
      source: nextSourceName || 'CSV',
    });
  };

  const updateText = (nextText: string) => {
    cancelWorker();
    setText(nextText);
    setSourceName(null);
    setAnalysis({ result: null, error: null });
  };

  const loadSample = () => {
    setText(DEFAULT_SAMPLE_INPUT);
    setSourceName(null);
    analyze(DEFAULT_SAMPLE_INPUT, { sourceName: null });
  };

  const clear = () => {
    cancelWorker();
    setText('');
    setSourceName(null);
    setAnalysis({ result: null, error: null });
  };

  const importFile = async (file: File) => {
    try {
      const content = await file.text();
      setText(content);
      setSourceName(file.name);
      analyze(content, { sourceName: file.name });
    } catch {
      cancelWorker();
      setSourceName(file.name);
      setAnalysis({ result: null, error: `无法读取文件「${file.name}」，请重试或改用粘贴` });
    }
  };

  const columns: ColumnsType<ColumnProfile> = [
    {
      title: '列名',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      fixed: 'left',
      render: (name: string, record) => (
        <div>
          <Tooltip title={record.samples.length > 0 ? `示例：${record.samples.join(' | ')}` : '暂无可用示例'}>
            <span className={styles.columnName}>{name}</span>
          </Tooltip>
          <div className={styles.columnIndex}>第 {record.index + 1} 列</div>
        </div>
      ),
    },
    {
      title: '推断类型',
      dataIndex: 'type',
      key: 'type',
      width: 100,
      render: (type: ColumnProfile['type']) => (
        <Tag color={TYPE_COLORS[type]}>{TYPE_LABELS[type]}</Tag>
      ),
    },
    {
      title: '非空 / 缺失',
      key: 'completeness',
      width: 176,
      render: (_, record) => (
        <div>
          <div className={styles.primaryNumber}>
            {record.nonEmpty} <span className={styles.normalWeight}>/ {record.total}</span>
          </div>
          <div className={styles.missingText}>
            缺失 {record.missing}（{formatPercent(record.missingRate)}）
          </div>
          <div
            className={styles.barTrack}
            role="img"
            aria-label={`${record.name} 缺失率 ${formatPercent(record.missingRate)}`}
          >
            <div
              className={styles.barFill}
              style={{ width: `${record.missingRate * 100}%` }}
            />
          </div>
          {(record.empty > 0 || record.whitespace > 0) && (
            <div className={styles.detailText}>
              空串 {record.empty}（{formatPercent(record.emptyRate)}） · 仅空白 {record.whitespace}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '唯一非空值',
      dataIndex: 'unique',
      key: 'unique',
      width: 112,
      render: (unique: number) => (
        <div>
          <span className={styles.primaryNumber}>{unique}</span>
          <div className={styles.detailText}>排除缺失</div>
        </div>
      ),
    },
    {
      title: '数值 / 日期范围',
      key: 'range',
      width: 205,
      render: (_, record) => {
        if (record.min !== null || record.max !== null || record.mean !== null) {
          return (
            <div className={styles.numericStats}>
              <span>
                最小 <strong>{formatNumber(record.min)}</strong>
              </span>
              <span>
                最大 <strong>{formatNumber(record.max)}</strong>
              </span>
              <span>
                均值 <strong>{formatNumber(record.mean)}</strong>
              </span>
            </div>
          );
        }
        if (record.dateMin !== null || record.dateMax !== null) {
          return (
            <div className={styles.dateRange}>
              <span title={record.dateMin ?? ''}>{record.dateMin}</span>
              <span className={styles.detailText}>至</span>
              <span title={record.dateMax ?? ''}>{record.dateMax}</span>
            </div>
          );
        }
        return <span className={styles.emptyDash}>—</span>;
      },
    },
    {
      title: '高频值 Top 5',
      dataIndex: 'topValues',
      key: 'topValues',
      width: 300,
      render: (topValues: ColumnProfile['topValues']) =>
        topValues.length === 0 ? (
          <span className={styles.emptyDash}>—</span>
        ) : (
          <div className={styles.topList}>
            {topValues.map((item) => (
              <div className={styles.topItem} key={item.value}>
                <div className={styles.topLine}>
                  <span className={styles.topValue} title={item.value}>
                    {displayValue(item.value)}
                  </span>
                  <span className={styles.topCount}>
                    {item.count} · {formatPercent(item.ratio)}
                  </span>
                </div>
                <div className={styles.topBarTrack}>
                  <div
                    className={styles.topBarFill}
                    style={{ width: `${item.ratio * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        ),
    },
    {
      title: '前三个不同示例值',
      dataIndex: 'samples',
      key: 'samples',
      width: 210,
      render: (samples: string[]) =>
        samples.length === 0 ? (
          <span className={styles.emptyDash}>—</span>
        ) : (
          <div className={styles.sampleList}>
            {samples.map((sample) => (
              <code key={sample} className={styles.sampleValue} title={sample}>
                {displayValue(sample)}
              </code>
            ))}
          </div>
        ),
    },
  ];

  const summary = analysis.result?.summary;
  const totalMissing = analysis.result
    ? analysis.result.columns.reduce((sum, column) => sum + column.missing, 0)
    : 0;
  const totalEmpty = analysis.result
    ? analysis.result.columns.reduce((sum, column) => sum + column.empty, 0)
    : 0;
  const totalWhitespace = analysis.result
    ? analysis.result.columns.reduce((sum, column) => sum + column.whitespace, 0)
    : 0;
  const totalCells = summary ? summary.validRows * summary.columnCount : 0;
  const missingRate = totalCells > 0 ? totalMissing / totalCells : 0;

  return (
    <div className={styles.container}>
      <Card>
        <div className={styles.headingRow}>
          <div>
            <h2 className={styles.title}>CSV 数据画像</h2>
            <p className={styles.subtitle}>
              检查缺失、类型、唯一值、数值范围、高频值与重复行，快速了解一份表格的质量。
            </p>
          </div>
          <Tag icon={<SafetyCertificateOutlined />} color="green">
            全部在浏览器本地处理
          </Tag>
        </div>

        <Input.TextArea
          aria-label="CSV 内容"
          value={text}
          onChange={(event) => updateText(event.target.value)}
          placeholder={'粘贴带表头的 CSV，例如：\nname,age,city\nAlice,30,上海'}
          autoSize={{ minRows: 8, maxRows: 20 }}
          className={styles.textArea}
          spellCheck={false}
        />

        <div className={styles.inputMeta}>
          <span>{text.length.toLocaleString('zh-CN')} 个字符</span>
          <span>·</span>
          <span>上限 {DEFAULT_PROFILE_LIMITS.maxRows.toLocaleString('zh-CN')} 数据行</span>
          {sourceName && (
            <>
              <span>·</span>
              <span className={styles.fileName}>
                <FileTextOutlined /> {sourceName}
              </span>
            </>
          )}
        </div>

        <div className={styles.toolbar}>
          <Space wrap>
            <Button
              type="primary"
              icon={<BarChartOutlined />}
              loading={analyzing}
              onClick={() => analyze(text)}
            >
              生成画像
            </Button>
            <Upload
              accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
              showUploadList={false}
              beforeUpload={(file) => {
                void importFile(file);
                return false;
              }}
            >
              <Button icon={<UploadOutlined />}>导入文件</Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={loadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={clear}>
              清空
            </Button>
          </Space>
          <Space wrap>
            <Select
              aria-label="分隔符"
              value={delimiter}
              options={DELIMITER_OPTIONS}
              style={{ width: 142 }}
              onChange={(value) => {
                cancelWorker();
                setDelimiter(value);
                setAnalysis({ result: null, error: null });
              }}
            />
            <Tooltip title="严格模式遇到列数异常会停止并定位错误；关闭后保留其他统计，但异常行不计入列画像。">
              <span className={styles.strictControl}>
                <Switch
                  checked={strict}
                  onChange={(checked) => {
                    cancelWorker();
                    setStrict(checked);
                    setAnalysis({ result: null, error: null });
                  }}
                />
                严格模式
              </span>
            </Tooltip>
          </Space>
        </div>

        {analysis.error && (
          <Alert
            className={styles.alert}
            type="error"
            showIcon
            message="无法生成完整画像"
            description={analysis.error}
          />
        )}
      </Card>

      {analyzing && (
        <Card>
          <Space>
            <Spin />
            <span>正在本地解析并统计 CSV...</span>
          </Space>
        </Card>
      )}

      {!analyzing && !analysis.result && !analysis.error && (
        <Card>
          <Empty description={sourceName ? `文件「${sourceName}」内容为空` : '粘贴或导入 CSV 后生成画像'} />
        </Card>
      )}

      {analysis.result && summary && (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>数据行</span>
              <strong className={styles.statValue}>{summary.totalRows}</strong>
              <span className={styles.statHint}>不含表头</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>数据列</span>
              <strong className={styles.statValue}>{summary.columnCount}</strong>
              <span className={styles.statHint}>识别为 {analysis.result.delimiter === '\t' ? 'Tab' : `「${analysis.result.delimiter}」`} 分隔</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>缺失单元格</span>
              <strong className={styles.statValue}>{totalMissing}</strong>
              <span className={styles.statHint}>
                占有效单元格 {formatPercent(missingRate)}
              </span>
            </div>
            <div className={styles.statCard} data-warning={summary.invalidRows > 0}>
              <span className={styles.statLabel}>异常列数行</span>
              <strong className={styles.statValue}>{summary.invalidRows}</strong>
              <span className={styles.statHint}>
                有效 {summary.validRows} 行
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>重复副本</span>
              <strong className={styles.statValue}>{summary.duplicateRows}</strong>
              <span className={styles.statHint}>完全重复，不含每组首行</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>重复组涉及行</span>
              <strong className={styles.statValue}>{summary.rowsInDuplicateGroups}</strong>
              <span className={styles.statHint}>{summary.duplicateGroups} 个重复组</span>
            </div>
          </div>

          {summary.invalidRows > 0 && (
            <Alert
              type="warning"
              showIcon
              message={`非严格模式：${summary.invalidRows} 个异常行已排除在列统计和重复行比较之外`}
              description={
                <ul className={styles.errorList}>
                  {analysis.result.anomalies.slice(0, 20).map((item) => (
                    <li key={item.rowIndex}>{item.message}</li>
                  ))}
                  {analysis.result.anomalies.length > 20 && (
                    <li>其余 {analysis.result.anomalies.length - 20} 行未逐条展开。</li>
                  )}
                </ul>
              }
            />
          )}

          {analysis.result.duplicateRows.length > 0 && (
            <Card size="small" title="重复行定位">
              <div className={styles.duplicateList}>
                {analysis.result.duplicateRows.slice(0, 30).map((item, index) => (
                  <Tag key={`${item.line}-${index}`}>
                    第 {item.line} 行 = 首次出现的第 {item.firstLine} 行
                  </Tag>
                ))}
                {analysis.result.duplicateRows.length > 30 && (
                  <span className={styles.detailText}>
                    另有 {analysis.result.duplicateRows.length - 30} 条未展开
                  </span>
                )}
              </div>
            </Card>
          )}

          <Card
            title="逐列画像"
            extra={<span className={styles.detailText}>高频比例以该列非缺失值为分母</span>}
          >
            <Table<ColumnProfile>
              rowKey="index"
              columns={columns}
              dataSource={analysis.result.columns}
              size="small"
              scroll={{ x: 1380 }}
              pagination={{
                pageSize: 10,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total) => `共 ${total} 列`,
              }}
            />
          </Card>

          <details className={styles.methodology}>
            <summary>统计口径、类型规则与处理上限</summary>
            <ul>
              <li>
                缺失包括空字符串与仅含空白字符的值；空串和纯空白分别计数。唯一值、高频值和示例均排除缺失，且保留原始文本精确比较，不做 trim、大小写或数值归一化。当前样本空串 {totalEmpty} 个，纯空白 {totalWhitespace} 个。
              </li>
              <li>
                类型推断使用去除首尾空白后的值：整数要求安全整数且无前导零；数值须为有限 Number；布尔仅接受 true/false（忽略大小写）；日期支持 YYYY-MM-DD、常见 ISO 日期时间及空格分隔形式。单列只有一种非空类型时取该类型，整数与小数合并为 number，其他多类型为 mixed，全部缺失为 empty。
              </li>
              <li>
                最小、最大、均值仅在 integer/number 列计算；日期列显示最早和最晚可解析值。高频值最多 5 个，按次数降序、同次数按原始值字典序排列。
              </li>
              <li>
                总行数不含表头，包含非严格模式下的异常行；列统计仅使用列数正确的有效行。重复检测比较有效行的全部原始单元格，重复副本数不含每组首次出现的行，“重复组涉及行”则包含首次行。
              </li>
              <li>
                最多 {DEFAULT_PROFILE_LIMITS.maxCharacters.toLocaleString('zh-CN')} 个字符、{DEFAULT_PROFILE_LIMITS.maxRows.toLocaleString('zh-CN')} 个数据行、{DEFAULT_PROFILE_LIMITS.maxCells.toLocaleString('zh-CN')} 个单元格；超限会明确报错，不静默截断。文件只在当前浏览器内读取，不会上传。
              </li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
};

export default CsvProfile;
