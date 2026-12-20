'use client';

import React from 'react';
import { Alert, Button, Card, Empty, Space, Table, Tag, message } from 'antd';
import type { TableColumnsType } from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileOutlined,
  FileSearchOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import type { ToolComponentProps } from '../loaders';
import {
  FAT32_BPB_FIELDS,
  FSINFO_UNKNOWN_VALUE,
  createFat32BootSector,
  formatFat32FieldValue,
  parseFat32BootSector,
  serializeFat32Result,
  type Fat32FsInfo,
  type Fat32Issue,
  type Fat32ParseResult,
} from './utils/fat32';
import styles from './index.module.css';

interface LoadedImage {
  name: string;
  size: number;
  demo: boolean;
  result: Fat32ParseResult;
}

const FSINFO_STATUS: Record<Fat32FsInfo['status'], { label: string; color: string }> = {
  valid: { label: '三个签名有效', color: 'success' },
  invalid: { label: '签名或结构异常', color: 'error' },
  truncated: { label: 'FSInfo 数据截断', color: 'error' },
  'not-provided': { label: '未提供 FSInfo 数据', color: 'default' },
  'not-located': { label: '位置无效，未读取', color: 'warning' },
  unavailable: { label: '不可用', color: 'default' },
};

function formatInteger(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : value.toLocaleString('zh-CN');
}

function formatOffset(value: number | null | undefined): string {
  if (value === null || value === undefined) return '无固定字段偏移';
  return `${value} / 0x${value.toString(16).toUpperCase()}`;
}

function formatCapacity(value: number | null | undefined, unit: 'B' | 'KiB' | 'MiB' | 'GiB'): string {
  if (value === null || value === undefined) return '—';
  return `${value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })} ${unit}`;
}

function formatHex32(value: number | null | undefined): string {
  return value === null || value === undefined
    ? '—'
    : `0x${value.toString(16).padStart(8, '0').toUpperCase()}`;
}

