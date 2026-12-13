'use client';

import React from 'react';
import { Alert, Button, Card, Descriptions, Input, Radio, Space, Table, Tag, message } from 'antd';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_PATH_INPUT, DEFAULT_SINGLE_INPUT, type BgpMode } from './constants';
import {
  describeAsn,
  parseAsPath,
  parseAsnToken,
  toAsdot,
  toAsdotPlus,
  type AsnTagKey,
} from './utils/asn';
import styles from './index.module.css';

const TAG_COLOR: Record<AsnTagKey, string> = {
  reserved: 'red',
  'as-trans': 'purple',
  'doc-private': 'orange',
  public: 'green',
};

/**
 * BGP AS 路径表示法转换器：ASPLAIN / ASDOT 单 ASN 互转，以及 AS_PATH（AS_SEQUENCE / AS_SET）解析，全部本地计算。
 */
const BgpAsPathConverter: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<BgpMode>('single-asn');
  const [singleInput, setSingleInput] = React.useState(DEFAULT_SINGLE_INPUT);
  const [pathInput, setPathInput] = React.useState(DEFAULT_PATH_INPUT);

  const single = React.useMemo(() => {
    if (singleInput.trim() === '') {
      return { info: null, error: '请输入 ASN（ASPLAIN 十进制或 ASDOT 高字.低字）' };
    }
    try {
      const asn = parseAsnToken(singleInput);
      return { info: describeAsn(asn), error: null as string | null };
    } catch (caught) {
      return { info: null, error: caught instanceof Error ? caught.message : '转换失败' };
    }
  }, [singleInput]);

  const path = React.useMemo(() => {
    try {
      return { data: parseAsPath(pathInput), error: null as string | null };
    } catch (caught) {
      return { data: null, error: caught instanceof Error ? caught.message : '解析失败' };
    }
  }, [pathInput]);

  const copy = async (text: string): Promise<void> => {
    await copyToClipboard(text);
    message.success('已复制');
  };

  const pathColumns = [
    { title: '跳 #', dataIndex: 'index', width: 64, render: (value: number) => value + 1 },
    {
      title: '段类型',
      dataIndex: 'segmentType',
      width: 120,
      render: (value: string) => (
        <Tag color={value === 'set' ? 'geekblue' : 'default'}>
          {value === 'set' ? 'AS_SET（无序）' : 'AS_SEQUENCE'}
        </Tag>
      ),
    },
    {
      title: 'ASPLAIN',
      dataIndex: 'asn',
      render: (value: number) => (
        <Space>
          <span className={styles.mono}>{value}</span>
          <Button size="small" type="link" onClick={() => copy(String(value))}>
            复制
          </Button>
        </Space>
      ),
    },
    { title: 'ASDOT', dataIndex: 'asdot', render: (value: string) => <span className={styles.mono}>{value}</span> },
    {
      title: '字节宽度',
      dataIndex: 'is4Byte',
      width: 100,
      render: (value: boolean) => <Tag color={value ? 'blue' : 'default'}>{value ? '4 字节' : '2 字节'}</Tag>,
    },
  ];

  return (
    <div className={styles.container}>
      <Radio.Group
        value={mode}
        onChange={(event) => setMode(event.target.value as BgpMode)}
        optionType="button"
        buttonStyle="solid"
        options={[
          { label: '单 ASN 表示互转', value: 'single-asn' },
          { label: 'AS_PATH 解析', value: 'as-path' },
        ]}
      />

      {mode === 'single-asn' && (
        <Card title="单 ASN：ASPLAIN ↔ ASDOT / ASDOT+">
          <span className={styles.label}>输入 ASN（如 8065495 或 123.4567）</span>
          <Input
            value={singleInput}
            onChange={(event) => setSingleInput(event.target.value)}
            className={styles.mono}
            style={{ width: 320 }}
            placeholder="ASPLAIN 十进制 或 高字.低字"
          />
          {single.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="无法转换" description={single.error} />
          ) : (
            single.info && (
              <Descriptions style={{ marginTop: 16 }} size="small" column={1} bordered>
                <Descriptions.Item label="ASPLAIN（十进制）">
                  <Space>
                    <span className={styles.bigValue}>{single.info.asplain}</span>
                    <Button size="small" type="link" onClick={() => copy(String(single.info!.asplain))}>
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="ASDOT（常用配置写法）">
                  <Space>
                    <span className={styles.mono}>{toAsdot(single.info.asplain)}</span>
                    <Button size="small" type="link" onClick={() => copy(toAsdot(single.info!.asplain))}>
                      复制
                    </Button>
                  </Space>
                </Descriptions.Item>
                <Descriptions.Item label="ASDOT+（严格高字.低字）">
                  <span className={styles.mono}>{toAsdotPlus(single.info.asplain)}</span>
                </Descriptions.Item>
                <Descriptions.Item label="字节宽度">
                  <Tag color={single.info.is4Byte ? 'blue' : 'default'}>
                    {single.info.is4Byte ? '4 字节 ASN（≥65536）' : '2 字节 ASN（≤65535）'}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="区间分类">
                  <Tag color={TAG_COLOR[single.info.tag.key]}>{single.info.tag.label}</Tag>
                </Descriptions.Item>
              </Descriptions>
            )
          )}
        </Card>
      )}

      {mode === 'as-path' && (
        <Card title="AS_PATH 解析（AS_SEQUENCE 与花括号 AS_SET）">
          <span className={styles.label}>粘贴路由表 as-path 行，如 65001 65002 {`{65003 65004}`}</span>
          <Input.TextArea
            value={pathInput}
            onChange={(event) => setPathInput(event.target.value)}
            className={styles.textarea}
            rows={3}
            placeholder="例如 65001 65002 {65003 65004}"
          />
          {path.error ? (
            <Alert style={{ marginTop: 14 }} type="error" showIcon message="解析失败" description={path.error} />
          ) : (
            path.data && (
              <>
                <Descriptions style={{ marginTop: 16 }} size="small" column={1} bordered>
                  <Descriptions.Item label="规范化 AS_PATH">
                    <Space>
                      <span className={styles.mono}>{path.data.canonical}</span>
                      <Button size="small" type="link" onClick={() => copy(path.data!.canonical)}>
                        复制
                      </Button>
                    </Space>
                  </Descriptions.Item>
                  <Descriptions.Item label="段数量">
                    {path.data.segments.length} 段（
                    {path.data.segments.filter((segment) => segment.type === 'set').length} 个 AS_SET）
                  </Descriptions.Item>
                </Descriptions>
                <Table
                  style={{ marginTop: 14 }}
                  size="small"
                  rowKey={(record) => String(record.index)}
                  pagination={false}
                  columns={pathColumns}
                  dataSource={path.data.hops}
                />
                <Alert
                  style={{ marginTop: 14 }}
                  type="info"
                  showIcon
                  message="路径方向"
                  description="AS_PATH 按从邻居到本地的顺序记录：最左侧是路由起源方向最远的 AS，最右侧是直接相邻 AS；本地路由器接收路由时把自身 ASN 追加到最左侧。AS_SET 花括号内为无序聚合，不保证先后。"
                />
              </>
            )
          )}
        </Card>
      )}

      <Alert
        type="info"
        showIcon
        message="表示法与区间说明"
        description={
          <div className={styles.hint}>
            <p>
              ASPLAIN 为完整十进制（0–4294967295）；ASDOT 对小于 65536 的 ASN 用纯十进制，对 ≥65536 的 ASN 用“高 16
              位.低 16 位”，换算公式 asplain = 高字×65536 + 低字（RFC 5396/6793）。
            </p>
            <p>
              保留区间：AS 0 与 4294967295 保留；23456 为过渡 AS_TRANS；64496–65535 与 4200000000–4294967294
              为文档/私用区间（RFC 5398/6996）。所有计算均在本机浏览器完成，零网络请求。
            </p>
          </div>
        }
      />
    </div>
  );
};

export default BgpAsPathConverter;
