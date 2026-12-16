'use client';

import React from 'react';
import { Alert, Button, Card, Input, InputNumber, Radio, Space, Switch, Tag, message } from 'antd';
import { CopyOutlined, ExperimentOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_BUILD, ECHO_SAMPLES } from './constants';
import {
  buildIcmpEcho,
  buildLayout,
  bytesToHex,
  parseIcmpEcho,
  type IcmpBuildInput,
  type IcmpFieldView,
} from './utils/icmp';
import styles from './index.module.css';

const FieldTable: React.FC<{ rows: IcmpFieldView[] }> = ({ rows }) => (
  <div className={styles.layout}>
    <div className={styles.layoutHeader}>
      <span>偏移</span>
      <span>长度</span>
      <span>字段</span>
      <span>值</span>
    </div>
    {rows.map((row) => (
      <div key={`${row.offset}-${row.name}`} className={styles.layoutRow}>
        <span className={styles.mono}>{row.offset}</span>
        <span className={styles.mono}>{row.length}</span>
        <span>{row.name}</span>
        <span className={styles.mono}>{row.value}</span>
      </div>
    ))}
  </div>
);

function typeTag(type: number): React.ReactNode {
  if (type === 8) return <Tag color="blue">8 · Echo Request</Tag>;
  if (type === 0) return <Tag color="green">0 · Echo Reply</Tag>;
  return <Tag color="orange">{type} · 非 Echo</Tag>;
}

/**
 * ICMPv4 Echo Request / Reply 构造与解析器（RFC 792）。
 * 只处理 ICMP 报文体，不发送 ping，也不发起 socket 或网络请求。
 */
