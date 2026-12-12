'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Empty,
  Form,
  Input,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  message,
} from 'antd';
import { CopyOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  compareOfferAnswer,
  generateSdp,
  parseSdp,
  validateSdp,
  type IssueLevel,
  type MediaSpec,
  type SdpGenerationConfig,
  type SdpIssue,
} from './utils/sdp';
import {
  CODEC_PRESETS,
  DEFAULT_ANSWER,
  DEFAULT_GENERATION_CONFIG,
  DEFAULT_SDP,
  DIRECTION_OPTIONS,
  SDP_PLACEHOLDER,
  TRANSPORT_OPTIONS,
} from './constants';
import styles from './index.module.css';

const { TextArea } = Input;

const LEVEL_COLOR: Record<IssueLevel, string> = {
  error: 'red',
  warning: 'orange',
  info: 'blue',
};

const LEVEL_LABEL: Record<IssueLevel, string> = {
  error: '错误',
  warning: '警告',
  info: '提示',
};

/** 渲染一组校验 / 兼容性诊断 */
function IssueList({ issues }: { issues: SdpIssue[] }) {
  if (issues.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="无诊断项" />;
  }
  return (
    <div className={styles.issueList}>
      {issues.map((issue, index) => (
        <Alert
          key={`${issue.level}-${index}`}
          type={issue.level === 'error' ? 'error' : issue.level === 'warning' ? 'warning' : 'info'}
          showIcon
          message={
            <Space size={8} wrap>
              <Tag color={LEVEL_COLOR[issue.level]}>{LEVEL_LABEL[issue.level]}</Tag>
              <span>{issue.message}</span>
              {issue.lineNumber !== null && <Tag>第 {issue.lineNumber} 行</Tag>}
            </Space>
          }
        />
      ))}
    </div>
  );
}

