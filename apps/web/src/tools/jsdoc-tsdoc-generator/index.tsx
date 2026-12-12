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
  Space,
  Table,
  Tabs,
  Tag,
  message,
} from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { generateDocblock, parseDocblock, parseSignature } from './utils/jsdoc';
import {
  DEFAULT_DOCBLOCK,
  DEFAULT_SIGNATURE,
  SIGNATURE_EXAMPLES,
} from './constants';
import styles from './index.module.css';

const { TextArea } = Input;

/**
 * JSDoc / TSDoc 文档注释块生成与解析器：在函数签名与标准注释块之间双向转换。
 * 生成方向解析签名中的参数类型、可选 / 剩余标记、泛型与返回类型产出注释块；
 * 解析方向把现有注释块拆为描述与结构化标签，全部在浏览器本地完成。
 *
 * @param _props - 工具组件属性
 * @returns 工具交互界面
 */
const JsdocTsdocGenerator: React.FC<ToolComponentProps> = (_props) => {
  const [signatureText, setSignatureText] = React.useState<string>(DEFAULT_SIGNATURE);
  const [description, setDescription] = React.useState<string>('');
  const [docblockText, setDocblockText] = React.useState<string>(DEFAULT_DOCBLOCK);

  const signatureResult = React.useMemo(() => parseSignature(signatureText), [signatureText]);
  const generated = React.useMemo(() => {
    if (!signatureResult.signature) {
      return '';
    }
    return generateDocblock(signatureResult.signature, { description });
  }, [signatureResult, description]);

  const parsed = React.useMemo(() => parseDocblock(docblockText), [docblockText]);

  const copy = (text: string, label: string) => {
    if (!text) {
      message.warning('暂无可复制的内容');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => message.success(`${label}已复制`))
      .catch(() => message.error('复制失败，请手动选择复制'));
  };

  const tagColumns = [
    { title: '标签', dataIndex: 'tag', width: 120, render: (tag: string) => <Tag>@{tag}</Tag> },
    {
      title: '参数名',
      dataIndex: 'paramName',
      width: 160,
      render: (value: string | null) => value ?? '—',
    },
    {
      title: '类型',
      dataIndex: 'paramType',
      width: 180,
      render: (value: string | null) =>
        value ? <span className={styles.codeArea}>{`{${value}}`}</span> : '—',
    },
    { title: '说明', dataIndex: 'text' },
  ];

  return (
    <div className={styles.container}>
      <Card className={styles.card}>
        <Tabs
          items={[
            {
              key: 'generate',
              label: '签名 → 注释块',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Form layout="vertical">
                    <Form.Item label="函数 / 方法签名" style={{ marginBottom: 12 }}>
                      <TextArea
                        rows={3}
                        value={signatureText}
                        onChange={(event) => setSignatureText(event.target.value)}
                        className={styles.codeArea}
                      />
                    </Form.Item>
                    <Form.Item label="函数描述（可选，留空使用占位）" style={{ marginBottom: 12 }}>
                      <Input
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="一句话说明函数用途"
                      />
                    </Form.Item>
                  </Form>

                  <Space wrap>
                    {SIGNATURE_EXAMPLES.map((example) => (
                      <Button
                        key={example.label}
                        size="small"
                        onClick={() => setSignatureText(example.value)}
                      >
                        {example.label}
                      </Button>
                    ))}
                  </Space>

                  {signatureResult.errors.map((error) => (
                    <Alert key={error} type={signatureResult.signature ? 'warning' : 'error'} showIcon message={error} />
                  ))}

                  {signatureResult.signature && (
                    <Descriptions size="small" bordered column={1} style={{ marginBottom: 8 }}>
                      <Descriptions.Item label="函数名">
                        {signatureResult.signature.name ?? '（匿名函数）'}
                        {signatureResult.signature.isAsync && (
                          <Tag color="purple" style={{ marginLeft: 8 }}>async</Tag>
                        )}
                        {signatureResult.signature.typeParams.length > 0 && (
                          <Tag color="cyan" style={{ marginLeft: 8 }}>
                            泛型 {signatureResult.signature.typeParams.join(', ')}
                          </Tag>
                        )}
                      </Descriptions.Item>
                      <Descriptions.Item label="参数">
                        <Space wrap>
                          {signatureResult.signature.params.length === 0 ? (
                            <span className={styles.hint}>无参数</span>
                          ) : (
                            signatureResult.signature.params.map((param) => (
                              <Tag key={param.name} color={param.optional ? 'orange' : 'blue'}>
                                {param.rest ? '...' : ''}
                                {param.name}
                                {param.optional ? '?' : ''}: {param.type}
                                {param.defaultValue !== null ? ` = ${param.defaultValue}` : ''}
                              </Tag>
                            ))
                          )}
                        </Space>
                      </Descriptions.Item>
                      <Descriptions.Item label="返回类型">
                        <span className={styles.codeArea}>
                          {signatureResult.signature.returnType ?? '（未显式标注）'}
                        </span>
                      </Descriptions.Item>
                    </Descriptions>
                  )}

                  {generated && (
                    <>
                      <div className={styles.headerLine}>
                        <strong>生成的 JSDoc / TSDoc 注释块</strong>
                        <Button size="small" icon={<CopyOutlined />} onClick={() => copy(generated, '注释块')}>
                          复制
                        </Button>
                      </div>
                      <pre className={styles.codeOutput}>{generated}</pre>
                    </>
                  )}
                </Space>
              ),
            },
            {
              key: 'parse',
              label: '注释块 → 结构化解析',
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <TextArea
                    rows={10}
                    value={docblockText}
                    onChange={(event) => setDocblockText(event.target.value)}
                    className={styles.codeArea}
                  />
                  <Descriptions size="small" bordered column={1}>
                    <Descriptions.Item label="主体描述">
                      {parsed.description || <span className={styles.hint}>无描述</span>}
                    </Descriptions.Item>
                  </Descriptions>
                  <Card size="small" title={`标签（${parsed.tags.length}）`}>
                    {parsed.tags.length === 0 ? (
                      <span className={styles.hint}>未识别到标签</span>
                    ) : (
                      <Table
                        size="small"
                        rowKey={(record, index) => `${record.tag}-${index}`}
                        columns={tagColumns}
                        dataSource={parsed.tags}
                        pagination={false}
                      />
                    )}
                  </Card>
                </Space>
              ),
            },
          ]}
        />
        <p className={styles.hint}>
          工具识别常见函数声明、箭头函数与方法简写，解析参数类型、可选（? / 默认值）、剩余参数（...）、
          泛型与返回类型，生成含 @param、@returns、@template 的标准注释块；解析方向支持 @param/@arg、
          @returns/@return、@deprecated 等标签。所有内容仅在浏览器本地处理。
        </p>
      </Card>
    </div>
  );
};

export default JsdocTsdocGenerator;