const IcmpEchoCodec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [buildInput, setBuildInput] = React.useState<IcmpBuildInput>(DEFAULT_BUILD);
  const [parseInput, setParseInput] = React.useState(defaultInput ?? ECHO_SAMPLES[0]!.hex);

  const built = React.useMemo(() => buildIcmpEcho(buildInput), [buildInput]);
  const parsed = React.useMemo(() => parseIcmpEcho(parseInput), [parseInput]);

  const setField = <K extends keyof IcmpBuildInput>(key: K, value: IcmpBuildInput[K]) => {
    setBuildInput((previous) => ({ ...previous, [key]: value }));
  };

  const handleCopy = async (text: string) => {
    if (!text) {
      message.warning('暂无可复制的内容');
      return;
    }
    await copyToClipboard(text);
    message.success('已复制到剪贴板');
  };

  const packet = parsed.packet;
  const layout = packet ? buildLayout(packet) : [];
  const checksumWarning = packet
    ? parsed.warnings.find((warning) => warning.startsWith('校验和错误'))
    : undefined;
  const otherWarnings = checksumWarning
    ? parsed.warnings.filter((warning) => warning !== checksumWarning)
    : parsed.warnings;

  return (
    <div className={styles.container}>
      <div className={styles.workspace}>
        <Card title="构造器" size="default">
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <div className={styles.formGrid}>
              <div className={`${styles.field} ${styles.fullWidth}`}>
                <label>Type（类型）</label>
                <Radio.Group
                  value={buildInput.type}
                  onChange={(event) => setField('type', event.target.value as number)}
                  options={[
                    { value: 8, label: '8 · Echo Request' },
                    { value: 0, label: '0 · Echo Reply' },
                  ]}
                  optionType="button"
                  buttonStyle="solid"
                />
              </div>

              <div className={styles.field}>
                <label>Code（固定 0）</label>
                <InputNumber
                  min={0}
                  max={0}
                  precision={0}
                  value={0}
                  disabled
                  style={{ width: '100%' }}
                />
              </div>

              <div className={styles.field}>
                <label>Identifier（0–65535）</label>
                <InputNumber
                  min={0}
                  max={65535}
                  precision={0}
                  value={buildInput.identifier}
                  onChange={(value) => setField('identifier', value ?? 0)}
                  className={styles.mono}
                  style={{ width: '100%' }}
                />
              </div>

              <div className={styles.field}>
                <label>Sequence（0–65535）</label>
                <InputNumber
                  min={0}
                  max={65535}
                  precision={0}
                  value={buildInput.sequence}
                  onChange={(value) => setField('sequence', value ?? 0)}
                  className={styles.mono}
                  style={{ width: '100%' }}
                />
              </div>

              <div className={`${styles.field} ${styles.fullWidth}`}>
                <label>Payload 十六进制（可空，允许空格、换行和 0x，数字总数须为偶数）</label>
                <Input.TextArea
                  className={styles.mono}
                  value={buildInput.payloadHex}
                  onChange={(event) => setField('payloadHex', event.target.value)}
                  autoSize={{ minRows: 3, maxRows: 8 }}
                  placeholder="可空，例如 61 62 63 或 0xDEADBEEF"
                  spellCheck={false}
                />
              </div>

              <div className={`${styles.switchRow} ${styles.fullWidth}`}>
                <Switch
                  checked={buildInput.autoChecksum ?? true}
                  onChange={(checked) => setField('autoChecksum', checked)}
                />
                <span>自动计算并填入 RFC 1071 校验和</span>
              </div>
            </div>

            {!built.ok && built.error ? (
              <Alert type="error" showIcon message="无法构造" description={built.error} />
            ) : null}

            {built.ok ? (
              <Card
                type="inner"
                size="small"
                title={`构造结果 · ${built.bytes!.length} 字节`}
                extra={typeTag(buildInput.type)}
              >
                {built.warnings.map((warning) => (
                  <Alert
                    key={warning}
                    type="warning"
                    showIcon
                    message={warning}
                    style={{ marginBottom: 12 }}
                  />
                ))}

                <div className={styles.checksumRow}>
                  <span className={styles.label} style={{ margin: 0 }}>
                    Checksum
                  </span>
                  <Tag color={(buildInput.autoChecksum ?? true) ? 'green' : 'default'}>
                    0x{built.checksum!.toString(16).toUpperCase().padStart(4, '0')}
                  </Tag>
                  <span className={styles.hint} style={{ margin: 0 }}>
                    8 字节头 + {built.bytes!.length - 8} 字节 payload
                  </span>
                </div>

                <pre className={styles.hexBlock}>{built.hex}</pre>

                <div className={styles.actions}>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopy(built.hex ?? '')}
                  >
                    复制空格分隔
                  </Button>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopy(built.compact ?? '')}
                  >
                    复制连续 hex
                  </Button>
                  <Button
                    size="small"
                    icon={<ExperimentOutlined />}
                    onClick={() => setParseInput(built.hex ?? '')}
                  >
                    送到解析器验证
                  </Button>
                </div>

                <div className={styles.hint} style={{ marginTop: 16 }}>
                  字段偏移（从 ICMP 报文体的第 0 字节开始）
                </div>
                <FieldTable rows={built.fieldViews ?? []} />
              </Card>
            ) : null}
          </Space>
        </Card>

        <Card title="解析器" size="default">
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <div className={styles.field}>
              <label>完整 ICMP 报文十六进制（不含 IPv4 头）</label>
              <Input.TextArea
                className={styles.mono}
                value={parseInput}
                onChange={(event) => setParseInput(event.target.value)}
                autoSize={{ minRows: 4, maxRows: 10 }}
                placeholder="例如 08 00 21 68 12 34 00 01 61 62 63"
                spellCheck={false}
              />
              <div className={styles.samples}>
                <span className={styles.hint} style={{ margin: 0 }}>
                  示例：
                </span>
                {ECHO_SAMPLES.map((sample) => (
                  <Button key={sample.label} size="small" onClick={() => setParseInput(sample.hex)}>
                    {sample.label}
                  </Button>
                ))}
                <Button size="small" danger onClick={() => setParseInput('')}>
                  清空
                </Button>
              </div>
            </div>

            {!parsed.ok && parsed.error ? (
              <Alert type="error" showIcon message="解析失败" description={parsed.error} />
            ) : null}

            {packet ? (
              <Card type="inner" size="small" title="解析结果" extra={typeTag(packet.type)}>
                <div className={styles.summaryGrid}>
                  <div className={styles.resultItem}>
                    <span className={styles.label}>Type / Code</span>
                    <span className={`${styles.value} ${styles.mono}`}>
                      {packet.type} / {packet.code}
                    </span>
                  </div>
                  <div className={styles.resultItem}>
                    <span className={styles.label}>总长度</span>
                    <span className={`${styles.value} ${styles.mono}`}>
                      {packet.totalLength} 字节
                    </span>
                  </div>
                  <div className={styles.resultItem}>
                    <span className={styles.label}>Identifier</span>
                    <span className={`${styles.value} ${styles.mono}`}>
                      {packet.identifier === null
                        ? '不适用'
                        : `${packet.identifier}（0x${packet.identifier.toString(16).toUpperCase().padStart(4, '0')}）`}
                    </span>
                  </div>
                  <div className={styles.resultItem}>
                    <span className={styles.label}>Sequence</span>
                    <span className={`${styles.value} ${styles.mono}`}>
                      {packet.sequence === null
                        ? '不适用'
                        : `${packet.sequence}（0x${packet.sequence.toString(16).toUpperCase().padStart(4, '0')}）`}
                    </span>
                  </div>
                </div>

                <div className={styles.checksumRow}>
                  <span className={styles.label} style={{ margin: 0 }}>
                    Checksum
                  </span>
                  <span className={styles.mono}>
                    报文 0x{packet.checksum.toString(16).toUpperCase().padStart(4, '0')}
                  </span>
                  <span className={styles.mono}>
                    重算 0x{packet.expectedChecksum.toString(16).toUpperCase().padStart(4, '0')}
                  </span>
                  {packet.checksumValid ? (
                    <Tag color="green">校验通过</Tag>
                  ) : (
                    <Tag color="red">校验失败</Tag>
                  )}
                </div>

                {checksumWarning ? (
                  <Alert
                    type="error"
                    showIcon
                    message="校验和验证失败"
                    description={checksumWarning}
                    style={{ marginTop: 12 }}
                  />
                ) : null}
                {otherWarnings.map((warning) => (
                  <Alert
                    key={warning}
                    type="warning"
                    showIcon
                    message={warning}
                    style={{ marginTop: 12 }}
                  />
                ))}

                <div className={styles.hint} style={{ marginTop: 16 }}>
                  报文十六进制（{packet.payload.length} 字节 payload）
                </div>
                <pre className={styles.hexBlock}>{bytesToHex(packet.raw)}</pre>
                <div className={styles.actions}>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopy(bytesToHex(packet.raw))}
                  >
                    复制解析报文
                  </Button>
                  <Button
                    size="small"
                    onClick={() => {
                      if (packet.identifier === null || packet.sequence === null) return;
                      setBuildInput((previous) => ({
                        ...previous,
                        type: packet.type,
                        identifier: packet.identifier!,
                        sequence: packet.sequence!,
                        payloadHex: packet.payload
                          .map((byte) => byte.toString(16).toUpperCase().padStart(2, '0'))
                          .join(' '),
                        autoChecksum: true,
                      }));
                    }}
                    disabled={packet.identifier === null || packet.sequence === null}
                  >
                    用解析结果填充构造器
                  </Button>
                </div>

                <div className={styles.hint} style={{ marginTop: 16 }}>
                  字段偏移（从 ICMP 报文体的第 0 字节开始）
                </div>
                <FieldTable rows={layout} />
              </Card>
            ) : null}
          </Space>
        </Card>
      </div>

      <Alert
        type="info"
        showIcon
        message="协议与范围说明"
        description={
          <div className={styles.hint}>
            <p>
              ICMPv4 Echo Request（Type 8）与 Echo Reply（Type 0）的 Code 固定为 0； Identifier 与
              Sequence 均为大端 16 位整数，常用于匹配请求和应答。
            </p>
            <p>
              Checksum 按 RFC 1071 对整个 ICMP 报文做反码求和，奇数长度时末字节后补 0x00。
              本工具只构造和解析 ICMP 报文体，不包含 IPv4 头，不发送 ping，也不执行 socket
              或网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default IcmpEchoCodec;
