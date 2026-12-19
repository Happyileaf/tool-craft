'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { Alert, Button, Card, Empty, Input, Radio, Tag } from 'antd';
import {
  CheckCircleFilled,
  CloseCircleFilled,
  InfoCircleOutlined,
  ReloadOutlined,
  FileSearchOutlined,
} from '@ant-design/icons';
import {
  DEFAULT_BASE_DIR,
  DEFAULT_GITIGNORE,
  DEFAULT_PATHS,
} from './constants';
import {
  evaluateGitignore,
  type GitignoreEntryKind,
  type PathEvaluation,
  type PathResult,
  type RuleEffect,
  type StageEvaluation,
} from './utils/matcher';
import styles from './index.module.css';

const EFFECT_LABELS: Record<RuleEffect, string> = {
  none: '未命中',
  ignore: '生效：忽略',
  unignore: '生效：取反',
  overridden: '命中，但被同层后序规则覆盖',
  blocked: '取反命中，但父目录已排除，无法重新包含',
  redundant: '命中，但当前已继承父目录排除',
};

function effectClass(effect: RuleEffect): string | undefined {
  if (effect === 'ignore' || effect === 'redundant' || effect === 'blocked') {
    return styles.ruleIgnore;
  }
  if (effect === 'unignore') {
    return styles.ruleUnignore;
  }
  if (effect === 'overridden') {
    return styles.ruleOverridden;
  }
  return styles.ruleUnmatched;
}

function finalSummary(result: PathEvaluation): string {
  const rule = result.decisiveRule;
  if (result.blockedByParent && rule) {
    return `祖先目录已被第 ${rule.lineNumber} 行规则排除；Git 不会进入该目录，因此后续取反无法重新包含此路径。`;
  }
  if (rule) {
    return `最终由第 ${rule.lineNumber} 行${rule.negated ? '取反' : '忽略'}规则决定；同目录同阶段按规则书写顺序，后序匹配覆盖前序。`;
  }
  if (result.ignored) {
    return '当前路径继承了祖先目录的忽略状态。';
  }
  return '没有可改变当前状态的命中规则，默认未忽略。';
}

const StageChain: React.FC<{ stage: StageEvaluation; index: number }> = ({ stage, index }) => {
  const last = stage.lastMatchingRule;
  return (
    <section className={styles.stage}>
      <div className={styles.stageHeading}>
        <span className={styles.stageIndex}>{index + 1}</span>
        <code className={styles.stagePath}>
          {stage.path}
          {stage.kind === 'directory' ? '/' : ''}
        </code>
        <Tag color={stage.ignored ? 'red' : 'green'}>
          {stage.ignored ? '本层忽略' : '本层未忽略'}
        </Tag>
        <Tag>{stage.kind === 'directory' ? '目录' : '文件'}</Tag>
      </div>
      <div className={styles.stageDetail}>
        {stage.parentIgnored
          ? `进入本层前已继承父目录排除（第 ${stage.blockingRule?.lineNumber ?? '?'} 行），本层普通 ! 不能恢复。`
          : last
            ? `本层最后命中第 ${last.lineNumber} 行；后序同层匹配覆盖先序。`
            : '本层没有规则命中，保持进入本层时的状态。'}
      </div>
      <ol className={styles.ruleList}>
        {stage.rules.map(({ rule, matched, effect, reason }) => (
          <li
            key={`${stage.path}-${rule.lineNumber}`}
            className={`${styles.ruleItem} ${matched ? effectClass(effect) : ''}`}
          >
            <div className={styles.ruleMeta}>
              <span className={styles.lineNumber}>{`L${rule.lineNumber}`}</span>
              <Tag
                color={
                  effect === 'ignore'
                    ? 'red'
                    : effect === 'unignore'
                      ? 'green'
                      : effect === 'blocked' || effect === 'overridden'
                        ? 'orange'
                        : 'default'
                }
              >
                {matched ? EFFECT_LABELS[effect] : '未命中'}
              </Tag>
            </div>
            <pre className={styles.ruleRaw}>{rule.raw || '（空行）'}</pre>
            <div className={styles.ruleReason}>{reason}</div>
          </li>
        ))}
      </ol>
    </section>
  );
};

