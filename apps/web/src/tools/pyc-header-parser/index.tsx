'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Descriptions, Input, Upload, message } from 'antd';
import { ClearOutlined, ReloadOutlined, UploadOutlined } from '@ant-design/icons';
import { DEFAULT_PYC_HEX } from './constants';
import { bytesToHex, parseHexBytes, parsePycHeader } from './utils/pyc';
import styles from './index.module.css';

const PycHeaderParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput || DEFAULT_PYC_HEX);
  const [fileName, setFileName] = React.useState<string | null>(null);

  const result = React.useMemo(() => {
    try {
      return { header: parsePycHeader(parseHexBytes(input)), error: null };
    } catch (error) {
      return { header: null, error: error instanceof Error ? error.message : '解析失败。' };
    }
  }, [input]);

  const handleFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      setInput(bytesToHex(new Uint8Array(buffer)));
      setFileName(`${file.name}（${file.size} 字节）`);
    } catch {
      message.error('读取本地文件失败');
    }
    return false;
  };

  const header = result.header;

  return (
    <div className={styles.container}>
      <Card title="Python .pyc 文件头解析">
        <div className={styles.toolbar}>
          <Upload accept=".pyc" showUploadList={false} beforeUpload={handleFile}>
            <Button icon={<UploadOutlined />}>选择本地 .pyc 文件</Button>
          </Upload>
          <Button icon={<ReloadOutlined />} onClick={() => { setInput(DEFAULT_PYC_HEX); setFileName(null); }}>载入示例</Button>
          <Button icon={<ClearOutlined />} onClick={() => { setInput(''); setFileName(null); }}>清空</Button>
        </div>
        {fileName && <Alert style={{ marginBottom: 12 }} type="info" showIcon message={`已读取：${fileName}`} />}
        <Input.TextArea
          value={input}
          onChange={(event) => { setInput(event.target.value); setFileName(null); }}
          placeholder="粘贴至少 16 字节的十六进制文件头，例如 6F 0D 0D 0A …"
          autoSize={{ minRows: 4, maxRows: 12 }}
          className={styles.mono}
        />
      </Card>
      <Card title="头部字段">
        {result.error ? <Alert type="error" showIcon message="无法解析文件头" description={result.error} /> : header && (
          <>
            {header.warnings.map((warning) => <Alert key={warning} style={{ marginBottom: 12 }} type="warning" showIcon message={warning} />)}
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Magic">{header.magicHex}（整数 {header.magicNumber}）</Descriptions.Item>
              <Descriptions.Item label="Flags">0x{header.flags.toString(16).toUpperCase()} · {header.hashBased ? 'hash-based' : 'timestamp-based'}{header.hashBased ? (header.checkedHash ? ' · checked-hash' : ' · unchecked-hash') : ''}</Descriptions.Item>
              {header.timestamp && <>
                <Descriptions.Item label="源文件 mtime">{header.timestamp.mtimeSeconds} · {header.timestamp.mtimeIso}</Descriptions.Item>
                <Descriptions.Item label="源文件大小">{header.timestamp.sourceSize} 字节</Descriptions.Item>
              </>}
              {header.sourceHash && <Descriptions.Item label="源文件哈希"><span className={styles.mono}>{header.sourceHash}</span>（8 字节，小端原始展示）</Descriptions.Item>}
              <Descriptions.Item label="代码载荷起始偏移">0x10（16）</Descriptions.Item>
              <Descriptions.Item label="载荷长度">{header.payloadBytes} 字节（文件共 {header.totalBytes} 字节）</Descriptions.Item>
            </Descriptions>
          </>
        )}
      </Card>
    </div>
  );
};

export default PycHeaderParser;
