'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  InputNumber,
  Radio,
  Space,
  Statistic,
  Table,
  Typography,
} from 'antd';
import {
  DEFAULT_INTERVALS,
  DEFAULT_TOLERANCE,
  EXAMPLES,
  MAX_INTERVALS,
  METHOD_OPTIONS,
  MIN_INTERVALS,
} from './constants';
import {
  integrate,
  type IntegrationMethod,
  type IntegrationResult,
  type IntegrationStep,
} from './utils/integration';
import styles from './index.module.css';

const { Text } = Typography;

/** 数字展示：保留 12 位有效数字并消除尾零 */
function fmt(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  if (value === 0) {
    return '0';
  }
  return String(parseFloat(value.toPrecision(12)));
}

/**
 * 定积分数值计算器：复合梯形 / Simpson 1-3 / Simpson 3-8 / 自适应 Simpson / 5 点 Gauss
 *
 * @returns 定积分求积交互界面
 */
const DefiniteIntegralCalculator: React.FC<ToolComponentProps> = () => {
  const [expression, setExpression] = React.useState<string>(EXAMPLES[0]!.expression);
  const [lower, setLower] = React.useState<number>(EXAMPLES[0]!.lower);
  const [upper, setUpper] = React.useState<number>(EXAMPLES[0]!.upper);
  const [method, setMethod] = React.useState<IntegrationMethod>('simpson');
  const [intervals, setIntervals] = React.useState<number>(DEFAULT_INTERVALS);
  const [tolerance, setTolerance] = React.useState<number>(DEFAULT_TOLERANCE);

  const outcome = React.useMemo<{ result: IntegrationResult | null; error: string | null }>(() => {
    try {
      const result = integrate(expression, lower, upper, method, intervals, tolerance);
      return { result, error: null };
    } catch (error) {
      return { result: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [expression, lower, upper, method, intervals, tolerance]);

  const stepColumns = [
    { title: '#', dataIndex: 'index', key: 'index', width: 64 },
    {
      title: '左端点 x₀',
      dataIndex: 'x0',
      key: 'x0',
      render: (value: number) => <span className={styles.mono}>{fmt(value)}</span>,
    },
    {
      title: '右端点 x₁',
      dataIndex: 'x1',
      key: 'x1',
      render: (value: number) => <span className={styles.mono}>{fmt(value)}</span>,
    },
    {
      title: '段贡献',
      dataIndex: 'contribution',
      key: 'contribution',
      render: (value: number) => <span className={styles.mono}>{fmt(value)}</span>,
    },
  ];

  const stepRows: IntegrationStep[] = outcome.result?.steps ?? [];
  const activeMethod = METHOD_OPTIONS.find((option) => option.value === method);

  return (
    <div className={styles.container}>
      <Card
        title="积分输入"
        extra={
          <Space wrap>
            {EXAMPLES.map((example) => (
              <Button
                key={example.key}
                size="small"
                onClick={() => {
                  setExpression(example.expression);
                  setLower(example.lower);
                  setUpper(example.upper);
                }}
              >
                {example.label}
              </Button>
            ))}
          </Space>
        }
      >
        <p className={styles.hint}>
          输入仅含变量 <Text strong>x</Text> 的被积函数，支持 + − * / ^、括号、pi / e 常量与
          sin、cos、sqrt、exp、log、abs 等内置函数；积分上下限可正可负，下限大于上限时结果自动取负。
        </p>
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <Text className={styles.mono}>f(x) = </Text>
            <Input
              value={expression}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setExpression(event.target.value)
              }
              spellCheck={false}
              className={styles.formula}
              style={{ width: 320, maxWidth: '100%' }}
              placeholder="例如 x^2、sin(x)、4/(1+x^2)"
            />
          </div>
          <div className={styles.boundRow}>
            <div className={styles.boundField}>
              <Text type="secondary">下限 a</Text>
              <InputNumber value={lower} onChange={(value) => setLower(Number(value))} style={{ width: '100%' }} />
            </div>
            <div className={styles.boundField}>
              <Text type="secondary">上限 b</Text>
              <InputNumber value={upper} onChange={(value) => setUpper(Number(value))} style={{ width: '100%' }} />
            </div>
          </div>
        </Space>
      </Card>

      <Card title="求积方法与参数">
        <Radio.Group
          value={method}
          onChange={(event) => setMethod(event.target.value as IntegrationMethod)}
          optionType="button"
          buttonStyle="solid"
          options={METHOD_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
        />
        <p className={styles.hint} style={{ marginTop: 12 }}>
          {activeMethod?.hint}
        </p>
        <Space wrap size={24}>
          {method === 'adaptive' ? (
            <div className={styles.boundField}>
              <Text type="secondary">目标绝对误差容差</Text>
              <InputNumber
                value={tolerance}
                min={1e-15}
                max={1e-2}
                step={1e-10}
                onChange={(value) => setTolerance(Number(value))}
                style={{ width: 200 }}
              />
            </div>
          ) : (
            <div className={styles.boundField}>
              <Text type="secondary">子区间数 n{method === 'gauss5' ? '（仅用于误差对照）' : ''}</Text>
              <InputNumber
                value={intervals}
                min={MIN_INTERVALS}
                max={MAX_INTERVALS}
                step={2}
                onChange={(value) => setIntervals(Number(value))}
                style={{ width: 200 }}
                disabled={method === 'gauss5'}
              />
            </div>
          )}
        </Space>
      </Card>

      {outcome.error ? (
        <Alert type="error" showIcon message="无法求积" description={outcome.error} />
      ) : outcome.result ? (
        <>
          <Card title="求积结果">
            <div className={styles.statsRow}>
              <Statistic
                title="定积分近似值"
                value={fmt(outcome.result.value)}
                className={styles.monoStat}
              />
              <Statistic
                title="收敛误差估计"
                value={fmt(outcome.result.errorEstimate)}
                className={styles.monoStat}
              />
              <Statistic title="函数求值次数" value={outcome.result.evaluations} />
              <Statistic
                title={method === 'adaptive' ? '叶子段数' : '子区间数'}
                value={outcome.result.subdivisions}
              />
            </div>
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small" style={{ marginTop: 20 }}>
              <Descriptions.Item label="方法">{activeMethod?.label}</Descriptions.Item>
              <Descriptions.Item label="参考解析值">
                <span className={styles.mono}>{EXAMPLES.find((e) => e.expression === expression)?.analytical ?? '—'}</span>
              </Descriptions.Item>
            </Descriptions>
          </Card>

          {stepRows.length > 0 ? (
            <Card title={`逐段贡献（${stepRows.length} 段）`}>
              <Table
                rowKey="index"
                columns={stepColumns}
                dataSource={stepRows}
                pagination={{ pageSize: 12, showSizeChanger: false }}
                size="small"
                scroll={{ y: 360 }}
              />
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export default DefiniteIntegralCalculator;
