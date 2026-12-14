'use client';

import React from 'react';
import {
  Alert,
  Card,
  Input,
  InputNumber,
  Radio,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  chiSquareGoodnessOfFit,
  chiSquareIndependence2x2,
  oneSampleTTest,
  parseNumbers,
  twoSampleTTest,
  type TestResult,
} from './utils/stats';
import {
  ALPHA_LEVELS,
  DEFAULT_EXPECTED,
  DEFAULT_GROUP_A,
  DEFAULT_GROUP_B,
  DEFAULT_MU0,
  DEFAULT_OBSERVED,
  DEFAULT_ONE_SAMPLE,
  DEFAULT_TABLE,
  TEST_KIND_OPTIONS,
  type TestKind,
  type VarianceMode,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/** 计算成功模型 */
interface SuccessModel {
  result: TestResult;
  /** 检验统计量名称（t 或 χ²） */
  statisticName: string;
  parseError: null;
}

/** 计算模型：成功或携带错误信息 */
type Model = SuccessModel | { parseError: string };

/** 数字按 6 位有效数字紧凑展示 */
function fmt(value: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  return Number(value.toPrecision(6)).toString();
}

/** 显著性结论标签 */
function VerdictTags({ result }: { result: TestResult }): React.ReactNode {
  return (
    <div className={styles.metricRow}>
      {ALPHA_LEVELS.map((alpha) => {
        const rejected = alpha === 0.05 ? result.rejectedAt05 : result.rejectedAt01;
        return (
          <div key={alpha} className={styles.metric}>
            <div className={styles.metricName}>α = {alpha}</div>
            <div className={rejected ? styles.verdictReject : styles.verdictRetain}>
              {rejected ? `拒绝 H₀（p < ${alpha}）` : `不拒绝 H₀（p ≥ ${alpha}）`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 通用结果区：统计量、自由度、p 值、中间量、告警 */
function ResultPanel({
  model,
  statisticName,
}: {
  model: SuccessModel;
  statisticName: string;
}): React.ReactNode {
  const { result } = model;
  const intermediateRows = Object.entries(result.intermediates).map(([key, value]) => ({
    key,
    name: key,
    value: fmt(value),
  }));
  return (
    <>
      <div className={styles.metricRow}>
        <div className={styles.metric}>
          <div className={styles.metricName}>{statisticName} 统计量</div>
          <div className={styles.metricValue}>{fmt(result.statistic)}</div>
        </div>
        <div className={styles.metric}>
          <div className={styles.metricName}>自由度 df</div>
          <div className={styles.metricValue}>{fmt(result.df)}</div>
        </div>
        <div className={styles.metric}>
          <div className={styles.metricName}>p 值（{statisticName === 't' ? '双侧' : '右尾'}）</div>
          <div className={styles.metricValue}>{fmt(result.p)}</div>
        </div>
      </div>

      <VerdictTags result={result} />

      {result.warnings.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="数据告警"
          description={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      <Table
        size="small"
        pagination={false}
        rowKey="key"
        title={() => '关键中间量'}
        columns={[
          { title: '量', dataIndex: 'name', key: 'name' },
          { title: '值', dataIndex: 'value', key: 'value' },
        ]}
        dataSource={intermediateRows}
      />
    </>
  );
}

/**
 * 假设检验计算器（t 检验 / 卡方检验）
 *
 * 纯浏览器本地完成单样本 t、双样本 t（Welch / 合并方差）、
 * 卡方拟合优度与 2×2 独立性检验，p 值由零依赖的 incomplete beta/gamma
 * 数值算法求出，不发起任何网络请求。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入（本工具按检验类型内置样例，该参数不强制使用）
 * @returns 假设检验交互界面
 */
const HypothesisTestCalculator: React.FC<ToolComponentProps> = () => {
  const [kind, setKind] = React.useState<TestKind>('oneSampleT');

  // 单样本 t
  const [oneRaw, setOneRaw] = React.useState<string>(DEFAULT_ONE_SAMPLE);
  const [mu0, setMu0] = React.useState<number>(DEFAULT_MU0);

  // 双样本 t
  const [groupARaw, setGroupARaw] = React.useState<string>(DEFAULT_GROUP_A);
  const [groupBRaw, setGroupBRaw] = React.useState<string>(DEFAULT_GROUP_B);
  const [varianceMode, setVarianceMode] = React.useState<VarianceMode>('welch');

  // 拟合优度
  const [observedRaw, setObservedRaw] = React.useState<string>(DEFAULT_OBSERVED);
  const [expectedRaw, setExpectedRaw] = React.useState<string>(DEFAULT_EXPECTED);

  // 2×2 独立性
  const [table, setTable] = React.useState<{ a: number; b: number; c: number; d: number }>({
    a: DEFAULT_TABLE.a,
    b: DEFAULT_TABLE.b,
    c: DEFAULT_TABLE.c,
    d: DEFAULT_TABLE.d,
  });
  const [yates, setYates] = React.useState<boolean>(true);

  const model = React.useMemo<Model>(() => {
    try {
      if (kind === 'oneSampleT') {
        const values = parseNumbers(oneRaw);
        return {
          result: oneSampleTTest(values, mu0),
          statisticName: 't',
          parseError: null,
        };
      }
      if (kind === 'twoSampleT') {
        const groupA = parseNumbers(groupARaw);
        const groupB = parseNumbers(groupBRaw);
        return {
          result: twoSampleTTest(groupA, groupB, varianceMode === 'pooled'),
          statisticName: 't',
          parseError: null,
        };
      }
      if (kind === 'goodnessOfFit') {
        const observed = parseNumbers(observedRaw);
        const expected = expectedRaw.trim().length > 0 ? parseNumbers(expectedRaw) : undefined;
        return {
          result: chiSquareGoodnessOfFit(observed, expected),
          statisticName: 'χ²',
          parseError: null,
        };
      }
      return {
        result: chiSquareIndependence2x2(table, yates),
        statisticName: 'χ²',
        parseError: null,
      };
    } catch (caught) {
      return { parseError: caught instanceof Error ? caught.message : '计算失败' };
    }
  }, [
    kind,
    oneRaw,
    mu0,
    groupARaw,
    groupBRaw,
    varianceMode,
    observedRaw,
    expectedRaw,
    table,
    yates,
  ]);

  const updateCell = (cell: keyof typeof table, value: number): void => {
    setTable((prev) => ({ ...prev, [cell]: Number.isNaN(value) ? 0 : value }));
  };

  return (
    <div className={styles.container}>
      <Card title="假设检验计算器（t 检验 / 卡方检验）">
        <Tabs
          activeKey={kind}
          onChange={(key) => setKind(key as TestKind)}
          items={TEST_KIND_OPTIONS.map((option) => ({ key: option.value, label: option.label }))}
        />

        {kind === 'oneSampleT' ? (
          <>
            <div className={styles.formColumn}>
              <span className={styles.label}>
                样本观测值（逗号/空白/分号分隔），检验 H₀：μ = μ₀
              </span>
              <Input.TextArea
                className={styles.inputArea}
                value={oneRaw}
                onChange={(event) => setOneRaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </div>
            <div className={styles.inlineField}>
              <span className={styles.label}>假设均值 μ₀</span>
              <InputNumber value={mu0} onChange={(v) => setMu0(Number(v) || 0)} />
            </div>
          </>
        ) : null}

        {kind === 'twoSampleT' ? (
          <>
            <div className={styles.formColumn}>
              <span className={styles.label}>样本 A 观测值</span>
              <Input.TextArea
                className={styles.inputArea}
                value={groupARaw}
                onChange={(event) => setGroupARaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </div>
            <div className={styles.formColumn}>
              <span className={styles.label}>样本 B 观测值</span>
              <Input.TextArea
                className={styles.inputArea}
                value={groupBRaw}
                onChange={(event) => setGroupBRaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </div>
            <Radio.Group
              value={varianceMode}
              onChange={(event) => setVarianceMode(event.target.value as VarianceMode)}
              optionType="button"
              buttonStyle="solid"
              options={[
                { label: 'Welch（不等方差，默认）', value: 'welch' },
                { label: '合并方差（等方差）', value: 'pooled' },
              ]}
            />
          </>
        ) : null}

        {kind === 'goodnessOfFit' ? (
          <>
            <div className={styles.formColumn}>
              <span className={styles.label}>观测计数（各类别非负整数）</span>
              <Input.TextArea
                className={styles.inputArea}
                value={observedRaw}
                onChange={(event) => setObservedRaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </div>
            <div className={styles.formColumn}>
              <span className={styles.label}>
                期望计数（留空按均匀分布自动生成；填写时总和须与观测总数一致）
              </span>
              <Input.TextArea
                className={styles.inputArea}
                value={expectedRaw}
                onChange={(event) => setExpectedRaw(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 5 }}
              />
            </div>
          </>
        ) : null}

        {kind === 'independence2x2' ? (
          <>
            <div className={styles.contingencyGrid}>
              {(['a', 'b', 'c', 'd'] as const).map((cell) => (
                <div key={cell} className={styles.formColumn} style={{ marginBottom: 0 }}>
                  <span className={styles.label}>单元格 {cell.toUpperCase()}</span>
                  <InputNumber
                    min={0}
                    value={table[cell]}
                    onChange={(v) => updateCell(cell, Number(v))}
                  />
                </div>
              ))}
            </div>
            <div className={styles.inlineField}>
              <Switch checked={yates} onChange={setYates} />
              <span className={styles.label}>Yates 连续性校正（2×2 表默认开启）</span>
            </div>
          </>
        ) : null}
      </Card>

      <Card title="检验结果">
        {model.parseError !== null ? (
          <Alert type="error" showIcon message={model.parseError} />
        ) : (
          <ResultPanel model={model} statisticName={model.statisticName} />
        )}
        <p className={styles.hint}>
          <Tag color="blue">本地计算</Tag>
          所有 p 值均由浏览器内置浮点与零依赖数值算法（regularized incomplete beta / gamma）
          实时求出，数据不会离开本机；小样本或期望计数过低时请关注告警提示。
        </p>
        <Text type="secondary" className={styles.hint}>
          结论仅在数据满足相应检验前提（独立性、近似正态、方差假设等）时有效。
        </Text>
      </Card>
    </div>
  );
};

export default HypothesisTestCalculator;
