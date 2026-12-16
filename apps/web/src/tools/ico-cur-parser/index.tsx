'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClearOutlined,
  FileImageOutlined,
  InboxOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  parseIcoCur,
  type IcoCurEntry,
  type IcoCurParseResult,
} from './utils/ico-parser';
import styles from './index.module.css';

const { Text } = Typography;

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`;
  return `${(size / 1024 / 1024).toFixed(2)} MiB`;
}

function formatRange(offset: number, size: number): string {
  return `[${offset}, ${offset + size})`;
}

/** ICO/CUR 目录检查器：只读取头部、ENTRY 和载荷签名，不渲染图像。 */
const IcoCurParser: React.FC<ToolComponentProps> = () => {
  const [result, setResult] = React.useState<IcoCurParseResult | null>(null);
  const [fileName, setFileName] = React.useState('');
  const [readError, setReadError] = React.useState('');
  const [dragging, setDragging] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const dragDepth = React.useRef(0);

  const handleFile = React.useCallback(async (file: File) => {
    setFileName(file.name);
    setReadError('');
    setResult(null);
    setReading(true);
    try {
      const buffer = await file.arrayBuffer();
      setResult(parseIcoCur(buffer, file.name));
    } catch (error) {
      setReadError(error instanceof Error ? `文件读取失败：${error.message}` : '文件读取失败，请重试');
    } finally {
      setReading(false);
    }
  }, []);

  const clear = React.useCallback(() => {
    setResult(null);
    setFileName('');
    setReadError('');
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  const isCur = result?.header?.type === 2;
  const columns: ColumnsType<IcoCurEntry> = [
    {
      title: '#',
      dataIndex: 'index',
      width: 52,
      fixed: 'left',
      render: (index: number) => index + 1,
    },
    {
      title: '尺寸',
      key: 'dimensions',
      width: 104,
      render: (_, entry) => `${entry.width} × ${entry.height}`,
    },
    {
      title: '颜色数',
      dataIndex: 'colorCount',
      width: 84,
      render: (count: number) => (count === 0 ? '0（由位深决定）' : count),
    },
    ...(isCur
      ? [
          {
            title: '热点 X',
            dataIndex: 'hotspotX',
            width: 84,
            render: (value: number | undefined) => value ?? '-',
          },
          {
            title: '热点 Y',
            dataIndex: 'hotspotY',
            width: 84,
            render: (value: number | undefined) => value ?? '-',
          },
        ]
      : [
          {
            title: 'planes',
            dataIndex: 'planes',
            width: 84,
            render: (value: number | undefined) => value ?? '-',
          },
          {
            title: 'bitCount',
            dataIndex: 'bitCount',
            width: 96,
            render: (value: number | undefined) => value ?? '-',
          },
        ]),
    {
      title: '载荷类型',
      dataIndex: 'imageKind',
      width: 112,
      render: (kind: IcoCurEntry['imageKind']) => (
        <Tag color={kind === 'png' ? 'green' : 'blue'}>
          {kind === 'png' ? 'PNG' : 'DIB / BMP'}
        </Tag>
      ),
    },
    {
      title: '大小',
      dataIndex: 'bytesInRes',
      width: 100,
      render: (size: number) => (
        <span className={styles.mono} title={`${size} 字节`}>
          {formatBytes(size)}
        </span>
      ),
    },
    {
      title: '偏移',
      dataIndex: 'imageOffset',
      width: 110,
      render: (offset: number) => <span className={styles.mono}>{offset}</span>,
    },
    {
      title: '载荷区间（不含末端）',
      key: 'range',
      width: 178,
      render: (_, entry) => (
        <span className={styles.mono}>{formatRange(entry.imageOffset, entry.bytesInRes)}</span>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card title="ICO / CUR 目录解析">
        <Alert
          className={styles.privacy}
          type="info"
          showIcon
          message="文件仅在当前浏览器本地读取和解析，不会上传或保存。本工具不渲染图像，也不展开完整 DIB 像素结构。"
        />
        <div
          className={`${styles.dropzone} ${dragging ? styles.dragging : ''}`}
          role="button"
          tabIndex={0}
          aria-label="选择或拖入 ICO、CUR 文件"
          aria-busy={reading}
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
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            dragDepth.current = Math.max(0, dragDepth.current - 1);
            if (dragDepth.current === 0) setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepth.current = 0;
            setDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
        >
          <InboxOutlined className={styles.uploadIcon} />
          <p className={styles.dropTitle}>
            {reading ? '正在读取文件…' : '点击选择，或将 .ico / .cur 文件拖到此处'}
          </p>
          <Text type="secondary" className={styles.dropHint}>
            支持多尺寸图标与光标；按 ICONDIR 和 16 字节 ENTRY 逐项校验
          </Text>
          <input
            ref={inputRef}
            className={styles.fileInput}
            type="file"
            accept=".ico,.cur,image/x-icon,image/vnd.microsoft.icon"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
        </div>

        {(fileName || result || readError) && (
          <div className={styles.fileBar}>
            <Space wrap size={8}>
              <FileImageOutlined />
              <Text strong>{fileName || '未命名文件'}</Text>
              {result ? <Tag>{formatBytes(result.fileSize)}</Tag> : null}
              {result?.ok ? <Tag color="green">解析完成</Tag> : null}
            </Space>
            <Space>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => inputRef.current?.click()}>
                更换文件
              </Button>
              <Button size="small" icon={<ClearOutlined />} onClick={clear}>
                清空
              </Button>
            </Space>
          </div>
        )}
      </Card>

      {readError ? <Alert type="error" showIcon message="无法读取文件" description={readError} /> : null}

      {!result && !readError ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="选择文件后查看文件头、条目偏移、载荷签名与异常告警"
          />
        </Card>
      ) : null}

      {result && !result.ok ? (
        <Alert
          type="error"
          showIcon
          message="ICO / CUR 结构校验失败"
          description={
            <div>
              <div>{result.error}</div>
              <div className={styles.errorMeta}>
                文件总大小：{result.fileSize} 字节{result.header ? `；已读取条目：${result.entries.length}` : ''}
              </div>
            </div>
          }
        />
      ) : null}

      {result?.ok && result.header ? (
        <>
          {result.warnings.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`发现 ${result.warnings.length} 条结构告警`}
              description={
                <ul className={styles.warningList}>
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              }
            />
          ) : null}

          <Card title="基本信息" size="small">
            <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 4 }} bordered>
              <Descriptions.Item label="格式">
                <Tag color={isCur ? 'purple' : 'geekblue'}>{isCur ? 'CUR 光标' : 'ICO 图标'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="文件总大小">
                <span className={styles.mono}>{result.fileSize} 字节</span>
              </Descriptions.Item>
              <Descriptions.Item label="ICONDIR.reserved">
                <span className={styles.mono}>{result.header.reserved}</span>
              </Descriptions.Item>
              <Descriptions.Item label="ICONDIR.type / count">
                <span className={styles.mono}>
                  {result.header.type} / {result.header.count}
                </span>
              </Descriptions.Item>
            </Descriptions>
            <div className={styles.headerHex}>
              <span className={styles.hexLabel}>ICONDIR · 偏移 0 · 6 字节</span>
              <code>{result.header.hex}</code>
            </div>
          </Card>

          <Card
            title={`图像条目（${result.entries.length}）`}
            size="small"
            extra={<Text type="secondary">展开行查看完整字段与 HEX</Text>}
          >
            <Table<IcoCurEntry>
              className={styles.entryTable}
              size="small"
              rowKey={(entry) => entry.index}
              columns={columns}
              dataSource={result.entries}
              pagination={false}
              scroll={{ x: 980 }}
              expandable={{
                expandedRowRender: (entry) => (
                  <div className={styles.entryDetail}>
                    <Descriptions size="small" column={{ xs: 1, md: 2 }}>
                      <Descriptions.Item label="原始宽高字节">
                        <span className={styles.mono}>
                          width={entry.widthRaw}，height={entry.heightRaw}（0 表示 256）
                        </span>
                      </Descriptions.Item>
                      <Descriptions.Item label="colorCount / reserved">
                        <span className={styles.mono}>
                          {entry.colorCount} / {entry.reserved}
                        </span>
                      </Descriptions.Item>
                      {isCur ? (
                        <Descriptions.Item label="热点（像素）">
                          <span className={styles.mono}>
                            hotspotX={entry.hotspotX}，hotspotY={entry.hotspotY}
                          </span>
                        </Descriptions.Item>
                      ) : (
                        <Descriptions.Item label="颜色平面 / 位深">
                          <span className={styles.mono}>
                            planes={entry.planes}，bitCount={entry.bitCount}
                          </span>
                        </Descriptions.Item>
                      )}
                      <Descriptions.Item label="图像偏移 / 大小">
                        <span className={styles.mono}>
                          {entry.imageOffset} / {entry.bytesInRes} 字节
                        </span>
                      </Descriptions.Item>
                    </Descriptions>
                    <div className={styles.hexBlock}>
                      <span className={styles.hexLabel}>
                        ENTRY #{entry.index + 1} · 目录偏移 {entry.directoryOffset} · 16 字节
                      </span>
                      <code>{entry.directoryHex}</code>
                    </div>
                    <div className={styles.hexBlock}>
                      <span className={styles.hexLabel}>
                        载荷起始 · 偏移 {entry.imageOffset}
                        {entry.bytesInRes > 16 ? ' · 仅显示前 16 字节' : ` · ${entry.bytesInRes} 字节`}
                      </span>
                      <code>{entry.payloadHex || '空载荷'}</code>
                      <Text type="secondary" className={styles.kindHint}>
                        {entry.imageKind === 'png'
                          ? '检测到完整 PNG 8 字节签名。'
                          : '未检测到 PNG 签名，按 DIB / BMP 载荷提示；未解析其内部头与像素。'}
                      </Text>
                    </div>
                  </div>
                ),
              }}
            />
          </Card>
        </>
      ) : null}

      <Alert
        type="info"
        showIcon
        message="解析范围"
        description="ICONDIR 固定为 reserved、type、count 三个小端字段；每个 ENTRY 为 16 字节。ICO 的偏移 +4/+6 是 planes/bitCount，CUR 则复用为 hotspotX/hotspotY。重叠载荷仅提示，不阻止查看目录。"
      />
    </div>
  );
};

export default IcoCurParser;
