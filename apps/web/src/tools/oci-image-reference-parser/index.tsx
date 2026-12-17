'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Descriptions, Input, Space, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { DEFAULT_IMAGE_REFERENCE, NORMALIZATION_HINT } from './constants';
import { parseImageReference } from './utils/reference';
import { copyToClipboard } from '@/lib/utils';

const monoStyle: React.CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  overflowWrap: 'anywhere',
};

/**
 * OCI / Docker 镜像引用解析器：在浏览器本地校验并拆解 registry、repository、
 * tag 与 digest，同时输出补全默认值后的规范化引用。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选初始镜像引用
 * @returns 镜像引用解析界面
 */
const OciImageReferenceParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_IMAGE_REFERENCE);

  const parsed = React.useMemo(() => {
    try {
      return { reference: parseImageReference(input), error: null as string | null };
    } catch (error) {
      return {
        reference: null,
        error: error instanceof Error ? error.message : '镜像引用解析失败',
      };
    }
  }, [input]);

  const handleCopy = async () => {
    if (!parsed.reference) return;
    try {
      await copyToClipboard(parsed.reference.normalized);
      message.success('规范化引用已复制');
    } catch {
      message.error('复制失败，请手动选择文本复制');
    }
  };

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card
        title="OCI / Docker 镜像引用解析"
        extra={<Tag color="green">纯本地解析</Tag>}
      >
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="例如 ghcr.io/acme/web:1.27@sha256:…"
            aria-label="镜像引用"
            spellCheck={false}
            autoComplete="off"
            style={monoStyle}
          />
          <span style={{ color: 'rgba(0, 0, 0, 0.55)' }}>{NORMALIZATION_HINT}</span>

          {parsed.error ? (
            <Alert type="error" showIcon message="无法解析镜像引用" description={parsed.error} />
          ) : parsed.reference ? (
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Registry">
                <span style={monoStyle}>{parsed.reference.registry}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Repository">
                <span style={monoStyle}>{parsed.reference.repository}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Tag">
                <span style={monoStyle}>{parsed.reference.tag ?? '—（未设置）'}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Digest">
                <span style={monoStyle}>{parsed.reference.digest ?? '—（未设置）'}</span>
              </Descriptions.Item>
            </Descriptions>
          ) : null}
        </Space>
      </Card>

      <Card
        size="small"
        title="规范化引用"
        extra={
          <Button
            size="small"
            icon={<CopyOutlined />}
            onClick={handleCopy}
            disabled={!parsed.reference}
          >
            复制
          </Button>
        }
      >
        {parsed.reference ? (
          <code style={{ ...monoStyle, display: 'block' }}>
            {parsed.reference.normalized}
          </code>
        ) : (
          <span style={{ color: 'rgba(0, 0, 0, 0.45)' }}>请输入合法的镜像引用后查看结果。</span>
        )}
      </Card>
    </Space>
  );
};

export default OciImageReferenceParser;
