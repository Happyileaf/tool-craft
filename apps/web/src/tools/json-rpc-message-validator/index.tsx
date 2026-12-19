'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Input,
  message,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FormatPainterOutlined,
  MinusOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import {
  createValidationReportText,
  formatJson,
  MAX_INPUT_CHARACTERS,
  validateJsonRpcText,
  type MessageKind,
  type MessageValidation,
} from './validation';
import styles from './index.module.css';

const MIXED_SAMPLE = JSON.stringify(
  [
    { jsonrpc: '2.0', id: 1, method: 'sum', params: [1, 2] },
    { jsonrpc: '2.0', method: 'progress', params: { percent: 50 } },
    { jsonrpc: '2.0', id: 1, result: 3 },
    {
      jsonrpc: '2.0',
      id: 2,
      error: { code: -32602, message: 'Invalid params', data: { field: 'values' } },
    },
    { jsonrpc: '2.0', id: 'system', method: 'rpc.discover' },
  ],
  null,
  2,
);

const REQUEST_SAMPLE = JSON.stringify(
  { jsonrpc: '2.0', id: 'req-1001', method: 'getUser', params: { userId: 42 } },
  null,
  2,
);
const NOTIFICATION_SAMPLE = JSON.stringify(
  { jsonrpc: '2.0', method: 'user.updated', params: { userId: 42 } },
  null,
  2,
);
const RESPONSE_SAMPLE = JSON.stringify(
  { jsonrpc: '2.0', id: 'req-1001', result: { id: 42, name: 'Ada' } },
  null,
  2,
);
const ERROR_SAMPLE = JSON.stringify(
  {
    jsonrpc: '2.0',
    id: 'req-1001',
    error: { code: -32601, message: 'Method not found', data: { method: 'getUser' } },
  },
  null,
  2,
);
const INVALID_BATCH_SAMPLE = JSON.stringify(
  [
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', id: true, method: 42, params: null },
    { jsonrpc: '2.0', id: 1, result: 'ok', error: { code: -32603, message: 'Internal error' } },
    { jsonrpc: '2.0', id: 4 },
  ],
  null,
  2,
);

const KIND_LABELS: Record<MessageKind, string> = {
  request: 'Request',
  notification: 'Notification',
  response: 'Response',
  error: 'Error object',
  invalid: '无法识别',
};

const SEVERITY_LABELS = {
  error: '错误',
  warning: '警告',
  info: '提示',
} as const;

const SEVERITY_COLORS = {
  error: 'red',
  warning: 'gold',
  info: 'blue',
} as const;

async function copyText(text: string, successMessage: string): Promise<void> {
  try {
    await copyToClipboard(text);
    message.success(successMessage);
  } catch {
    message.error('复制失败，请手动选择并复制');
  }
}

