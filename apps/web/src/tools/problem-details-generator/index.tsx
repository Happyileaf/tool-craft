'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Space,
  Table,
  Tabs,
  Tag,
  message,
} from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import {
  PROBLEM_JSON_CONTENT_TYPE,
  generateProblem,
  parseProblem,
} from './utils/problemDetails';
import {
  DEFAULT_PROBLEM,
  EXTENSION_PLACEHOLDER,
  SAMPLE_PROBLEM_JSON,
  STATUS_PRESETS,
} from './constants';
import styles from './index.module.css';

const { TextArea } = Input;

/**
 * RFC 7807 Problem Details 生成与解析器：在 application/problem+json 与
 * 结构化错误对象之间双向转换，校验保留成员类型、HTTP 状态码范围与扩展成员名，
 * 全部在浏览器本地完成。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认输入（作为解析方向的初始 JSON）
 * @returns 工具交互界面
 */
const ProblemDetailsGenerator: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [type, setType] = React.useState<string>(DEFAULT_PROBLEM.type);
  const [title, setTitle] = React.useState<string>(DEFAULT_PROBLEM.title);
  const [status, setStatus] = React.useState<number | null>(DEFAULT_PROBLEM.status);
  const [detail, setDetail] = React.useState<string>(DEFAULT_PROBLEM.detail);
  const [instance, setInstance] = React.useState<string>(DEFAULT_PROBLEM.instance);
  const [extensionText, setExtensionText] = React.useState<string>('');

  const [parseText, setParseText] = React.useState<string>(defaultInput || SAMPLE_PROBLEM_JSON);

  const extensionError = React.useMemo(() => {
    if (extensionText.trim() === '') {
      return null;
    }
    try {
      const value = JSON.parse(extensionText) as unknown;
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return '扩展字段必须是 JSON 对象';
      }
      return null;
    } catch (error) {
      return `扩展字段 JSON 不合法：${error instanceof Error ? error.message : String(error)}`;
    }
  }, [extensionText]);

  const generated = React.useMemo(() => {
    let extensions: Record<string, unknown> | undefined;
    if (extensionText.trim() !== '') {
      try {
        extensions = JSON.parse(extensionText) as Record<string, unknown>;
      } catch {
        extensions = undefined;
      }
    }
    return generateProblem({
      type,
      title,
      status,
      detail,
      instance,
      extensions,
    });
  }, [type, title, status, detail, instance, extensionText]);

  const parsed = React.useMemo(() => parseProblem(parseText), [parseText]);

  const copy = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => message.success(`${label}已复制`))
      .catch(() => message.error('复制失败，请手动选择复制'));
  };

  const extensionColumns = [
    { title: '扩展成员', dataIndex: 'key', width: 200 },
    {
      title: '值',
      dataIndex: 'value',
      render: (value: unknown) => (
        <span className={styles.mono}>{JSON.stringify(value)}</span>
      ),
    },
  ];
  const extensionRows = parsed.problem
    ? Object.entries(parsed.problem.extensions).map(([key, value]) => ({ key, value }))
    : [];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          items={[
            {
              key: 'generate',
              label: '生成 Problem Details',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Form layout="vertical">
                    <Form.Item
                      label="type（问题类型 URI，留空使用 about:blank）"
                      style={{ marginBottom: 12 }}
                    >
                      <Input
                        value={type}
                        onChange={(event) => setType(event.target.value)}
                        placeholder="https://example.com/probs/out-of-credit"
                      />
                    </Form.Item>
                    <Space size="large" wrap style={{ display: 'flex' }}>
                      <Form.Item label="title（问题摘要）" style={{ minWidth: 280, marginBottom: 12 }}>
                        <Input
                          value={title}
                          onChange={(event) => setTitle(event.target.value)}
                          placeholder="You do not have enough credit"
                        />
                      </Form.Item>
                      <Form.Item label="status（HTTP 状态码）" style={{ minWidth: 200, marginBottom: 12 }}>
                        <InputNumber
                          value={status}
                          onChange={(value) => setStatus(value)}
                          min={100}
                          max={599}
                          precision={0}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Space>
                    <Space wrap style={{ marginBottom: 12 }}>
                      {STATUS_PRESETS.map((preset) => (
                        <Button
                          key={preset.value}
                          size="small"
                          type={status === preset.value ? 'primary' : 'default'}
                          onClick={() => setStatus(preset.value)}
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </Space>
                    <Form.Item label="detail（具体解释）" style={{ marginBottom: 12 }}>
                      <TextArea
                        rows={2}
                        value={detail}
                        onChange={(event) => setDetail(event.target.value)}
                      />
                    </Form.Item>
                    <Form.Item label="instance（发生问题的资源 URI）" style={{ marginBottom: 12 }}>
                      <Input
                        value={instance}
                        onChange={(event) => setInstance(event.target.value)}
                        placeholder="/account/12345/msgs/abc"
                      />
                    </Form.Item>
                    <Form.Item
                      label="扩展字段（可选，JSON 对象）"
                      style={{ marginBottom: 12 }}
                      validateStatus={extensionError ? 'error' : undefined}
                      help={extensionError || undefined}
                    >
                      <TextArea
                        rows={4}
                        value={extensionText}
                        onChange={(event) => setExtensionText(event.target.value)}
                        placeholder={EXTENSION_PLACEHOLDER}
                        className={styles.mono}
                      />
                    </Form.Item>
                  </Form>

                  {generated.issues.map((issue) => (
                    <Alert
                      key={`${issue.field}-${issue.message}`}
                      type="error"
                      showIcon
                      message={`${issue.field}：${issue.message}`}
                    />
                  ))}

                  <div className={styles.headerLine}>
                    <Tag color="geekblue">{PROBLEM_JSON_CONTENT_TYPE}</Tag>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      disabled={!generated.json}
                      onClick={() => copy(generated.json ?? '', 'JSON')}
                    >
                      复制 JSON
                    </Button>
                  </div>
                  <pre className={styles.jsonOutput}>{generated.json ?? ''}</pre>
                  <Alert
                    type="info"
                    showIcon
                    message="响应头建议"
                    description={
                      <span className={styles.mono}>
                        Content-Type: {PROBLEM_JSON_CONTENT_TYPE}; charset=utf-8
                      </span>
                    }
                  />
                </Space>
              ),
            },
            {
              key: 'parse',
              label: '解析 Problem Details',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <TextArea
                    rows={10}
                    value={parseText}
                    onChange={(event) => setParseText(event.target.value)}
                    className={styles.mono}
                  />
                  <Space>
                    <Button size="small" onClick={() => setParseText(SAMPLE_PROBLEM_JSON)}>
                      载入样例
                    </Button>
                    <Button
                      size="small"
                      icon={<CopyOutlined />}
                      onClick={() => copy(parseText, '输入 JSON')}
                    >
                      复制输入
                    </Button>
                  </Space>

                  {parsed.issues.map((issue) => (
                    <Alert
                      key={`${issue.field}-${issue.message}`}
                      type="warning"
                      showIcon
                      message={`${issue.field}：${issue.message}`}
                    />
                  ))}

                  {parsed.problem && (
                    <>
                      <Descriptions size="small" bordered column={1}>
                        <Descriptions.Item label="type">
                          <span className={styles.mono}>{parsed.problem.type}</span>
                        </Descriptions.Item>
                        <Descriptions.Item label="title">
                          {parsed.problem.title ?? '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="status">
                          {parsed.problem.status === null ? (
                            '—'
                          ) : (
                            <Tag color={parsed.problem.status >= 500 ? 'red' : 'orange'}>
                              {parsed.problem.status}
                            </Tag>
                          )}
                        </Descriptions.Item>
                        <Descriptions.Item label="detail">
                          {parsed.problem.detail ?? '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="instance">
                          <span className={styles.mono}>{parsed.problem.instance ?? '—'}</span>
                        </Descriptions.Item>
                      </Descriptions>
                      <Card size="small" title={`扩展字段（${extensionRows.length}）`}>
                        {extensionRows.length === 0 ? (
                          <span className={styles.hint}>无扩展字段</span>
                        ) : (
                          <Table
                            size="small"
                            rowKey="key"
                            columns={extensionColumns}
                            dataSource={extensionRows}
                            pagination={false}
                          />
                        )}
                      </Card>
                    </>
                  )}
                </Space>
              ),
            },
          ]}
        />
        <p className={styles.hint}>
          RFC 7807 以 application/problem+json 媒体类型传递机器可读的 HTTP 错误细节：type
          标识问题类别（缺省 about:blank），title 为摘要，status 为 HTTP 状态码，detail
          解释本次具体发生的问题，instance 指向具体资源；其余成员为可自定义的扩展字段。所有数据仅在浏览器本地处理。
        </p>
      </Card>
    </div>
  );
};

export default ProblemDetailsGenerator;
