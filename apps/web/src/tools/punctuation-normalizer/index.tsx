'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Empty, Input, Space, Table, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';

import {
  DEFAULT_OPTIONS,
  DEFAULT_SAMPLE,
  NormalizeRuleEnum,
  RULE_CHECK_OPTIONS,
  RULE_LABELS,
  type NormalizeOptions,
} from './constants';
import styles from './index.module.css';
import { normalizeText } from './utils/punctuation';

interface StatRow {
  key: NormalizeRuleEnum;
  label: string;
  count: number;
}

function PunctuationNormalizer() {
  const [text, setText] = useState(DEFAULT_SAMPLE);
  const [enabledRules, setEnabledRules] = useState<NormalizeRuleEnum[]>(
    (Object.values(NormalizeRuleEnum) as NormalizeRuleEnum[]).filter(
      (rule) => DEFAULT_OPTIONS[rule],
    ),
  );

  const options = useMemo<NormalizeOptions>(() => {
    const enabled = new Set(enabledRules);
    return {
      [NormalizeRuleEnum.QUOTES]: enabled.has(NormalizeRuleEnum.QUOTES),
      [NormalizeRuleEnum.DASHES]: enabled.has(NormalizeRuleEnum.DASHES),
      [NormalizeRuleEnum.ELLIPSIS]: enabled.has(NormalizeRuleEnum.ELLIPSIS),
      [NormalizeRuleEnum.REPEATED]: enabled.has(NormalizeRuleEnum.REPEATED),
      [NormalizeRuleEnum.CJK_SPACING]: enabled.has(NormalizeRuleEnum.CJK_SPACING),
      [NormalizeRuleEnum.CAPITALIZE]: enabled.has(NormalizeRuleEnum.CAPITALIZE),
    };
  }, [enabledRules]);

  const result = useMemo(() => normalizeText(text, options), [text, options]);

  const statRows: StatRow[] = (Object.values(NormalizeRuleEnum) as NormalizeRuleEnum[]).map(
    (rule) => ({
      key: rule,
      label: RULE_LABELS[rule],
      count: result.stats[rule],
    }),
  );

  const columns = [
    { title: '规则', dataIndex: 'label', key: 'label' },
    {
      title: '命中次数',
      dataIndex: 'count',
      key: 'count',
      render: (count: number) => <span className={styles.mono}>{count}</span>,
    },
  ];

  function handleCopy() {
    if (!result.output) {
      message.warning('暂无可复制的结果');
      return;
    }
    navigator.clipboard
      .writeText(result.output)
      .then(() => message.success('结果已复制'))
      .catch(() => message.error('复制失败，请手动选择复制'));
  }

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="全部规则在浏览器本地实时处理；各规则可独立开关，右侧统计每条规则的命中次数。"
      />

      <div>
        <div className={styles.label} style={{ marginBottom: 8 }}>
          启用规则
        </div>
        <Checkbox.Group
          className={styles.checkboxGroup}
          options={RULE_CHECK_OPTIONS}
          value={enabledRules}
          onChange={(values) => setEnabledRules(values as NormalizeRuleEnum[])}
        />
      </div>

      <div>
        <div className={styles.label} style={{ marginBottom: 8 }}>
          输入文本（支持多行）
        </div>
        <Input.TextArea
          className={styles.textarea}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={8}
          placeholder="在此粘贴需要规范化的中英文混排文本"
          aria-label="输入文本"
        />
      </div>

      <div>
        <Space style={{ marginBottom: 8 }}>
          <span className={styles.sectionTitle}>规范化结果</span>
          <Tag color="blue">总替换 {result.totalReplacements} 次</Tag>
          <Button size="small" icon={<CopyOutlined />} onClick={handleCopy}>
            复制结果
          </Button>
        </Space>
        {text.trim() === '' ? (
          <Empty description="输入为空，请先粘贴需要规范化的文本" />
        ) : (
          <div className={styles.outputBox} aria-label="规范化结果">
            {result.output}
          </div>
        )}
      </div>

      <div>
        <div className={styles.label} style={{ marginBottom: 8 }}>
          替换统计
        </div>
        <Table<StatRow>
          rowKey="key"
          columns={columns}
          dataSource={statRows}
          pagination={false}
          size="middle"
        />
      </div>
    </div>
  );
}

export default PunctuationNormalizer;
