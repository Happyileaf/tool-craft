'use client';

import React from 'react';
import { Alert, Button, Card, Input, InputNumber, Radio, Select, Space, Table, Tag, message } from 'antd';
import { CopyOutlined, ReloadOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  TPID_C_TAG,
  TPID_S_TAG,
  decodeQinQ,
  decodeTag,
  encodeQinQ,
  encodeTag,
  getPcpPriorityName,
  locateTagInFrame,
  parseHexBytes,
  toHex,
  type VlanFields,
} from './utils/vlan';
import {
  DEFAULT_FRAME_HEX,
  DEFAULT_HEX,
  DEFAULT_PCP,
  DEFAULT_QINQ_INNER_VID,
  DEFAULT_QINQ_OUTER_VID,
  DEFAULT_DEI,
  DEFAULT_VID,
} from './constants';
import styles from './index.module.css';

type Mode = 'build' | 'parse' | 'qinq' | 'frame';

const TPID_OPTIONS = [
  { label: '0x8100（C-TAG，客户标签）', value: TPID_C_TAG },
  { label: '0x88A8（S-TAG，服务标签）', value: TPID_S_TAG },
  { label: '0x9100（旧厂商 Q-in-Q）', value: 0x9100 },
];

/**
 * 802.1Q VLAN 标签编解码器：支持单层标签构建/解析、QinQ 双层与帧内标签定位，
 * 全部为浏览器本地大端位域运算，不发起任何网络请求
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入（作为解析 hex）
 * @returns VLAN 标签编解码交互界面
 */
