'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Descriptions, Input, Radio, Space, Table, Tag, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CopyOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { ATTESTED_SAMPLE_HEX, NO_ATTESTED_SAMPLE_HEX } from './constants';
import { useToolI18n } from './i18n';
import {
  bytesToBase64Url,
  bytesToHex,
  decodeAuthData,
  decodeBase64Url,
  decodeHex,
  type AuthDataField,
  type FlagState,
  type InputEncoding,
} from './utils/authdata';
import styles from './index.module.css';

const { Text, Title } = Typography;

const WebauthnAuthdataDecoder: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const { text, errorText } = useToolI18n();
  const [messageApi, contextHolder] = message.useMessage();
  const [encoding, setEncoding] = useState<InputEncoding>('hex');
  const [input, setInput] = useState(defaultInput ?? ATTESTED_SAMPLE_HEX);
  const [copiedJson, setCopiedJson] = useState<string>();
  const result = useMemo(() => decodeAuthData(input, encoding), [input, encoding]);
  const data = result.ok ? result.data : undefined;
  const json = useMemo(() => (data ? JSON.stringify(data, null, 2) : ''), [data]);
  const isEmpty = input.trim().length === 0;

  const handleEncodingChange = (nextEncoding: InputEncoding) => {
    if (nextEncoding === encoding) return;

    if (result.ok) {
      const bytes = encoding === 'hex' ? decodeHex(input) : decodeBase64Url(input);
      setInput(nextEncoding === 'hex' ? bytesToHex(bytes) : bytesToBase64Url(bytes));
    }
    setEncoding(nextEncoding);
  };

  const handleCopyJson = async () => {
    if (!data) return;

    try {
      await copyToClipboard(json);
      setCopiedJson(json);
      messageApi.success(text.copied);
    } catch {
      messageApi.error(text.copyFailed);
    }
  };

  const fieldColumns: ColumnsType<AuthDataField> = [
    {
      title: text.field,
      dataIndex: 'key',
      key: 'field',
      render: (key: AuthDataField['key']) => (
        <div>
          <Text strong>{text.fieldLabels[key]}</Text>
          <div className={styles.fieldDescription}>{text.fieldDescriptions[key]}</div>
        </div>
      ),
    },
    {
      title: text.offset,
      dataIndex: 'offset',
      key: 'offset',
      width: 150,
      render: (offset: number) => <Text code>{offset}</Text>,
    },
    {
      title: text.length,
      dataIndex: 'length',
      key: 'length',
      width: 140,
      render: (length: number) => length,
    },
    {
      title: text.value,
      dataIndex: 'value',
      key: 'value',
      render: (value: string | number, field) =>
        field.length === 0 ? (
          <Text type="secondary">{text.emptyBytes}</Text>
        ) : (
          <Text code className={styles.hexValue}>
            {String(value)}
          </Text>
        ),
    },
  ];

  const flagColumns: ColumnsType<FlagState> = [
    {
      title: text.bit,
      dataIndex: 'bit',
      key: 'bit',
      width: 90,
      render: (bit: number) => <Text code>{bit}</Text>,
    },
    {
      title: text.flag,
      dataIndex: 'key',
      key: 'flag',
      render: (key: FlagState['key']) => text.flagLabels[key],
    },
    {
      title: text.state,
      dataIndex: 'set',
      key: 'state',
      width: 150,
      render: (isSet: boolean) => <Tag color={isSet ? 'green' : 'default'}>{isSet ? text.set : text.unset}</Tag>,
    },
  ];

  return (
    <div className={styles.container}>
      {contextHolder}
      <Alert type="info" showIcon message={text.readOnly} />

      <Card title={text.inputTitle}>
        <Space direction="vertical" size="middle" className={styles.fullWidth}>
          <Space wrap>
            <Radio.Group
              value={encoding}
              optionType="button"
              buttonStyle="solid"
              onChange={(event) => handleEncodingChange(event.target.value as InputEncoding)}
              options={[
                { label: text.encodingHex, value: 'hex' },
                { label: text.encodingBase64Url, value: 'base64url' },
              ]}
            />
            <Button onClick={() => { setEncoding('hex'); setInput(ATTESTED_SAMPLE_HEX); }}>
              {text.sampleAttested}
            </Button>
            <Button onClick={() => { setEncoding('hex'); setInput(NO_ATTESTED_SAMPLE_HEX); }}>
              {text.sampleNoAttested}
            </Button>
            <Button onClick={() => setInput('')}>{text.clear}</Button>
          </Space>

          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={text.inputPlaceholder}
            autoSize={{ minRows: 5, maxRows: 14 }}
            spellCheck={false}
            aria-label={text.inputTitle}
          />
        </Space>
      </Card>

      {!result.ok && isEmpty && <Alert type="info" showIcon message={text.emptyInput} />}
      {!result.ok && !isEmpty && (
        <Alert
          type="error"
          showIcon
          message={text.parseError}
          description={errorText(result.error.code, result.error.details)}
        />
      )}

      {data && (
        <Card
          title={text.resultTitle}
          extra={
            <Button
              type="primary"
              icon={<CopyOutlined />}
              onClick={() => void handleCopyJson()}
            >
              {copiedJson === json ? text.copied : text.copyJson}
            </Button>
          }
        >
          <Space direction="vertical" size="large" className={styles.fullWidth}>
            <Descriptions bordered size="small" column={{ xs: 1, sm: 2, lg: 4 }}>
              <Descriptions.Item label={text.totalBytes}>{data.totalBytes} {text.bytesUnit}</Descriptions.Item>
              <Descriptions.Item label={text.flagsValue}>{data.flags.hex} / {data.flags.bits}</Descriptions.Item>
              <Descriptions.Item label={text.signCount}>{data.signCount}</Descriptions.Item>
              <Descriptions.Item label={text.credentialIdLength}>
                {data.credentialIdLength ?? '—'}
              </Descriptions.Item>
              <Descriptions.Item label={text.remainingBytes} span={4}>
                {data.remaining.length} {text.bytesUnit} · offset {data.remaining.offset}
              </Descriptions.Item>
            </Descriptions>

            {data.warnings.length > 0 && <Alert type="warning" showIcon message={text.reservedWarning} />}
            {data.flags.states.find((flag) => flag.key === 'ed')?.set && (
              <Alert type="warning" showIcon message={text.edNotice} />
            )}
            <Alert
              type="info"
              showIcon
              message={data.aaguid === undefined ? text.noAtNotice : text.atRemainingNotice}
            />
            <Alert type="info" showIcon message={text.scopeNotice} />

            <section>
              <Title level={5}>{text.fieldsTitle}</Title>
              <Table<AuthDataField>
                columns={fieldColumns}
                dataSource={data.fields}
                rowKey="key"
                pagination={false}
                size="small"
                scroll={{ x: 760 }}
              />
            </section>

            <section>
              <Title level={5}>{text.flagsTitle}</Title>
              <Table<FlagState>
                columns={flagColumns}
                dataSource={data.flags.states}
                rowKey="bit"
                pagination={false}
                size="small"
              />
            </section>

            <section>
              <Title level={5}>{text.rawTitle}</Title>
              <pre className={styles.rawBytes}>{data.rawHex}</pre>
            </section>
          </Space>
        </Card>
      )}
    </div>
  );
};

export default WebauthnAuthdataDecoder;