const PathResultCard: React.FC<{ result: PathResult; defaultOpen: boolean }> = ({
  result,
  defaultOpen,
}) => {
  if (result.error !== null) {
    return (
      <Card size="small" className={styles.resultCard}>
        <Alert
          type="error"
          showIcon
          message={`第 ${result.inputLine} 行路径无效：${result.input}`}
          description={result.error}
        />
      </Card>
    );
  }

  const ignored = result.ignored;
  return (
    <Card size="small" className={styles.resultCard}>
      <div className={`${styles.verdict} ${ignored ? styles.ignored : styles.visible}`}>
        <div className={styles.verdictHeading}>
          {ignored ? (
            <CloseCircleFilled className={styles.verdictIcon} />
          ) : (
            <CheckCircleFilled className={styles.verdictIcon} />
          )}
          <strong>{ignored ? '最终：忽略' : '最终：未忽略'}</strong>
          <Tag color={ignored ? 'red' : 'green'}>
            {result.blockedByParent ? '父目录排除生效' : result.decisiveRule ? '规则已判定' : '无命中'}
          </Tag>
          <Tag color="default">tracked 状态未知</Tag>
        </div>
        <div className={styles.verdictPath}>
          <span>输入第 {result.inputLine} 行 · </span>
          <code>{result.repoPath}</code>
          <span>{result.kind === 'directory' ? '/（目录）' : '（文件）'}</span>
        </div>
        <div className={styles.verdictDetail}>{finalSummary(result)}</div>
      </div>

      <details className={styles.details} open={defaultOpen}>
        <summary className={styles.summary}>
          查看逐层命中链与全部 {result.stages.at(-1)?.rules.length ?? 0} 条规则 ×{' '}
          {result.stages.length} 个阶段（共 {result.matchedRules.length} 次命中）
        </summary>
        <div className={styles.chain}>
          {result.stages.map((stage, index) => (
            <StageChain
              key={`${result.repoPath}-${stage.path}`}
              stage={stage}
              index={index}
            />
          ))}
        </div>
        <div className={styles.finalDecision}>
          <strong>最终决定：{ignored ? 'ignored（忽略）' : 'not ignored（未忽略）'}</strong>
          <span>{finalSummary(result)}</span>
        </div>
      </details>
    </Card>
  );
};