const VlanTagCodec: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [mode, setMode] = React.useState<Mode>('build');

  // 单层构建表单
  const [tpid, setTpid] = React.useState<number>(TPID_C_TAG);
  const [pcp, setPcp] = React.useState<number>(DEFAULT_PCP);
  const [dei, setDei] = React.useState<number>(DEFAULT_DEI);
  const [vid, setVid] = React.useState<number>(DEFAULT_VID);

  // QinQ 表单
  const [outerVid, setOuterVid] = React.useState<number>(DEFAULT_QINQ_OUTER_VID);
  const [innerPcp, setInnerPcp] = React.useState<number>(3);
  const [innerDei, setInnerDei] = React.useState<number>(1);
  const [innerVid, setInnerVid] = React.useState<number>(DEFAULT_QINQ_INNER_VID);

  // 解析 / 帧定位输入
  const [hexInput, setHexInput] = React.useState<string>(defaultInput || DEFAULT_HEX);
  const [frameInput, setFrameInput] = React.useState<string>(DEFAULT_FRAME_HEX);

  const buildResult = React.useMemo(() => {
    try {
      const fields: VlanFields = { tpid, pcp, dei, vid };
      return { bytes: encodeTag(fields), fields, error: null as string | null };
    } catch (caught) {
      return { bytes: [] as number[], fields: null, error: caught instanceof Error ? caught.message : '构建失败' };
    }
  }, [tpid, pcp, dei, vid]);

  const qinqResult = React.useMemo(() => {
    try {
      const outer: VlanFields = { tpid: TPID_S_TAG, pcp: 0, dei: 0, vid: outerVid };
      const inner: VlanFields = { tpid: TPID_C_TAG, pcp: innerPcp, dei: innerDei, vid: innerVid };
      return { bytes: encodeQinQ(outer, inner), outer, inner, error: null as string | null };
    } catch (caught) {
      return { bytes: [] as number[], outer: null, inner: null, error: caught instanceof Error ? caught.message : '构建失败' };
    }
  }, [outerVid, innerPcp, innerDei, innerVid]);

  const parseResult = React.useMemo(() => {
    try {
      const bytes = parseHexBytes(hexInput);
      if (bytes.length === 4) {
        return { tags: [decodeTag(bytes)], error: null as string | null };
      }
      if (bytes.length === 8) {
        const { outer, inner } = decodeQinQ(bytes);
        return { tags: [outer, inner], error: null as string | null };
      }
      return { tags: [] as VlanFields[], error: `仅支持 4 字节（单层）或 8 字节（QinQ）输入，当前为 ${bytes.length} 字节` };
    } catch (caught) {
      return { tags: [] as VlanFields[], error: caught instanceof Error ? caught.message : '解析失败' };
    }
  }, [hexInput]);

  const frameResult = React.useMemo(() => {
    try {
      const hit = locateTagInFrame(parseHexBytes(frameInput));
      return { hit, error: null as string | null };
    } catch (caught) {
      return { hit: null, error: caught instanceof Error ? caught.message : '解析失败' };
    }
  }, [frameInput]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制到剪贴板');
  };

  const tagColumns = [
    { title: '字段', dataIndex: 'name', key: 'name' },
    { title: '值', dataIndex: 'value', key: 'value' },
    { title: '说明', dataIndex: 'note', key: 'note' },
  ];

  const tagToRows = (tag: VlanFields, prefix: string) => [
    { key: `${prefix}-tpid`, name: 'TPID', value: `0x${tag.tpid.toString(16).toUpperCase().padStart(4, '0')}`, note: '标签协议标识符' },
    { key: `${prefix}-pcp`, name: 'PCP', value: String(tag.pcp), note: getPcpPriorityName(tag.pcp) },
    { key: `${prefix}-dei`, name: 'DEI', value: String(tag.dei), note: tag.dei ? '丢弃合格（拥塞时优先丢弃）' : '常规帧' },
    { key: `${prefix}-vid`, name: 'VID', value: String(tag.vid), note: 'VLAN 标识符（1–4094）' },
  ];

  return (
    <div className={styles.container}>
      <Card title="802.1Q VLAN 标签编解码器（含 QinQ 双层）">
        <Radio.Group
          value={mode}
          onChange={(event) => setMode(event.target.value as Mode)}
          optionType="button"
          buttonStyle="solid"
          style={{ marginBottom: 16 }}
          options={[
            { label: '构建单层标签', value: 'build' },
            { label: '解析标签', value: 'parse' },
            { label: 'QinQ 双层', value: 'qinq' },
            { label: '帧内定位', value: 'frame' },
          ]}
        />

        {mode === 'build' ? (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <span className={styles.label}>TPID</span>
              <Select
                style={{ width: 240 }}
                value={tpid}
                onChange={setTpid}
                options={TPID_OPTIONS}
              />
              <span className={styles.label}>PCP (0–7)</span>
              <InputNumber min={0} max={7} value={pcp} onChange={(v) => setPcp(Number(v) ?? 0)} />
              <span className={styles.label}>DEI</span>
              <InputNumber min={0} max={1} value={dei} onChange={(v) => setDei(Number(v) ?? 0)} />
              <span className={styles.label}>VID (1–4094)</span>
              <InputNumber min={1} max={4094} value={vid} onChange={(v) => setVid(Number(v) ?? 1)} />
            </Space>
            {buildResult.error ? (
              <Alert type="error" showIcon message={buildResult.error} />
            ) : (
              <>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldName}>标签 HEX</span>
                  <span className={styles.hexOutput}>{toHex(buildResult.bytes)}</span>
                  <Button size="small" icon={<CopyOutlined />} onClick={() => copy(toHex(buildResult.bytes))}>
                    复制
                  </Button>
                </div>
                <Table
                  size="small"
                  pagination={false}
                  columns={tagColumns}
                  dataSource={tagToRows(buildResult.fields as VlanFields, 'single')}
                />
                <div className={styles.bitLayout}>
                  <div className={styles.bitCell} style={{ flex: 4 }}>TPID 16 bit<br />0x{tpid.toString(16).toUpperCase().padStart(4, '0')}</div>
                  <div className={styles.bitCell} style={{ flex: 0.75 }}>PCP<br />{pcp}</div>
                  <div className={styles.bitCell} style={{ flex: 0.25 }}>DEI<br />{dei}</div>
                  <div className={styles.bitCell} style={{ flex: 3 }}>VID 12 bit<br />{vid}</div>
                </div>
              </>
            )}
          </>
        ) : null}

        {mode === 'qinq' ? (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <span className={styles.label}>外层 VID</span>
              <InputNumber min={1} max={4094} value={outerVid} onChange={(v) => setOuterVid(Number(v) ?? 1)} />
              <span className={styles.label}>内层 PCP</span>
              <InputNumber min={0} max={7} value={innerPcp} onChange={(v) => setInnerPcp(Number(v) ?? 0)} />
              <span className={styles.label}>内层 DEI</span>
              <InputNumber min={0} max={1} value={innerDei} onChange={(v) => setInnerDei(Number(v) ?? 0)} />
              <span className={styles.label}>内层 VID</span>
              <InputNumber min={1} max={4094} value={innerVid} onChange={(v) => setInnerVid(Number(v) ?? 1)} />
            </Space>
            {qinqResult.error ? (
              <Alert type="error" showIcon message={qinqResult.error} />
            ) : (
              <>
                <div className={styles.fieldRow}>
                  <span className={styles.fieldName}>8 字节 HEX</span>
                  <span className={styles.hexOutput}>{toHex(qinqResult.bytes)}</span>
                  <Button size="small" icon={<CopyOutlined />} onClick={() => copy(toHex(qinqResult.bytes))}>
                    复制
                  </Button>
                </div>
                <Tag color="blue">外层 S-TAG（TPID 0x88A8）</Tag>
                <Table
                  size="small"
                  pagination={false}
                  columns={tagColumns}
                  dataSource={tagToRows(qinqResult.outer as VlanFields, 'outer')}
                />
                <Tag color="geekblue" style={{ marginTop: 12 }}>内层 C-TAG（TPID 0x8100）</Tag>
                <Table
                  size="small"
                  pagination={false}
                  columns={tagColumns}
                  dataSource={tagToRows(qinqResult.inner as VlanFields, 'inner')}
                />
              </>
            )}
          </>
        ) : null}

        {mode === 'parse' ? (
          <>
            <div className={styles.formColumn}>
              <span className={styles.label}>粘贴 4 字节（单层）或 8 字节（QinQ）标签 HEX</span>
              <Input.TextArea
                className={styles.inputArea}
                value={hexInput}
                onChange={(event) => setHexInput(event.target.value)}
                autoSize={{ minRows: 2, maxRows: 6 }}
              />
            </div>
            <Button icon={<ReloadOutlined />} onClick={() => setHexInput(DEFAULT_HEX)} style={{ marginBottom: 12 }}>
              载入示例
            </Button>
            {parseResult.error ? (
              <Alert type="error" showIcon message={parseResult.error} />
            ) : (
              parseResult.tags.map((tag, index) => (
                <div key={index} style={{ marginBottom: 16 }}>
                  <Tag color={parseResult.tags.length > 1 ? (index === 0 ? 'blue' : 'geekblue') : 'green'}>
                    {parseResult.tags.length > 1 ? (index === 0 ? '外层 S-TAG' : '内层 C-TAG') : '单层标签'}
                  </Tag>
                  <Table
                    size="small"
                    pagination={false}
                    columns={tagColumns}
                    dataSource={tagToRows(tag, `p${index}`)}
                  />
                </div>
              ))
            )}
          </>
        ) : null}

        {mode === 'frame' ? (
          <>
            <div className={styles.formColumn}>
              <span className={styles.label}>粘贴完整以太网帧 HEX（标签位于源 MAC 之后，偏移 12）</span>
              <Input.TextArea
                className={styles.inputArea}
                value={frameInput}
                onChange={(event) => setFrameInput(event.target.value)}
                autoSize={{ minRows: 3, maxRows: 8 }}
              />
            </div>
            <Button icon={<ReloadOutlined />} onClick={() => setFrameInput(DEFAULT_FRAME_HEX)} style={{ marginBottom: 12 }}>
              载入示例
            </Button>
            {frameResult.error ? (
              <Alert type="error" showIcon message={frameResult.error} />
            ) : frameResult.hit === null ? (
              <Alert type="warning" showIcon message="未检测到 VLAN 标签（偏移 12 处不是已知 TPID 0x8100/0x88A8/0x9100）" />
            ) : (
              <>
                <Alert
                  type="success"
                  showIcon
                  message={`在偏移 ${frameResult.hit.offset} 检测到${frameResult.hit.layers === 'double' ? ' QinQ 双层' : '单层'}标签，标签后 EtherType = 0x${frameResult.hit.nextEtherType
                    .toString(16)
                    .toUpperCase()
                    .padStart(4, '0')}`}
                  style={{ marginBottom: 12 }}
                />
                {frameResult.hit.tags.map((tag, index) => (
                  <Table
                    key={index}
                    size="small"
                    pagination={false}
                    style={{ marginBottom: 12 }}
                    columns={tagColumns}
                    dataSource={tagToRows(tag, `f${index}`)}
                  />
                ))}
              </>
            )}
          </>
        ) : null}
      </Card>

      <p className={styles.hint}>
        802.1Q 标签固定 4 字节：TPID（0x8100）+ TCI，TCI 由 3 bit PCP、1 bit DEI、12 bit VID 组成；VID 0 与 4095 为保留值。
        QinQ 在客户帧外再封装一层 S-TAG（TPID 0x88A8）。所有运算均在浏览器本地完成，帧数据不上传。
      </p>
    </div>
  );
};

export default VlanTagCodec;