function downloadReport(text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'json-rpc-validation-report.txt';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

interface MessageResultProps {
  result: MessageValidation;
  batch: boolean;
}

function MessageResult({ result, batch }: MessageResultProps) {
  const isEmptyBatch = result.issues.some((issue) => issue.code === 'EMPTY_BATCH');

  return (
    <div className={styles.messageResult}>
      <div className={styles.messageMeta}>
        <span>
          {isEmptyBatch || !batch ? '消息位置' : `index: ${result.index}`}
          {!isEmptyBatch && !batch ? '：单条消息' : null}
        </span>
        <span>类型：{KIND_LABELS[result.kind]}</span>
      </div>
      {result.issues.length === 0 ? (
        <Alert type="success" showIcon message="结构检查通过，无字段级诊断。" />
      ) : (
        <div className={styles.issueList}>
          {result.issues.map((issue, issueIndex) => (
            <div
              className={styles.issue}
              key={`${issue.code}-${issue.pointer ?? 'syntax'}-${issueIndex}`}
            >
              <Tag color={SEVERITY_COLORS[issue.severity]}>
                {SEVERITY_LABELS[issue.severity]}
              </Tag>
              {issue.pointer === null ? (
                <code className={styles.pointerUnavailable}>无 JSON Pointer</code>
              ) : (
                <button
                  type="button"
                  className={styles.pointerButton}
                  title={`复制 JSON Pointer：${issue.pointer || '（根路径）'}`}
                  aria-label={`复制 JSON Pointer ${issue.pointer || '根路径'}`}
                  onClick={() => void copyText(issue.pointer ?? '', '已复制 JSON Pointer')}
                >
                  <CopyOutlined />
                  <code>{issue.pointer || '（根）'}</code>
                </button>
              )}
              <span className={styles.issueDescription}>{issue.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const JsonRpcMessageValidator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput || MIXED_SAMPLE);
  const report = React.useMemo(() => validateJsonRpcText(input), [input]);
  const hasInput = input.trim().length > 0;

  const handleFormat = (minify: boolean) => {
    const formatted = formatJson(input, minify);
    if (!formatted.ok) {
      message.error(formatted.error);
      return;
    }
    setInput(formatted.text);
    message.success(minify ? '已压缩 JSON' : '已格式化 JSON');
  };

  const handleCopyFormatted = () => {
    const formatted = formatJson(input, false);
    if (!formatted.ok) {
      message.error(formatted.error);
      return;
    }
    void copyText(formatted.text, '已复制格式化 JSON');
  };

  const activeInvalidKeys = report.messages
    .filter((item) => !item.valid)
    .map((item) => String(item.index));

  const collapseItems = report.messages.map((result) => {
    const warningCount = result.issues.filter((issue) => issue.severity === 'warning').length;
    const errorCount = result.issues.filter((issue) => issue.severity === 'error').length;
    const isEmptyBatch = result.issues.some((issue) => issue.code === 'EMPTY_BATCH');

    return {
      key: String(result.index),
      label: (
        <div className={styles.collapseLabel}>
          <span className={styles.messageIndex}>
            {isEmptyBatch ? '空批量' : `#${result.index}`}
          </span>
          <Tag color={result.valid ? 'green' : 'red'}>
            {result.valid ? '结构有效' : `无效${errorCount ? ` · ${errorCount} 个错误` : ''}`}
          </Tag>
          <span>{KIND_LABELS[result.kind]}</span>
          {warningCount > 0 ? <Tag color="gold">{warningCount} 个警告</Tag> : null}
        </div>
      ),
      children: <MessageResult result={result} batch={report.isBatch} />,
    };
  });

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅依据 JSON-RPC 2.0 规范做本地结构校验，不发送请求，也不验证方法是否存在或 params 的业务 schema。"
      />

      <div className={styles.exampleBar}>
        <Space size={[8, 8]} wrap>
          <span className={styles.barLabel}>示例：</span>
          <Button size="small" onClick={() => setInput(MIXED_SAMPLE)}>
            混合消息
          </Button>
          <Button size="small" onClick={() => setInput(REQUEST_SAMPLE)}>
            请求
          </Button>
          <Button size="small" onClick={() => setInput(NOTIFICATION_SAMPLE)}>
            通知
          </Button>
          <Button size="small" onClick={() => setInput(RESPONSE_SAMPLE)}>
            成功响应
          </Button>
          <Button size="small" onClick={() => setInput(ERROR_SAMPLE)}>
            错误响应
          </Button>
          <Button size="small" danger onClick={() => setInput(INVALID_BATCH_SAMPLE)}>
            非法混合批量
          </Button>
        </Space>
      </div>

      <div className={styles.panels}>
        <Card
          title="输入消息"
          className={styles.card}
          extra={
            <Space size={4} wrap>
              <Button
                size="small"
                icon={<FormatPainterOutlined />}
                onClick={() => handleFormat(false)}
              >
                格式化
              </Button>
              <Button size="small" icon={<MinusOutlined />} onClick={() => handleFormat(true)}>
                压缩
              </Button>
              <Button
                size="small"
                icon={<CopyOutlined />}
                onClick={handleCopyFormatted}
                disabled={!hasInput}
              >
                复制格式化 JSON
              </Button>
              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={() => setInput('')}
                disabled={!hasInput}
              >
                清空
              </Button>
            </Space>
          }
        >
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={'粘贴单个 JSON 对象或批量数组，例如：\n{"jsonrpc":"2.0","id":1,"method":"ping"}'}
            autoSize={{ minRows: 18, maxRows: 28 }}
            spellCheck={false}
            className={styles.editor}
            aria-label="JSON-RPC 消息输入"
          />
          <div className={styles.inputFooter}>
            <span>支持单条对象与非空批量数组</span>
            <span className={input.length > MAX_INPUT_CHARACTERS ? styles.overLimit : undefined}>
              {input.length.toLocaleString('en-US')} / {MAX_INPUT_CHARACTERS.toLocaleString('en-US')} 字符
            </span>
          </div>
        </Card>

        <Card
          title="校验结果"
          className={styles.card}
          extra={
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={!hasInput}
              onClick={() => downloadReport(createValidationReportText(report))}
            >
              下载文本报告
            </Button>
          }
        >
          {!hasInput ? (
            <div className={styles.emptyState}>输入 JSON 后将自动显示校验结果。</div>
          ) : report.fatal ? (
            <Alert
              type="error"
              showIcon
              message={report.position ? `JSON 语法错误：第 ${report.position.line} 行，第 ${report.position.column} 列` : '输入无法解析'}
              description={
                <div className={styles.fatalDescription}>
                  <div>{report.fatal.message}</div>
                  <div>语法错误没有对应的已解析字段，因此不提供 JSON Pointer。</div>
                </div>
              }
            />
          ) : (
            <div className={styles.results}>
              <div className={styles.stats}>
                <div>
                  <strong>{report.total}</strong>
                  <span>{report.isBatch ? '数组条目' : '消息'}</span>
                </div>
                <div className={styles.validStat}>
                  <strong>{report.valid}</strong>
                  <span>有效</span>
                </div>
                <div className={styles.invalidStat}>
                  <strong>{report.invalid}</strong>
                  <span>无效</span>
                </div>
                <div className={styles.warningStat}>
                  <strong>{report.warnings}</strong>
                  <span>警告（{report.warningMessages} 条消息）</span>
                </div>
              </div>

              <div className={styles.resultCaption}>
                <Typography.Text type="secondary">
                  {report.isBatch ? '批量数组逐条独立校验；点击字段路径即可复制。' : '单条消息校验；点击字段路径即可复制。'}
                </Typography.Text>
              </div>

              <Collapse
                key={input}
                defaultActiveKey={activeInvalidKeys}
                items={collapseItems}
                className={styles.collapse}
              />
            </div>
          )}
        </Card>
      </div>

      <Alert
        type="warning"
        showIcon
        message="校验边界"
        description="本工具不检查 method 是否存在、params 是否符合具体业务 schema、id 是否与某个未提供的请求匹配，也不执行或转发任何消息。未知扩展成员通常允许；错误码识别与 rpc.* 前缀提示不代表结构无效。"
      />
    </div>
  );
};

export default JsonRpcMessageValidator;
