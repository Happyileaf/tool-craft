'use client';

import { Alert, Button, Card, Col, Divider, Form, Input, InputNumber, Row, Segmented, Space, Table, Tag, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { buildRedisUri, parseRedisUri, type CodecResult, type ParsedRedisUri, type RedisScheme, type RedisUriInput } from './utils/codec';
import { SAMPLE_REDIS_INPUT, SAMPLE_REDIS_URI, SCHEME_OPTIONS } from './constants';

const { Paragraph, Text } = Typography;

export default function RedisUriCodec() {
  const [form, setForm] = useState<RedisUriInput>(SAMPLE_REDIS_INPUT);
  const [parseText, setParseText] = useState(SAMPLE_REDIS_URI);
  const [copied, setCopied] = useState(false);

  const built: CodecResult<string> = useMemo(() => buildRedisUri(form), [form]);
  const parsed: CodecResult<ParsedRedisUri> = useMemo(() => parseRedisUri(parseText), [parseText]);

  const patch = (partial: Partial<RedisUriInput>) => setForm((prev) => ({ ...prev, ...partial }));

  const onCopy = async () => {
    if (built.ok) {
      await navigator.clipboard.writeText(built.value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const parseRows = parsed.ok
    ? [
        { key: 'scheme', label: 'scheme', value: parsed.value.scheme },
        { key: 'username', label: 'username', value: parsed.value.username || '—' },
        { key: 'password', label: 'password', value: parsed.value.password || '—' },
        { key: 'host', label: 'host', value: parsed.value.host },
        { key: 'port', label: 'port', value: String(parsed.value.port) },
        { key: 'db', label: 'db', value: parsed.value.db === undefined ? '—' : String(parsed.value.db) },
        ...Object.entries(parsed.value.params).map(([k, v]) => ({ key: `p-${k}`, label: `?${k}`, value: v })),
      ]
    : [];

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={12}>
        <Card size="small" title="构建 Redis URI">
          <Form layout="vertical">
            <Form.Item label="scheme" style={{ marginBottom: 12 }}>
              <Segmented
                block
                value={form.scheme}
                options={SCHEME_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
                onChange={(value) => patch({ scheme: value as RedisScheme })}
              />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item label="用户名（可空）" style={{ marginBottom: 12 }}>
                  <Input value={form.username} onChange={(e) => patch({ username: e.target.value })} placeholder="default" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="密码（可空，特殊字符自动编码）" style={{ marginBottom: 12 }}>
                  <Input.Password value={form.password} onChange={(e) => patch({ password: e.target.value })} placeholder="secret" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={12}>
              <Col span={14}>
                <Form.Item label="主机 host" style={{ marginBottom: 12 }}>
                  <Input value={form.host} onChange={(e) => patch({ host: e.target.value })} placeholder="localhost" />
                </Form.Item>
              </Col>
              <Col span={5}>
                <Form.Item label="端口" style={{ marginBottom: 12 }}>
                  <InputNumber
                    style={{ width: '100%' }}
                    min={1}
                    max={65535}
                    value={form.port}
                    onChange={(value) => patch({ port: value ?? undefined })}
                    placeholder="6379"
                  />
                </Form.Item>
              </Col>
              <Col span={5}>
                <Form.Item label="db" style={{ marginBottom: 12 }}>
                  <InputNumber
                    style={{ width: '100%' }}
                    min={0}
                    value={form.db}
                    onChange={(value) => patch({ db: value ?? undefined })}
                    placeholder="0"
                  />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item label="额外 query 参数（key=value，每行一个）" style={{ marginBottom: 0 }}>
              <Input.TextArea
                rows={2}
                value={Object.entries(form.params ?? {})
                  .map(([k, v]) => `${k}=${v}`)
                  .join('\n')}
                onChange={(e) => {
                  const params: Record<string, string> = {};
                  e.target.value.split('\n').forEach((line) => {
                    const eq = line.indexOf('=');
                    if (eq > 0) params[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
                  });
                  patch({ params });
                }}
                placeholder="timeout=5000"
              />
            </Form.Item>
          </Form>
          <Divider style={{ margin: '12px 0' }} />
          {built.ok ? (
            <Paragraph
              copyable={false}
              style={{ marginBottom: 8, padding: 12, background: 'var(--color-fill-quaternary, #fafafa)', borderRadius: 8, fontFamily: 'monospace', wordBreak: 'break-all' }}
            >
              {built.value}
            </Paragraph>
          ) : (
            <Alert type="warning" showIcon message="无法生成" description={built.error} style={{ marginBottom: 8 }} />
          )}
          <Button type="primary" size="small" onClick={onCopy} disabled={!built.ok}>
            {copied ? '已复制' : '复制 URI'}
          </Button>
        </Card>
      </Col>

      <Col xs={24} lg={12}>
        <Card size="small" title="解析 Redis URI">
          <Input.TextArea
            rows={3}
            value={parseText}
            onChange={(e) => setParseText(e.target.value)}
            style={{ fontFamily: 'monospace' }}
            placeholder="redis://user:pass@host:6379/0?ssl=true"
          />
          <Divider style={{ margin: '12px 0' }} />
          {parsed.ok ? (
            <>
              <Table
                size="small"
                pagination={false}
                dataSource={parseRows}
                columns={[
                  { title: '字段', dataIndex: 'label', width: 120, render: (v) => <Tag>{v}</Tag> },
                  { title: '值', dataIndex: 'value', render: (v) => <Text code>{v}</Text> },
                ]}
              />
              <Text type="secondary" style={{ fontSize: 12 }}>
                密码中的百分号编码已解码还原；本工具不发起任何网络连接。
              </Text>
            </>
          ) : (
            <Alert type="error" showIcon message="解析失败" description={parsed.error} />
          )}
        </Card>
      </Col>
    </Row>
  );
}
