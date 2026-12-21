import React from 'react';
import { Button, Tag, Tooltip } from 'antd';
import { EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons';
import { NETRC_PASSWORD_MASK } from './utils/netrcParser';
import type { NetrcField, NetrcRecord } from './types';
import styles from './index.module.css';

interface RecordCardProps {
  record: NetrcRecord;
  revealedPasswords: ReadonlySet<string>;
  onTogglePassword: (key: string) => void;
}

const KIND_LABELS = {
  machine: 'machine',
  default: 'default',
  unassigned: '未关联记录',
} as const;

function fieldKey(field: NetrcField): string {
  return `${field.name}-${field.line}-${field.valueColumn}`;
}

const RecordCard: React.FC<RecordCardProps> = ({
  record,
  revealedPasswords,
  onTogglePassword,
}) => {
  const errorCount = record.issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = record.issues.filter((issue) => issue.severity === 'warning').length;
  const title =
    record.kind === 'machine'
      ? record.name || 'machine（缺少名称）'
      : record.kind === 'default'
        ? 'default（自动匹配兜底）'
        : '未关联 machine / default 的内容';

  return (
    <article className={styles.recordCard} data-record-id={record.id}>
      <div className={styles.recordHeader}>
        <div className={styles.recordIdentity}>
          <Tag color={record.kind === 'machine' ? 'blue' : record.kind === 'default' ? 'purple' : 'red'}>
            {KIND_LABELS[record.kind]}
          </Tag>
          <strong className={styles.recordName}>{title}</strong>
          <Tooltip title={`指令起始：第 ${record.line} 行，第 ${record.column} 列`}>
            <span className={styles.lineBadge}>第 {record.line} 行</span>
          </Tooltip>
        </div>
        <div className={styles.recordCounts}>
          {errorCount > 0 && <Tag color="red">{errorCount} 个错误</Tag>}
          {warningCount > 0 && <Tag color="orange">{warningCount} 个警告</Tag>}
          {record.issues.length === 0 && <Tag color="green">未发现问题</Tag>}
        </div>
      </div>

      {record.fields.length > 0 && (
        <dl className={styles.fieldGrid}>
          {record.fields.map((field) => {
            const key = fieldKey(field);
            const isPassword = field.name === 'password';
            const revealed = isPassword && revealedPasswords.has(key);
            return (
              <div className={styles.fieldItem} key={key}>
                <dt>
                  <span>{field.name}</span>
                  <span className={styles.fieldLocation}>
                    {field.line}:{field.valueColumn}
                  </span>
                </dt>
                <dd className={styles.fieldValueRow}>
                  <code className={isPassword ? styles.passwordValue : styles.mono}>
                    {isPassword && !revealed ? NETRC_PASSWORD_MASK : field.value || '（空值）'}
                  </code>
                  {isPassword && (
                    <Button
                      type="text"
                      size="small"
                      className={styles.revealButton}
                      icon={revealed ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                      aria-label={revealed ? `隐藏第 ${field.line} 行密码` : `临时显示第 ${field.line} 行密码`}
                      title={revealed ? '立即隐藏（15 秒后也会自动隐藏）' : '临时显示 15 秒；不影响导出脱敏'}
                      onClick={() => onTogglePassword(key)}
                    />
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}

      {record.macros.map((macro) => (
        <details className={styles.macroBlock} key={`${macro.line}-${macro.name}`}>
          <summary>
            <span className={styles.mono}>macdef {macro.name}</span>
            <span>
              第 {macro.line} 行 · {macro.body.length} 行宏体
              {macro.terminatorLine === null ? ' · EOF 结束' : ` · 空行 ${macro.terminatorLine} 结束`}
            </span>
          </summary>
          <pre className={styles.macroBody}>
            {macro.body.length > 0 ? macro.body.join('\n') : '（空宏体）'}
          </pre>
          <div className={styles.macroHint}>宏体仅在本地展开查看，不会进入 JSON / CSV 复制或导出。</div>
        </details>
      ))}

      {record.issues.length > 0 && (
        <ul className={styles.issueList}>
          {record.issues.map((issue) => (
            <li key={issue.id} className={styles.issueItem}>
              <Tag color={issue.severity === 'error' ? 'red' : 'orange'}>
                {issue.severity === 'error' ? '错误' : '警告'}
              </Tag>
              <Tooltip title={`位置：第 ${issue.line} 行，第 ${issue.column} 列${issue.endColumn ? `–${issue.endColumn}` : ''}`}>
                <code className={styles.issueLocation}>
                  {issue.line}:{issue.column}
                </code>
              </Tooltip>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
};

export default RecordCard;