/**
 * SDP 会话描述协议解析与生成器：按 RFC 8866 提供解析校验、文本生成
 * 与 offer/answer 协商比对三类能力，全部在浏览器本地完成。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const SdpParserGenerator: React.FC<ToolComponentProps> = (_props) => {
  const [sdpText, setSdpText] = React.useState<string>(DEFAULT_SDP);
  const [offerText, setOfferText] = React.useState<string>(DEFAULT_SDP);
  const [answerText, setAnswerText] = React.useState<string>(DEFAULT_ANSWER);

  const parsed = React.useMemo(() => parseSdp(sdpText), [sdpText]);
  const validation = React.useMemo(() => validateSdp(sdpText), [sdpText]);
  const comparison = React.useMemo(
    () => compareOfferAnswer(offerText, answerText),
    [offerText, answerText],
  );

  const [config, setConfig] = React.useState<SdpGenerationConfig>({
    ...DEFAULT_GENERATION_CONFIG,
    medias: [
      {
        mediaType: 'audio',
        port: 49170,
        transport: 'DTLS-SRTP',
        direction: 'sendrecv',
        codecs: [CODEC_PRESETS[0] ? { ...CODEC_PRESETS[0] } : { payloadType: 111, name: 'opus', clockRate: 48000, channels: 2, fmtp: null }],
      },
      {
        mediaType: 'video',
        port: 51372,
        transport: 'DTLS-SRTP',
        direction: 'sendrecv',
        codecs: [CODEC_PRESETS[2] ? { ...CODEC_PRESETS[2] } : { payloadType: 96, name: 'VP8', clockRate: 90000, channels: null, fmtp: null }],
      },
    ],
  });

  const generated = React.useMemo(() => generateSdp(config), [config]);

  const copy = (text: string, label: string) => {
    if (!text) {
      message.warning('暂无可复制的内容');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => message.success(`${label}已复制`))
      .catch(() => message.error('复制失败，请手动选择复制'));
  };

  const updateMedia = (index: number, patch: Partial<MediaSpec>) => {
    setConfig((previous) => ({
      ...previous,
      medias: previous.medias.map((media, mediaIndex) =>
        mediaIndex === index ? { ...media, ...patch } : media,
      ),
    }));
  };

  const addMedia = (mediaType: 'audio' | 'video') => {
    const preset = CODEC_PRESETS.find((item) => item.mediaType === mediaType);
    setConfig((previous) => ({
      ...previous,
      medias: [
        ...previous.medias,
        {
          mediaType,
          port: mediaType === 'audio' ? 49170 : 51372,
          transport: 'DTLS-SRTP',
          direction: 'sendrecv',
          codecs: preset ? [{ ...preset }] : [],
        },
      ],
    }));
  };

  const removeMedia = (index: number) => {
    setConfig((previous) => ({
      ...previous,
      medias: previous.medias.filter((_, mediaIndex) => mediaIndex !== index),
    }));
  };

  const addCodec = (mediaIndex: number) => {
    setConfig((previous) => ({
      ...previous,
      medias: previous.medias.map((media, index) => {
        if (index !== mediaIndex) {
          return media;
        }
        const preset = CODEC_PRESETS.find(
          (item) => item.mediaType === media.mediaType && !media.codecs.some((c) => c.payloadType === item.payloadType),
        );
        if (!preset) {
          return media;
        }
        return { ...media, codecs: [...media.codecs, { ...preset }] };
      }),
    }));
  };

  const removeCodec = (mediaIndex: number, payloadType: number) => {
    setConfig((previous) => ({
      ...previous,
      medias: previous.medias.map((media, index) =>
        index === mediaIndex
          ? { ...media, codecs: media.codecs.filter((codec) => codec.payloadType !== payloadType) }
          : media,
      ),
    }));
  };

  const lineColumns = [
    { title: '#', dataIndex: 'lineNumber', width: 56 },
    { title: '类型', dataIndex: 'type', width: 80, render: (type: string) => <Tag>{type}=</Tag> },
    { title: '值', dataIndex: 'value', className: styles.lineTable },
  ];

  const comparisonColumns = [
    { title: '媒体', dataIndex: 'mediaType', width: 90, render: (value: string) => <Tag color="blue">{value}</Tag> },
    { title: 'offer 端口', dataIndex: 'offerPort', width: 100 },
    {
      title: 'answer 端口',
      dataIndex: 'answerPort',
      width: 110,
      render: (value: number | null) => (value === 0 ? <Tag color="red">0（拒绝）</Tag> : value ?? '—'),
    },
    { title: '协商方向', dataIndex: 'negotiatedDirection', width: 130 },
    {
      title: '共同 codec',
      dataIndex: 'commonCodecNames',
      render: (names: string[]) => (names.length === 0 ? <Tag color="orange">无交集</Tag> : names.join('，')),
    },
    {
      title: '协议',
      dataIndex: 'protocolMatched',
      width: 90,
      render: (matched: boolean) => (matched ? <Tag color="green">一致</Tag> : <Tag color="orange">不一致</Tag>),
    },
    {
      title: '备注',
      dataIndex: 'notes',
      render: (notes: string[]) => notes.join('；') || '—',
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          items={[
            {
              key: 'parse',
              label: '解析与校验',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <TextArea
                    rows={14}
                    value={sdpText}
                    onChange={(event) => setSdpText(event.target.value)}
                    placeholder={SDP_PLACEHOLDER}
                    className={styles.codeArea}
                  />
                  <Space wrap>
                    <Button size="small" onClick={() => setSdpText(DEFAULT_SDP)}>
                      载入 WebRTC 样例
                    </Button>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copy(sdpText, 'SDP')}>
                      复制
                    </Button>
                  </Space>

                  <Alert
                    type={validation.valid ? 'success' : 'error'}
                    showIcon
                    message={
                      validation.valid
                        ? '结构校验通过（未发现 error 级问题）'
                        : '结构校验未通过，请修正下列错误'
                    }
                  />

                  <Descriptions size="small" bordered column={3} title="会话概览">
                    <Descriptions.Item label="媒体段数量">{parsed.medias.length}</Descriptions.Item>
                    <Descriptions.Item label="会话级行数">{parsed.sessionLines.length}</Descriptions.Item>
                    <Descriptions.Item label="总行数">{parsed.allLines.length}</Descriptions.Item>
                  </Descriptions>

                  {parsed.medias.map((media, index) => (
                    <div key={`${media.mediaType}-${index}`} className={styles.mediaBlock}>
                      <div className={styles.mediaTitle}>
                        <Tag color="geekblue">m={media.mediaType}</Tag>
                        <span>端口 {media.port ?? '—'}</span>
                        <Tag>{media.protocol}</Tag>
                        {media.candidateCount > 0 && <Tag color="cyan">candidate × {media.candidateCount}</Tag>}
                      </div>
                      <Space size={8} wrap>
                        {media.formats.map((payload) => (
                          <Tag key={payload}>
                            PT {payload}
                            {media.payloadNames[payload] ? `：${media.payloadNames[payload]}` : ''}
                          </Tag>
                        ))}
                      </Space>
                      <Table
                        size="small"
                        rowKey={(record) => `${record.type}-${record.lineNumber}`}
                        columns={lineColumns}
                        dataSource={media.lines}
                        pagination={false}
                      />
                    </div>
                  ))}

                  <Card size="small" title={`规范问题（${validation.issues.length}）`}>
                    <IssueList issues={validation.issues} />
                  </Card>
                  <Card size="small" title={`WebRTC 兼容性提示（${validation.webrtc.length}）`}>
                    <IssueList issues={validation.webrtc} />
                  </Card>
                </Space>
              ),
            },
            {
              key: 'generate',
              label: '生成 SDP',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <div className={styles.generatorGrid}>
                    <Form.Item label="o= 用户名">
                      <Input
                        value={config.username}
                        onChange={(event) => setConfig((p) => ({ ...p, username: event.target.value }))}
                      />
                    </Form.Item>
                    <Form.Item label="会话 ID">
                      <Input
                        value={config.sessionId}
                        onChange={(event) => setConfig((p) => ({ ...p, sessionId: event.target.value }))}
                      />
                    </Form.Item>
                    <Form.Item label="会话版本">
                      <Input
                        value={config.sessionVersion}
                        onChange={(event) => setConfig((p) => ({ ...p, sessionVersion: event.target.value }))}
                      />
                    </Form.Item>
                    <Form.Item label="c= 连接地址">
                      <Input
                        value={config.connectionAddress}
                        onChange={(event) => setConfig((p) => ({ ...p, connectionAddress: event.target.value }))}
                      />
                    </Form.Item>
                    <Form.Item label="ICE ufrag">
                      <Input
                        value={config.iceUfrag}
                        onChange={(event) => setConfig((p) => ({ ...p, iceUfrag: event.target.value }))}
                      />
                    </Form.Item>
                    <Form.Item label="ICE password">
                      <Input
                        value={config.icePwd}
                        onChange={(event) => setConfig((p) => ({ ...p, icePwd: event.target.value }))}
                      />
                    </Form.Item>
                  </div>
                  <Form.Item label="DTLS 指纹（留空则不输出 fingerprint / setup）" style={{ marginBottom: 8 }}>
                    <Input
                      value={config.dtlsFingerprint}
                      onChange={(event) => setConfig((p) => ({ ...p, dtlsFingerprint: event.target.value }))}
                    />
                  </Form.Item>
                  <Space size="large">
                    <Checkbox
                      checked={config.bundle}
                      onChange={(event) => setConfig((p) => ({ ...p, bundle: event.target.checked }))}
                    >
                      启用 BUNDLE（a=group:BUNDLE + mid）
                    </Checkbox>
                    <Checkbox
                      checked={config.rtcpMux}
                      onChange={(event) => setConfig((p) => ({ ...p, rtcpMux: event.target.checked }))}
                    >
                      启用 rtcp-mux
                    </Checkbox>
                  </Space>

                  {config.medias.map((media, mediaIndex) => (
                    <div key={`editor-${mediaIndex}`} className={styles.mediaEditor}>
                      <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
                        <Space wrap>
                          <Select
                            value={media.mediaType}
                            style={{ width: 110 }}
                            options={[
                              { label: 'audio', value: 'audio' },
                              { label: 'video', value: 'video' },
                            ]}
                            onChange={(value: 'audio' | 'video') => updateMedia(mediaIndex, { mediaType: value })}
                          />
                          <Input
                            addonBefore="端口"
                            type="number"
                            style={{ width: 140 }}
                            value={media.port}
                            onChange={(event) => updateMedia(mediaIndex, { port: Number(event.target.value) })}
                          />
                          <Select
                            value={media.transport}
                            style={{ width: 260 }}
                            options={TRANSPORT_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
                            onChange={(value: MediaSpec['transport']) => updateMedia(mediaIndex, { transport: value })}
                          />
                          <Select
                            value={media.direction}
                            style={{ width: 170 }}
                            options={DIRECTION_OPTIONS.map((option) => ({ label: option.label, value: option.value }))}
                            onChange={(value: MediaSpec['direction']) => updateMedia(mediaIndex, { direction: value })}
                          />
                        </Space>
                        <Button
                          danger
                          size="small"
                          icon={<DeleteOutlined />}
                          disabled={config.medias.length <= 1}
                          onClick={() => removeMedia(mediaIndex)}
                        >
                          删除媒体
                        </Button>
                      </Space>
                      <div>
                        <div className={styles.headerLine}>
                          <strong>codec 列表</strong>
                          <Button size="small" icon={<PlusOutlined />} onClick={() => addCodec(mediaIndex)}>
                            添加 codec
                          </Button>
                        </div>
                        <Space direction="vertical" size={6} style={{ width: '100%' }}>
                          {media.codecs.map((codec) => (
                            <div key={codec.payloadType} className={styles.codecRow}>
                              <Tag>PT {codec.payloadType}</Tag>
                              <span>{codec.name}</span>
                              <Tag color="blue">{codec.clockRate} Hz</Tag>
                              {codec.channels !== null && <Tag>{codec.channels} 声道</Tag>}
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                disabled={media.codecs.length <= 1}
                                onClick={() => removeCodec(mediaIndex, codec.payloadType)}
                              />
                            </div>
                          ))}
                        </Space>
                      </div>
                    </div>
                  ))}

                  <Space wrap>
                    <Button icon={<PlusOutlined />} onClick={() => addMedia('audio')}>
                      添加音频段
                    </Button>
                    <Button icon={<PlusOutlined />} onClick={() => addMedia('video')}>
                      添加视频段
                    </Button>
                    <Button icon={<CopyOutlined />} onClick={() => copy(generated, '生成的 SDP')}>
                      复制 SDP
                    </Button>
                    <span className={styles.hint}>输出使用 CRLF 换行，可粘贴到「解析与校验」标签回验</span>
                  </Space>

                  <pre className={styles.codeOutput}>{generated}</pre>
                </Space>
              ),
            },
            {
              key: 'compare',
              label: 'offer / answer 比对',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <div className={styles.generatorGrid}>
                    <Form layout="vertical">
                      <Form.Item label="Offer SDP" style={{ marginBottom: 8 }}>
                        <TextArea
                          rows={12}
                          value={offerText}
                          onChange={(event) => setOfferText(event.target.value)}
                          className={styles.codeArea}
                        />
                      </Form.Item>
                    </Form>
                    <Form layout="vertical">
                      <Form.Item label="Answer SDP" style={{ marginBottom: 8 }}>
                        <TextArea
                          rows={12}
                          value={answerText}
                          onChange={(event) => setAnswerText(event.target.value)}
                          className={styles.codeArea}
                        />
                      </Form.Item>
                    </Form>
                  </div>
                  {comparison.notes.map((note) => (
                    <Alert key={note} type="warning" showIcon message={note} />
                  ))}
                  <Table
                    size="small"
                    rowKey={(record) => record.mediaType}
                    columns={comparisonColumns}
                    dataSource={comparison.comparisons}
                    pagination={false}
                  />
                </Space>
              ),
            },
          ]}
        />
        <p className={styles.hint}>
          工具依据 RFC 8866 解析 type=value 行式会话描述，校验必填行、固定行序、端口范围、传输协议与 payload / rtpmap / fmtp
          引用关系，并针对 WebRTC 的 ICE（ufrag / pwd / candidate）、DTLS 指纹与 setup、BUNDLE、rtcp-mux、mid 给出兼容性提示；
          offer/answer 比对覆盖媒体方向、codec 交集、端口拒绝与协议一致性。所有内容仅在浏览器本地处理。
        </p>
      </Card>
    </div>
  );
};

export default SdpParserGenerator;
