'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Input,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import { CheckCircleFilled, CloseCircleFilled, FileOutlined } from '@ant-design/icons';
import { copyToClipboard } from '@/lib/utils';
import {
  type ChecksumResult,
  compareChecksum,
  computeFileChecksums,
  formatFileSize,
} from './utils/checksum';
import { MAX_FILE_SIZE } from './constants';
import styles from './index.module.css';

/**
 * 已读取文件的元信息与校验和结果
 */
interface LoadedFile {
  /** 文件名 */
  name: string;
  /** 文件字节数 */
  size: number;
  /** 四种算法的校验和结果 */
  checksums: ChecksumResult[];
}

/**
 * 本地文件哈希校验工具。拖拽或选择文件后在浏览器内计算 MD5/SHA-1/SHA-256/SHA-512，
 * 支持粘贴期望值做一致性比对；文件仅在本地读取，绝不上传。
 *
 * @param _props - 工具组件属性（本工具使用文件输入，无默认样例）
 * @returns 工具交互界面
 */
const FileHashChecksum: React.FC<ToolComponentProps> = (_props) => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [loaded, setLoaded] = React.useState<LoadedFile | null>(null);
  const [expected, setExpected] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  /**
   * 读取本地文件字节并计算全部四种校验和
   *
   * @param file - 用户选择或拖入的文件
   */
  async function handleFile(file: File) {
    setError(null);
    if (file.size > MAX_FILE_SIZE) {
      setError('文件超过 200 MB 上限，为避免浏览器内存压力请使用本地命令行工具。');
      return;
    }
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const checksums = await computeFileChecksums(new Uint8Array(buffer));
      setLoaded({ name: file.name, size: file.size, checksums });
      setExpected('');
    } catch {
      setError('文件读取或摘要计算失败，请重试。');
      setLoaded(null);
    } finally {
      setLoading(false);
    }
  }

  const handleCopy = async (value: string) => {
    await copyToClipboard(value);
    message.success('复制成功');
  };

  const columns = [
    {
      title: '算法',
      dataIndex: 'algorithm',
      key: 'algorithm',
      width: 180,
      render: (algorithm: string, record: ChecksumResult) => (
        <Space size={8}>
          <span className={styles.algName}>{algorithm}</span>
          <Tag>{record.bits} 位</Tag>
        </Space>
      ),
    },
    {
      title: '校验和（小写十六进制）',
      dataIndex: 'value',
      key: 'value',
      render: (value: string) => <span className={styles.mono}>{value}</span>,
    },
    {
      title: '比对',
      key: 'match',
      width: 110,
      render: (_: unknown, record: ChecksumResult) => {
        const match = compareChecksum(expected, record.value);
        if (!match.hasExpected) return <span className={styles.muted}>—</span>;
        return match.matched ? (
          <span className={styles.matchOk}>
            <CheckCircleFilled /> 一致
          </span>
        ) : (
          <span className={styles.matchBad}>
            <CloseCircleFilled /> 不一致
          </span>
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      render: (_: unknown, record: ChecksumResult) => (
        <Button size="small" onClick={() => handleCopy(record.value)}>
          复制
        </Button>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Tag color="blue">纯浏览器本地运算：文件仅在本机读取，绝不上传服务器</Tag>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void handleFile(file);
            }}
            className={isDragging ? styles.dropzoneActive : styles.dropzone}
          >
            <FileOutlined className={styles.dropIcon} />
            <span>{loading ? '正在计算校验和……' : '点击选择文件，或将文件拖拽到此处'}</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            className={styles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = '';
            }}
          />

          {error ? <Alert type="error" showIcon message={error} /> : null}

          {loaded ? (
            <>
              <Alert
                type="info"
                showIcon
                message={
                  <span>
                    <span className={styles.mono}>{loaded.name}</span>
                    <span className={styles.muted}>
                      {' '}
                      · {formatFileSize(loaded.size)}（{loaded.size.toLocaleString()} 字节）
                    </span>
                  </span>
                }
              />

              <Input.TextArea
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
                placeholder="可选：粘贴官方/期望值（自动忽略大小写与空白），与下方各算法结果实时比对"
                autoSize={{ minRows: 2, maxRows: 4 }}
                spellCheck={false}
                className={styles.mono}
              />

              <Table
                rowKey="algorithm"
                size="small"
                pagination={false}
                columns={columns}
                dataSource={loaded.checksums}
              />
            </>
          ) : null}
        </Space>
      </Card>
    </div>
  );
};

export default FileHashChecksum;
