'use client';

import React from 'react';
import { Alert, Button, Card, Descriptions, Input, InputNumber, Radio, Select, Space, Table, Tag, message } from 'antd';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_DECODE_INPUT, DEFAULT_FRAME_INPUT, TPID_OPTIONS, type VlanMode } from './constants';
import {
  PCP_PRIORITIES,
  TPID_CTAG,
  TPID_STAG,
  buildQinq,
  buildVlanTag,
  decodeQinq,
  decodeVlanTag,
  formatHexSpaced,
  hexToBytes,
  locateTagsInFrame,
} from './utils/vlan';
import styles from './index.module.css';

const hex16 = (value: number): string => `0x${value.toString(16).padStart(4, '0').toUpperCase()}`;

/**
 * 802.1Q VLAN 标签编解码器：单层构建/解析、QinQ 双层拼装与帧内标签定位，全部本地计算。
 */
const VlanTagCodec: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<VlanMode>('build');

  // 单层构建字段
  const [tpid, setTpid] = React.useState<number>(TPID_CTAG);
  const [pcp, setPcp] = React.useState<number>(5);
  const [dei, setDei] = React.useState<number>(0);
  const [vid, setVid] = React.useState<number>(100);

  // QinQ 字段
  const [outerVid, setOuterVid] = React.useState<number>(20);
  const [innerPcp, setInnerPcp] = React.useState<number>(3);
  const [innerDei, setInnerDei] = React.useState<number>(1);
  const [innerVid, setInnerVid] = React.useState<number>(300);

  const [decodeInput, setDecodeInput] = React.useState(DEFAULT_DECODE_INPUT);
  const [frameInput, setFrameInput] = React.useState(DEFAULT_FRAME_INPUT);

  const built = React.useMemo(() => {
    try {
      return { tag: buildVlanTag({ tpid, pcp, dei, vid }), error: null as string | null };
    } catch (caught) {
      return { tag: null, error: caught instanceof Error ? caught.message : '构建失败' };
    }
  }, [tpid, pcp, dei, vid]);

  const decoded = React.useMemo(() => {
    try {
      return { tag: decodeVlanTag(decodeInput), error: null as string | null };
    } catch (caught) {
      return { tag: null, error: caught instanceof Error ? caught.message : '解析失败' };
    }
  }, [decodeInput]);

  const qinq = React.useMemo(() => {
    try {
      const result = buildQinq(
        { tpid: TPID_STAG, pcp: 0, dei: 0, vid: outerVid },
        { tpid: TPID_CTAG, pcp: innerPcp, dei: innerDei, vid: innerVid },
      );
      // 再解析回两层，验证往返
      return { result, back: decodeQinq(result.hex), error: null as string | null };
    } catch (caught) {
      return { result: null, back: null, error: caught instanceof Error ? caught.message : 'QinQ 处理失败' };
    }
  }, [outerVid, innerPcp, innerDei, innerVid]);

  const frame = React.useMemo(() => {
    try {
      return { location: locateTagsInFrame(frameInput), error: null as string | null };
    } catch (caught) {
      return { location: null, error: caught instanceof Error ? caught.message : '帧定位失败' };
    }
  }, [frameInput]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制');
  };

  const fieldNumberStyle = { width: 120 };

  const tagDescriptions = (title: string, tag: NonNullable<typeof built.tag>) => (
    <Descriptions style={{ marginTop: 14 }} size="small" column={1} bordered title={title}>
      <Descriptions.Item label="标签 hex（4 字节）">
        <Space>
          <span className={styles.hexValue}>{formatHexSpaced(hexToBytes(tag.hex)).toUpperCase()}</span>
          <Button size="small" type="link" onClick={() => copy(tag.hex.toUpperCase())}>
            复制
          </Button>
        </Space>
      </Descriptions.Item>
      <Descriptions.Item label="TPID">{hex16(tag.tpid)}</Descriptions.Item>
      <Descriptions.Item label="TCI">{hex16(tag.tci)}</Descriptions.Item>
      <Descriptions.Item label="PCP / DEI / VID">
        {tag.pcp} / {tag.dei} / {tag.vid}
      </Descriptions.Item>
      <Descriptions.Item label="802.1p 等级">
        <Tag color="blue">{tag.pcpAcronym}</Tag>
        {tag.pcpName}
      </Descriptions.Item>
    </Descriptions>
  );

  const frameColumns = [
    { title: '层', dataIndex: 'layer', width: 80, render: (value: number) => `#${value}` },
    { title: 'TPID', dataIndex: 'tpid', render: (value: number) => <span className={styles.mono}>{hex16(value)}</span> },
    { title: 'PCP', dataIndex: 'pcp' },
    { title: 'DEI', dataIndex: 'dei' },
    { title: 'VID', dataIndex: 'vid' },
    { title: '类型', dataIndex: 'isSTag', render: (value: boolean) => (value ? <Tag color="purple">S-TAG</Tag> : <Tag>C-TAG</Tag>) },
  ];

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as VlanMode)}
        optionType="button"
        buttonStyle="solid"
        options={[
          { label: '单层构建', value: 'build' },
          { label: '单层解析', value: 'decode' },
          { label: 'QinQ 双层', value: 'qinq' },
          { label: '帧内定位', value: 'frame' },
        ]}
      />

      {mode === 'build' && (
        <Card title="构建单层 802.1Q 标签">
          <Space wrap align="end">
            <div>
              <span className={styles.label}>TPID</span>
              <Select value={tpid} onChange={setTpid} style={{ width: 280 }} options={TPID_OPTIONS} />
            </div>
            <div>
              <span className={styles.label}>PCP (0–7)</span>
              <InputNumber min={0} max={7} value={pcp} onChange={(value) => setPcp(value ?? 0)} style={fieldNumberStyle} />
            </div>
            <div>
              <span className={styles.label}>DEI (0/1)</span>
              <InputNumber min={0} max={1} value={dei} onChange={(value) => setDei(value ?? 0)} style={fieldNumberStyle} />
            </div>
            <div>
              <span className={styles.label}>VID (1–4094)</span>
              <InputNumber min={1} max={4094} value={vid} onChange={(value) => setVid(value ?? 1)} style={fieldNumberStyle} />
            </div>
          </Space>
          {built.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法构建" description={built.error} />
          ) : (
            built.tag && tagDescriptions('构建结果', built.tag)
          )}
        </Card>
      )}

      {mode === 'decode' && (
        <Card title="解析单层标签 hex">
          <span className={styles.label}>4 字节标签 hex（自动归一 0x、空格、冒号）</span>
          <Input
            value={decodeInput}
            onChange={(event) => setDecodeInput(event.target.value)}
            className={styles.mono}
            style={{ width: 360 }}
            placeholder="例如 81 00 a0 64"
          />
          {decoded.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法解析" description={decoded.error} />
          ) : (
            decoded.tag && tagDescriptions('解析结果', decoded.tag)
          )}
        </Card>
      )}

      {mode === 'qinq' && (
        <Card title="QinQ 双层标签（外层 S-TAG 0x88A8 + 内层 C-TAG 0x8100）">
          <Space wrap align="end">
            <div>
              <span className={styles.label}>外层 VID (S-TAG)</span>
              <InputNumber min={1} max={4094} value={outerVid} onChange={(value) => setOuterVid(value ?? 1)} style={fieldNumberStyle} />
            </div>
            <div>
              <span className={styles.label}>内层 PCP</span>
              <InputNumber min={0} max={7} value={innerPcp} onChange={(value) => setInnerPcp(value ?? 0)} style={fieldNumberStyle} />
            </div>
            <div>
              <span className={styles.label}>内层 DEI</span>
              <InputNumber min={0} max={1} value={innerDei} onChange={(value) => setInnerDei(value ?? 0)} style={fieldNumberStyle} />
            </div>
            <div>
              <span className={styles.label}>内层 VID (C-TAG)</span>
              <InputNumber min={1} max={4094} value={innerVid} onChange={(value) => setInnerVid(value ?? 1)} style={fieldNumberStyle} />
            </div>
          </Space>
          {qinq.error || !qinq.result || !qinq.back ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法处理" description={qinq.error} />
          ) : (
            <>
              <Descriptions style={{ marginTop: 14 }} size="small" column={1} bordered>
                <Descriptions.Item label="8 字节 QinQ hex">
                  <Space>
                    <span className={styles.hexValue}>{formatHexSpaced(hexToBytes(qinq.result.hex)).toUpperCase()}</span>
                    <Button size="small" type="link" onClick={() => copy(qinq.result!.hex.toUpperCase())}>
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="外层 S-TAG">
                  VID {qinq.back.outer.vid}，TPID {hex16(qinq.back.outer.tpid)}
                </Descriptions.Item>
                <Descriptions.Item label="内层 C-TAG">
                  VID {qinq.back.inner.vid}，PCP {qinq.back.inner.pcp}，DEI {qinq.back.inner.dei}，TPID {hex16(qinq.back.inner.tpid)}
                </Descriptions.Item>
              </Descriptions>
            </>
          )}
        </Card>
      )}

      {mode === 'frame' && (
        <Card title="以太网帧内标签定位">
          <span className={styles.label}>完整或含首部的帧 hex（前 12 字节为目的/源 MAC）</span>
          <Input.TextArea
            value={frameInput}
            onChange={(event) => setFrameInput(event.target.value)}
            className={styles.textarea}
            rows={3}
          />
          {frame.error || !frame.location ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法定位" description={frame.error} />
          ) : (
            <>
              <Descriptions style={{ marginTop: 14 }} size="small" column={1} bordered>
                <Descriptions.Item label="标签起始偏移">字节 {frame.location.startOffset}（MAC 首部之后）</Descriptions.Item>
                <Descriptions.Item label="标签层数">
                  <Tag color="blue">{frame.location.layerCount} 层</Tag>
                </Descriptions.Item>
                <Descriptions.Item label="标签后 EtherType">
                  <span className={styles.mono}>{hex16(frame.location.innerEtherType)}</span>（偏移 {frame.location.etherTypeOffset}）
                </Descriptions.Item>
              </Descriptions>
              <Table
                style={{ marginTop: 14 }}
                size="small"
                rowKey={(record) => String(record.layer)}
                pagination={false}
                columns={frameColumns}
                dataSource={frame.location.tags.map((tag, index) => ({ ...tag, layer: index + 1 }))}
              />
            </>
          )}
        </Card>
      )}

      <Alert
        type="info"
        showIcon
        message="字段位布局与说明"
        description={
          <div className={styles.hint}>
            <p className={styles.bitLayout}>
              标签 4 字节 = TPID(16bit) | PCP(3bit) DEI(1bit) VID(12bit)，大端字节序；TCI = PCP≪13 | DEI≪12 | VID。
              固定向量：TPID 0x8100、PCP=5、DEI=0、VID=100 → 81 00 A0 64。
            </p>
            <p>
              VID 0（null）与 4095（通配）保留，可用范围 1–4094。QinQ 外层 S-TAG 使用 TPID 0x88A8，内层 C-TAG 使用
              0x8100。PCP 8 个等级对应 802.1p 服务语义（{PCP_PRIORITIES.map((item) => item.acronym).join(' / ')}）。所有计算均在本机浏览器完成，零网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default VlanTagCodec;
