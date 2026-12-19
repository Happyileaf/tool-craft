"use client";

import React from "react";
import { Alert, Button, Card, Input, Tag } from "antd";
import {
  CheckCircleFilled,
  CloseCircleFilled,
  MinusCircleFilled,
  ReloadOutlined,
  StopFilled,
} from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_LOCATION_CONFIG,
  DEFAULT_REQUEST_PATH,
  EXAMPLE_REQUEST_PATHS,
} from "./constants";
import { matchLocations, type LocationRule } from "./utils/matcher";
import styles from "./index.module.css";

function ruleText(rule: LocationRule): string {
  return rule.modifier ? `${rule.modifier} ${rule.pattern}` : rule.pattern;
}

function modifierLabel(rule: LocationRule): string {
  if (rule.modifier === "=") return "精确匹配 =";
  if (rule.modifier === "^~") return "最长前缀并阻止正则 ^~";
  if (rule.modifier === "~") return "区分大小写正则 ~";
  if (rule.modifier === "~*") return "不区分大小写正则 ~*";
  return "普通前缀";
}

/**
 * Nginx location 选择推演器：本地解析单个 server 内的 location 块，
 * 按精确、最长前缀、^~ 与配置顺序正则展示完整选择链。
 */
const NginxLocationTester: React.FC<ToolComponentProps> = ({
  defaultInput,
}) => {
  const initialConfig = defaultInput ?? DEFAULT_LOCATION_CONFIG;
  const [config, setConfig] = React.useState(initialConfig);
  const [requestPath, setRequestPath] = React.useState(DEFAULT_REQUEST_PATH);

  const evaluation = React.useMemo(() => {
    try {
      return { result: matchLocations(config, requestPath), error: null };
    } catch (caught) {
      return {
        result: null,
        error:
          caught instanceof Error
            ? caught.message
            : "无法解析 location 配置或请求路径。",
      };
    }
  }, [config, requestPath]);

  const { result, error } = evaluation;

  const resetSample = (): void => {
    setConfig(initialConfig);
    setRequestPath(DEFAULT_REQUEST_PATH);
  };

  const selectionLabel =
    result?.selectionKind === "exact"
      ? "精确匹配"
      : result?.selectionKind === "regex"
        ? "顺序正则"
        : result?.selectionKind === "prefix"
          ? "最长前缀"
          : "无 location";

  return (
    <div className={styles.container}>
      <div className={styles.workspaceGrid}>
        <Card
          title={
            <span>
              <span className={styles.cardStep}>1</span> location 块集合
            </span>
          }
          extra={
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={resetSample}
            >
              载入示例
            </Button>
          }
        >
          <Input.TextArea
            id="nginx-location-config"
            aria-label="Nginx location 配置"
            className={styles.codeInput}
            value={config}
            onChange={(event) => setConfig(event.target.value)}
            autoSize={{ minRows: 20, maxRows: 34 }}
            spellCheck={false}
            placeholder={
              "location /api/ {\n  proxy_pass http://localhost:8080;\n}\n\nlocation ~ \\.json$ {\n  # ...\n}"
            }
          />
          <div className={styles.hint}>
            仅粘贴同一 server 内的 location 块，不要带{" "}
            <code>server {"{ }"}</code> 外壳。支持 <code>=</code>、普通前缀、
            <code>^~</code>、<code>~</code>、<code>~*</code>，以及{" "}
            <code>#</code> 注释、引号和块内其他指令的括号配平。
            <code>@named</code> 会明确报为不支持。
          </div>
        </Card>

        <Card
          title={
            <span>
              <span className={styles.cardStep}>2</span> 请求 URI 与结论
            </span>
          }
        >
          <div className={styles.field}>
            <label className={styles.label} htmlFor="nginx-request-path">
              请求路径（可带 ?query）
            </label>
            <Input
              id="nginx-request-path"
              value={requestPath}
              onChange={(event) => setRequestPath(event.target.value)}
              status={error ? "error" : undefined}
              placeholder="/api/users?page=1"
              spellCheck={false}
            />
            <div className={styles.hint}>
              去掉 <code>?</code> 后的查询串；空路径补 <code>/</code>。必须以{" "}
              <code>/</code> 开头，不支持完整 URL；不解码 <code>%2F</code>
              ，也不合并 <code>//</code> 或解析 <code>..</code>。
            </div>
            <div className={styles.pathExamples}>
              {EXAMPLE_REQUEST_PATHS.map((path) => (
                <Button
                  key={path}
                  size="small"
                  type={requestPath === path ? "primary" : "default"}
                  onClick={() => setRequestPath(path)}
                >
                  {path}
                </Button>
              ))}
            </div>
          </div>

          {error ? (
            <Alert
              type="error"
              showIcon
              message="无法完成推演"
              description={error}
            />
          ) : null}

          {result ? (
            <div
              className={`${styles.verdict} ${
                result.selectedRule ? styles.verdictSelected : styles.noMatch
              }`}
              aria-live="polite"
            >
              <div className={styles.verdictHeading}>
                {result.selectedRule ? (
                  <CheckCircleFilled className={styles.verdictIcon} />
                ) : (
                  <CloseCircleFilled className={styles.verdictIcon} />
                )}
                <strong>
                  {result.selectedRule ? "已选出 location" : "无可用 location"}
                </strong>
                <Tag color={result.selectedRule ? "green" : "red"}>
                  {selectionLabel}
                </Tag>
              </div>

              <div className={styles.verdictMeta}>
                实际匹配路径 <code>{result.requestPath}</code>
                {result.queryRemoved ? "（query 已移除）" : ""}
              </div>

              {result.selectedRule ? (
                <>
                  <div className={styles.winningRule}>
                    <code>{ruleText(result.selectedRule)}</code>
                  </div>
                  <div className={styles.verdictMeta}>
                    配置第 {result.selectedRule.lineNumber} 行 ·{" "}
                    {modifierLabel(result.selectedRule)} · pattern 长度{" "}
                    {result.selectedRule.length}
                  </div>
                  <pre className={styles.ruleRaw}>
                    {result.selectedRule.raw}
                  </pre>
                </>
              ) : (
                <div className={styles.verdictMeta}>
                  没有精确、前缀或正则命中；本工具不虚构隐式{" "}
                  <code>location /</code>。 若真实 server 也没有默认规则，Nginx
                  可能返回 404。
                </div>
              )}
            </div>
          ) : null}
        </Card>
      </div>

      {result ? (
        <>
          <div className={styles.detailGrid}>
            <Card
              size="small"
              title={`前缀候选（${result.prefixCandidates.length}）`}
              extra={<Tag>长度按 pattern 字符数</Tag>}
            >
              {result.prefixCandidates.length === 0 ? (
                <div className={styles.emptyNote}>没有普通前缀或 ^~ 规则。</div>
              ) : (
                <div className={styles.candidateList}>
                  {result.prefixCandidates.map((candidate) => (
                    <div
                      key={candidate.rule.index}
                      className={`${styles.candidate} ${
                        candidate.selected ? styles.candidateSelected : ""
                      }`}
                    >
                      <div className={styles.candidateHeading}>
                        <code>{ruleText(candidate.rule)}</code>
                        <Tag
                          color={
                            candidate.selected
                              ? "green"
                              : candidate.longest
                                ? "gold"
                                : undefined
                          }
                        >
                          {candidate.selected
                            ? "最终采用"
                            : candidate.longest
                              ? "最长命中"
                              : candidate.matched
                                ? "命中"
                                : "未命中"}
                        </Tag>
                      </div>
                      <div className={styles.candidateMeta}>
                        第 {candidate.rule.lineNumber} 行 ·{" "}
                        {modifierLabel(candidate.rule)} · 长度{" "}
                        {candidate.rule.length}
                      </div>
                      <div className={styles.candidateReason}>
                        {candidate.reason}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card
              size="small"
              title={`正则检查顺序（${result.regexCandidates.length}）`}
              extra={<Tag>首个命中即停止</Tag>}
            >
              {result.regexCandidates.length === 0 ? (
                <div className={styles.emptyNote}>没有正则 location。</div>
              ) : (
                <div className={styles.candidateList}>
                  {result.regexCandidates.map((candidate) => (
                    <div
                      key={candidate.rule.index}
                      className={`${styles.candidate} ${
                        candidate.status === "matched"
                          ? styles.candidateSelected
                          : ""
                      }`}
                    >
                      <div className={styles.candidateHeading}>
                        <code>
                          #{candidate.order} {ruleText(candidate.rule)}
                        </code>
                        <Tag
                          color={
                            candidate.status === "matched"
                              ? "green"
                              : candidate.status === "skipped"
                                ? "default"
                                : "red"
                          }
                        >
                          {candidate.status === "matched"
                            ? "命中并生效"
                            : candidate.status === "not-matched"
                              ? "未命中"
                              : "已跳过"}
                        </Tag>
                      </div>
                      <div className={styles.candidateMeta}>
                        第 {candidate.rule.lineNumber} 行 ·{" "}
                        {candidate.rule.modifier === "~*"
                          ? "不区分大小写"
                          : "区分大小写"}
                        {candidate.matchedText !== undefined
                          ? ` · 匹配片段 ${JSON.stringify(candidate.matchedText)}`
                          : ""}
                      </div>
                      <div className={styles.candidateReason}>
                        {candidate.reason}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card size="small" title="完整选择链与淘汰原因">
            <ol className={styles.chain}>
              {result.chain.map((item, index) => (
                <li
                  key={`${item.stage}-${item.ruleIndex ?? "summary"}-${index}`}
                  className={`${styles.chainItem} ${styles[item.status]}`}
                >
                  <div className={styles.chainIndex}>
                    {item.status === "selected" || item.status === "hit" ? (
                      <CheckCircleFilled />
                    ) : item.status === "miss" ? (
                      <CloseCircleFilled />
                    ) : item.status === "skip" ? (
                      <StopFilled />
                    ) : (
                      <MinusCircleFilled />
                    )}
                  </div>
                  <div className={styles.chainContent}>
                    <div className={styles.chainTitle}>
                      <span>{item.message}</span>
                      {item.lineNumber !== undefined ? (
                        <Tag>第 {item.lineNumber} 行</Tag>
                      ) : null}
                    </div>
                    <div className={styles.chainDetail}>{item.detail}</div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </>
      ) : null}

      <Card size="small" title="匹配口径与边界">
        <div className={styles.rulesNote}>
          先检查全部精确 <code>=</code>，命中即停止；否则记录最长普通前缀（包括{" "}
          <code>^~</code>）。只有最长前缀是 <code>^~</code>{" "}
          时才阻止正则；正则按配置顺序检查，
          首个命中生效，全部未命中才回退到最长前缀。正则使用浏览器 JavaScript
          正则引擎校验和执行，PCRE 专有语法可能不被支持。
        </div>
        <div className={styles.privacyNote}>
          本工具只推演 location 选择，不执行 Nginx，不覆盖
          rewrite、try_files、嵌套 location
          的完整执行过程，也不发送网络请求。所有解析与匹配均在当前浏览器内存中完成。
        </div>
      </Card>
    </div>
  );
};

export default NginxLocationTester;
