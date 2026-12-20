'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Input,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
  message,
  type TableColumnsType,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  EyeOutlined,
  FileImageOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import { MAX_HEX_PREVIEW_BYTES, SAMPLE_CUR_HEX, SAMPLE_ICO_HEX } from './constants';
import {
  bytesToHex,
  parseHexBytes,
  parseIcoBytes,
  serializeIcoResult,
  type IcoDirectoryEntry,
  type IcoImageFormat,
  type IcoIssue,
  type IcoParseResult,
} from './utils/ico';
import styles from './index.module.css';

const { Text, Paragraph } = Typography;

interface ParsedInput {
  result: IcoParseResult | null;
  error: string | null;
}

const PREVIEW_MIME: Partial<Record<IcoImageFormat, string>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

function formatBytes(value: number): string {
  return `${value.toLocaleString('zh-CN')} B`;
}

function formatRange(entry: IcoDirectoryEntry): string {
  return `${entry.imageOffset} .. ${entry.endOffset}（不含结束位置）`;
}

function PayloadPreview({ entry, bytes }: { entry: IcoDirectoryEntry; bytes: Uint8Array }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const urlRef = React.useRef<string | null>(null);
  const mime = PREVIEW_MIME[entry.image.format];
  const canPreview = Boolean(mime) && entry.inBounds && entry.bytesInRes > 0;

  React.useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  if (!canPreview) {
    return <Text type="secondary">PNG、JPEG、GIF 或 WebP 载荷可尝试由浏览器预览；DIB 仅展示结构摘要，本工具不转换为 PNG/BMP。</Text>;
  }

  const togglePreview = (): void => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      setUrl(null);
      return;
    }
    const payload = bytes.slice(entry.imageOffset, entry.endOffset);
    const objectUrl = URL.createObjectURL(new Blob([payload.buffer as ArrayBuffer], { type: mime }));
    urlRef.current = objectUrl;
    setFailed(false);
    setUrl(objectUrl);
  };

  return (
    <Space direction="vertical" size={8}>
      <Button size="small" icon={<EyeOutlined />} onClick={togglePreview}>
        {url ? '隐藏预览' : '预览此图像载荷'}
      </Button>
      {url ? (
        <img
          src={url}
          alt={`目录项 #${entry.index + 1} 的图像载荷`}
          className={styles.previewImage}
          onError={() => setFailed(true)}
        />
      ) : null}
      {failed ? <Text type="danger">浏览器无法解码此载荷；签名可识别不代表图像数据完整。</Text> : null}
    </Space>
  );
}

const IcoCurParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_ICO_HEX);
  const [fileBytes, setFileBytes] = React.useState<Uint8Array | null>(null);
  const [fileInfo, setFileInfo] = React.useState<{ name: string; size: number } | null>(null);
  const [hexTruncated, setHexTruncated] = React.useState(false);
  const [readError, setReadError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const parsed = React.useMemo<ParsedInput>(() => {
    if (fileBytes) return { result: parseIcoBytes(fileBytes), error: null };
    if (!input.trim()) return { result: null, error: null };
    try {
      return { result: parseIcoBytes(parseHexBytes(input)), error: null };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : '十六进制输入解析失败。',
      };
    }
  }, [fileBytes, input]);

  const activeBytes = React.useMemo(() => {
    if (fileBytes) return fileBytes;
    try {
      return parseHexBytes(input);
    } catch {
      return new Uint8Array();
    }
  }, [fileBytes, input]);
  const result = parsed.result;

  const issueCounts = React.useMemo(() => {
    const counts = new Map<number, { errors: number; warnings: number }>();
    for (const item of result?.issues ?? []) {
      if (item.entryIndex === null) continue;
      const current = counts.get(item.entryIndex) ?? { errors: 0, warnings: 0 };
      if (item.severity === 'error') current.errors += 1;
      else current.warnings += 1;
      counts.set(item.entryIndex, current);
    }
    return counts;
  }, [result]);

  const json = React.useMemo(() => (result ? serializeIcoResult(result) : ''), [result]);

  const handleFile = async (file: File): Promise<false> => {
    setLoading(true);
    setReadError(null);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      setFileBytes(bytes);
      setFileInfo({ name: file.name, size: file.size });
      setHexTruncated(bytes.length > MAX_HEX_PREVIEW_BYTES);
      setInput(bytesToHex(bytes.subarray(0, MAX_HEX_PREVIEW_BYTES)));
    } catch {
      setReadError('文件读取失败，请确认文件可访问后重试。');
    } finally {
      setLoading(false);
    }
    return false;
  };

  const editHex = (value: string): void => {
    setInput(value);
    setFileBytes(null);
    setFileInfo(null);
    setHexTruncated(false);
    setReadError(null);
  };

  const loadSample = (type: 'ico' | 'cur'): void => {
    editHex(type === 'ico' ? SAMPLE_ICO_HEX : SAMPLE_CUR_HEX);
  };

  const clear = (): void => {
    editHex('');
  };

  const copyJson = async (): Promise<void> => {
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

  const isCur = result?.header?.type === 2;

  const entryColumns: TableColumnsType<IcoDirectoryEntry> = [
    {
      title: '# / 目录偏移',
      key: 'index',
      width: 104,
      fixed: 'left',
      render: (_, entry) => (
        <div className={styles.stackCell}>
          <span>#{entry.index + 1}</span>
          <span className={styles.muted}>@{entry.directoryOffset}</span>
        </div>
      ),
    },
    {
      title: '宽 × 高',
      key: 'dimensions',
      width: 116,
      render: (_, entry) => (
        <div className={styles.stackCell}>
          <span className={styles.mono}>{entry.width} × {entry.height}</span>
          <span className={styles.muted}>原始 {entry.widthByte} × {entry.heightByte}</span>
        </div>
      ),
    },
    {
      title: '颜色数 / reserved',
      key: 'colors',
      width: 132,
      render: (_, entry) => (
        <span className={styles.mono}>
          {entry.colorCount} / <span className={entry.reserved !== 0 ? styles.badNumber : undefined}>{entry.reserved}</span>
        </span>
      ),
    },
    {
      title: isCur ? '热点 X / Y' : 'planes / bitCount',
      key: 'planes',
      width: 146,
      render: (_, entry) => (
        <span className={styles.mono}>
          {entry.planesOrHotspotX} / {entry.bitCountOrHotspotY}
        </span>
      ),
    },
    {
      title: 'bytesInRes',
      dataIndex: 'bytesInRes',
      width: 112,
      render: (value: number) => <span className={styles.mono}>{formatBytes(value)}</span>,
    },
    {
      title: 'imageOffset / 结束',
      key: 'offset',
      width: 168,
      render: (_, entry) => (
        <div className={styles.stackCell}>
          <span className={`${styles.mono} ${!entry.inBounds ? styles.badNumber : ''}`}>{entry.imageOffset}</span>
          <span className={styles.muted}>end {entry.endOffset}</span>
        </div>
      ),
    },
    {
      title: '载荷识别',
      key: 'image',
      width: 190,
      render: (_, entry) => (
        <div className={styles.stackCell}>
          <Tag color={entry.image.format === 'unknown' ? 'default' : 'blue'}>{entry.image.label}</Tag>
          <span className={styles.muted}>
            {entry.image.width !== null && entry.image.height !== null
              ? `${entry.image.width} × ${entry.image.height}`
              : '尺寸未知'}
            {entry.image.bitCount !== null ? ` · ${entry.image.bitCount} bpp` : ''}
          </span>
        </div>
      ),
    },
    {
      title: '诊断',
      key: 'status',
      width: 132,
      render: (_, entry) => {
        const counts = issueCounts.get(entry.index);
        if (!counts) return <Tag color="success">未见异常</Tag>;
        return (
          <Space size={4} wrap>
            {counts.errors > 0 ? <Tag color="error">{counts.errors} 错误</Tag> : null}
            {counts.warnings > 0 ? <Tag color="warning">{counts.warnings} 警告</Tag> : null}
          </Space>
        );
      },
    },
  ];

  const issueColumns: TableColumnsType<IcoIssue> = [
    {
      title: '级别',
      dataIndex: 'severity',
      width: 82,
      render: (severity: IcoIssue['severity']) => (
        <Tag color={severity === 'error' ? 'error' : 'warning'}>
          {severity === 'error' ? '错误' : '警告'}
        </Tag>
      ),
    },
    {
      title: '代码',
      dataIndex: 'code',
      width: 218,
      render: (code: string) => <span className={styles.mono}>{code}</span>,
    },
    {
      title: '位置',
      key: 'location',
      width: 150,
      render: (_, item) => (
        <span className={styles.mono}>
          {item.entryIndex === null ? '文件头/全局' : `目录项 #${item.entryIndex + 1}`}
          {item.offset !== null ? ` · @${item.offset}` : ''}
        </span>
      ),
    },
    { title: '说明', dataIndex: 'message' },
  ];

  return (
    <div className={styles.container}>
      <Card title="ICO / CUR 容器输入">
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div className={styles.toolbar}>
            <Upload
              accept=".ico,.cur,image/x-icon,image/vnd.microsoft.icon,image/x-cursor"
              showUploadList={false}
              beforeUpload={handleFile}
            >
              <Button icon={<UploadOutlined />} loading={loading}>选择本地 .ico / .cur</Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={() => loadSample('ico')}>ICO 示例</Button>
            <Button icon={<ReloadOutlined />} onClick={() => loadSample('cur')}>CUR 示例</Button>
            <Button icon={<ClearOutlined />} onClick={clear} disabled={!input && !fileBytes}>清空</Button>
          </div>

          {fileInfo ? (
            <Alert
              type="info"
              showIcon
              message={`已读取本地文件：${fileInfo.name}（${formatBytes(fileInfo.size)}）`}
              description="解析、诊断和预览均使用完整文件字节；文件不会上传。"
            />
          ) : null}
          {hexTruncated ? (
            <Alert
              type="warning"
              showIcon
              message={`文件较大，hex 文本区仅回填前 ${MAX_HEX_PREVIEW_BYTES.toLocaleString('zh-CN')} 字节`}
              description="当前结果仍来自完整文件。一旦编辑文本区，将切换为仅解析文本区中的 hex；如需完整大文件结果，请重新选择文件。"
            />
          ) : null}
          {readError ? <Alert type="error" showIcon message={readError} /> : null}

          <Input.TextArea
            value={input}
            onChange={(event) => editHex(event.target.value)}
            placeholder="粘贴 ICO/CUR 的完整十六进制字节，例如 00 00 01 00 …"
            autoSize={{ minRows: 5, maxRows: 14 }}
            className={styles.mono}
            spellCheck={false}
          />
          <Text type="secondary">
            支持空格、换行分隔及单个 0x 前缀。十六进制粘贴会完整解析；本工具只读，不编辑、不转换、不重新打包图标。
          </Text>
        </Space>
      </Card>

      {parsed.error ? (
        <Card title="解析失败">
          <Alert type="error" showIcon message="无法读取十六进制输入" description={parsed.error} />
        </Card>
      ) : null}

      {!result && !parsed.error ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={input ? '等待有效的 ICO/CUR 字节' : '选择文件、粘贴 hex 或载入示例后查看 ICONDIR 与目录项'}
          />
        </Card>
      ) : null}

      {result ? (
        <>
          <Card
            title="ICONDIR 文件头"
            extra={
              <Button size="small" icon={<CopyOutlined />} onClick={() => void copyJson()}>
                复制 JSON
              </Button>
            }
          >
            {result.header ? (
              <Descriptions bordered size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
                <Descriptions.Item label="文件大小">{formatBytes(result.totalBytes)}</Descriptions.Item>
                <Descriptions.Item label="reserved">
                  <span className={result.header.reserved !== 0 ? styles.badNumber : styles.mono}>
                    {result.header.reserved}（应为 0）
                  </span>
                </Descriptions.Item>
                <Descriptions.Item label="type">
                  <Tag color={result.header.type === 1 || result.header.type === 2 ? 'blue' : 'error'}>
                    {result.header.typeLabel}
                  </Tag>
                  <span className={styles.mono}>{result.header.type}</span>
                </Descriptions.Item>
                <Descriptions.Item label="count">{result.header.count}</Descriptions.Item>
                <Descriptions.Item label="完整目录项">{result.header.completeEntries} / {result.header.count}</Descriptions.Item>
                <Descriptions.Item label="目录表结束偏移">{result.header.directoryEnd}</Descriptions.Item>
              </Descriptions>
            ) : (
              <Alert
                type="error"
                showIcon
                message="ICONDIR 文件头不完整"
                description={`至少需要 6 字节，当前只有 ${result.totalBytes} 字节。`}
              />
            )}
          </Card>

          {result.header ? (
            <Card title={`图像目录（${result.entries.length} 项）`}>
              <Table<IcoDirectoryEntry>
                size="small"
                rowKey="index"
                dataSource={result.entries}
                columns={entryColumns}
                scroll={{ x: 1180 }}
                pagination={result.entries.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
                locale={{ emptyText: '没有可完整读取的 16 字节目录项' }}
                expandable={{
                  expandedRowRender: (entry) => (
                    <Space direction="vertical" size={12} style={{ width: '100%' }}>
                      <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }}>
                        <Descriptions.Item label="目录项偏移">{entry.directoryOffset}</Descriptions.Item>
                        <Descriptions.Item label="宽度字节 / 高度字节">{entry.widthByte} / {entry.heightByte}（0 表示 256）</Descriptions.Item>
                        <Descriptions.Item label="颜色数">{entry.colorCount}</Descriptions.Item>
                        <Descriptions.Item label="目录 reserved">{entry.reserved}</Descriptions.Item>
                        <Descriptions.Item label={isCur ? '热点 X' : 'planes'}>{entry.planesOrHotspotX}</Descriptions.Item>
                        <Descriptions.Item label={isCur ? '热点 Y' : 'bitCount'}>{entry.bitCountOrHotspotY}</Descriptions.Item>
                        <Descriptions.Item label="数据长度">{formatBytes(entry.bytesInRes)}</Descriptions.Item>
                        <Descriptions.Item label="数据范围"><span className={styles.mono}>{formatRange(entry)}</span></Descriptions.Item>
                        <Descriptions.Item label="前 8 字节"><span className={styles.mono}>{entry.image.magicHex || '（空）'}</span></Descriptions.Item>
                        {entry.image.format === 'dib' ? <>
                          <Descriptions.Item label="DIB 头大小">{entry.image.dibHeaderSize} B</Descriptions.Item>
                          <Descriptions.Item label="biHeight 原值">{entry.image.dibHeight}</Descriptions.Item>
                          <Descriptions.Item label="XOR 位图估算高度">{entry.image.xorHeight ?? '—'}（biHeight 绝对值 / 2）</Descriptions.Item>
                          <Descriptions.Item label="biCompression">{entry.image.compression ?? '—'}</Descriptions.Item>
                        </> : null}
                        {entry.image.format === 'png' ? <>
                          <Descriptions.Item label="PNG 位深">{entry.image.bitCount ?? '—'}</Descriptions.Item>
                          <Descriptions.Item label="PNG color type">{entry.image.colorType ?? '—'}</Descriptions.Item>
                          <Descriptions.Item label="IHDR 完整">{entry.image.metadataComplete ? '是' : '否'}</Descriptions.Item>
                        </> : null}
                        {entry.overlaps.length > 0 ? (
                          <Descriptions.Item label="重叠条目">{entry.overlaps.map((index) => `#${index + 1}`).join('、')}</Descriptions.Item>
                        ) : null}
                      </Descriptions>
                      <PayloadPreview
                        key={`${entry.index}-${entry.imageOffset}-${entry.endOffset}`}
                        entry={entry}
                        bytes={activeBytes}
                      />
                    </Space>
                  ),
                  rowExpandable: (entry) => entry.bytesInRes > 0 || entry.image.magicHex.length > 0,
                }}
              />
            </Card>
          ) : null}

          <Card title={`诊断（${result.errorCount} 错误 / ${result.warningCount} 警告）`}>
            {result.issues.length === 0 ? (
              <Alert type="success" showIcon message="未发现当前实现覆盖的结构问题" />
            ) : (
              <Table<IcoIssue>
                size="small"
                rowKey={(item) => `${item.severity}-${item.code}-${item.entryIndex}-${item.offset}-${item.message}`}
                dataSource={result.issues}
                columns={issueColumns}
                scroll={{ x: 760 }}
                pagination={result.issues.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
              />
            )}
          </Card>

          <Card title="解析结果 JSON">
            <Paragraph type="secondary">
              包含文件头、全部完整目录项、图像尺寸/位深摘要与诊断，不包含完整图像载荷或对象 URL。
            </Paragraph>
            <details>
              <summary className={styles.jsonSummary}>展开 JSON 预览（最多前 12,000 字符）</summary>
              <pre className={styles.json}>
                {json.length > 12000 ? `${json.slice(0, 12000)}\n……预览已截断，请复制完整 JSON。` : json}
              </pre>
            </details>
          </Card>

          <Alert
            type="info"
            showIcon
            icon={<FileImageOutlined />}
            message="校验边界"
            description="检查 ICONDIR reserved/type/count、16 字节目录项截断、条目 reserved、载荷越界、目录/条目间重叠及常见图像签名。重叠仅警告；不验证 PNG CRC、像素数据、DIB 压缩合法性或图标实际显示效果，结构通过不代表图像一定可解码。"
          />
        </>
      ) : null}
    </div>
  );
};

export default IcoCurParser;
