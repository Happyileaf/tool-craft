'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import { CopyOutlined, QrcodeOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  createDefaultInput,
  generateEpcPayload,
  parseEpcPayload,
  type EpcFormInput,
} from './utils/epcPayload';
import {
  CHARSET_OPTIONS,
  INSTANT_OPTIONS,
  SAMPLE_FORM,
  SAMPLE_PAYLOAD,
  VERSION_OPTIONS,
} from './constants';
import styles from './index.module.css';

const { Text } = Typography;

/**
 * EPC QR Code（SEPA 信用转账）负载生成与解析器（EPC069-12）
 *
 * 生成页按规范组装 12/13 行 LF 负载并做完整字段校验；解析页回读负载结构。
 * 仅产出可交给任意二维码编码器的纯文本，不在本工具内渲染图像，全部数据不出浏览器。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const EpcQrCodeGenerator: React.FC<ToolComponentProps> = (_props) => {
  const [form, setForm] = React.useState<EpcFormInput>(createDefaultInput());
  const [parseText, setParseText] = React.useState('');

  const generated = React.useMemo(() => generateEpcPayload(form), [form]);
  const parsed = React.useMemo(
    () => (parseText.trim() === '' ? null : parseEpcPayload(parseText)),
    [parseText],
  );

  const update = <K extends keyof EpcFormInput>(key: K, value: EpcFormInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('已复制');
  };

  const generateTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="EPC069-12：输出为 UTF-8、LF 分隔的 SEPA 信用转账负载文本，可直接粘贴到任意 QR 码编码器；本工具不生成图像，也不上传任何数据。"
      />
      <Form layout="vertical">
        <Space wrap align="end">
          <Form.Item label="版本" style={{ minWidth: 280 }}>
            <Select
              value={form.version}
              onChange={(value) => update('version', value)}
              options={[...VERSION_OPTIONS]}
              style={{ width: 280 }}
            />
          </Form.Item>
          <Form.Item label="字符集">
            <Select
              value={form.charset}
              onChange={(value) => update('charset', value)}
              options={[...CHARSET_OPTIONS]}
              style={{ width: 220 }}
            />
          </Form.Item>
          {form.version === '002' && (
            <Form.Item label="即时转账">
              <Select
                value={form.instant}
                onChange={(value) => update('instant', value)}
                options={[...INSTANT_OPTIONS]}
                style={{ width: 220 }}
              />
            </Form.Item>
          )}
        </Space>
        <Form.Item
          label="收款人 BIC（版本 001 必填；002 可留空，8 或 11 位）"
          required={form.version === '001'}
        >
          <Input
            value={form.bic}
            onChange={(event) => update('bic', event.target.value)}
            placeholder="例如 BHBLDEHHXXX"
            className={styles.mono}
            allowClear
          />
        </Form.Item>
        <Form.Item label="收款人名称（≤70）" required>
          <Input
            value={form.beneficiaryName}
            onChange={(event) => update('beneficiaryName', event.target.value)}
            placeholder="例如 Franz Mustermann"
            maxLength={70}
            allowClear
          />
        </Form.Item>
        <Form.Item label="收款人 IBAN（15–34 位）" required>
          <Input
            value={form.beneficiaryIban}
            onChange={(event) => update('beneficiaryIban', event.target.value)}
            placeholder="例如 DE71110220330123456789"
            className={styles.mono}
            maxLength={34}
            allowClear
          />
        </Form.Item>
        <Form.Item label="金额（EUR 前缀，可留空由付款人填写，如 EUR123.45）">
          <Input
            value={form.amount}
            onChange={(event) => update('amount', event.target.value)}
            placeholder="EUR123.45"
            className={styles.mono}
            allowClear
          />
        </Form.Item>
        <Form.Item label="结构化汇款参考（≤35，与汇款信息二选一）">
          <Input
            value={form.remittanceRef}
            onChange={(event) => update('remittanceRef', event.target.value)}
            placeholder="例如 RF18539007547034"
            className={styles.mono}
            maxLength={35}
            allowClear
          />
        </Form.Item>
        <Form.Item label="汇款信息 / 非结构化文本（≤140）">
          <Input
            value={form.remittanceText}
            onChange={(event) => update('remittanceText', event.target.value)}
            placeholder="例如 Invoice 1/2026"
            maxLength={140}
            allowClear
          />
        </Form.Item>
        <Form.Item label="备注（≤70）">
          <Input
            value={form.note}
            onChange={(event) => update('note', event.target.value)}
            placeholder="付款人备注"
            maxLength={70}
            allowClear
          />
        </Form.Item>
        <Form.Item>
          <Space>
            <Button onClick={() => setForm({ ...createDefaultInput(), ...SAMPLE_FORM })}>
              填充官方示例
            </Button>
            <Button danger onClick={() => setForm(createDefaultInput())}>
              清空
            </Button>
          </Space>
        </Form.Item>
      </Form>

      {generated.errors.map((err) => (
        <Alert key={err} type="error" showIcon message={err} />
      ))}
      {generated.warnings.map((warn) => (
        <Alert key={warn} type="warning" showIcon message={warn} />
      ))}

      {generated.value && (
        <Card
          size="small"
          title={
            <Space>
              <QrcodeOutlined />
              <span>EPC 负载文本（{generated.value.split('\n').length} 行）</span>
              <Tag color="green">校验通过</Tag>
            </Space>
          }
        >
          <pre className={styles.payloadBox}>{generated.value}</pre>
          <Button
            type="primary"
            icon={<CopyOutlined />}
            onClick={() => handleCopy(generated.value ?? '')}
          >
            复制负载文本
          </Button>
          <Text className={styles.hint} style={{ display: 'block', marginTop: 8 }}>
            将该文本粘贴到任意支持文本转 QR 的二维码工具，选择字节模式与 M 级纠错即可得到 EPC QR Code。
          </Text>
        </Card>
      )}
    </Space>
  );

  const parseTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="粘贴完整 EPC 负载（支持 LF / CRLF，12 行 v001 或 13 行 v002），工具按定序逐行校验并回读字段。"
      />
      <Input.TextArea
        value={parseText}
        onChange={(event) => setParseText(event.target.value)}
        placeholder={SAMPLE_PAYLOAD}
        className={styles.mono}
        rows={13}
      />
      <Button onClick={() => setParseText(SAMPLE_PAYLOAD)}>填充官方示例</Button>

      {parsed?.errors.map((err) => (
        <Alert key={err} type="error" showIcon message={err} />
      ))}
      {parsed?.warnings.map((warn) => (
        <Alert key={warn} type="warning" showIcon message={warn} />
      ))}

      {parsed?.value && (
        <Card size="small" title={<Tag color="green">解析成功</Tag>}>
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="服务标签">{parsed.value.serviceTag}</Descriptions.Item>
            <Descriptions.Item label="版本">{parsed.value.version}</Descriptions.Item>
            <Descriptions.Item label="字符集">
              {parsed.value.charset}
            </Descriptions.Item>
            <Descriptions.Item label="即时标志">
              {parsed.value.instant || '（普通转账）'}
            </Descriptions.Item>
            <Descriptions.Item label="识别码">{parsed.value.identification}</Descriptions.Item>
            <Descriptions.Item label="收款人 BIC">
              {parsed.value.bic || '（留空）'}
            </Descriptions.Item>
            <Descriptions.Item label="收款人名称">{parsed.value.beneficiaryName}</Descriptions.Item>
            <Descriptions.Item label="IBAN">
              <Text className={styles.mono}>{parsed.value.beneficiaryIban}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="金额">
              {parsed.value.amount || '（未指定）'}
            </Descriptions.Item>
            <Descriptions.Item label="结构化参考">
              {parsed.value.remittanceRef || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="汇款信息">
              {parsed.value.remittanceText || '—'}
            </Descriptions.Item>
            <Descriptions.Item label="备注">{parsed.value.note || '—'}</Descriptions.Item>
          </Descriptions>
        </Card>
      )}
    </Space>
  );

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          defaultActiveKey="generate"
          items={[
            { key: 'generate', label: '生成 EPC 负载', children: generateTab },
            { key: 'parse', label: '解析 EPC 负载', children: parseTab },
          ]}
        />
      </Card>
    </div>
  );
};

export default EpcQrCodeGenerator;
