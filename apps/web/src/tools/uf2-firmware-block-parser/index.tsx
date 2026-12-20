'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Empty,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
  UsbOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  UF2_BLOCK_SIZE,
  UF2_FLAG_DEFINITIONS,
  createSampleUf2,
  formatUf2Hex32,
  parseUf2,
  serializeUf2Result,
  type Uf2Block,
  type Uf2Issue,
  type ParseUf2Result,
} from './utils/uf2';
import styles from './index.module.css';

interface LoadedUf2 {
  name: string;
  size: number;
  demo: boolean;
  result: ParseUf2Result;
}

interface BlockIssueCount {
  errors: number;
  warnings: number;
}

function formatBytes(value: number): string {
  return `${value.toLocaleString('zh-CN')} B`;
}

function issueLocation(issue: Uf2Issue): string {
  if (issue.blockIndex !== null) {
    return `物理块 #${issue.blockIndex} · blockNo ${issue.blockNo ?? '—'} · 文件偏移 ${issue.offset ?? '—'}`;
  }
  if (issue.blockNo !== null) {
    return `缺失 blockNo ${issue.blockNo} 起 · 无物理偏移`;
  }
  return issue.offset === null ? '文件级' : `文件偏移 ${issue.offset}`;
}

function downloadJson(content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'uf2-parse-report.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Uf2FirmwareBlockParser: React.FC<ToolComponentProps> = () => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dragDepth = React.useRef(0);
  const [isDragging, setIsDragging] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [readError, setReadError] = React.useState<string | null>(null);
  const [loaded, setLoaded] = React.useState<LoadedUf2 | null>(null);

  const loadBytes = React.useCallback((name: string, bytes: Uint8Array, demo = false) => {
    setLoaded({ name, size: bytes.byteLength, demo, result: parseUf2(bytes) });
    setReadError(null);
  }, []);

  const handleFile = React.useCallback(
    async (file: File) => {
      setLoading(true);
      setReadError(null);
      try {
        const buffer = await file.arrayBuffer();
        loadBytes(file.name, new Uint8Array(buffer));
      } catch {
        setReadError('文件读取失败，请确认文件可访问后重试。');
      } finally {
        setLoading(false);
      }
    },
    [loadBytes],
  );

  const clear = (): void => {
    setLoaded(null);
    setReadError(null);
    setIsDragging(false);
    dragDepth.current = 0;
    if (inputRef.current) inputRef.current.value = '';
  };

  const result = loaded?.result ?? null;
  const summary = result?.summary ?? null;
  const issueCounts = React.useMemo(() => {
    const counts = new Map<number, BlockIssueCount>();
    for (const issue of result?.issues ?? []) {
      if (issue.blockIndex === null) continue;
      const current = counts.get(issue.blockIndex) ?? { errors: 0, warnings: 0 };
      if (issue.severity === 'error') current.errors += 1;
      else current.warnings += 1;
      counts.set(issue.blockIndex, current);
    }
    return counts;
  }, [result]);

  const json = React.useMemo(() => (result ? serializeUf2Result(result) : ''), [result]);

  const handleCopyJson = async (): Promise<void> => {
    if (!json) {
      message.warning('暂无可复制的解析结果');
      return;
    }
    try {
      await copyToClipboard(json);
      message.success('完整解析结果 JSON 已复制');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const familyText = (): string => {
    if (!summary || summary.familyId === null) return '未声明';
    const suffix = summary.familyIds.length > 1 ? ` 等 ${summary.familyIds.length} 个值` : '';
    return `${formatUf2Hex32(summary.familyId)}${suffix}`;
  };

  const rangeText = (): string => {
    if (!summary || summary.minTargetAddr === null || summary.maxAddressEnd === null) return '—';
    return `${formatUf2Hex32(summary.minTargetAddr)} ~ ${formatUf2Hex32(summary.maxAddressEnd)}（不含结束地址）`;
  };

  const summaryCells = summary
    ? [
        { label: '文件大小', value: formatBytes(summary.fileSize), mono: true },
        {
          label: '完整块数 / 首块声明',
          value: `${summary.blockCount} / ${summary.declaredBlocks ?? '—'}`,
          mono: true,
        },
        { label: 'familyID（首个声明值）', value: familyText(), mono: true },
        { label: '地址范围', value: rangeText(), mono: true },
        {
          label: '有效声明 payload 总量',
          value: `${summary.totalPayloadBytes.toLocaleString('zh-CN')} B`,
          mono: true,
        },
        {
          label: '尾部非整块字节',
          value: `${summary.trailingBytes} B`,
          mono: true,
          bad: summary.trailingBytes !== 0,
        },
        {
          label: '错误 / 警告',
          value: `${summary.errorCount} / ${summary.warningCount}`,
          mono: true,
          bad: summary.errorCount > 0,
        },
      ]
    : [];

  const blockColumns = [
    {
      title: '物理块 / 文件偏移',
      key: 'location',
      width: 142,
      render: (_: unknown, block: Uf2Block) => (
        <div className={styles.stackCell}>
          <span>#{block.index}</span>
          <span className={styles.muted}>偏移 {block.offset}</span>
        </div>
      ),
    },
    {
      title: 'blockNo / numBlocks',
      key: 'number',
      width: 142,
      render: (_: unknown, block: Uf2Block) => (
        <span className={styles.mono}>
          {block.blockNo} / {block.numBlocks}
        </span>
      ),
    },
    {
      title: 'targetAddr',
      dataIndex: 'targetAddr',
      width: 126,
      render: (value: number) => <span className={styles.mono}>{formatUf2Hex32(value)}</span>,
    },
    {
      title: 'payloadSize',
      dataIndex: 'payloadSize',
      width: 104,
      render: (value: number, block: Uf2Block) => (
        <span className={`${styles.mono} ${value > 476 ? styles.badNumber : ''}`}>{value} B</span>
      ),
    },
    {
      title: 'flags',
      dataIndex: 'flags',
      width: 190,
      render: (value: number, block: Uf2Block) => (
        <Space size={4} wrap>
          <span className={styles.mono}>{formatUf2Hex32(value)}</span>
          {block.notMainFlash ? <Tag>notMainFlash</Tag> : null}
          {block.fileContainer ? <Tag>fileContainer</Tag> : null}
          {block.hasFamilyId ? <Tag color="blue">familyID</Tag> : null}
          {block.md5Present ? <Tag>MD5</Tag> : null}
          {block.extensionTagsPresent ? <Tag>extTags</Tag> : null}
        </Space>
      ),
    },
    {
      title: 'familyID / fileSize',
      dataIndex: 'familyIdOrFileSize',
      width: 154,
      render: (value: number) => <span className={styles.mono}>{formatUf2Hex32(value)}</span>,
    },
    {
      title: '地址结束（target + size）',
      key: 'addressEnd',
      width: 166,
      render: (_: unknown, block: Uf2Block) => (
        <span className={`${styles.mono} ${block.addressOverflow ? styles.badNumber : ''}`}>
          {formatUf2Hex32(block.addressEnd)}
        </span>
      ),
    },
    {
      title: '校验状态',
      key: 'status',
      width: 128,
      render: (_: unknown, block: Uf2Block) => {
        const counts = issueCounts.get(block.index);
        if (!counts) return <Tag color="success">未见块级问题</Tag>;
        return (
          <Space size={4} wrap>
            {counts.errors > 0 ? <Tag color="error">{counts.errors} 错误</Tag> : null}
            {counts.warnings > 0 ? <Tag color="warning">{counts.warnings} 警告</Tag> : null}
          </Space>
        );
      },
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">本地只读解析 · 不上传固件 · 不执行、不烧录</Tag>

          <div className={styles.actions}>
            <Button
              icon={<UploadOutlined />}
              onClick={() => inputRef.current?.click()}
              loading={loading}
            >
              选择 UF2 文件
            </Button>
            <Button
              icon={<UsbOutlined />}
              onClick={() => loadBytes('uf2-demo.bin', createSampleUf2(), true)}
            >
              载入构造的演示固件
            </Button>
            <Button icon={<ClearOutlined />} onClick={clear} disabled={!loaded && !readError}>
              清空
            </Button>
          </div>

          <button
            type="button"
            className={isDragging ? styles.dropzoneActive : styles.dropzone}
            onClick={() => inputRef.current?.click()}
            onDragEnter={(event) => {
              event.preventDefault();
              dragDepth.current += 1;
              setIsDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              event.preventDefault();
              dragDepth.current = Math.max(0, dragDepth.current - 1);
              if (dragDepth.current === 0) setIsDragging(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              dragDepth.current = 0;
              setIsDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void handleFile(file);
            }}
          >
            <UsbOutlined className={styles.dropIcon} />
            <span>
              {loading ? '正在读取文件……' : '点击选择，或将 .uf2 / .bin 文件拖到此处'}
            </span>
            <span className={styles.dropHint}>
              按固定 {UF2_BLOCK_SIZE} 字节块读取 ArrayBuffer，不修改原文件
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".uf2,.uf2bin,.bin,application/octet-stream"
            className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = '';
            }}
          />

          {readError ? <Alert type="error" showIcon message={readError} /> : null}

          {loaded && result && summary ? (
            <>
              <div className={styles.fileBar}>
                <FileOutlined />
                <span className={styles.fileName}>{loaded.name}</span>
                <span className={styles.mono}>{loaded.size.toLocaleString('zh-CN')} 字节</span>
                {loaded.demo ? <Tag>代码生成的演示数据</Tag> : null}
              </div>

              {result.empty ? (
                <Alert type="warning" showIcon message="空文件" description="请选择非空 UF2 文件；当前没有可展示的块。" />
              ) : null}

              <div className={styles.summaryGrid}>
                {summaryCells.map((cell) => (
                  <div key={cell.label} className={styles.summaryCell}>
                    <span className={styles.summaryLabel}>{cell.label}</span>
                    <span
                      className={`${styles.summaryValue} ${cell.mono ? styles.mono : ''} ${cell.bad ? styles.badNumber : ''}`}
                    >
                      {cell.value}
                    </span>
                  </div>
                ))}
              </div>

              <Card type="inner" size="small" title="常见 flags 位">
                <div className={styles.flagGrid}>
                  {UF2_FLAG_DEFINITIONS.map((flag) => {
                    const count = result.blocks.filter((block) => {
                      if (flag.value === 1) return block.notMainFlash;
                      if (flag.value === 0x1000) return block.fileContainer;
                      if (flag.value === 0x2000) return block.hasFamilyId;
                      if (flag.value === 0x4000) return block.md5Present;
                      return block.extensionTagsPresent;
                    }).length;
                    return (
                      <Tooltip key={flag.name} title={`位值 ${formatUf2Hex32(flag.value)} · ${flag.description}`}>
                        <Tag className={styles.flagTag} color={count > 0 ? 'blue' : 'default'}>
                          {flag.name} × {count}
                        </Tag>
                      </Tooltip>
                    );
                  })}
                </div>
                <p className={styles.hint}>
                  familyIDPresent 决定偏移 28 按 familyID 解释；fileContainer 下该字段通常为
                  fileSize。两者同时出现或均未出现时，本工具只展示原始值，不推断额外含义。MD5
                  与扩展标签仅标记存在，不校验其内容、长度或校验值。
                </p>
              </Card>

              <Card
                type="inner"
                size="small"
                title={`错误与警告（${summary.errorCount} 个错误 / ${summary.warningCount} 个警告）`}
              >
                {result.issues.length === 0 ? (
                  <Alert type="success" showIcon message="未发现当前实现覆盖的结构问题" />
                ) : (
                  <Table<Uf2Issue>
                    size="small"
                    rowKey={(issue) =>
                      `${issue.severity}-${issue.code}-${issue.blockIndex}-${issue.blockNo}-${issue.offset}-${issue.message}`
                    }
                    dataSource={result.issues}
                    pagination={{ pageSize: 20, showSizeChanger: false }}
                    scroll={{ x: 860 }}
                    columns={[
                      {
                        title: '级别',
                        dataIndex: 'severity',
                        width: 82,
                        render: (severity: Uf2Issue['severity']) => (
                          <Tag color={severity === 'error' ? 'error' : 'warning'}>
                            {severity === 'error' ? '错误' : '警告'}
                          </Tag>
                        ),
                      },
                      {
                        title: '代码',
                        dataIndex: 'code',
                        width: 226,
                        render: (code: string) => <span className={styles.mono}>{code}</span>,
                      },
                      {
                        title: '位置',
                        key: 'location',
                        width: 260,
                        render: (_: unknown, issue: Uf2Issue) => (
                          <span className={styles.issueLocation}>{issueLocation(issue)}</span>
                        ),
                      },
                      { title: '说明', dataIndex: 'message' },
                    ]}
                  />
                )}
              </Card>

              <Card
                type="inner"
                size="small"
                title={`逐块明细（${result.blocks.length} 块；展开查看完整字段）`}
              >
                {result.blocks.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有可完整读取的 512 字节块" />
                ) : (
                  <Table<Uf2Block>
                    size="small"
                    rowKey="index"
                    dataSource={result.blocks}
                    columns={blockColumns}
                    pagination={
                      result.blocks.length > 25
                        ? { pageSize: 25, showSizeChanger: false }
                        : false
                    }
                    scroll={{ x: 1350 }}
                    expandable={{
                      expandedRowRender: (block) => (
                        <div className={styles.blockDetails}>
                          <Detail label="magicStart0" value={formatUf2Hex32(block.magicStart0)} />
                          <Detail label="magicStart1" value={formatUf2Hex32(block.magicStart1)} />
                          <Detail label="magicEnd" value={formatUf2Hex32(block.magicEnd)} />
                          <Detail label="flags" value={formatUf2Hex32(block.flags)} />
                          <Detail label="targetAddr" value={formatUf2Hex32(block.targetAddr)} />
                          <Detail label="payloadSize" value={`${block.payloadSize} B`} />
                          <Detail label="blockNo" value={String(block.blockNo)} />
                          <Detail label="numBlocks" value={String(block.numBlocks)} />
                          <Detail
                            label="familyID / fileSize"
                            value={formatUf2Hex32(block.familyIdOrFileSize)}
                          />
                          <Detail
                            label="地址结束"
                            value={`${formatUf2Hex32(block.addressEnd)}${block.addressOverflow ? '（溢出）' : ''}`}
                          />
                          <Detail
                            label="payload 前 16 字节"
                            value={block.payloadPreview || '（空）'}
                          />
                          <Detail
                            label="块范围"
                            value={`${block.offset} .. ${block.offset + UF2_BLOCK_SIZE - 1}`}
                          />
                        </div>
                      ),
                    }}
                  />
                )}
              </Card>

              <Card
                type="inner"
                size="small"
                title="解析结果 JSON"
                extra={
                  <Space>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopyJson()}>
                      复制完整 JSON
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      icon={<DownloadOutlined />}
                      onClick={() => downloadJson(json)}
                    >
                      下载 JSON
                    </Button>
                  </Space>
                }
              >
                <p className={styles.hint}>
                  JSON 含摘要、全部块字段、payload 前 16 字节预览和问题列表，不包含完整固件载荷。
                </p>
                <details>
                  <summary className={styles.jsonSummary}>预览 JSON（最多前 12,000 字符）</summary>
                  <pre className={styles.json}>
                    {json.length > 12000 ? `${json.slice(0, 12000)}\n……预览已截断，请复制或下载完整报告。` : json}
                  </pre>
                </details>
              </Card>
            </>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="选择文件或载入演示后，在此查看 UF2 块结构与校验结果"
            />
          )}

          <Alert
            type="info"
            showIcon
            icon={<SafetyCertificateOutlined />}
            message="校验范围与安全边界"
            description="检查 512 字节对齐、三个 magic、payloadSize、blockNo/numBlocks、重复/缺号/顺序、地址与 payload 溢出以及 familyID 一致性。未校验实际固件内容、MD5 或扩展标签，也不推断 UF2 之外的固件语义；解析通过不代表固件可启动或适用于你的硬件。"
          />
        </Space>
      </Card>
    </div>
  );
};

function Detail({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className={styles.detailItem}>
      <span className={styles.detailLabel}>{label}</span>
      <span className={styles.mono}>{value}</span>
    </div>
  );
}

export default Uf2FirmwareBlockParser;
