'use client'

import React from 'react'
import type { ToolComponentProps } from '../loaders'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd'
import { CopyOutlined } from '@ant-design/icons'
import { copyToClipboard } from '@/lib/utils'
import {
  DEFAULT_BUILD_FIELDS,
  DEFAULT_FRAME_HEX,
  DEFAULT_PARSE_HEX,
  DEFAULT_QINQ_FIELDS,
  PCP_PRIORITY_LABELS,
  VLAN_TPID,
  type ParsedVlanTag,
  type VlanTagFields,
} from './constants'
import {
  buildQinQ,
  buildTag,
  bytesToHex,
  formatHex16,
  hexToBytes,
  locateTagsInFrame,
  parseQinQ,
  parseTag,
  type QinQResult,
  type Result,
} from './utils/vlan'
import styles from './index.module.css'

type Mode = 'build' | 'parse' | 'qinq' | 'frame'

const TPID_OPTIONS = [
  { value: VLAN_TPID.C_TAG, label: '0x8100 — C-TAG（标准 802.1Q / QinQ 内层）' },
  { value: VLAN_TPID.S_TAG, label: '0x88A8 — S-TAG（QinQ 外层 802.1ad）' },
  { value: VLAN_TPID.QINQ_OLD, label: '0x9100 — 旧设备 QinQ' },
]

/** 渲染一个结果对象的错误或成功内容 */
function ResultAlert<T>({
  result,
  render,
}: {
  result: Result<T> | null
  render: (data: T) => React.ReactNode
}): React.ReactElement {
  if (result === null) {
    return <Alert type="info" showIcon message="填写输入后实时计算" />
  }
  if (!result.ok) {
    return <Alert type="error" showIcon message={result.error} />
  }
  return <>{render(result.data)}</>
}
/** 单标签字段位布局示意条 */
function BitLayout({
  tpid,
  pcp,
  dei,
  vid,
  tci,
}: {
  tpid: number
  pcp: number
  dei: number
  vid: number
  tci: number
}): React.ReactElement {
  return (
    <div className={styles.bitLayout}>
      <div className={`${styles.bitCell} ${styles.tpid}`}>
        <span className={styles.bitLabel}>TPID (16b)</span>
        <span className={styles.bitValue}>{formatHex16(tpid)}</span>
      </div>
      <div className={`${styles.bitCell} ${styles.pcp}`}>
        <span className={styles.bitLabel}>PCP (3b)</span>
        <span className={styles.bitValue}>{pcp}</span>
      </div>
      <div className={`${styles.bitCell} ${styles.dei}`}>
        <span className={styles.bitLabel}>DEI (1b)</span>
        <span className={styles.bitValue}>{dei}</span>
      </div>
      <div className={`${styles.bitCell} ${styles.vid}`}>
        <span className={styles.bitLabel}>VID (12b) / TCI={formatHex16(tci)}</span>
        <span className={styles.bitValue}>{vid}</span>
      </div>
    </div>
  )
}

/**
 * 802.1Q VLAN 标签（含 QinQ 双层）编解码与字段解析器。
 * 提供标签构建、单标签解析、QinQ 双层拼装与以太网帧内标签定位四种模式，
 * 所有位运算均在浏览器本地完成。
 *
 * @returns VLAN 编解码交互界面
 */
