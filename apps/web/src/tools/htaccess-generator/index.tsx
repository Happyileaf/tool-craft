'use client';

import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Empty,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import {
  DEFAULT_CONFIG,
  generateHtaccess,
  validateConfig,
  type HtaccessConfig,
  type HtaccessRedirect,
} from './utils/generator';
import { COMMON_DENY_FILES, REFERRER_POLICIES, WWW_OPTIONS, XFRAME_OPTIONS } from './constants';

const { Paragraph, Text, Title } = Typography;
const { TextArea } = Input;

export default function HtaccessGenerator() {
  const [config, setConfig] = useState<HtaccessConfig>(DEFAULT_CONFIG);
  const [copied, setCopied] = useState(false);

  const output = useMemo(() => generateHtaccess(config), [config]);
  const issues = useMemo(() => validateConfig(config), [config]);

  const patch = (partial: Partial<HtaccessConfig>) => setConfig((prev) => ({ ...prev, ...partial }));
  const patchHeaders = (partial: NonNullable<HtaccessConfig['securityHeaders']>) =>
    setConfig((prev) => ({ ...prev, securityHeaders: { ...prev.securityHeaders, ...partial } }));

  const addRedirect = () =>
    patch({ redirects: [...(config.redirects ?? []), { from: '', to: '', status: 301 }] });
  const updateRedirect = (idx: number, partial: Partial<HtaccessRedirect>) =>
    patch({
      redirects: (config.redirects ?? []).map((r, i) => (i === idx ? { ...r, ...partial } : r)),
    });
  const removeRedirect = (idx: number) =>
    patch({ redirects: (config.redirects ?? []).filter((_, i) => i !== idx) });

  const onCopy = async () => {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={12}>
        <Card size="small" title="基础跳转与规范化">
          <Space direction="vertical" style={{ width: '100%' }}>
            <Checkbox
              checked={config.forceHttps}
              onChange={(e) => patch({ forceHttps: e.target.checked })}
            >
              强制 HTTP 跳转到 HTTPS（301）
            </Checkbox>
            <div>
              <Text type="secondary">www 规范化</Text>
              <Select
                style={{ width: '100%', marginTop: 4 }}
                value={config.wwwMode}
                options={WWW_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
                onChange={(value) => patch({ wwwMode: value })}
              />
            </div>
          </Space>

          <Divider style={{ margin: '12px 0' }} />
          <Title level={5} style={{ marginTop: 0 }}>
            页面跳转
          </Title>
          <Space direction="vertical" style={{ width: '100%' }} size="small">
            {(config.redirects ?? []).map((rule, idx) => (
              <Row key={idx} gutter={8} align="middle">
                <Col flex="auto">
                  <Input
                    placeholder="来源正则 ^/old$"
                    value={rule.from}
                    onChange={(e) => updateRedirect(idx, { from: e.target.value })}
                  />
                </Col>
                <Col flex="auto">
                  <Input
                    placeholder="目标 /new"
                    value={rule.to}
                    onChange={(e) => updateRedirect(idx, { to: e.target.value })}
                  />
                </Col>
                <Col>
                  <Select
                    value={rule.status}
                    style={{ width: 88 }}
                    options={[
                      { label: '301', value: 301 },
                      { label: '302', value: 302 },
                    ]}
                    onChange={(value) => updateRedirect(idx, { status: value })}
                  />
                </Col>
                <Col>
                  <Button danger icon={<DeleteOutlined />} onClick={() => removeRedirect(idx)} />
                </Col>
              </Row>
            ))}
            <Button block icon={<PlusOutlined />} onClick={addRedirect}>
              添加跳转
            </Button>
          </Space>
        </Card>

        <Card size="small" title="错误文档" style={{ marginTop: 16 }}>
          <Form layout="vertical">
            <Form.Item label="404 文档路径" style={{ marginBottom: 8 }}>
              <Input
                value={config.errorDocuments?.[0]?.path ?? ''}
                onChange={(e) =>
                  patch({ errorDocuments: [{ code: 404, path: e.target.value }] })
                }
                placeholder="/404.html"
              />
            </Form.Item>
          </Form>
        </Card>

        <Card size="small" title="压缩与缓存" style={{ marginTop: 16 }}>
          <Checkbox
            checked={config.gzip}
            onChange={(e) => patch({ gzip: e.target.checked })}
          >
            启用 Gzip 压缩（mod_deflate）
          </Checkbox>
          <Divider style={{ margin: '12px 0' }} />
          <Text strong>静态资源缓存（max-age 秒）</Text>
          {(config.cacheRules ?? []).map((rule, idx) => (
            <Row key={idx} gutter={8} align="middle" style={{ marginTop: 8 }}>
              <Col flex="auto">
                <Input
                  placeholder="扩展名，逗号分隔"
                  value={rule.extensions.join(',')}
                  onChange={(e) =>
                    patch({
                      cacheRules: (config.cacheRules ?? []).map((r, i) =>
                        i === idx
                          ? { ...r, extensions: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }
                          : r,
                      ),
                    })
                  }
                />
              </Col>
              <Col>
                <InputNumber
                  min={0}
                  value={rule.maxAgeSeconds}
                  onChange={(value) =>
                    patch({
                      cacheRules: (config.cacheRules ?? []).map((r, i) =>
                        i === idx ? { ...r, maxAgeSeconds: value ?? 0 } : r,
                      ),
                    })
                  }
                />
              </Col>
            </Row>
          ))}
        </Card>

        <Card size="small" title="安全响应头" style={{ marginTop: 16 }}>
          <Space direction="vertical" style={{ width: '100%' }}>
            <Checkbox
              checked={config.securityHeaders?.hsts}
              onChange={(e) => patchHeaders({ hsts: e.target.checked })}
            >
              HSTS（强制 HTTPS，一年）
            </Checkbox>
            <div>
              <Text type="secondary">X-Frame-Options</Text>
              <Select
                style={{ width: '100%', marginTop: 4 }}
                value={config.securityHeaders?.xFrameOptions ?? ''}
                options={XFRAME_OPTIONS.map((o) => ({ label: o.label || '不设置', value: o.value }))}
                onChange={(value) => patchHeaders({ xFrameOptions: value })}
              />
            </div>
            <Checkbox
              checked={config.securityHeaders?.xContentTypeOptions}
              onChange={(e) => patchHeaders({ xContentTypeOptions: e.target.checked })}
            >
              X-Content-Type-Options: nosniff
            </Checkbox>
            <div>
              <Text type="secondary">Referrer-Policy</Text>
              <Select
                allowClear
                style={{ width: '100%', marginTop: 4 }}
                value={config.securityHeaders?.referrerPolicy}
                options={REFERRER_POLICIES.map((p) => ({ label: p, value: p }))}
                onChange={(value) => patchHeaders({ referrerPolicy: value })}
              />
            </div>
            <TextArea
              rows={2}
              placeholder="Content-Security-Policy 原文（留空不输出）"
              value={config.securityHeaders?.contentSecurityPolicy ?? ''}
              onChange={(e) => patchHeaders({ contentSecurityPolicy: e.target.value })}
            />
          </Space>
        </Card>

        <Card size="small" title="访问控制（拒绝访问的文件）" style={{ marginTop: 16 }}>
          <Select
            mode="tags"
            style={{ width: '100%' }}
            placeholder="输入文件名或正则后回车"
            value={config.denyFiles ?? []}
            options={COMMON_DENY_FILES.map((f) => ({ label: f, value: f }))}
            onChange={(value) => patch({ denyFiles: value })}
          />
        </Card>
      </Col>

      <Col xs={24} lg={12}>
        <Card
          size="small"
          title="生成的 .htaccess"
          extra={
            <Button type="primary" size="small" onClick={onCopy} disabled={!output}>
              {copied ? '已复制' : '复制'}
            </Button>
          }
        >
          {issues.length > 0 && (
            <Alert
              style={{ marginBottom: 12 }}
              type="warning"
              showIcon
              message="配置存在问题，相关片段已被跳过"
              description={issues.map((i) => (
                <div key={i.field}>
                  <Text code>{i.field}</Text> {i.message}
                </div>
              ))}
            />
          )}
          {output ? (
            <Paragraph>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  background: 'var(--color-fill-quaternary, #fafafa)',
                  borderRadius: 8,
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {output}
              </pre>
            </Paragraph>
          ) : (
            <Empty description="尚未启用任何模块" />
          )}
        </Card>
      </Col>
    </Row>
  );
}
