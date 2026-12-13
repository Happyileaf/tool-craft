'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Radio,
  Space,
  Table,
  message,
} from 'antd';
import { CopyOutlined, SafetyOutlined } from '@ant-design/icons';
import { keccakHashBytes } from './utils/keccak';
import { decodeInput } from './utils/input';
import {
  DEFAULT_TEXT,
  ENCODING_OPTIONS,
  HASH_SPECS,
  type InputEncoding,
} from './constants';
import { copyToClipboard } from '@/lib/utils';
import styles from './index.module.css';

interface HashRow {
  key: string;
  label: string;
  digest: string;
}

/**
 * SHA-3 / Keccak 哈希计算器：本地计算 FIPS 202 的 SHA3-224/256/384/512
 * 与以太坊原始 Keccak-256/512，支持文本/Hex/Base64 三种输入编码。
 * 零依赖纯 TS 实现 Keccak-f[1600]，全程不离开浏览器。
 *
 * @param props - 工具组件属性
 * @returns 哈希计算界面
 */
const Sha3KeccakHash: React.FC<ToolComponentProps> = () => {
  const [raw, setRaw] = React.useState<string>(DEFAULT_TEXT);
  const [encoding, setEncoding] = React.useState<InputEncoding>('text');

  const parsed = React.useMemo(() => {
    try {
      return { bytes: decodeInput(raw, encoding), error: null as string | null };
    } catch (caught) {
      return { bytes: null, error: caught instanceof Error ? caught.message : '输入解析失败' };
    }
  }, [raw, encoding]);

  const rows = React.useMemo<HashRow[]>(() => {
    if (!parsed.bytes) {
      return [];
    }
    return HASH_SPECS.map((spec) => ({
      key: spec.key,
      label: spec.label,
      digest: keccakHashBytes(parsed.bytes!, spec.bits, spec.variant),
    }));
  }, [parsed]);

  /**
   * 复制单条摘要
   */
  const handleCopy = async (digest: string) => {
    await copyToClipboard(digest);
    message.success('已复制摘要');
  };

  const columns = [
    {
      title: '算法',
      dataIndex: 'label',
      key: 'label',
      width: 200,
    },
    {
      title: '摘要（小写 Hex）',
      dataIndex: 'digest',
      key: 'digest',
      render: (digest: string) => (
        <Space>
          <span className={styles.hashOutput}>{digest}</span>
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={() => handleCopy(digest)}
          >
            复制
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card
        className={styles.card}
        title={
          <Space>
            <SafetyOutlined />
            SHA-3 / Keccak 哈希计算器（FIPS 202）
          </Space>
        }
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <div style={{ marginBottom: 4 }}>输入编码</div>
            <Radio.Group
              value={encoding}
              onChange={(event) => setEncoding(event.target.value as InputEncoding)}
              optionType="button"
              buttonStyle="solid"
              options={ENCODING_OPTIONS}
            />
          </div>

          <div>
            <div style={{ marginBottom: 4 }}>待计算输入</div>
            <Input.TextArea
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
              placeholder={
                encoding === 'text'
                  ? '输入任意文本'
                  : encoding === 'hex'
                    ? '如 0xdeadbeef'
                    : '如 YWJj'
              }
              autoSize={{ minRows: 3, maxRows: 10 }}
              spellCheck={false}
              className={styles.mono}
              allowClear
            />
          </div>

          {parsed.error && (
            <Alert type="error" showIcon message="输入非法" description={parsed.error} />
          )}

          {!parsed.error && rows.length > 0 && (
            <>
              <Descriptions bordered column={1} size="small">
                <Descriptions.Item label="输入字节数">
                  {parsed.bytes!.length} 字节
                </Descriptions.Item>
              </Descriptions>
              <Table<HashRow>
                columns={columns}
                dataSource={rows}
                pagination={false}
                size="small"
                rowKey="key"
              />
            </>
          )}

          <div className={styles.hint}>
            SHA-3 是 NIST 在 FIPS 202 中标准化的哈希家族，域分隔填充为 0x06；以太坊等使用的原始
            Keccak 采用 0x01 填充，两者即使位宽相同输出也不同，不可混用。本工具以零依赖纯 TypeScript
            实现 Keccak-f[1600] 置换，所有摘要均在浏览器本地计算，输入不会上传服务器。
          </div>
        </Space>
      </Card>
    </div>
  );
};

export default Sha3KeccakHash;
