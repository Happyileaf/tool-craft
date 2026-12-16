'use client';

import React from 'react';
import { Alert, Button, Card, Input, Tag, message } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import { parseImageReference } from './utils/reference';
import { REFERENCE_EXAMPLES, SAMPLE_REFERENCE } from './constants';
import styles from './index.module.css';

const OciImageReferenceParser: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput || SAMPLE_REFERENCE);
  const result = React.useMemo(() => parseImageReference(input), [input]);

  const copyNormalized = () => {
    if (!result.valid) return;
    copyToClipboard(result.reference.normalized);
    message.success('规范化引用已复制');
  };

  const fields = result.valid
    ? [
        ['Registry', result.reference.registry],
        ['Repository', result.reference.repository],
        ['Namespace', result.reference.namespace],
        ['Image', result.reference.image],
        ['Tag', result.reference.tag || '—'],
        ['Digest', result.reference.digest || '—'],
      ]
    : [];

  return (
    <div className={styles.container}>
      <Card title="镜像引用" size="small">
        <div className={styles.inputRow}>
          <Input
            className={styles.input}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="registry.example.com/team/image:tag@sha256:…"
            spellCheck={false}
            status={!result.valid && input.trim() ? 'error' : undefined}
            onPressEnter={copyNormalized}
          />
          <Button icon={<CopyOutlined />} onClick={copyNormalized} disabled={!result.valid}>
            复制规范化结果
          </Button>
        </div>
        <div className={styles.examples}>
          <span>示例：</span>
          {REFERENCE_EXAMPLES.map((example) => (
            <Button key={example} size="small" onClick={() => setInput(example)}>
              {example.length > 38 ? `${example.slice(0, 35)}…` : example}
            </Button>
          ))}
        </div>
      </Card>

      {!result.valid ? (
        <Alert type="error" showIcon message="无法解析镜像引用" description={result.error} />
      ) : (
        <>
          <Card
            title="解析结果"
            size="small"
            extra={<Tag color="green">格式有效</Tag>}
          >
            <div className={styles.resultGrid}>
              {fields.map(([label, value]) => (
                <div className={styles.field} key={label}>
                  <span className={styles.label}>{label}</span>
                  <span className={styles.value}>{value}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="规范化完整引用" size="small">
            <pre className={styles.normalized}>{result.reference.normalized}</pre>
            {result.warnings.length > 0 && (
              <Alert
                type="info"
                showIcon
                message="规范化说明"
                description={
                  <ul>
                    {result.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                }
              />
            )}
          </Card>
        </>
      )}

      <Alert
        type="info"
        showIcon
        message="仅解析引用，不访问 Registry"
        description="默认 Registry 为 docker.io；Docker Hub 单段仓库自动补全 library/。未指定 Tag 且没有 Digest 时补全 latest。Digest 与 Tag 可同时存在，拉取时 Digest 优先。未知 Digest 算法只校验基本字符集，不代表 Registry 支持该算法。"
      />
    </div>
  );
};

export default OciImageReferenceParser;
