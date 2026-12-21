'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  InputNumber,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileOutlined,
  ReloadOutlined,
  SwapOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_BUILD_PAYLOAD,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_EXTENSIONS,
  DEFAULT_SAMPLE_INPUT,
  DEFAULT_TRAILERS,
} from './constants';
import {
  buildChunked,
  bytesToHex,
  decodeText,
  DEFAULT_LIMITS,
  encodeText,
  parseChunked,
  parseExtensionInput,
  parseTrailerInput,
  type ChunkParseError,
  type ParsedChunk,
  type TextEncoding,
  type TrailerField,
} from './utils/chunked';
import styles from './index.module.css';

const PREVIEW_TEXT_BYTES = 8192;
const PREVIEW_HEX_BYTES = 256;
const PREVIEW_WIRE_BYTES = 4096;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  message.success(`已开始下载 ${filename}`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadBytes(bytes: Uint8Array, filename: string): void {
  downloadBlob(new Blob([bytes.slice().buffer], { type: 'application/octet-stream' }), filename);
}

function downloadText(text: string, filename: string): void {
  downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
}

const errorCategoryLabels: Record<ChunkParseError['category'], string> = {
  truncated: '截断或不完整',
  syntax: '协议格式错误',
  limit: '超过资源限制',
  trailing: '存在多余数据',
};

const trailerColumns: ColumnsType<TrailerField> = [
  { title: '#', dataIndex: 'index', width: 56 },
  {
    title: '字段名',
    dataIndex: 'name',
    width: 200,
    render: (name: string) => <code className={styles.mono}>{name}</code>,
  },
  {
    title: '值',
    dataIndex: 'value',
    render: (value: string) => <code className={styles.mono}>{value || '（空字符串）'}</code>,
  },
  {
    title: '偏移 / 行',
    width: 130,
    render: (_, row) => <span className={styles.mono}>{row.offset} / {row.line}</span>,
  },
];

interface HttpChunkedCodecProps {
  defaultInput?: string;
}

const HttpChunkedCodec: React.FC<HttpChunkedCodecProps> = ({ defaultInput }) => {
  const [mode, setMode] = React.useState('parse');
  const [encoding, setEncoding] = React.useState<TextEncoding>('utf-8');
  const [parseText, setParseText] = React.useState(defaultInput || DEFAULT_SAMPLE_INPUT);
  const [parseBytes, setParseBytes] = React.useState<Uint8Array | null>(null);
  const [parseFileName, setParseFileName] = React.useState('');
  const [buildText, setBuildText] = React.useState(DEFAULT_BUILD_PAYLOAD);
  const [buildBytes, setBuildBytes] = React.useState<Uint8Array | null>(null);
  const [buildFileName, setBuildFileName] = React.useState('');
  const [chunkSize, setChunkSize] = React.useState(DEFAULT_CHUNK_SIZE);
  const [extensionsText, setExtensionsText] = React.useState(DEFAULT_EXTENSIONS);
  const [trailersText, setTrailersText] = React.useState(DEFAULT_TRAILERS);
  const [wireView, setWireView] = React.useState<'text' | 'crlf' | 'hex'>('text');

  const parseState = React.useMemo(() => {
    try {
      const bytes = parseBytes ?? encodeText(parseText, encoding);
      return { result: parseChunked(bytes, { encoding }), inputError: null as string | null };
    } catch (error) {
      return {
        result: null,
        inputError: error instanceof Error ? error.message : '输入编码失败',
      };
    }
  }, [encoding, parseBytes, parseText]);

  const buildState = React.useMemo(() => {
    try {
      const payload = buildBytes ?? encodeText(buildText, encoding);
      const extensions = parseExtensionInput(extensionsText);
      const trailers = parseTrailerInput(trailersText);
      const wire = buildChunked(payload, { chunkSize, extensions, trailers, encoding });
      const roundTrip = parseChunked(wire, { encoding });
      return { wire, roundTrip, error: null as string | null };
    } catch (error) {
      return {
        wire: null,
        roundTrip: null,
        error: error instanceof Error ? error.message : '构造失败',
      };
    }
  }, [buildBytes, buildText, chunkSize, encoding, extensionsText, trailersText]);

  const handleCopy = async (text: string, label = '内容') => {
    try {
      await copyToClipboard(text);
      message.success(`${label}已复制到剪贴板`);
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  const loadFile = async (
    file: File,
    target: 'parse' | 'build',
  ) => {
    if (file.size > DEFAULT_LIMITS.maxInputBytes) {
      message.error(`文件为 ${formatBytes(file.size)}，超过 ${formatBytes(DEFAULT_LIMITS.maxInputBytes)} 输入上限`);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (target === 'parse') {
        setParseBytes(bytes);
        setParseFileName(file.name);
      } else {
        setBuildBytes(bytes);
        setBuildFileName(file.name);
      }
      message.success(`已读取 ${file.name}（${formatBytes(bytes.length)}）`);
    } catch {
      message.error('文件读取失败');
    }
  };

  const clearParse = () => {
    setParseBytes(null);
    setParseFileName('');
    setParseText('');
  };

  const loadParseSample = () => {
    setParseBytes(null);
    setParseFileName('');
    setParseText(DEFAULT_SAMPLE_INPUT);
  };

  const useBuiltForParse = () => {
    if (!buildState.wire || buildState.roundTrip?.error) return;
    setParseBytes(buildState.wire.slice());
    setParseFileName('constructed-chunked.http');
    setParseText('');
    setMode('parse');
    message.success('构造结果已作为字节输入载入解析器');
  };

  const result = parseState.result;
  const wire = buildState.wire;
  const wirePreview = wire?.subarray(0, PREVIEW_WIRE_BYTES) ?? new Uint8Array();
  const wirePreviewText = decodeText(wirePreview, 'latin1');
  const wireDisplay = wireView === 'hex'
    ? bytesToHex(wirePreview)
    : wireView === 'crlf'
      ? wirePreviewText.replace(/\r/g, '␍').replace(/\n/g, '␊\n')
      : wirePreviewText;
  const payloadTextPreview = result
    ? decodeText(result.payload.subarray(0, PREVIEW_TEXT_BYTES), encoding)
    : '';
  const payloadHexPreview = result
    ? bytesToHex(result.payload.subarray(0, PREVIEW_HEX_BYTES))
    : '';

  const chunkColumns: ColumnsType<ParsedChunk> = [
    {
      title: '序号',
      dataIndex: 'index',
      width: 76,
      render: (index: number, row) => (
        <Space size={4}>
          <span>{index}</span>
          {row.isLast && <Tag color="green">last</Tag>}
        </Space>
      ),
    },
    {
      title: '大小',
      dataIndex: 'size',
      width: 120,
      render: (size: number, row) => (
        <div>
          <div className={styles.mono}>{size.toLocaleString()} B</div>
          <div className={styles.subtle}>0x{size.toString(16).toUpperCase()}</div>
          {!row.complete && <Tag color="red">仅收到 {row.actualSize} B</Tag>}
        </div>
      ),
    },
    {
      title: '偏移（字节，从 0 开始）',
      width: 190,
      render: (_, row) => (
        <div className={styles.mono}>
          <div>size @ {row.sizeLineOffset}，行 {row.sizeLine}</div>
          <div className={styles.subtle}>data [{row.dataOffset}, {row.dataEnd})</div>
        </div>
      ),
    },
    {
      title: '扩展',
      dataIndex: 'extensions',
      width: 210,
      render: (extensions: ParsedChunk['extensions']) => extensions.length ? (
        <Space size={[4, 4]} wrap>
          {extensions.map((extension) => (
            <Tag key={`${extension.offset}-${extension.name}`} title={extension.rawValue ?? ''}>
              {extension.name}{extension.value === null ? '' : `=${extension.value}`}
            </Tag>
          ))}
        </Space>
      ) : <span className={styles.subtle}>—</span>,
    },
    {
      title: '数据预览（转义控制字符）',
      dataIndex: 'dataPreview',
      width: 230,
      render: (preview: string, row) => (
        <code className={styles.previewCell}>
          {preview || '—'}{row.previewTruncated ? ' …' : ''}
        </code>
      ),
    },
    {
      title: `HEX 预览（最多 ${DEFAULT_LIMITS.previewBytes} B）`,
      dataIndex: 'dataHex',
      width: 280,
      render: (hex: string, row) => (
        <code className={styles.hexCell}>{hex || '—'}{row.previewTruncated ? ' …' : ''}</code>
      ),
    },
  ];

  const encodingControl = (
    <Space wrap>
      <Typography.Text type="secondary">字节编码</Typography.Text>
      <Space.Compact>
        <Button type={encoding === 'utf-8' ? 'primary' : 'default'} onClick={() => setEncoding('utf-8')}>
          UTF-8
        </Button>
        <Button type={encoding === 'latin1' ? 'primary' : 'default'} onClick={() => setEncoding('latin1')}>
          Latin-1
        </Button>
      </Space.Compact>
    </Space>
  );

  const parseContent = (
    <div className={styles.stack}>
      <Card
        title="输入已分离的 chunked body"
        extra={<Space wrap>{encodingControl}</Space>}
      >
        <div className={styles.stack}>
          <Alert
            type="info"
            showIcon
            message="不要包含起始行或头部；首字节应是 chunk-size。协议行严格使用 CRLF，chunk data 内的 CRLF 不受影响。"
          />
          {parseBytes ? (
            <div className={styles.fileBar}>
              <Space wrap>
                <FileOutlined />
                <strong>{parseFileName}</strong>
                <Tag>{formatBytes(parseBytes.length)}</Tag>
              </Space>
              <Button danger type="text" icon={<ClearOutlined />} onClick={clearParse}>移除文件</Button>
            </div>
          ) : (
            <Input.TextArea
              value={parseText}
              onChange={(event) => setParseText(event.target.value)}
              placeholder={'4\r\nWiki\r\n0\r\n\r\n'}
              autoSize={{ minRows: 7, maxRows: 18 }}
              className={styles.editor}
              aria-label="chunked body 文本输入"
            />
          )}
          <div className={styles.actions}>
            <Space wrap>
              <Upload
                accept=".bin,.dat,.txt,.http,.chunked"
                showUploadList={false}
                beforeUpload={(file) => {
                  void loadFile(file, 'parse');
                  return Upload.LIST_IGNORE;
                }}
              >
                <Button icon={<UploadOutlined />}>选择文件字节</Button>
              </Upload>
              <Button
                onClick={() => {
                  setParseText((current) => current.replace(/\r\n|\r|\n/g, '\r\n'));
                  message.info('已将整个文本的换行统一为 CRLF；若 data 内含应保留的 LF，请改用文件字节');
                }}
              >
                文本换行转为 CRLF
              </Button>
              <Button icon={<ReloadOutlined />} onClick={loadParseSample}>载入示例</Button>
              <Button icon={<ClearOutlined />} onClick={clearParse}>清空</Button>
            </Space>
            <Typography.Text type="secondary">
              输入上限 {formatBytes(DEFAULT_LIMITS.maxInputBytes)}；文本按所选编码转为字节（默认 UTF-8）
            </Typography.Text>
          </div>
          {parseState.inputError && <Alert type="error" showIcon message="文本无法编码" description={parseState.inputError} />}
        </div>
      </Card>

      {result && (
        <>
          <Card title="解析摘要与诊断">
            <div className={styles.stats}>
              <div className={styles.metric}><span>数据 chunk</span><strong>{result.dataChunkCount}</strong></div>
              <div className={styles.metric}><span>payload</span><strong>{formatBytes(result.payloadBytes)}</strong></div>
              <div className={styles.metric}><span>trailer</span><strong>{result.trailers.length}</strong></div>
              <div className={styles.metric}><span>已消费 / 总输入</span><strong>{result.consumedBytes} / {result.totalBytes}</strong></div>
            </div>
            {result.error ? (
              <Alert
                className={styles.diagnostic}
                type="error"
                showIcon
                message={`${errorCategoryLabels[result.error.category]} · ${result.error.code}`}
                description={(
                  <div>
                    <div>{result.error.message}</div>
                    <div className={styles.mono}>offset = {result.error.offset}（从 0 开始），协议行 = {result.error.line}（从 1 开始；data 内换行不计入行号）</div>
                    {(result.chunks.length > 0 || result.payloadBytes > 0) && <div>下方保留已解析部分；下载按钮仅针对这些已确认字节。</div>}
                  </div>
                )}
              />
            ) : (
              <Alert className={styles.diagnostic} type="success" showIcon message="完整 chunked body 解析成功，结尾 CRLF 后无多余数据" />
            )}
            {result.warnings.map((warning) => (
              <Alert
                key={`${warning.code}-${warning.offset}`}
                className={styles.diagnostic}
                type="warning"
                showIcon
                message={`${warning.code} @ offset ${warning.offset}`}
                description={warning.message}
              />
            ))}
          </Card>

          <Card title={`Chunk 列表（${result.chunks.length}，含 last-chunk）`}>
            <Table<ParsedChunk>
              rowKey={(row) => `${row.index}-${row.sizeLineOffset}`}
              columns={chunkColumns}
              dataSource={result.chunks}
              scroll={{ x: 1120 }}
              pagination={{ pageSize: 8, showSizeChanger: false, hideOnSinglePage: true }}
              size="small"
              locale={{ emptyText: '尚未解析出完整 size 行' }}
            />
          </Card>

          <Card title={`Trailers（${result.trailers.length}）`}>
            <Table<TrailerField>
              rowKey={(row) => `${row.index}-${row.offset}`}
              columns={trailerColumns}
              dataSource={result.trailers}
              pagination={false}
              size="small"
              locale={{ emptyText: '无 trailer 字段；last-chunk 后直接以空行结束' }}
            />
          </Card>

          <Card
            title={`拼接 Payload · ${formatBytes(result.payloadBytes)}`}
            extra={(
              <Space wrap>
                <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopy(decodeText(result.payload, encoding), '完整 payload 文本')}>复制全文</Button>
                <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopy(bytesToHex(result.payload), '完整 payload HEX')}>复制 HEX</Button>
                <Button size="small" icon={<DownloadOutlined />} onClick={() => downloadBytes(result.payload, 'payload.bin')}>下载二进制</Button>
                <Button size="small" icon={<DownloadOutlined />} onClick={() => downloadText(bytesToHex(result.payload), 'payload.hex.txt')}>下载 HEX</Button>
              </Space>
            )}
          >
            {result.error && <Alert className={styles.diagnostic} type="warning" showIcon message="当前 payload 是错误发生前的部分结果" />}
            <Typography.Text type="secondary">
              文本仅预览前 {PREVIEW_TEXT_BYTES.toLocaleString()} 字节；HEX 仅预览前 {PREVIEW_HEX_BYTES} 字节。复制和下载不受预览长度限制。
            </Typography.Text>
            <pre className={styles.payloadPreview}>{payloadTextPreview || '（零字节）'}</pre>
            <pre className={`${styles.payloadPreview} ${styles.hexPreview}`}>{payloadHexPreview || '（无 HEX）'}</pre>
          </Card>
        </>
      )}
    </div>
  );

  const buildContent = (
    <div className={styles.stack}>
      <Card title="1. Payload 与切分">
        <div className={styles.stack}>
          <div className={styles.actions}>
            {encodingControl}
            <Upload
              accept=".bin,.dat,.txt"
              showUploadList={false}
              beforeUpload={(file) => {
                void loadFile(file, 'build');
                return Upload.LIST_IGNORE;
              }}
            >
              <Button icon={<UploadOutlined />}>上传 payload 文件</Button>
            </Upload>
          </div>
          {buildBytes ? (
            <div className={styles.fileBar}>
              <Space wrap><FileOutlined /><strong>{buildFileName}</strong><Tag>{formatBytes(buildBytes.length)}</Tag></Space>
              <Button
                danger
                type="text"
                icon={<ClearOutlined />}
                onClick={() => { setBuildBytes(null); setBuildFileName(''); }}
              >
                移除文件
              </Button>
            </div>
          ) : (
            <Input.TextArea
              value={buildText}
              onChange={(event) => setBuildText(event.target.value)}
              autoSize={{ minRows: 5, maxRows: 14 }}
              className={styles.editor}
              aria-label="待编码 payload 文本"
            />
          )}
          <div className={styles.fieldGrid}>
            <label className={styles.field}>
              <span>每块最大字节数 chunkSize</span>
              <InputNumber
                min={1}
                max={DEFAULT_LIMITS.maxPayloadBytes}
                precision={0}
                value={chunkSize}
                onChange={(value) => setChunkSize(value ?? 1)}
                style={{ width: '100%' }}
              />
            </label>
            <div className={styles.limitNote}>
              <span>资源限制</span>
              <Typography.Text type="secondary">
                payload ≤ {formatBytes(DEFAULT_LIMITS.maxPayloadBytes)}，输出 ≤ {formatBytes(DEFAULT_LIMITS.maxWireBytes)}，chunk ≤ {DEFAULT_LIMITS.maxChunks}
              </Typography.Text>
            </div>
          </div>
        </div>
      </Card>

      <Card title="2. 可选扩展与 Trailers">
        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span>每块扩展（每行一个 name=value 或 name）</span>
            <Input.TextArea
              value={extensionsText}
              onChange={(event) => setExtensionsText(event.target.value)}
              autoSize={{ minRows: 4, maxRows: 10 }}
              className={styles.editor}
              placeholder={'foo=bar\nflag\nnote="a;b"'}
            />
            <Typography.Text type="secondary">应用于所有非 last 数据块；含分号、空格或引号的值会自动转义并加引号。不要在一行写多个扩展。</Typography.Text>
          </label>
          <label className={styles.field}>
            <span>Trailers（每行 Name: value，可留空）</span>
            <Input.TextArea
              value={trailersText}
              onChange={(event) => setTrailersText(event.target.value)}
              autoSize={{ minRows: 4, maxRows: 10 }}
              className={styles.editor}
              placeholder={'X-Checksum: abc123'}
            />
            <Typography.Text type="secondary">空行会被忽略；不支持折叠续行，值中不允许 CR/LF。字段值按所选编码写入。</Typography.Text>
          </label>
        </div>
      </Card>

      {buildState.error && <Alert type="error" showIcon message="无法构造" description={buildState.error} />}

      {wire && buildState.roundTrip && (
        <Card
          title="3. 构造结果"
          extra={<Tag color={buildState.roundTrip.error ? 'red' : 'green'}>
            {buildState.roundTrip.error ? '往返解析失败' : '构造→解析往返通过'}
          </Tag>}
        >
          <div className={styles.stack}>
            <div className={styles.stats}>
              <div className={styles.metric}><span>数据 chunk</span><strong>{buildState.roundTrip.dataChunkCount}</strong></div>
              <div className={styles.metric}><span>wire 长度</span><strong>{formatBytes(wire.length)}</strong></div>
              <div className={styles.metric}><span>payload</span><strong>{formatBytes(buildState.roundTrip.payloadBytes)}</strong></div>
              <div className={styles.metric}><span>结尾</span><strong className={styles.mono}>CRLF CRLF</strong></div>
            </div>
            {buildState.roundTrip.error ? (
              <Alert type="error" showIcon message={buildState.roundTrip.error.message} description={`offset ${buildState.roundTrip.error.offset}`} />
            ) : (
              <Alert type="success" showIcon message="输出使用精确 CRLF；零字节 payload 为 0\r\n\r\n，可点击下方按钮重新解析。" />
            )}
            <div className={styles.actions}>
              <Space wrap>
                <Button type="primary" icon={<SwapOutlined />} onClick={useBuiltForParse} disabled={!!buildState.roundTrip.error}>
                  用此结果解析
                </Button>
                <Button icon={<CopyOutlined />} onClick={() => void handleCopy(decodeText(wire, 'latin1'), '完整 chunked 文本')}>复制完整文本</Button>
                <Button icon={<CopyOutlined />} onClick={() => void handleCopy(bytesToHex(wire), '完整 chunked HEX')}>复制完整 HEX</Button>
              </Space>
              <Space wrap>
                <Button icon={<DownloadOutlined />} onClick={() => downloadBytes(wire, 'chunked.http')}>下载 .http</Button>
                <Button icon={<DownloadOutlined />} onClick={() => downloadBytes(wire, 'chunked.txt')}>下载文本（原始字节）</Button>
                <Button icon={<DownloadOutlined />} onClick={() => downloadText(bytesToHex(wire), 'chunked.hex.txt')}>下载 HEX</Button>
              </Space>
            </div>
            <Space wrap>
              <Typography.Text type="secondary">预览格式</Typography.Text>
              <Space.Compact>
                <Button size="small" type={wireView === 'text' ? 'primary' : 'default'} onClick={() => setWireView('text')}>文本</Button>
                <Button size="small" type={wireView === 'crlf' ? 'primary' : 'default'} onClick={() => setWireView('crlf')}>显示 CRLF</Button>
                <Button size="small" type={wireView === 'hex' ? 'primary' : 'default'} onClick={() => setWireView('hex')}>HEX</Button>
              </Space.Compact>
              <Typography.Text type="secondary">仅前 {PREVIEW_WIRE_BYTES} 字节；完整内容请复制或下载。</Typography.Text>
            </Space>
            <pre className={`${styles.wirePreview} ${wireView === 'hex' ? styles.hexPreview : ''}`}>{wireDisplay || '（无输出）'}</pre>
          </div>
        </Card>
      )}
    </div>
  );

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅处理已分离的 HTTP/1.1 chunked body"
        description="不解析起始行或头部，不处理 HTTP/2、Content-Encoding 解压、流量时序或 trailers 的业务语义。不会发起网络请求。"
      />
      <Tabs
        activeKey={mode}
        onChange={setMode}
        destroyOnHidden={false}
        items={[
          { key: 'parse', label: '解析', children: parseContent },
          { key: 'build', label: '构造', children: buildContent },
        ]}
      />
    </div>
  );
};

export default HttpChunkedCodec;
