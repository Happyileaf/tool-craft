'use client';

import { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  DownloadOutlined,
  InfoCircleOutlined,
  MinusCircleOutlined,
  ReloadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Button, Card, Input } from 'antd';
import {
  DEFAULT_CODEOWNERS_SAMPLE,
  DEFAULT_PATHS_SAMPLE,
  MATCHING_NOTES,
} from './constants';
import {
  lookupCodeowners,
  resultsToCsv,
  type CodeownersDiagnostic,
  type OwnerLookupResult,
  type OwnerLookupStatus,
} from './utils/matcher';
import styles from './index.module.css';

const { TextArea } = Input;

const STATUS_LABELS: Record<OwnerLookupStatus, string> = {
  owners: '已命中 Owner',
  'no-owners': '无 Owner 生效',
  'no-match': '无匹配规则',
  'invalid-path': '路径无效',
};

function DiagnosticIcon({ severity }: { severity: CodeownersDiagnostic['severity'] }) {
  if (severity === 'error') {
    return <CloseCircleOutlined />;
  }
  if (severity === 'warning') {
    return <WarningOutlined />;
  }
  return <InfoCircleOutlined />;
}

function ResultCard({ result }: { result: OwnerLookupResult }) {
  const finalRule = result.matchedRule;

  return (
    <article className={`${styles.resultCard} ${styles[result.status.replace('-', '')]}`}>
      <div className={styles.resultHeader}>
        <div className={styles.pathBlock}>
          <span className={styles.pathLine}>输入第 {result.lineNumber} 行</span>
          <code className={styles.pathName}>{result.inputPath || '（空路径）'}</code>
          {result.valid && result.path !== result.inputPath.trim() && (
            <div className={styles.normalizedPath}>规范化：{result.path}</div>
          )}
        </div>
        <span className={`${styles.statusBadge} ${styles[`badge-${result.status.replace('-', '')}`]}`}>
          {STATUS_LABELS[result.status]}
        </span>
      </div>

      {!result.valid ? (
        <div className={styles.invalidMessage}>{result.diagnostics[0]?.message}</div>
      ) : (
        <>
          <div className={styles.finalOwners}>
            <span className={styles.finalLabel}>最终 Owners</span>
            {result.owners.length > 0 ? (
              <div className={styles.ownerList}>
                {result.owners.map((owner) => (
                  <code className={styles.ownerChip} key={owner}>
                    {owner}
                  </code>
                ))}
              </div>
            ) : (
              <span className={styles.emptyOwners}>
                {result.status === 'no-owners'
                  ? `由第 ${finalRule?.lineNumber ?? '-'} 行的无 Owner 规则清空`
                  : '—'}
              </span>
            )}
          </div>

          <div className={styles.decisionLine}>
            {finalRule ? (
              <>
                最后命中：第 {finalRule.lineNumber} 行 <code>{finalRule.rawPattern}</code>
              </>
            ) : (
              '没有有效规则命中该路径。'
            )}
          </div>

          {result.diagnostics.length > 0 && (
            <ul className={styles.pathDiagnostics}>
              {result.diagnostics.map((diagnostic, index) => (
                <li key={`${diagnostic.code}-${index}`}>{diagnostic.message}</li>
              ))}
            </ul>
          )}

          {result.matchedRules.length > 0 && (
            <details className={styles.chainDisclosure}>
              <summary>查看完整命中链（{result.matchedRules.length} 条，按文件顺序）</summary>
              <ol className={styles.chain}>
                {result.matchedRules.map((rule, index) => (
                  <li
                    key={`${rule.lineNumber}-${index}`}
                    className={`${styles.chainItem} ${rule.isFinal ? styles.chainFinal : ''}`}
                  >
                    <div className={styles.chainRule}>
                      <span className={styles.chainLine}>L{rule.lineNumber}</span>
                      <code>{rule.rawPattern}</code>
                      <span className={styles.chainState}>
                        {rule.isFinal ? '最终生效' : '被后续命中覆盖'}
                      </span>
                    </div>
                    <div className={styles.chainOwners}>
                      {rule.owners.length > 0 ? (
                        rule.owners.map((owner) => <code key={owner}>{owner}</code>)
                      ) : (
                        <span>无 Owner（命中时清空此前 Owner）</span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </>
      )}
    </article>
  );
}

export default function CodeownersOwnerLookup({ defaultInput }: ToolComponentProps) {
  const initialCodeowners = defaultInput ?? DEFAULT_CODEOWNERS_SAMPLE;
  const [codeowners, setCodeowners] = useState(initialCodeowners);
  const [paths, setPaths] = useState(DEFAULT_PATHS_SAMPLE);

  const lookup = useMemo(() => lookupCodeowners(codeowners, paths), [codeowners, paths]);
  const errorCount = lookup.diagnostics.filter((item) => item.severity === 'error').length;
  const warningCount = lookup.diagnostics.filter((item) => item.severity === 'warning').length;

  const downloadCsv = () => {
    if (lookup.results.length === 0) {
      return;
    }
    const blob = new Blob([`\uFEFF${resultsToCsv(lookup.results)}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'codeowners-owner-lookup.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const resetSample = () => {
    setCodeowners(initialCodeowners);
    setPaths(DEFAULT_PATHS_SAMPLE);
  };

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div>
          <div className={styles.title}>CODEOWNERS 路径匹配与最终 Owner 查询</div>
          <div className={styles.subtitle}>
            本地逐行解析、批量查询并追踪每条命中规则，不会上传 CODEOWNERS 或仓库路径。
          </div>
        </div>
        <div className={styles.toolbarActions}>
          <Button icon={<ReloadOutlined />} onClick={resetSample}>
            恢复示例
          </Button>
          <Button
            icon={<DeleteOutlined />}
            onClick={() => {
              setCodeowners('');
              setPaths('');
            }}
          >
            清空
          </Button>
        </div>
      </div>

      <div className={styles.workspaceGrid}>
        <Card
          title="CODEOWNERS 文件"
          extra={<span className={styles.ruleCount}>{lookup.rules.length} 条有效规则</span>}
          className={styles.panel}
        >
          <TextArea
            value={codeowners}
            onChange={(event) => setCodeowners(event.target.value)}
            placeholder={'# 粘贴 CODEOWNERS 内容\n* @octocat\n/docs/ @docs-team'}
            autoSize={{ minRows: 18, maxRows: 32 }}
            className={styles.codeInput}
            spellCheck={false}
          />
          <div className={styles.inputFooter}>
            <span>支持 @user、@org/team、email 与无 Owner 规则</span>
            <span>
              {errorCount > 0 && <span className={styles.errorText}>{errorCount} 个错误 </span>}
              {warningCount > 0 && <span className={styles.warningText}>{warningCount} 个警告</span>}
              {errorCount === 0 && warningCount === 0 && lookup.rules.length > 0 && (
                <span className={styles.successText}>未发现明显语法问题</span>
              )}
            </span>
          </div>

          {lookup.diagnostics.length > 0 ? (
            <div className={styles.diagnostics} aria-live="polite">
              {lookup.diagnostics.map((diagnostic, index) => (
                <div
                  key={`${diagnostic.code}-${diagnostic.lineNumber}-${index}`}
                  className={`${styles.diagnostic} ${styles[`diagnostic-${diagnostic.severity}`]}`}
                >
                  <DiagnosticIcon severity={diagnostic.severity} />
                  <div>
                    <span className={styles.diagnosticLine}>
                      {diagnostic.lineNumber ? `L${diagnostic.lineNumber} · ` : ''}
                    </span>
                    {diagnostic.message}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.cleanDiagnostics}>
              <CheckCircleOutlined />
              {lookup.rules.length === 0
                ? '输入规则后，这里会显示语法错误与可疑匹配提示。'
                : '暂未发现错误或可疑语法；仍建议在目标仓库中验证关键路径。'}
            </div>
          )}
        </Card>

        <div className={styles.rightColumn}>
          <Card
            title="待查询路径"
            extra={
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                disabled={lookup.results.length === 0}
                onClick={downloadCsv}
              >
                导出 CSV
              </Button>
            }
            className={styles.panel}
          >
            <TextArea
              value={paths}
              onChange={(event) => setPaths(event.target.value)}
              placeholder={'每行一个仓库相对路径，例如：\nsrc/index.ts\ndocs/guide.md'}
              autoSize={{ minRows: 10, maxRows: 18 }}
              className={styles.codeInput}
              spellCheck={false}
            />
            <div className={styles.hint}>
              每行查询一个文件或目录；支持一次粘贴多条路径。路径仅做文本规范化，不检查它在仓库中是否真实存在。
            </div>
          </Card>

          <Card className={styles.summaryCard}>
            <div className={styles.statsGrid}>
              <div className={styles.stat}>
                <strong>{lookup.summary.total}</strong>
                <span>查询路径</span>
              </div>
              <div className={`${styles.stat} ${styles.statSuccess}`}>
                <strong>{lookup.summary.withOwners}</strong>
                <span>有最终 Owner</span>
              </div>
              <div className={`${styles.stat} ${styles.statWarning}`}>
                <strong>{lookup.summary.withoutOwners}</strong>
                <span>无 Owner 生效</span>
              </div>
              <div className={styles.stat}>
                <strong>{lookup.summary.unmatched}</strong>
                <span>无匹配</span>
              </div>
              <div className={`${styles.stat} ${styles.statError}`}>
                <strong>{lookup.summary.invalidPaths}</strong>
                <span>路径无效</span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <Card
        title="查询结果与命中链"
        extra={<span className={styles.ruleCount}>有效路径 {lookup.summary.valid} 条</span>}
        className={styles.panel}
      >
        {lookup.results.length === 0 ? (
          <div className={styles.emptyState}>
            <MinusCircleOutlined />
            <div>输入至少一条路径后，这里会显示最终 Owner、最后命中规则和完整规则链。</div>
          </div>
        ) : (
          <div className={styles.resultsList}>
            {lookup.results.map((result, index) => (
              <ResultCard
                key={`${result.lineNumber}-${result.inputPath}-${index}`}
                result={result}
              />
            ))}
          </div>
        )}
      </Card>

      <Card title="匹配边界与说明" className={styles.panel}>
        <ul className={styles.notesList}>
          {MATCHING_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
          <li>
            未完整模拟 character range、大括号展开、取反及所有 GitHub 特殊转义；检测到这些语法时会尽量给出警告，但不会阻止其他明确支持的规则参与查询。
          </li>
        </ul>
      </Card>
    </div>
  );
}
