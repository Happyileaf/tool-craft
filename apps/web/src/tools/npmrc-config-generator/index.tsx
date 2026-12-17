'use client';

import {
  Alert,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMemo, useState } from 'react';
import { BOOLEAN_FIELDS, BOOLEAN_OPTIONS } from './constants';
import {
  DEFAULT_CONFIG,
  generateNpmrc,
  validateNpmrcConfig,
  type NpmrcBooleanKey,
  type NpmrcConfig,
  type NpmrcScopeRegistry,
} from './utils/npmrc';

const { Text } = Typography;

export default function NpmrcConfigGenerator() {
  const [config, setConfig] = useState<NpmrcConfig>(DEFAULT_CONFIG);
  const [copied, setCopied] = useState(false);

  const issues = useMemo(() => validateNpmrcConfig(config), [config]);
  const output = useMemo(
    () => (issues.length === 0 ? generateNpmrc(config) : ''),
    [config, issues],
  );

  const patch = (partial: Partial<NpmrcConfig>) =>
    setConfig((prev) => ({ ...prev, ...partial }));

  const scopes = config.scopes ?? [];
  const addScope = () =>
    patch({ scopes: [...scopes, { scope: '', registry: '' }] });
  const updateScope = (index: number, partial: Partial<NpmrcScopeRegistry>) =>
    patch({
      scopes: scopes.map((item, current) =>
        current === index ? { ...item, ...partial } : item,
      ),
    });
  const removeScope = (index: number) =>
    patch({ scopes: scopes.filter((_, current) => current !== index) });

  const issueMessage = (field: string) =>
    issues.find((issue) => issue.field === field)?.message;

  const onCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={13}>
        <Card size="small" title="Registry 配置">
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div>
              <Text strong>默认 registry</Text>
              <Input
                style={{ marginTop: 6 }}
                placeholder="https://registry.npmjs.org/"
                value={config.registry}
                status={issueMessage('registry') ? 'error' : ''}
                onChange={(event) => patch({ registry: event.target.value })}
              />
              {issueMessage('registry') ? (
                <Text type="danger" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
                  {issueMessage('registry')}
                </Text>
              ) : (
                <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
                  仅支持 http/https，例如官方源、镜像源或本地 Verdaccio。
                </Text>
              )}
            </div>

            <Divider style={{ margin: 0 }} />

            <div>
              <Text strong>Scope registry</Text>
              <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
                为 @scope 下的包指定独立源；scope 可省略前导 @，生成时会自动补齐。
              </Text>
              <Space direction="vertical" size="small" style={{ width: '100%', marginTop: 10 }}>
                {scopes.map((item, index) => {
                  const scopeField = `scopes[${index}].scope`;
                  const registryField = `scopes[${index}].registry`;
                  const scopeError = issueMessage(scopeField);
                  const registryError = issueMessage(registryField);

                  return (
                    <Card key={index} size="small" type="inner">
                      <Row gutter={8} align="top">
                        <Col xs={24} sm={8}>
                          <Input
                            placeholder="@my-scope 或 my-scope"
                            value={item.scope}
                            status={scopeError ? 'error' : ''}
                            onChange={(event) =>
                              updateScope(index, {
                                scope: event.target.value,
                              })
                            }
                            aria-label={`第 ${index + 1} 个 scope`}
                          />
                        </Col>
                        <Col xs={24} sm={14}>
                          <Input
                            placeholder="https://registry.example.com/"
                            value={item.registry}
                            status={registryError ? 'error' : ''}
                            onChange={(event) =>
                              updateScope(index, { registry: event.target.value })
                            }
                            aria-label={`第 ${index + 1} 个 scope registry URL`}
                          />
                        </Col>
                        <Col xs={24} sm={2}>
                          <Button
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => removeScope(index)}
                            aria-label={`删除第 ${index + 1} 个 scope`}
                          />
                        </Col>
                      </Row>
                      {(scopeError || registryError) && (
                        <Space direction="vertical" size={2} style={{ marginTop: 6 }}>
                          {scopeError && (
                            <Text type="danger" style={{ fontSize: 12 }}>
                              scope：{scopeError}
                            </Text>
                          )}
                          {registryError && (
                            <Text type="danger" style={{ fontSize: 12 }}>
                              registry：{registryError}
                            </Text>
                          )}
                        </Space>
                      )}
                    </Card>
                  );
                })}
                <Button block icon={<PlusOutlined />} onClick={addScope}>
                  添加 scope registry
                </Button>
              </Space>
            </div>
          </Space>
        </Card>

        <Card size="small" title="安装策略" style={{ marginTop: 16 }}>
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {BOOLEAN_FIELDS.map((field) => (
              <Row key={field.key} gutter={[12, 8]} align="middle" justify="space-between">
                <Col xs={24} sm={14}>
                  <Text code>{field.label}</Text>
                  <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
                    {field.description}
                  </Text>
                </Col>
                <Col xs={24} sm={10}>
                  <Select
                    style={{ width: '100%' }}
                    value={String(config[field.key] ?? DEFAULT_CONFIG[field.key])}
                    options={BOOLEAN_OPTIONS.map((option) => ({
                      label: option.label,
                      value: String(option.value),
                    }))}
                    onChange={(value) =>
                      patch({
                        [field.key]: value === 'true',
                      } as Partial<Record<NpmrcBooleanKey, boolean>>)
                    }
                    aria-label={field.label}
                  />
                </Col>
              </Row>
            ))}
          </Space>
        </Card>
      </Col>

      <Col xs={24} lg={11}>
        <Card
          size="small"
          title="生成的 .npmrc"
          extra={
            <Button type="primary" size="small" onClick={onCopy} disabled={!output}>
              {copied ? '已复制' : '复制'}
            </Button>
          }
        >
          {issues.length > 0 && (
            <Alert
              style={{ marginBottom: 12 }}
              type="error"
              showIcon
              message={`存在 ${issues.length} 个配置问题，暂不生成结果`}
              description={
                <Space direction="vertical" size={2}>
                  {issues.map((issue, index) => (
                    <Text key={`${issue.field}-${index}`} style={{ fontSize: 12 }}>
                      <Text code>{issue.field}</Text> {issue.message}
                    </Text>
                  ))}
                </Space>
              }
            />
          )}
          {output ? (
            <pre
              style={{
                margin: 0,
                padding: 12,
                background: 'var(--color-fill-quaternary, #fafafa)',
                borderRadius: 8,
                fontSize: 12,
                lineHeight: 1.7,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {output}
            </pre>
          ) : (
            !issues.length && <Empty description="填写配置后即可生成" />
          )}
          <Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 12 }}>
            本工具只根据表单单向生成常用配置，不会读取、解析或合并已有 .npmrc。请将结果保存到项目根目录或用户目录；私有源认证令牌不在此工具中配置。
          </Text>
        </Card>
      </Col>
    </Row>
  );
}