const Vlan8021qCodec: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<Mode>('build')
  const [fields, setFields] = React.useState<VlanTagFields>(DEFAULT_BUILD_FIELDS)
  const [qinqOuter, setQinqOuter] = React.useState<VlanTagFields>({ ...DEFAULT_QINQ_FIELDS.outer })
  const [qinqInner, setQinqInner] = React.useState<VlanTagFields>({ ...DEFAULT_QINQ_FIELDS.inner })
  const [parseHex, setParseHex] = React.useState<string>(DEFAULT_PARSE_HEX)
  const [frameHex, setFrameHex] = React.useState<string>(DEFAULT_FRAME_HEX)

  const buildResult = React.useMemo(() => buildTag(fields), [fields])

  const parseResult = React.useMemo<Result<ParsedVlanTag | QinQResult> | null>(() => {
    const bytes = hexToBytes(parseHex)
    if (!bytes.ok) {
      return bytes
    }
    if (bytes.data.length === 8) {
      return parseQinQ(bytes.data)
    }
    return parseTag(bytes.data)
  }, [parseHex])

  const qinqResult = React.useMemo(() => buildQinQ(qinqOuter, qinqInner), [qinqOuter, qinqInner])

  const frameResult = React.useMemo(() => {
    const bytes = hexToBytes(frameHex)
    if (!bytes.ok) {
      return bytes
    }
    return locateTagsInFrame(bytes.data)
  }, [frameHex])

  const copyHex = async (hex: string): Promise<void> => {
    await copyToClipboard(hex)
    message.success('Hex 已复制')
  }

  const fieldEditor = (
    value: VlanTagFields,
    onChange: (next: VlanTagFields) => void,
    tpidDisabled?: boolean,
  ): React.ReactElement => (
    <div className={styles.fieldGrid}>
      <div>
        <label>PCP（0–7）</label>
        <InputNumber
          min={0}
          max={7}
          value={value.pcp}
          style={{ width: '100%' }}
          onChange={(pcp) => onChange({ ...value, pcp: Number(pcp ?? 0) })}
        />
      </div>
      <div>
        <label>DEI（0/1）</label>
        <InputNumber
          min={0}
          max={1}
          value={value.dei}
          style={{ width: '100%' }}
          onChange={(dei) => onChange({ ...value, dei: Number(dei ?? 0) })}
        />
      </div>
      <div>
        <label>VID（1–4094）</label>
        <InputNumber
          min={1}
          max={4094}
          value={value.vid}
          style={{ width: '100%' }}
          onChange={(vid) => onChange({ ...value, vid: Number(vid ?? 1) })}
        />
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <label>TPID</label>
        <Select
          options={TPID_OPTIONS}
          disabled={tpidDisabled}
          value={value.tpid ?? VLAN_TPID.C_TAG}
          style={{ width: '100%' }}
          onChange={(tpid) => onChange({ ...value, tpid })}
        />
      </div>
    </div>
  )

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as Mode)}
        optionType="button"
        buttonStyle="solid"
        options={[
          { value: 'build', label: '构建单标签' },
          { value: 'parse', label: '解析标签' },
          { value: 'qinq', label: 'QinQ 双层' },
          { value: 'frame', label: '帧内定位' },
        ]}
      />

      {mode === 'build' && (
        <div className={styles.panels}>
          <Card className={styles.card} title="字段输入">
            {fieldEditor(fields, setFields)}
            <Alert
              style={{ marginTop: 12 }}
              type="info"
              showIcon
              message={`TCI = PCP<<13 | DEI<<12 | VID = ${formatHex16(
                ((fields.pcp & 7) << 13) | ((fields.dei & 1) << 12) | (fields.vid & 0xfff),
              )}`}
            />
          </Card>
          <Card className={styles.card} title="4 字节标签（大端）">
            <ResultAlert
              result={buildResult}
              render={(bytes) => {
                const parsed = parseTag(bytes)
                return (
                  <>
                    <Space align="start">
                      <pre className={styles.hexBox}>{bytesToHex(bytes)}</pre>
                      <Button icon={<CopyOutlined />} onClick={() => copyHex(bytesToHex(bytes))}>
                        复制
                      </Button>
                    </Space>
                    {parsed.ok && (
                      <BitLayout
                        tpid={parsed.data.tpid}
                        pcp={parsed.data.pcp}
                        dei={parsed.data.dei}
                        vid={parsed.data.vid}
                        tci={parsed.data.tci}
                      />
                    )}
                  </>
                )
              }}
            />
          </Card>
        </div>
      )}

      {mode === 'parse' && (
        <div className={styles.panels}>
          <Card className={styles.card} title="标签 Hex（4 字节单标签，或 8 字节 QinQ）">
            <Input.TextArea
              value={parseHex}
              onChange={(event) => setParseHex(event.target.value)}
              autoSize={{ minRows: 3, maxRows: 8 }}
              spellCheck={false}
              placeholder="如：81 00 A0 64"
            />
          </Card>
          <Card className={styles.card} title="解析结果">
            <ResultAlert
              result={parseResult}
              render={(data) => {
                if ('outer' in data) {
                  const qinq = data as QinQResult
                  return (
                    <Space direction="vertical" style={{ width: '100%' }}>
                      {(['outer', 'inner'] as const).map((layer) => {
                        const tag = qinq[layer]
                        return (
                          <div key={layer} className={styles.tagBlock}>
                            <div className={styles.tagTitle}>
                              {layer === 'outer' ? '外层 S-TAG' : '内层 C-TAG'}{' '}
                              <Tag color="blue">{formatHex16(tag.tpid)}</Tag>
                            </div>
                            <Descriptions size="small" column={2}>
                              <Descriptions.Item label="PCP">{tag.pcp}</Descriptions.Item>
                              <Descriptions.Item label="DEI">{tag.dei}</Descriptions.Item>
                              <Descriptions.Item label="VID">{tag.vid}</Descriptions.Item>
                              <Descriptions.Item label="TCI">
                                {formatHex16(tag.tci)}
                              </Descriptions.Item>
                            </Descriptions>
                          </div>
                        )
                      })}
                    </Space>
                  )
                }
                const tag = data as ParsedVlanTag
                return (
                  <>
                    <Descriptions size="small" column={2} bordered>
                      <Descriptions.Item label="TPID">{formatHex16(tag.tpid)}</Descriptions.Item>
                      <Descriptions.Item label="TCI">{formatHex16(tag.tci)}</Descriptions.Item>
                      <Descriptions.Item label="PCP">{tag.pcp}</Descriptions.Item>
                      <Descriptions.Item label="DEI">{tag.dei}</Descriptions.Item>
                      <Descriptions.Item label="VID" span={2}>
                        {tag.vid}
                      </Descriptions.Item>
                    </Descriptions>
                    <BitLayout
                      tpid={tag.tpid}
                      pcp={tag.pcp}
                      dei={tag.dei}
                      vid={tag.vid}
                      tci={tag.tci}
                    />
                    <Alert
                      style={{ marginTop: 12 }}
                      type="success"
                      showIcon
                      message={PCP_PRIORITY_LABELS[tag.pcp]}
                    />
                  </>
                )
              }}
            />
          </Card>
        </div>
      )}

      {mode === 'qinq' && (
        <div className={styles.panels}>
          <Card className={styles.card} title="双层字段">
            <div className={styles.tagTitle}>外层 S-TAG（TPID 0x88A8）</div>
            {fieldEditor(qinqOuter, setQinqOuter, true)}
            <div className={styles.tagTitle} style={{ marginTop: 16 }}>
              内层 C-TAG（TPID 0x8100）
            </div>
            {fieldEditor(qinqInner, setQinqInner, true)}
          </Card>
          <Card className={styles.card} title="8 字节 QinQ 标签">
            <ResultAlert
              result={qinqResult}
              render={(data) => (
                <>
                  <Space align="start">
                    <pre className={styles.hexBox}>{bytesToHex(data.bytes)}</pre>
                    <Button icon={<CopyOutlined />} onClick={() => copyHex(bytesToHex(data.bytes))}>
                      复制
                    </Button>
                  </Space>
                  <Descriptions size="small" column={2} bordered style={{ marginTop: 12 }}>
                    <Descriptions.Item label="外层 VID">{data.outer.vid}</Descriptions.Item>
                    <Descriptions.Item label="内层 VID">{data.inner.vid}</Descriptions.Item>
                    <Descriptions.Item label="外层 TPID">
                      {formatHex16(data.outer.tpid)}
                    </Descriptions.Item>
                    <Descriptions.Item label="内层 TPID">
                      {formatHex16(data.inner.tpid)}
                    </Descriptions.Item>
                  </Descriptions>
                </>
              )}
            />
          </Card>
        </div>
      )}

      {mode === 'frame' && (
        <div className={styles.panels}>
          <Card className={styles.card} title="以太网帧 Hex（目的 MAC + 源 MAC 后定位标签）">
            <Input.TextArea
              value={frameHex}
              onChange={(event) => setFrameHex(event.target.value)}
              autoSize={{ minRows: 4, maxRows: 12 }}
              spellCheck={false}
            />
          </Card>
          <Card className={styles.card} title="标签定位结果">
            <ResultAlert
              result={frameResult}
              render={(data) => (
                <>
                  <Descriptions size="small" column={2} bordered>
                    <Descriptions.Item label="标签起始偏移">{data.offset} 字节</Descriptions.Item>
                    <Descriptions.Item label="标签层数">
                      <Tag color={data.layers === 2 ? 'purple' : 'blue'}>
                        {data.layers === 2 ? 'QinQ 双层' : '单标签'}
                      </Tag>
                    </Descriptions.Item>
                    <Descriptions.Item label="标签后 EtherType" span={2}>
                      {formatHex16(data.followingEtherType)}
                    </Descriptions.Item>
                  </Descriptions>
                  <Table
                    style={{ marginTop: 12 }}
                    size="small"
                    pagination={false}
                    rowKey={(record) => `${record.tpid}-${record.vid}`}
                    dataSource={data.tags}
                    columns={[
                      {
                        title: 'TPID',
                        dataIndex: 'tpid',
                        render: (value: number) => formatHex16(value),
                      },
                      { title: 'PCP', dataIndex: 'pcp' },
                      { title: 'DEI', dataIndex: 'dei' },
                      { title: 'VID', dataIndex: 'vid' },
                      {
                        title: '802.1p 等级',
                        dataIndex: 'pcp',
                        render: (pcp: number) => PCP_PRIORITY_LABELS[pcp],
                      },
                    ]}
                  />
                </>
              )}
            />
          </Card>
        </div>
      )}
    </div>
  )
}

export default Vlan8021qCodec
