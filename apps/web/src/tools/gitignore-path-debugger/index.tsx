'use client';

import { useMemo, useState } from 'react';
import type { ToolComponentProps } from '../loaders';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  InfoCircleOutlined,
  ReloadOutlined,
  StopOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Alert, Button, Card, Checkbox, Empty, Input, Pagination, Tag } from 'antd';
import {
  DEFAULT_GITIGNORE_SAMPLE,
  DEFAULT_PATHS_SAMPLE,
  LIMIT_NOTES,
  MATCH_REASON_LABELS,
  STATUS_LABELS,
  SUPPORTED_SYNTAX_NOTES,
} from './constants';
import {
  evaluateGitignoreBatch,
  MAX_PATH_LENGTH,
  MAX_PATHS,
  MAX_RULE_LENGTH,
  MAX_RULES,
  type RuleChainItem,
  type PathEvaluation,
} from './utils/matcher';
import styles from './index.module.css';

const { TextArea } = Input;
const RESULT_PAGE_SIZE = 8;
const CHAIN_PAGE_SIZE = 40;

function ResultRow({
  result,
  selected,
  onSelect,
  onDirectoryChange,
}: {
  result: PathEvaluation;
  selected: boolean;
  onSelect: () => void;
  onDirectoryChange: (directory: boolean) => void;
}) {
  return (
    <article
      className={`${styles.resultRow} ${selected ? styles.resultSelected : ''} ${styles[`status-${result.status}`]}`}
    >
      <button type="button" className={styles.resultSelect} onClick={onSelect} aria-pressed={selected}>
        <span className={styles.resultLine}>
          L{result.inputLine} · {result.isDirectory ? '目录' : '文件 / 未标目录'}
        </span>
        <code className={styles.resultPath}>{result.displayPath || result.inputPath || '（空路径）'}</code>
        <span className={`${styles.statusBadge} ${styles[`badge-${result.status}`]}`}>
          {STATUS_LABELS[result.status]}
        </span>
        {result.valid && (
          <span className={styles.resultRule}>
            {result.blockedBy
              ? `祖先 ${result.blockedBy.path}/ 被 L${result.blockedBy.ruleLineNumber} 排除`
              : result.finalRule
                ? `${result.finalRule.negated ? '取反' : '最后命中'} L${result.finalRule.lineNumber} · ${result.finalRule.raw}`
                : '没有规则命中该路径或其祖先'}
          </span>
        )}
        {!result.valid && <span className={styles.resultError}>{result.error}</span>}
      </button>
      {result.valid && (
        <Checkbox
          className={styles.directoryToggle}
          checked={result.isDirectory}
          disabled={result.inputPath.endsWith('/')}
          onChange={(event) => onDirectoryChange(event.target.checked)}
        >
          按目录匹配
        </Checkbox>
      )}
    </article>
  );
}

function ChainRule({ rule }: { rule: RuleChainItem }) {
  const matchedAncestors = rule.ancestors.filter((item) => item.matched);
  const locations = [
    ...(rule.targetMatched ? [`${rule.target.path}（目标）`] : []),
    ...matchedAncestors.map((item) => `${item.path}/（祖先）`),
  ];

  return (
    <li
      className={`${styles.chainItem} ${rule.matched ? styles.chainMatched : ''} ${rule.isFinal ? styles.chainFinal : ''}`}
    >
      <div className={styles.chainHeading}>
        <span className={styles.chainLine}>L{rule.lineNumber}</span>
        <code className={styles.chainPattern}>{rule.raw}</code>
        <Tag color={rule.negated ? 'success' : 'default'}>{rule.negated ? '! 取反' : '忽略'}</Tag>
        {rule.directoryOnly && <Tag>仅目录</Tag>}
        {rule.isFinal && <Tag color="processing">最终决定</Tag>}
        {rule.ineffectiveNegation && <Tag color="warning">无法重新包含</Tag>}
      </div>
      <div className={styles.chainReason}>
        {rule.targetMatched
          ? '命中目标本身'
          : matchedAncestors.length > 0
            ? `命中祖先目录：${matchedAncestors.map((item) => item.path).join('、')}`
            : MATCH_REASON_LABELS[rule.reason]}
        {' · '}
        {MATCH_REASON_LABELS[rule.reason]}
      </div>
      {locations.length > 0 && (
        <div className={styles.chainLocations} title={locations.join('\n')}>
          检查位置：{locations.slice(0, 4).join('；')}
          {locations.length > 4 ? `；另有 ${locations.length - 4} 处` : ''}
        </div>
      )}
    </li>
  );
}

