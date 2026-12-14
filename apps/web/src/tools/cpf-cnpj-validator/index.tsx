'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Descriptions, Empty, Input, Space, Tag, message } from 'antd';
import {
  CheckCircleTwoTone,
  CloseCircleTwoTone,
  CopyOutlined,
  FileSearchOutlined,
  RetweetOutlined,
} from '@ant-design/icons';
import type { BatchItem } from './utils/cpfCnpj';
import { validateBatch } from './utils/cpfCnpj';
import { EMPTY_INPUT_PLACEHOLDER, SAMPLE_INPUT } from './constants';
import styles from './index.module.css';

function ResultRow({ item }: { item: BatchItem }) {
  const handleCopy = async () => {
    if (!item.formatted) {
      return;
    }
    try {
      await navigator.clipboard.writeText(item.formatted);
      message.success('已复制格式化结果');
    } catch {
      message.error('复制失败，请手动选择文本');
    }
  };

  return (
    <div className={`${styles.resultRow} ${item.valid ? styles.valid : styles.invalid}`}>
      <div className={styles.resultHeader}>
        <Space size="small" align="center">
          {item.valid ? (
            <CheckCircleTwoTone twoToneColor="#52c41a" className={styles.statusIcon} />
          ) : (
            <CloseCircleTwoTone twoToneColor="#ff4d4f" className={styles.statusIcon} />
          )}
          <span className={styles.lineLabel}>第 {item.line} 行</span>
          {item.type && <Tag color={item.type === 'CPF' ? 'blue' : 'purple'}>{item.type}</Tag>}
          <Tag color={item.valid ? 'success' : 'error'}>{item.valid ? '合法' : '非法'}</Tag>
        </Space>
        {item.valid && item.formatted && (
          <Button
            type="text"
            size="small"
            icon={<CopyOutlined />}
            onClick={handleCopy}
            aria-label={`复制第 ${item.line} 行结果`}
          >
            复制
          </Button>
        )}
      </div>

      <div className={styles.digitsLine}>
        <span className={styles.muted}>原始：</span>
        <code>{item.raw.trim() || '（空）'}</code>
      </div>

      {item.valid ? (
        <>
          <div className={styles.digitsLine}>
            <span className={styles.muted}>格式化：</span>
            <code className={styles.formatted}>{item.formatted}</code>
          </div>
          {item.type === 'CNPJ' && (
            <Descriptions size="small" column={3} className={styles.splitBox}>
              <Descriptions.Item label="基座号">{item.base}</Descriptions.Item>
              <Descriptions.Item label="分支机构号">{item.branch}</Descriptions.Item>
              <Descriptions.Item label="校验位">{item.checkDigits}</Descriptions.Item>
            </Descriptions>
          )}
          {item.type === 'CPF' && (
            <div className={styles.digitsLine}>
              <span className={styles.muted}>校验位：</span>
              <code>{item.checkDigits}</code>
            </div>
          )}
        </>
      ) : (
        <Alert
          className={styles.reasonAlert}
          type="error"
          showIcon
          message={item.reason ?? '无法识别该输入'}
        />
      )}
    </div>
  );
}

export default function CpfCnpjValidator() {
  const [input, setInput] = useState('');
  const [messageApi, contextHolder] = message.useMessage();

  const items = useMemo(() => validateBatch(input), [input]);
  const validCount = items.filter((item) => item.valid).length;

  const handleSample = () => {
    setInput(SAMPLE_INPUT);
  };

  const handleClear = () => {
    setInput('');
  };

  const handleCopyAll = async () => {
    const text = items
      .filter((item) => item.valid && item.formatted)
      .map((item) => item.formatted)
      .join('\n');
    if (!text) {
      messageApi.warning('暂无可复制的合法结果');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      messageApi.success(`已复制 ${text.split('\n').length} 条合法结果`);
    } catch {
      messageApi.error('复制失败，请手动选择文本');
    }
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <div className={styles.inputSection}>
        <div className={styles.toolbar}>
          <Space wrap>
            <Button type="primary" icon={<FileSearchOutlined />} onClick={handleSample}>
              填充示例
            </Button>
            <Button icon={<RetweetOutlined />} onClick={handleClear}>
              清空
            </Button>
            <Button
              icon={<CopyOutlined />}
              onClick={handleCopyAll}
              disabled={validCount === 0}
            >
              复制全部合法结果
            </Button>
          </Space>
          {items.length > 0 && (
            <Tag color="processing" className={styles.summaryTag}>
              共 {items.length} 条 · 合法 {validCount} · 非法 {items.length - validCount}
            </Tag>
          )}
        </div>
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={EMPTY_INPUT_PLACEHOLDER}
          autoSize={{ minRows: 8, maxRows: 16 }}
          className={styles.textarea}
          spellCheck={false}
          aria-label="待校验的 CPF 或 CNPJ，每行一个"
        />
      </div>

      <div className={styles.resultSection}>
        {items.length === 0 ? (
          <Empty description="在左侧输入或粘贴税号，每行一个，结果将实时显示" />
        ) : (
          <div className={styles.resultList}>
            {items.map((item) => (
              <ResultRow key={item.line} item={item} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