function downloadBlob(bytes: Uint8Array, filename: string, type: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadText(content: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Fat32BpbParser: React.FC<ToolComponentProps> = () => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const selectionId = React.useRef(0);
  const dragDepth = React.useRef(0);
  const [dragging, setDragging] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [readError, setReadError] = React.useState<string | null>(null);
  const [loaded, setLoaded] = React.useState<LoadedImage | null>(null);

  const loadDemo = React.useCallback(() => {
    selectionId.current += 1;
    if (inputRef.current) inputRef.current.value = '';
    const bytes = createFat32BootSector();
    setLoading(false);
    setReadError(null);
    setLoaded({
      name: 'fat32-demo-boot-sector.bin',
      size: bytes.byteLength,
      demo: true,
      result: parseFat32BootSector(bytes),
    });
  }, []);

  const handleFile = React.useCallback(async (file: File) => {
    const currentSelection = ++selectionId.current;
    setLoading(true);
    setReadError(null);
    setLoaded(null);
    try {
      const initial = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      const preliminary = parseFat32BootSector(initial);
      let fsInfoSectorBytes: Uint8Array | undefined;
      const fsInfoOffset = preliminary.derived.fsInfoByteOffset;

      if (preliminary.fsInfo.status === 'not-provided' && fsInfoOffset !== null && fsInfoOffset < file.size) {
        const sectorSize = preliminary.boot.bytesPerSector ?? 512;
        const fsInfoBuffer = await file
          .slice(fsInfoOffset, Math.min(file.size, fsInfoOffset + sectorSize))
          .arrayBuffer();
        fsInfoSectorBytes = new Uint8Array(fsInfoBuffer);
      }

      if (currentSelection !== selectionId.current) return;
      const result = parseFat32BootSector(initial, { fsInfoSectorBytes });
      setLoaded({ name: file.name, size: file.size, demo: false, result });
    } catch {
      if (currentSelection === selectionId.current) {
        setReadError('本地文件读取失败，请确认文件可访问后重试。');
      }
    } finally {
      if (currentSelection === selectionId.current) setLoading(false);
    }
  }, []);

  const clear = (): void => {
    selectionId.current += 1;
    setLoaded(null);
    setReadError(null);
    setLoading(false);
    setDragging(false);
    dragDepth.current = 0;
    if (inputRef.current) inputRef.current.value = '';
  };

  const result = loaded?.result ?? null;
  const json = React.useMemo(() => (result ? serializeFat32Result(result) : ''), [result]);

  const copyJson = async (): Promise<void> => {
    if (!json) {
      message.warning('暂无可复制的解析结果');
      return;
    }
    try {
      await copyToClipboard(json);
      message.success('解析结果 JSON 已复制');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const fieldColumns: TableColumnsType<(typeof FAT32_BPB_FIELDS)[number]> = [
    {
      title: '字段',
      dataIndex: 'label',
      key: 'label',
      width: 170,
      render: (value: string, field) => (
        <div className={styles.stackCell}>
          <span className={styles.fieldName}>{value}</span>
          <code className={styles.fieldKey}>{field.key}</code>
        </div>
      ),
    },
    {
      title: '偏移（十进制 / 十六进制）',
      key: 'offset',
      width: 190,
      render: (_, field) => (
        <span className={styles.mono}>
          {field.offset} / 0x{field.offset.toString(16).toUpperCase()}
        </span>
      ),
    },
    {
      title: '长度',
      dataIndex: 'length',
      key: 'length',
      width: 64,
      render: (value: number) => <span className={styles.mono}>{value} B</span>,
    },
    {
      title: '原始值',
      key: 'value',
      width: 260,
      render: (_, field) =>
        result ? (
          <span className={styles.mono}>{formatFat32FieldValue(result, field.key)}</span>
        ) : (
          '—'
        ),
    },
    { title: '说明', dataIndex: 'description', key: 'description' },
  ];

  const issueColumns: TableColumnsType<Fat32Issue> = [
    {
      title: '级别',
      dataIndex: 'severity',
      key: 'severity',
      width: 76,
      render: (value: Fat32Issue['severity']) =>
        value === 'error' ? <Tag color="error">错误</Tag> : <Tag color="warning">警告</Tag>,
    },
    {
      title: '字段 / 偏移',
      key: 'field',
      width: 205,
      render: (_, issue) => (
        <div className={styles.stackCell}>
          <span className={styles.fieldName}>{issue.fieldLabel}</span>
          <span className={styles.muted}>{formatOffset(issue.offset)}</span>
          <code className={styles.fieldKey}>{issue.code}</code>
        </div>
      ),
    },
    {
      title: '实际值',
      dataIndex: 'actual',
      key: 'actual',
      width: 260,
      render: (value: string) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: '期望条件',
      dataIndex: 'expected',
      key: 'expected',
      width: 280,
    },
  ];

  const derived = result?.derived ?? null;
  const fsInfo = result?.fsInfo ?? null;
  const fsInfoStatus = fsInfo ? FSINFO_STATUS[fsInfo.status] : null;
  const fsInfoRows = fsInfo
    ? [
        {
          label: 'RrSig @ +0 / 偏移',
          value: `${formatHex32(fsInfo.rrSig)}${fsInfo.rrSig === null ? '' : ` · ${formatOffset((fsInfo.byteOffset ?? 0) + 0)}`}`,
        },
        {
          label: 'StrucSig @ +484 / 偏移',
          value: `${formatHex32(fsInfo.strucSig)}${fsInfo.strucSig === null || fsInfo.byteOffset === null ? '' : ` · ${formatOffset(fsInfo.byteOffset + 484)}`}`,
        },
        {
          label: 'TrailSig @ +508 / 偏移',
          value: `${formatHex32(fsInfo.trailSig)}${fsInfo.trailSig === null || fsInfo.byteOffset === null ? '' : ` · ${formatOffset(fsInfo.byteOffset + 508)}`}`,
        },
        {
          label: 'freeCount @ +488',
          value:
            fsInfo.freeCount === FSINFO_UNKNOWN_VALUE
              ? '0xFFFFFFFF（未知）'
              : formatInteger(fsInfo.freeCount),
        },
        {
          label: 'nextFree @ +492',
          value:
            fsInfo.nextFree === FSINFO_UNKNOWN_VALUE
              ? '0xFFFFFFFF（未知）'
              : formatInteger(fsInfo.nextFree),
        },
      ]
    : [];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">本地只读 · 仅解析 BPB / FSInfo · 不遍历 FAT 或目录</Tag>
          <div
            className={dragging ? styles.dropzoneActive : styles.dropzone}
            role="button"
            tabIndex={0}
            aria-label="选择或拖入 FAT32 磁盘镜像、分区镜像或引导扇区文件"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragEnter={(event) => {
              event.preventDefault();
              dragDepth.current += 1;
              setDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              event.preventDefault();
              dragDepth.current -= 1;
              if (dragDepth.current <= 0) setDragging(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              dragDepth.current = 0;
              setDragging(false);
              const file = event.dataTransfer.files.item(0);
              if (file) void handleFile(file);
            }}
          >
            <FileSearchOutlined className={styles.dropIcon} />
            <strong>{loading ? '正在读取所需扇区…' : '点击选择，或拖入磁盘镜像 / 引导扇区'}</strong>
            <span className={styles.dropHint}>
              支持 .img、.bin 等任意扩展名；只读取前 512 字节及可选 FSInfo 扇区，不上传文件
            </span>
          </div>
          <input
            ref={inputRef}
            type="file"
            className={styles.hiddenInput}
            accept=".img,.bin,.fat,.32,application/octet-stream"
            onChange={(event) => {
              const file = event.target.files?.item(0);
              event.target.value = '';
              if (file) void handleFile(file);
            }}
          />
          <div className={styles.actions}>
            <Button icon={<UploadOutlined />} onClick={() => inputRef.current?.click()} loading={loading}>
              选择镜像
            </Button>
            <Button onClick={loadDemo}>载入最小合法演示扇区</Button>
            <Button
              icon={<DownloadOutlined />}
              onClick={() => {
                downloadBlob(createFat32BootSector(), 'fat32-demo-boot-sector.bin', 'application/octet-stream');
                message.success('已下载 512 字节演示引导扇区（不含 FAT 与数据区）');
              }}
            >
              下载演示扇区
            </Button>
            <Button icon={<ClearOutlined />} onClick={clear} disabled={!loaded && !readError}>
              清空
            </Button>
          </div>
          <p className={styles.hint}>
            演示文件仅含可通过 BPB 基础检查的引导扇区，不是完整可挂载文件系统。上传完整磁盘镜像时，
            本工具从文件偏移 0 解析；若镜像包含 MBR/GPT 或分区偏移，请先提取目标分区的引导扇区。
          </p>
          {readError ? <Alert type="error" showIcon message={readError} /> : null}
        </Space>
      </Card>

      {!result ? (
        <Card className={styles.card}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="尚未解析文件。可上传引导扇区，或先载入演示样例。"
          />
        </Card>
      ) : (
        <>
          <Card className={styles.card}>
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <div className={styles.fileBar}>
                <FileOutlined />
                <span className={styles.fileName}>{loaded?.name}</span>
                {loaded?.demo ? <Tag color="blue">内置演示</Tag> : null}
                <Tag>文件大小 {formatInteger(loaded?.size ?? result.inputSize)} B</Tag>
                <Tag color={result.errorCount > 0 ? 'error' : 'success'}>
                  {result.errorCount} 个错误
                </Tag>
                <Tag color={result.warningCount > 0 ? 'warning' : 'default'}>
                  {result.warningCount} 个警告
                </Tag>
              </div>
              {result.errorCount === 0 ? (
                <Alert
                  type="success"
                  showIcon
                  message="BPB 基础结构与 FAT32 簇数阈值检查通过"
                  description="这不代表 FAT、根目录或实际文件数据完整；本工具不会遍历或验证这些区域。"
                />
              ) : (
                <Alert
                  type="error"
                  showIcon
                  message={`发现 ${result.errorCount} 个错误、${result.warningCount} 个警告`}
                  description="请结合下方字段偏移、实际值和期望条件判断。截断或非标准字段仍会尽可能展示。"
                />
              )}
              <div className={styles.actions}>
                <Button icon={<CopyOutlined />} onClick={() => void copyJson()}>
                  复制 JSON
                </Button>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() => downloadText(json, 'fat32-bpb-report.json')}
                >
                  下载 JSON
                </Button>
              </div>
            </Space>
          </Card>

          <Card className={styles.card} title="容量、布局与 FAT 类型推算">
            <div className={styles.summaryGrid}>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>总扇区数</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.totalSectors)}</span>
                <span className={styles.muted}>
                  来源：{derived?.totalSectorsSource ?? '无法确定（需完整 BPB）'}
                </span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>每 FAT 扇区数</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.fatSize)}</span>
                <span className={styles.muted}>来源：{derived?.fatSizeSource ?? '—'}</span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>数据区起始扇区</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.dataStartSector)}</span>
                <span className={styles.muted}>reservedSectorCount + numFATs × fatSize</span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>数据扇区数</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.dataSectors)}</span>
                <span className={styles.muted}>totalSectors − dataStartSector</span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>总数据簇数</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.totalClusters)}</span>
                <span className={styles.muted}>数据扇区数 ÷ 每簇扇区数，向下取整</span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>按簇数判定</span>
                <span className={styles.summaryValue}>{derived?.fatType ?? 'UNKNOWN'}</span>
                <span className={styles.muted}>
                  &lt;4085 FAT12；&lt;65525 FAT16；≥65525 FAT32。不读取 fsType 字符串判定。
                </span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>FSInfo 字节偏移</span>
                <span className={styles.summaryValue}>{formatInteger(derived?.fsInfoByteOffset)} B</span>
                <span className={styles.muted}>
                  {derived?.fsInfoByteOffset === null
                    ? '扇区大小无效或字段截断'
                    : `扇区号 ${formatInteger(result.boot.fsInfoSector)} × 每扇区字节数；相对所提供卷起点`}
                </span>
              </div>
              <div className={styles.summaryCell}>
                <span className={styles.summaryLabel}>备份引导扇区字节偏移</span>
                <span className={styles.summaryValue}>
                  {formatInteger(derived?.backupBootByteOffset)} B
                </span>
                <span className={styles.muted}>
                  扇区号 {formatInteger(result.boot.backupBootSector)}；0 不代表存在备份。未加 hiddenSectors。
                </span>
              </div>
            </div>
            <div className={styles.capacityGrid}>
              <span>容量（按声明总扇区数 × bytesPerSector）</span>
              <code>{formatCapacity(derived?.capacity.bytes ?? null, 'B')}</code>
              <code>{formatCapacity(derived?.capacity.kib ?? null, 'KiB')}</code>
              <code>{formatCapacity(derived?.capacity.mib ?? null, 'MiB')}</code>
              <code>{formatCapacity(derived?.capacity.gib ?? null, 'GiB')}</code>
            </div>
          </Card>

          <Card className={styles.card} title="FSInfo 可选扇区">
            <Space direction="vertical" size="small" style={{ width: '100%' }}>
              <div>
                {fsInfoStatus ? <Tag color={fsInfoStatus.color}>{fsInfoStatus.label}</Tag> : null}
                <span className={styles.muted}>
                  绝对偏移 {formatOffset(fsInfo?.byteOffset ?? null)}；只有镜像实际包含该扇区时才读取。
                </span>
              </div>
              {fsInfo?.status === 'not-provided' ? (
                <Alert
                  type="info"
                  showIcon
                  message="未提供 FSInfo 数据"
                  description="当前文件只包含 BPB 或未覆盖声明的 FSInfo 偏移；这不是 BPB 错误。"
                />
              ) : null}
              <div className={styles.fsInfoGrid}>
                {fsInfoRows.map((row) => (
                  <div key={row.label} className={styles.fsInfoRow}>
                    <span className={styles.muted}>{row.label}</span>
                    <code>{row.value}</code>
                  </div>
                ))}
              </div>
            </Space>
          </Card>

          <Card className={styles.card} title={`诊断（${result.issues.length}）`}>
            {result.issues.length === 0 ? (
              <Alert type="success" showIcon message="没有字段或签名诊断" />
            ) : (
              <Table<Fat32Issue>
                rowKey={(issue) => `${issue.code}-${issue.offset ?? 'derived'}-${issue.actual}`}
                columns={issueColumns}
                dataSource={result.issues}
                pagination={false}
                size="small"
                scroll={{ x: 820 }}
              />
            )}
          </Card>

          <Card className={styles.card} title="BPB 字段偏移、原始值与说明">
            <Table
              rowKey="key"
              columns={fieldColumns}
              dataSource={FAT32_BPB_FIELDS}
              pagination={false}
              size="small"
              scroll={{ x: 980 }}
            />
            <p className={styles.hint}>
              偏移均相对于上传数据起点。若上传的是分区引导扇区，该起点就是分区起点；隐藏扇区数不会叠加到
              FSInfo 或备份引导扇区偏移中。
            </p>
          </Card>

          <Card className={styles.card} title="完整 JSON 结果">
            <details>
              <summary className={styles.jsonSummary}>展开查看可复制的结构化解析结果</summary>
              <pre className={styles.json}>{json}</pre>
            </details>
          </Card>
        </>
      )}
    </div>
  );
};

export default Fat32BpbParser;