const GitignoreMatchDebugger: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const initialRules = defaultInput ?? DEFAULT_GITIGNORE;
  const [rulesText, setRulesText] = React.useState(initialRules);
  const [pathsText, setPathsText] = React.useState(DEFAULT_PATHS);
  const [baseDir, setBaseDir] = React.useState(DEFAULT_BASE_DIR);
  const [kind, setKind] = React.useState<GitignoreEntryKind>('file');

  const evaluation = React.useMemo(() => {
    try {
      return {
        batch: evaluateGitignore(rulesText, pathsText, {
          baseDir,
          kind,
          pathBase: 'repo-root',
        }),
        baseError: null,
      };
    } catch (caught) {
      return {
        batch: null,
        baseError: caught instanceof Error ? caught.message : '规则目录无效。',
      };
    }
  }, [rulesText, pathsText, baseDir, kind]);


  const resetSample = (): void => {
    setRulesText(initialRules);
    setPathsText(DEFAULT_PATHS);
    setBaseDir(DEFAULT_BASE_DIR);
    setKind('file');
  };

  const hasPaths = pathsText.split(/\r?\n/).some((line) => line.trim() !== '');
  const validCount = evaluation.batch?.entries.filter((entry) => entry.error === null).length ?? 0;

  return (
    <div className={styles.container}>
      <div className={styles.workspaceGrid}>
        <Card
          title={
            <span>
              <FileSearchOutlined /> 1. 粘贴单个 .gitignore
            </span>
          }
          extra={
            <Button size="small" icon={<ReloadOutlined />} onClick={resetSample}>
              载入示例
            </Button>
          }
        >
          <label className={styles.label} htmlFor="gitignore-rules-input">
            规则内容（每行一条，支持行号追踪）
          </label>
          <Input.TextArea
            id="gitignore-rules-input"
            className={styles.codeInput}
            value={rulesText}
            onChange={(event) => setRulesText(event.target.value)}
            autoSize={{ minRows: 18, maxRows: 32 }}
            spellCheck={false}
            placeholder={'*.log\n!important.log\nbuild/'}
          />
          <div className={styles.hint}>
            支持空行、# 注释、\# 与 \!、转义空格、前导 !、结尾 /、前导 /、*、?、**
            和常见字符类。行内 # 不是注释，未写 / 的模式可匹配任意层级。
          </div>
        </Card>

        <Card title="2. 设置范围并输入路径">
          <div className={styles.field}>
            <label className={styles.label} htmlFor="gitignore-base-dir">
              规则所在目录前缀（可选）
            </label>
            <Input
              id="gitignore-base-dir"
              value={baseDir}
              onChange={(event) => setBaseDir(event.target.value)}
              spellCheck={false}
              placeholder="留空表示仓库根目录，例如 packages/app"
              status={evaluation.baseError ? 'error' : undefined}
            />
            <div className={styles.hint}>
              模拟位于该目录的一个嵌套 .gitignore。规则只作用于此前缀内的路径；不会合并父目录或其他
              .gitignore 文件。
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="gitignore-paths-input">
              仓库相对路径（每行一个）
            </label>
            <Input.TextArea
              id="gitignore-paths-input"
              className={styles.codeInput}
              value={pathsText}
              onChange={(event) => setPathsText(event.target.value)}
              autoSize={{ minRows: 9, maxRows: 18 }}
              spellCheck={false}
              placeholder={'src/index.ts\nbuild/output.js\ndocs/readme.md'}
            />
            <div className={styles.hint}>
              请写完整仓库路径，例如 <code>packages/app/src/index.ts</code>。以 <code>/</code>{' '}
              结尾的输入始终按目录测试；路径中的 <code>..</code> 不得越出仓库根目录，且目标必须位于上述规则目录内。
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label} id="gitignore-kind-label">
              不带尾斜杠时按何种类型测试
            </span>
            <Radio.Group
              aria-labelledby="gitignore-kind-label"
              value={kind}
              onChange={(event) => setKind(event.target.value as GitignoreEntryKind)}
              optionType="button"
              buttonStyle="solid"
              options={[
                { value: 'file', label: '文件' },
                { value: 'directory', label: '目录' },
              ]}
            />
            <div className={styles.hint}>
              Git 依据工作区中的真实类型判断；浏览器不会扫描你的磁盘，因此这里需要显式选择。
            </div>
          </div>

          {evaluation.baseError ? (
            <Alert type="error" showIcon message="规则目录无效" description={evaluation.baseError} />
          ) : null}
          {!evaluation.baseError && evaluation.batch ? (
            <div className={styles.ruleCount}>
              已解析 <strong>{evaluation.batch.rules.length}</strong> 条有效规则，
              {evaluation.batch.baseDir ? (
                <>
                  作用域 <code>{evaluation.batch.baseDir}/</code>
                </>
              ) : (
                '作用域为仓库根目录'
              )}
              ；共 {validCount} 个有效目标。
            </div>
          ) : null}
        </Card>
      </div>

      {evaluation.baseError ? null : !hasPaths ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="输入至少一个仓库相对路径后显示判定与命中链"
          />
        </Card>
      ) : (
        <div className={styles.results} aria-live="polite">
          {evaluation.batch?.entries.map((result, index) => (
            <PathResultCard
              key={`${result.inputLine}-${result.input}-${index}`}
              result={result}
              defaultOpen={index === 0}
            />
          ))}
        </div>
      )}

      <Card size="small" title="判定边界与隐私">
        <div className={styles.rulesNote}>
          <InfoCircleOutlined /> 本工具按单一规则文件模拟 Git
          的同层顺序覆盖和祖先目录继承：父目录一旦被排除，Git
          不会遍历其中的子文件，普通 <code>!</code>{' '}
          不能重新包含；若先在同层解除父目录排除，再匹配子文件则可以重新包含。
        </div>
        <div className={styles.rulesNote}>
          不读取 <code>.git/index</code>，因此<strong>不知道也不声称知道 tracked 状态</strong>
          。已跟踪文件不受 .gitignore 的忽略效果影响；这里的“忽略 / 未忽略”仅是规则匹配结论，不等同于
          <code>git check-ignore</code> 的完整输出。
        </div>
        <div className={styles.privacyNote}>
          不合并全局 excludes、.git/info/exclude、其他嵌套 .gitignore
          或仓库外规则；默认按大小写敏感的 POSIX 路径处理，不支持 brace expansion、POSIX
          字符类等扩展语法。所有解析和计算均在当前浏览器本地完成。
        </div>
      </Card>
    </div>
  );
};

export default GitignoreMatchDebugger;
