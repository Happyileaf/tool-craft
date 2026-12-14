'use client'

import React from 'react'
import type { ToolComponentProps } from '../loaders'
import { Alert, Button, Card, Descriptions, Input, Radio, Space, Table, Tag, message } from 'antd'
import { CopyOutlined } from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import { DEFAULT_ABI_JSON, DEFAULT_SIGNATURE, KIND_LABELS, type AbiEntry } from './constants'
import { computeFromAbiJson, computeFromSignature, matchSelector } from './utils/abi'
import styles from './index.module.css'

type Mode = 'signature' | 'abi'
type SignatureKind = 'function' | 'event' | 'error'

/**
 * EVM ABI 函数选择器与事件 Topic0 计算器。
 * 单条签名模式计算 selector / Topic0 与全摘要；ABI JSON 模式批量产出表格，
 * 并支持在本批结果内按 4 字节 selector 反向匹配签名。全部本地计算，复用零依赖 keccak-256。
 *
 * @returns ABI 选择器计算交互界面
 */
const EvmAbiSelector: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<Mode>('signature')
  const [signature, setSignature] = React.useState<string>(DEFAULT_SIGNATURE)
  const [signatureKind, setSignatureKind] = React.useState<SignatureKind>('function')
  const [abiJson, setAbiJson] = React.useState<string>(DEFAULT_ABI_JSON)
  const [lookupInput, setLookupInput] = React.useState<string>('0xa9059cbb')

  const signatureResult = React.useMemo(
    () => computeFromSignature(signature, signatureKind),
    [signature, signatureKind],
  )

  const abiResult = React.useMemo(() => computeFromAbiJson(abiJson), [abiJson])

  const entries: AbiEntry[] = abiResult.ok ? abiResult.data : []

  const lookupHit = React.useMemo(() => {
    if (lookupInput.trim() === '') {
      return null
    }
    return matchSelector(lookupInput, entries)
  }, [lookupInput, entries])

  const copy = async (value: string): Promise<void> => {
    await copyToClipboard(value)
    message.success('已复制')
  }

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as Mode)}
        optionType="button"
        buttonStyle="solid"
        options={[
          { value: 'signature', label: '单条签名' },
          { value: 'abi', label: 'ABI JSON 批量' },
        ]}
      />

      {mode === 'signature' && (
        <div className={styles.panels}>
          <Card className={styles.card} title="Solidity 风格签名（可含参数名与空格）">
            <Radio.Group
              value={signatureKind}
              onChange={(event) => setSignatureKind(event.target.value as SignatureKind)}
              optionType="button"
              size="small"
              style={{ marginBottom: 12 }}
              options={[
                { value: 'function', label: '函数 Function' },
                { value: 'event', label: '事件 Event' },
                { value: 'error', label: '自定义错误 Error' },
              ]}
            />
            <Input.TextArea
              value={signature}
              onChange={(event) => setSignature(event.target.value)}
              autoSize={{ minRows: 3, maxRows: 8 }}
              spellCheck={false}
              placeholder="如：transfer(address,uint256)"
            />
          </Card>
          <Card className={styles.card} title="计算结果">
            {!signatureResult.ok ? (
              <Alert type="error" showIcon message={signatureResult.error} />
            ) : (
              <>
                <Descriptions size="small" column={1} bordered>
                  <Descriptions.Item label="规范签名">
                    <Space>
                      <code>{signatureResult.data.canonicalSignature}</code>
                      <Button
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={() =>
                          copy(signatureResult.ok ? signatureResult.data.canonicalSignature : '')
                        }
                      />
                    </Space>
                  </Descriptions.Item>
                </Descriptions>
                <span className={styles.label} style={{ marginTop: 12 }}>
                  keccak-256 全摘要
                </span>
                <div className={styles.row}>
                  <pre className={styles.hexLine} style={{ flex: 1 }}>
                    {signatureResult.data.hash32}
                  </pre>
                  <Button
                    icon={<CopyOutlined />}
                    onClick={() => copy(signatureResult.data.hash32)}
                  />
                </div>
                {signatureResult.data.selector && (
                  <>
                    <span className={styles.label} style={{ marginTop: 12 }}>
                      函数选择器 Selector（前 4 字节）
                    </span>
                    <div className={styles.row}>
                      <pre className={styles.hexLine} style={{ flex: 1 }}>
                        {signatureResult.data.selector}
                      </pre>
                      <Button
                        type="primary"
                        icon={<CopyOutlined />}
                        onClick={() => copy(signatureResult.data.selector ?? '')}
                      />
                    </div>
                  </>
                )}
                {signatureResult.data.topic0 && (
                  <>
                    <span className={styles.label} style={{ marginTop: 12 }}>
                      事件 Topic0（完整 32 字节）
                    </span>
                    <div className={styles.row}>
                      <pre className={styles.hexLine} style={{ flex: 1 }}>
                        {signatureResult.data.topic0}
                      </pre>
                      <Button
                        type="primary"
                        icon={<CopyOutlined />}
                        onClick={() => copy(signatureResult.data.topic0 ?? '')}
                      />
                    </div>
                  </>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {mode === 'abi' && (
        <>
          <div className={styles.panels}>
            <Card
              className={styles.card}
              title="ABI JSON（函数 / 事件 / 错误 / receive / fallback）"
            >
              <Input.TextArea
                value={abiJson}
                onChange={(event) => setAbiJson(event.target.value)}
                autoSize={{ minRows: 12, maxRows: 22 }}
                spellCheck={false}
                style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 12 }}
              />
            </Card>
            <Card className={styles.card} title="批量计算结果">
              {!abiResult.ok ? (
                <Alert type="error" showIcon message={abiResult.error} />
              ) : (
                <Table
                  size="small"
                  pagination={false}
                  scroll={{ x: true }}
                  rowKey={(record) => `${record.kind}-${record.canonicalSignature}`}
                  dataSource={abiResult.data}
                  columns={[
                    {
                      title: '类型',
                      dataIndex: 'kindLabel',
                      width: 120,
                      render: (label: string, record) => (
                        <Tag
                          color={
                            record.kind === 'event'
                              ? 'purple'
                              : record.kind === 'error'
                                ? 'orange'
                                : record.kind === 'function'
                                  ? 'blue'
                                  : 'default'
                          }
                        >
                          {label}
                        </Tag>
                      ),
                    },
                    {
                      title: '规范签名',
                      dataIndex: 'canonicalSignature',
                      render: (value: string) => value || '—（无签名）',
                    },
                    {
                      title: 'Selector / Topic0',
                      key: 'hash',
                      render: (_: unknown, record: AbiEntry) => {
                        const value = record.selector ?? record.topic0 ?? '—'
                        return (
                          <Space>
                            <code style={{ fontSize: 12 }}>{value}</code>
                            {value !== '—' && (
                              <Button
                                size="small"
                                icon={<CopyOutlined />}
                                onClick={() => copy(value)}
                              />
                            )}
                          </Space>
                        )
                      },
                    },
                  ]}
                />
              )}
            </Card>
          </div>
          <Card title="Selector 反向匹配（仅在本批 ABI 结果内查找）">
            <Space.Compact style={{ width: '100%' }}>
              <Input
                value={lookupInput}
                onChange={(event) => setLookupInput(event.target.value)}
                placeholder="粘贴 4 字节 selector，如 0xa9059cbb"
                spellCheck={false}
              />
            </Space.Compact>
            <div style={{ marginTop: 12 }}>
              {lookupInput.trim() === '' ? (
                <Alert type="info" showIcon message="输入 selector 后实时匹配" />
              ) : lookupHit ? (
                <Alert
                  type="success"
                  showIcon
                  message={
                    <span>
                      命中 <Tag color="blue">{KIND_LABELS[lookupHit.kind]}</Tag>
                      <code>{lookupHit.canonicalSignature}</code>
                    </span>
                  }
                />
              ) : (
                <Alert type="warning" showIcon message="本批 ABI 结果中未找到匹配的签名" />
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

export default EvmAbiSelector
