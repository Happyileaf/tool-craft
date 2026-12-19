'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Input, Radio, Space, Switch, message } from 'antd';
import { ClearOutlined, CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { CobsModeEnum, DEFAULT_ENCODED_HEX, DEFAULT_RAW_HEX } from './constants';
import { decodeCobs, encodeCobs, formatHex, parseHex } from './utils/cobs';
import styles from './index.module.css';

const CobsCodec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [mode, setMode] = React.useState(CobsModeEnum.ENCODE);
  const [input, setInput] = React.useState(defaultInput || DEFAULT_RAW_HEX);
  const [appendDelimiter, setAppendDelimiter] = React.useState(false);

  const result = React.useMemo(() => {
    try {
      const bytes = parseHex(input);
      const converted = mode === CobsModeEnum.ENCODE ? encodeCobs(bytes) : decodeCobs(bytes);
      const output = mode === CobsModeEnum.ENCODE && appendDelimiter && converted.length > 0
        ? formatHex(converted) + ' 00'
        : formatHex(converted);
      return { output, error: null };
    } catch (error) {
      return { output: '', error: error instanceof Error ? error.message : '转换失败。' };
    }
  }, [appendDelimiter, input, mode]);

  const sample = mode === CobsModeEnum.ENCODE ? DEFAULT_RAW_HEX : DEFAULT_ENCODED_HEX;

  const handleModeChange = (next: CobsModeEnum) => {
    setMode(next);
    setInput(next === CobsModeEnum.ENCODE ? DEFAULT_RAW_HEX : DEFAULT_ENCODED_HEX);
  };

  const handleCopy = async () => {
    if (!result.output) return;
    await copyToClipboard(result.output);
    message.success('已复制');
  };

  return (
    <div className={styles.container}>
      <Card title="COBS 编解码">
        <div className={styles.toolbar}>
          <Radio.Group
            value={mode}
            onChange={(event) => handleModeChange(event.target.value as CobsModeEnum)}
            options={[
              { label: '编码', value: CobsModeEnum.ENCODE },
              { label: '解码', value: CobsModeEnum.DECODE },
            ]}
          />
          {mode === CobsModeEnum.ENCODE && (
            <label className={styles.fieldLabel}>
              <Switch size="small" checked={appendDelimiter} onChange={setAppendDelimiter} />
              <span style={{ marginLeft: 8 }}>追加 00 帧分隔符</span>
            </label>
          )}
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => setInput(sample)}>载入示例</Button>
            <Button icon={<ClearOutlined />} onClick={() => setInput('')}>清空</Button>
          </Space>
        </div>
        <div className={styles.fieldLabel} style={{ marginBottom: 8 }}>
          {mode === CobsModeEnum.ENCODE ? '原始字节（十六进制）' : 'COBS 字节（十六进制，允许末尾单个 00）'}
        </div>
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="例如：11 22 00 33"
          autoSize={{ minRows: 4, maxRows: 12 }}
          className={styles.output}
        />
      </Card>
      <Card
        title="转换结果"
        extra={<Button type="text" icon={<CopyOutlined />} onClick={handleCopy} disabled={!result.output}>复制结果</Button>}
      >
        {result.error ? (
          <Alert type="error" showIcon message="无法转换" description={result.error} />
        ) : (
          <Input.TextArea value={result.output} readOnly autoSize={{ minRows: 4, maxRows: 12 }} className={styles.output} />
        )}
      </Card>
    </div>
  );
};

export default CobsCodec;