function PathDetail({
  result,
  chainLimit,
  onShowMore,
}: {
  result: PathEvaluation | null;
  chainLimit: number;
  onShowMore: () => void;
}) {
  if (!result) {
    return <Empty description="输入路径后，在此查看完整判定链" />;
  }

  if (!result.valid) {
    return (
      <div className={styles.detail}>
        <code className={styles.detailPath}>{result.inputPath}</code>
        <Alert type="error" showIcon message="路径无效" description={result.error} />
      </div>
    );
  }

  const visibleChain = result.chain.slice(0, chainLimit);
  return (
    <div className={styles.detail}>
      <div className={styles.detailHeader}>
        <div>
          <span className={styles.resultLine}>输入第 {result.inputLine} 行</span>
          <code className={styles.detailPath}>{result.displayPath}</code>
        </div>
        <span className={`${styles.statusBadge} ${styles[`badge-${result.status}`]}`}>
          {STATUS_LABELS[result.status]}
        </span>
      </div>

      <div className={`${styles.verdict} ${result.ignored ? styles.verdictIgnored : styles.verdictAllowed}`}>
        {result.ignored ? <StopOutlined /> : <CheckCircleOutlined />}
        <strong>{result.ignored ? '该路径会被忽略' : '该路径未被忽略'}</strong>
        <span>
          {result.finalRule
            ? `最后相关决定：L${result.finalRule.lineNumber} ${result.finalRule.raw}`
            : '没有任何有效规则命中'}
        </span>
      </div>

      {result.blockedBy && (
        <Alert
          className={styles.detailAlert}
          type="warning"
          showIcon
          message="父目录已被排除，子路径取反无法重新包含"
          description={
            <>
              <code>{result.blockedBy.path}/</code> 由第 {result.blockedBy.ruleLineNumber} 行规则{' '}
              <code>{result.blockedBy.rulePattern}</code> 排除。Git 不会遍历已排除目录；需要先在较早的有效决定中重新包含其父目录。
            </>
          }
        />
      )}

      {result.lastDirectMatch && (
        <div className={styles.decisionNote}>
          目标本身最后直接命中：L{result.lastDirectMatch.lineNumber}{' '}
          <code>{result.lastDirectMatch.raw}</code>
          {result.lastDirectMatch.negated && result.blockedBy
            ? '，但该取反不能越过已排除的祖先目录。'
            : result.lastDirectMatch.negated
              ? '，因此当前目标由取反规则重新包含。'
              : '。'}
        </div>
      )}

      {result.ancestors.length > 0 && (
        <div className={styles.ancestors}>
          <span>参与继承判断的祖先目录（按层级）：</span>
          {result.ancestors.map((ancestor) => (
            <code key={ancestor}>{ancestor}/</code>
          ))}
        </div>
      )}

      {result.warnings.map((warning) => (
        <Alert key={warning} type="info" showIcon message={warning} />
      ))}

      <section className={styles.chainSection}>
        <div className={styles.chainHeader}>
          <strong>完整按顺序匹配链</strong>
          <span>共 {result.chain.length} 条有效规则，未命中也保留</span>
        </div>
        {result.chain.length === 0 ? (
          <div className={styles.noRules}>尚未输入有效规则，当前按默认未忽略处理。</div>
        ) : (
          <>
            <ol className={styles.chain}>
              {visibleChain.map((rule) => (
                <ChainRule key={rule.lineNumber} rule={rule} />
              ))}
            </ol>
            {result.chain.length > visibleChain.length && (
              <Button className={styles.moreButton} onClick={onShowMore}>
                再显示 {Math.min(CHAIN_PAGE_SIZE, result.chain.length - visibleChain.length)} 条
                （剩余 {result.chain.length - visibleChain.length}）
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default function GitignorePathDebugger({ defaultInput }: ToolComponentProps) {
  const initialRules = defaultInput ?? DEFAULT_GITIGNORE_SAMPLE;
  const [rulesText, setRulesText] = useState(initialRules);
  const [pathsText, setPathsText] = useState(DEFAULT_PATHS_SAMPLE);
  const [directoryOverrides, setDirectoryOverrides] = useState<Record<number, boolean>>({});
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [chainLimit, setChainLimit] = useState(CHAIN_PAGE_SIZE);

  const evaluation = useMemo(
    () => evaluateGitignoreBatch(rulesText, pathsText, { directoryOverrides }),
    [rulesText, pathsText, directoryOverrides],
  );

  const pageCount = Math.max(1, Math.ceil(evaluation.results.length / RESULT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedResults = evaluation.results.slice(
    (currentPage - 1) * RESULT_PAGE_SIZE,
    currentPage * RESULT_PAGE_SIZE,
  );
  const selectedResult =
    evaluation.results.find((result) => result.inputLine === selectedLine) ??
    evaluation.results[0] ??
    null;

  const selectResult = (result: PathEvaluation) => {
    setSelectedLine(result.inputLine);
    setChainLimit(CHAIN_PAGE_SIZE);
  };

  const resetSample = () => {
    setRulesText(initialRules);
    setPathsText(DEFAULT_PATHS_SAMPLE);
    setDirectoryOverrides({});
    setSelectedLine(null);
    setPage(1);
    setChainLimit(CHAIN_PAGE_SIZE);
  };

  const clearAll = () => {
    setRulesText('');
    setPathsText('');
    setDirectoryOverrides({});
    setSelectedLine(null);
    setPage(1);
    setChainLimit(CHAIN_PAGE_SIZE);
  };

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div>
          <div className={styles.title}>.gitignore 路径匹配调试器</div>
          <div className={styles.subtitle}>
            逐行批量解释 ignored / not ignored，追踪每条规则的命中、未命中、取反与祖先目录继承。所有计算均在浏览器本地完成。
          </div>
        </div>
        <div className={styles.toolbarActions}>
          <Button icon={<ReloadOutlined />} onClick={resetSample}>
            恢复示例
          </Button>
          <Button icon={<DeleteOutlined />} onClick={clearAll}>
            清空
          </Button>
        </div>
      </div>

      <div className={styles.inputGrid}>
        <Card
          title="根目录 .gitignore"
          extra={<span className={styles.count}>{evaluation.rules.length} 条有效规则</span>}
          className={styles.panel}
        >
          <TextArea
            value={rulesText}
            onChange={(event) => setRulesText(event.target.value)}
            placeholder={'# 每行一条规则\n*.log\n!keep.log\nbuild/'}
            autoSize={{ minRows: 15, maxRows: 28 }}
            className={styles.codeInput}
            spellCheck={false}
          />
          <div className={styles.hint}>
            保留原始行号；空行与注释不进入匹配链。最多 {MAX_RULES} 条有效规则，单条规则最长 {MAX_RULE_LENGTH} 字符。
          </div>
        </Card>

        <Card
          title="待检查的仓库相对路径"
          extra={<span className={styles.count}>{evaluation.results.length} 条结果</span>}
          className={styles.panel}
        >
          <TextArea
            value={pathsText}
            onChange={(event) => {
              setPathsText(event.target.value);
              setDirectoryOverrides({});
              setPage(1);
              setChainLimit(CHAIN_PAGE_SIZE);
            }}
            placeholder={'每行一个路径，例如：\nbuild/output.log\ndocs/\nsrc/index.ts'}
            autoSize={{ minRows: 15, maxRows: 28 }}
            className={styles.codeInput}
            spellCheck={false}
          />
          <div className={styles.hint}>
            每行一条，空行跳过但保留原始行号；目录请以 / 结尾，或在结果中勾选「按目录匹配」。最多求值 {MAX_PATHS} 条路径，单路径最长 {MAX_PATH_LENGTH} 字符。
          </div>
        </Card>
      </div>

      {evaluation.diagnostics.length > 0 && (
        <div className={styles.diagnostics} aria-live="polite">
          {evaluation.diagnostics.map((diagnostic, index) => (
            <Alert
              key={`${diagnostic.code}-${diagnostic.lineNumber ?? 'text'}-${index}`}
              type={diagnostic.severity === 'error' ? 'error' : 'warning'}
              showIcon
              message={`${diagnostic.lineNumber ? `L${diagnostic.lineNumber} · ` : ''}${diagnostic.message}`}
            />
          ))}
        </div>
      )}

      <Card className={styles.statsCard}>
        <div className={styles.stats}>
          <div><strong>{evaluation.summary.total}</strong><span>有效输入行</span></div>
          <div className={styles.statIgnored}><strong>{evaluation.summary.ignored}</strong><span>ignored</span></div>
          <div className={styles.statAllowed}><strong>{evaluation.summary.notIgnored}</strong><span>not ignored</span></div>
          <div className={styles.statInvalid}><strong>{evaluation.summary.invalid}</strong><span>非法路径</span></div>
        </div>
      </Card>

      {evaluation.results.length > 0 ? (
        <div className={styles.resultsGrid}>
          <Card
            title="批量结果"
            className={styles.panel}
            extra={<span className={styles.count}>选择一行查看完整规则链</span>}
          >
            <div className={styles.resultList}>
              {pagedResults.map((result) => (
                <ResultRow
                  key={result.inputLine}
                  result={result}
                  selected={selectedResult?.inputLine === result.inputLine}
                  onSelect={() => selectResult(result)}
                  onDirectoryChange={(directory) =>
                    setDirectoryOverrides((previous) => ({
                      ...previous,
                      [result.inputLine]: directory,
                    }))
                  }
                />
              ))}
            </div>
            {pageCount > 1 && (
              <Pagination
                className={styles.pagination}
                size="small"
                current={currentPage}
                pageSize={RESULT_PAGE_SIZE}
                total={evaluation.results.length}
                showSizeChanger={false}
                onChange={(nextPage) => {
                  setPage(nextPage);
                  setChainLimit(CHAIN_PAGE_SIZE);
                }}
              />
            )}
          </Card>

          <Card title="判定依据与匹配链" className={`${styles.panel} ${styles.detailPanel}`}>
            <PathDetail
              result={selectedResult}
              chainLimit={chainLimit}
              onShowMore={() => setChainLimit((value) => value + CHAIN_PAGE_SIZE)}
            />
          </Card>
        </div>
      ) : (
        <Card>
          <Empty description="输入至少一条非空仓库相对路径后开始解释" />
        </Card>
      )}

      <Card title="支持语法与首版边界" className={styles.boundaryCard}>
        <div className={styles.boundaryHeading}>
          <InfoCircleOutlined />
          <strong>常用 gitignore 语法已覆盖，但不是完整 Git 实现</strong>
        </div>
        <ul className={styles.supportList}>
          {SUPPORTED_SYNTAX_NOTES.map((note) => <li key={note}>{note}</li>)}
        </ul>
        <Alert type="warning" showIcon message={LIMIT_NOTES} />
        <div className={styles.privacy}>
          <WarningOutlined />
          不会上传规则或路径，也不会写入仓库；结果是文本语义推演，不替代目标仓库中的最终 Git 校验。
        </div>
      </Card>
    </div>
  );
}
