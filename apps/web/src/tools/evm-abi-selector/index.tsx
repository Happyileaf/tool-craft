'use client';

import React from 'react';
import { Alert, Button, Card, Descriptions, Input, Radio, Space, Table, Tag, message } from 'antd';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_ABI, DEFAULT_SINGLE_SIGNATURE, KIND_OPTIONS, type AbiMode, type SignatureKind } from './constants';
import {
  computeFromRawSignature,
  matchSelector,
  parseAbi,
  type SignatureResult,
} from './utils/abi';
import styles from './index.module.css';

const KIND_COLOR: Record<SignatureKind, string> = {
  function: 'blue',
  event: 'magenta',
  error: 'red',
};

/**
 * EVM ABI 选择器 / Topic0 计算器：单签名规范化与哈希、ABI JSON 批量生成、selector 反查，全部本地计算。
 */
const EvmAbiSelector: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<AbiMode>('single');
  const [kind, setKind] = React.useState<SignatureKind>('function');
  const [singleInput, setSingleInput] = React.useState(DEFAULT_SINGLE_SIGNATURE);
  const [abiInput, setAbiInput] = React.useState(DEFAULT_ABI);
  const [lookupInput, setLookupInput] = React.useState('0xa9059cbb');

  const single = React.useMemo(() => {
    try {
      return { result: computeFromRawSignature(singleInput, kind), error: null as string | null };
    } catch (caught) {
      return { result: null, error: caught instanceof Error ? caught.message : '计算失败' };
    }
  }, [singleInput, kind]);

  const abiResults = React.useMemo<{ data: SignatureResult[]; error: string | null }>(() => {
    try {
      return { data: parseAbi(abiInput), error: null };
    } catch (caught) {
      return { data: [], error: caught instanceof Error ? caught.message : 'ABI 解析失败' };
    }
  }, [abiInput]);

  const lookup = React.useMemo(() => {
    if (lookupInput.trim() === '') {
      return { matched: undefined, error: '请输入要反查的 selector（0x + 8 位 hex）' };
    }
    if (!/^(0x)?[0-9a-fA-F]{8}$/.test(lookupInput.trim())) {
      return { matched: undefined, error: 'selector 格式非法，应为 0x 加 8 位十六进制（4 字节）' };
    }
    if (abiResults.error) {
      return { matched: undefined, error: `请先保证下方 ABI JSON 合法：${abiResults.error}` };
    }
    return { matched: matchSelector(abiResults.data, lookupInput), error: null as string | null };
  }, [lookupInput, abiResults]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制');
  };

  const resultColumns = [
    { title: '类型', dataIndex: 'kind', width: 100, render: (value: SignatureKind) => <Tag color={KIND_COLOR[value]}>{value}</Tag> },
    { title: 'Canonical Signature', dataIndex: 'canonicalSignature', render: (value: string) => <span className={styles.mono}>{value}</span> },
    {
      title: 'Selector / Topic0',
      render: (_: unknown, record: SignatureResult) => {
        const value = record.selector ?? record.topic0 ?? '';
        return (
          <Space>
            <span className={styles.mono}>{value}</span>
            <Button size="small" type="link" onClick={() => copy(value)}>
              复制
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as AbiMode)}
        optionType="button"
        buttonStyle="solid"
        options={[
          { label: '单签名计算', value: 'single' },
          { label: 'ABI JSON 批量', value: 'abi-json' },
          { label: 'Selector 反查', value: 'lookup' },
        ]}
      />

      {mode === 'single' && (
        <Card title="单签名 → Selector / Topic0">
          <span className={styles.label}>条目类型</span>
          <Radio.Group
            value={kind}
            onChange={(event) => setKind(event.target.value as SignatureKind)}
            options={KIND_OPTIONS}
            optionType="default"
            style={{ marginBottom: 12 }}
          />
          <span className={styles.label}>输入签名（可含参数名、空格、calldata/memory/storage，自动规范化）</span>
          <Input
            value={singleInput}
            onChange={(event) => setSingleInput(event.target.value)}
            className={styles.mono}
            placeholder="例如 transfer(address from, uint256 amount)"
          />
          {single.error || !single.result ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法计算" description={single.error} />
          ) : (
            <Descriptions style={{ marginTop: 14 }} size="small" column={1} bordered>
              <Descriptions.Item label="Canonical Signature">
                <Space>
                  <span className={styles.mono}>{single.result.canonicalSignature}</span>
                  <Button size="small" type="link" onClick={() => copy(single.result!.canonicalSignature)}>
                    复制
                  </Button>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="keccak-256 全摘要">
                <span className={styles.hashValue}>{single.result.hash32}</span>
              </Descriptions.Item>
              <Descriptions.Item label={kind === 'event' ? 'Topic0（32 字节）' : 'Selector（前 4 字节）'}>
                <Space>
                  <span className={styles.hashValue}>{single.result.selector ?? single.result.topic0}</span>
                  <Button
                    size="small"
                    type="link"
                    onClick={() => copy(single.result!.selector ?? single.result!.topic0 ?? '')}
                  >
                    复制
                  </Button>
                </Space>
              </Descriptions.Item>
            </Descriptions>
          )}
        </Card>
      )}

      {mode === 'abi-json' && (
        <Card title="ABI JSON 批量生成">
          <span className={styles.label}>粘贴合约 ABI 数组（自动排除 constructor/receive/fallback）</span>
          <Input.TextArea
            value={abiInput}
            onChange={(event) => setAbiInput(event.target.value)}
            className={styles.textarea}
            rows={14}
          />
          {abiResults.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="解析失败" description={abiResults.error} />
          ) : (
            <Table
              style={{ marginTop: 14 }}
              size="small"
              rowKey={(record) => `${record.kind}-${record.canonicalSignature}`}
              pagination={false}
              columns={resultColumns}
              dataSource={abiResults.data}
            />
          )}
        </Card>
      )}

      {mode === 'lookup' && (
        <Card title="Selector 反查 canonical signature">
          <span className={styles.label}>输入 4 字节 selector</span>
          <Input
            value={lookupInput}
            onChange={(event) => setLookupInput(event.target.value)}
            className={styles.mono}
            style={{ width: 320 }}
            placeholder="例如 0xa9059cbb"
          />
          {lookup.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法反查" description={lookup.error} />
          ) : lookup.matched ? (
            <Descriptions style={{ marginTop: 14 }} size="small" column={1} bordered>
              <Descriptions.Item label="匹配类型">
                <Tag color={KIND_COLOR[lookup.matched.kind]}>{lookup.matched.kind}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Canonical Signature">
                <span className={styles.mono}>{lookup.matched.canonicalSignature}</span>
              </Descriptions.Item>
            </Descriptions>
          ) : (
            <Alert
              style={{ marginTop: 14 }}
              type="warning"
              showIcon
              message="当前 ABI 中没有匹配该 selector 的条目"
            />
          )}
        </Card>
      )}

      <Alert
        type="info"
        showIcon
        message="计算规则"
        description={
          <div className={styles.hint}>
            <p>
              先把签名规范化为 name(type1,type2,...)：剔除参数名、空格与 calldata/memory/storage 关键字，tuple 递归展开为
              (t1,t2,...) 并保留数组后缀；再对其 UTF-8 字节做 keccak-256。函数与自定义 error 取摘要前 4 字节作为
              selector，事件取完整 32 字节作为 Topic0。
            </p>
            <p>
              固定向量：transfer(address,uint256) → 0xa9059cbb；Transfer(address,address,uint256) →
              0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef。哈希与解析全部在本机浏览器完成，零网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default EvmAbiSelector;
