'use client';

import React from 'react';
import { Alert, Card, Input, Space, Tag, Typography } from 'antd';
import type { ToolComponentProps } from '../loaders';
import { parseAndResolve } from './utils/paths';
import { SAMPLE_CONFIG, SAMPLE_MODULE } from './constants';
import styles from './index.module.css';

const TsPathsResolver: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [configText, setConfigText] = React.useState(defaultInput || SAMPLE_CONFIG);
  const [specifier, setSpecifier] = React.useState(SAMPLE_MODULE);
  const result = React.useMemo(() => parseAndResolve(configText, specifier), [configText, specifier]);

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="仅做 paths 字符串匹配与路径替换"
        description="不读取项目文件、不检查文件是否存在，也不处理 extends、项目引用或完整 TypeScript 模块解析。"
      />
      <div className={styles.grid}>
        <Card title="tsconfig.json / compilerOptions" size="small">
          <Input.TextArea
            className={styles.editor}
            value={configText}
            onChange={(event) => setConfigText(event.target.value)}
            spellCheck={false}
            aria-label="TypeScript paths 配置"
          />
        </Card>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Card title="待解析模块说明符" size="small">
            <Input
              className={styles.moduleInput}
              value={specifier}
              onChange={(event) => setSpecifier(event.target.value)}
              placeholder="@/utils/date"
              spellCheck={false}
              aria-label="模块说明符"
            />
          </Card>
          {!result.valid ? (
            <Alert type="error" showIcon message="配置或输入有误" description={result.error} />
          ) : (
            <>
              {result.warnings.map((warning) => (
                <Alert key={warning} type="warning" showIcon message={warning} />
              ))}
              {result.matches.map((match, index) => (
                <Card
                  key={match.pattern}
                  size="small"
                  className={`${styles.matchCard} ${index === 0 ? styles.best : ''}`}
                  title={
                    <Space wrap>
                      <span className={styles.mono}>{match.pattern}</span>
                      {index === 0 && <Tag color="success">最佳匹配</Tag>}
                    </Space>
                  }
                  extra={match.captured !== undefined && (
                    <Tag>捕获：{match.captured || '(空字符串)'}</Tag>
                  )}
                >
                  {match.candidates.map((candidate, candidateIndex) => (
                    <div className={styles.candidate} key={`${match.pattern}-${candidate.target}`}>
                      <Typography.Text type="secondary">
                        候选 {candidateIndex + 1}：{candidate.target}
                      </Typography.Text>
                      <span className={styles.path}>替换：{candidate.substituted}</span>
                      <Typography.Text strong className={styles.path}>
                        baseUrl 拼接：{candidate.resolved}
                      </Typography.Text>
                    </div>
                  ))}
                </Card>
              ))}
            </>
          )}
        </Space>
      </div>
    </div>
  );
};

export default TsPathsResolver;
