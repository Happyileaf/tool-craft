'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Form, Input, InputNumber, Radio, Select, Space, Tabs, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  SAMPLE_FIELDS,
  generateEpc,
  parseEpc,
  type EpcFields,
} from './utils/epc';
import { PURPOSE_OPTIONS, VERSION_OPTIONS } from './constants';
import styles from './index.module.css';

/**
 * EPC QR Code（SEPA Credit Transfer）负载生成与解析器。
 * 依据 EPC069-19，生成换行分隔的 BCD 负载，并支持反向解析；可将负载粘贴到任意 QR 生成器。
 * 全部本地计算，无网络请求。
 *
 * @param _props - 工具组件属性（本工具使用内置样例）
 * @returns 工具交互界面
 */
const EpcQrCode: React.FC<ToolComponentProps> = (_props) => {
  const [form] = Form.useForm<EpcFields>();
  const [fields, setFields] = React.useState<EpcFields>(SAMPLE_FIELDS);
  const [parseInput, setParseInput] = React.useState('');

  const generated = React.useMemo(() => generateEpc(fields), [fields]);
  const parsed = React.useMemo(() => (parseInput.trim() === '' ? null : parseEpc(parseInput)), [parseInput]);

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('复制成功');
  };

  const generatorTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Tag color="blue">EPC069-19 SEPA Credit Transfer；UTF-8、错误纠正等级 M；纯浏览器本地生成</Tag>

      <Form
        form={form}
        layout="vertical"
        initialValues={SAMPLE_FIELDS}
        onValuesChange={(_, all) => setFields(all)}
      >
        <div className={styles.formGrid}>
          <Form.Item label="版本" name="version">
            <Radio.Group
              options={VERSION_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
              optionType="button"
              buttonStyle="solid"
            />
          </Form.Item>
          <Form.Item label="BIC（版本 001 必填，002 可留空）" name="bic">
            <Input placeholder="如 COBADEFF" spellCheck={false} className={styles.mono} />
          </Form.Item>
          <Form.Item label="收款人姓名（必填，≤70）" name="name">
            <Input spellCheck={false} />
          </Form.Item>
          <Form.Item label="收款人 IBAN（必填，mod 97 校验）" name="iban">
            <Input placeholder="如 DE89370400440532013000" spellCheck={false} className={styles.mono} />
          </Form.Item>
          <Form.Item label="金额（欧元，0 = 留空由付款人填写）" name="amount">
            <InputNumber min={0} max={999999999.99} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="用途代码（可选 4 位）" name="purpose">
            <Select
              allowClear
              options={PURPOSE_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
            />
          </Form.Item>
          <Form.Item label="收款人参考号（与汇款文本二选一，≤35）" name="creditorReference">
            <Input spellCheck={false} className={styles.mono} />
          </Form.Item>
          <Form.Item label="汇款信息文本（与参考号二选一，≤140）" name="remittanceText">
            <Input spellCheck={false} />
          </Form.Item>
          <Form.Item label="付款人信息（可选，≤70）" name="remitterInfo">
            <Input spellCheck={false} />
          </Form.Item>
        </div>
      </Form>

      {generated.errors.map((error) => (
        <Alert key={error} type="error" showIcon message={error} />
      ))}
      {generated.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon message={warning} />
      ))}

      {generated.payload && (
        <div className={styles.outputBox}>
          <div className={styles.outputHeader}>
            <span className={styles.outputLabel}>EPC QR 负载（复制后粘贴到任意 QR Code 生成器，错误纠正选 M）</span>
            <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopy(generated.payload ?? '')}>
              复制负载
            </Button>
          </div>
          <pre className={styles.payload}>{generated.payload}</pre>
        </div>
      )}
    </Space>
  );

  const parserTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Input.TextArea
        value={parseInput}
        onChange={(event) => setParseInput(event.target.value)}
        placeholder="粘贴 BCD 开头的 EPC QR 负载文本……"
        autoSize={{ minRows: 6, maxRows: 12 }}
        spellCheck={false}
        className={styles.mono}
      />
      {parsed?.errors.map((error) => (
        <Alert key={error} type="error" showIcon message={error} />
      ))}
      {parsed?.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon message={warning} />
      ))}
      {parsed?.fields && (
        <Card size="small" className={styles.resultCard}>
          <Descriptions fields={parsed.fields} />
        </Card>
      )}
    </Space>
  );

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          items={[
            { key: 'generate', label: '生成负载', children: generatorTab },
            { key: 'parse', label: '解析负载', children: parserTab },
          ]}
        />
      </Card>
    </div>
  );
};

/** 解析结果的字段只读描述列表（内联小组件，避免额外文件） */
const Descriptions: React.FC<{ fields: EpcFields }> = ({ fields }) => {
  const rows: Array<[string, string]> = [
    ['版本', fields.version],
    ['BIC', fields.bic || '（空）'],
    ['收款人姓名', fields.name],
    ['IBAN', fields.iban],
    ['金额 (EUR)', fields.amount > 0 ? fields.amount.toFixed(2) : '（留空）'],
    ['用途代码', fields.purpose || '（空）'],
    ['收款人参考号', fields.creditorReference || '（空）'],
    ['汇款信息', fields.remittanceText || '（空）'],
    ['付款人信息', fields.remitterInfo || '（空）'],
  ];
  return (
    <dl className={styles.descList}>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.descRow}>
          <dt className={styles.descLabel}>{label}</dt>
          <dd className={styles.descValue}>{value}</dd>
        </div>
      ))}
    </dl>
  );
};

export default EpcQrCode;
