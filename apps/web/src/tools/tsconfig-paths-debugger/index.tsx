"use client";

import React from "react";
import {
  Alert,
  Button,
  Card,
  Collapse,
  Empty,
  Input,
  Space,
  Tag,
  message,
} from "antd";
import { ClearOutlined, CopyOutlined, ReloadOutlined } from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import { copyToClipboard } from "@/lib/utils";
import { DEFAULT_CONFIG, DEFAULT_IMPORT, IMPORT_SAMPLES } from "./constants";
import { parseTsconfig } from "./utils/tsconfig";
import {
  type PathCandidate,
  type PathResolution,
  type PatternMatch,
  resolveImport,
} from "./utils/paths";
import styles from "./index.module.css";

function formatResolution(result: PathResolution): string {
  const lines = [`import: ${result.importPath}`];
  if (!result.best) {
    lines.push(result.message);
    if (
      result.baseUrlFallback?.resolvedDisplay !== null &&
      result.baseUrlFallback
    ) {
      lines.push(`baseUrl 直接前缀: ${result.baseUrlFallback.resolvedDisplay}`);
    }
    return lines.join("\n");
  }

  for (const match of result.matches) {
    lines.push(
      `pattern #${match.rank}: ${match.pattern}（${match.kind === "exact" ? "精确匹配" : `捕获 ${match.captured ?? ""}`}）`,
    );
    for (const candidate of match.candidates) {
      const resolved =
        candidate.resolvedDisplay === null
          ? ""
          : ` => ${candidate.resolvedDisplay}`;
      lines.push(`  ${candidate.targetOrder}. ${candidate.target}${resolved}`);
    }
  }
  return lines.join("\n");
}

const CandidateList: React.FC<{
  candidates: PathCandidate[];
  hasBaseUrl: boolean;
  onCopy: (text: string) => void;
}> = ({ candidates, hasBaseUrl, onCopy }) => (
  <ol className={styles.candidates}>
    {candidates.map((candidate) => (
      <li key={candidate.targetIndex} className={styles.candidate}>
        <div className={styles.candidateTarget}>
          <Tag className={styles.orderTag}>候选 {candidate.targetOrder}</Tag>
          <code className={styles.code}>
            {candidate.target || "（空字符串）"}
          </code>
          <Button
            size="small"
            type="text"
            icon={<CopyOutlined />}
            aria-label={`复制候选 ${candidate.targetOrder}`}
            onClick={() =>
              onCopy(candidate.resolvedDisplay ?? candidate.target)
            }
          />
        </div>
        {candidate.resolvedDisplay !== null ? (
          <div className={styles.resolved}>
            <span>baseUrl 展示路径</span>
            <code className={styles.code}>{candidate.resolvedDisplay}</code>
          </div>
        ) : hasBaseUrl ? (
          <div className={styles.resolved}>
            <span>绝对路径或 URL 不拼接 baseUrl</span>
          </div>
        ) : null}
      </li>
    ))}
  </ol>
);

const PatternDetails: React.FC<{
  match: PatternMatch;
  isBest?: boolean;
  hasBaseUrl: boolean;
  onCopy: (text: string) => void;
}> = ({ match, isBest = false, hasBaseUrl, onCopy }) => (
  <div className={`${styles.pattern} ${isBest ? styles.bestPattern : ""}`}>
    <div className={styles.patternHeader}>
      <code className={styles.patternText}>{match.pattern}</code>
      <Space size={4} wrap>
        {isBest ? <Tag color="green">最佳匹配</Tag> : null}
        <Tag>优先级 #{match.rank}</Tag>
      </Space>
    </div>
    <div className={styles.patternMeta}>
      <span>{match.kind === "exact" ? "无 * 精确匹配" : "* 完整匹配"}</span>
      <span>
        捕获值：
        <code className={styles.code}>
          {match.captured === null
            ? "不适用"
            : match.captured === ""
              ? "（空字符串）"
              : match.captured}
        </code>
      </span>
      <span>前缀长度 {match.prefixLength}</span>
      <span>配置顺序 #{match.configOrder}</span>
    </div>
    <CandidateList
      candidates={match.candidates}
      hasBaseUrl={hasBaseUrl}
      onCopy={onCopy}
    />
  </div>
);

const TsconfigPathsDebugger: React.FC<ToolComponentProps> = ({
  defaultInput,
}) => {
  const [configText, setConfigText] = React.useState(
    defaultInput || DEFAULT_CONFIG,
  );
  const [importPath, setImportPath] = React.useState(DEFAULT_IMPORT);

  const parsed = React.useMemo(() => parseTsconfig(configText), [configText]);
  const resolution = React.useMemo<PathResolution | null>(() => {
    if (!parsed.ok) return null;
    return resolveImport(importPath.trim(), parsed.config);
  }, [importPath, parsed]);

  const handleCopy = async (text: string) => {
    if (!text) {
      message.warning("暂无可复制的内容");
      return;
    }
    try {
      await copyToClipboard(text);
      message.success("已复制到剪贴板");
    } catch {
      message.error("复制失败，请手动选择文本复制");
    }
  };

  const loadExample = () => {
    setConfigText(defaultInput || DEFAULT_CONFIG);
    setImportPath(DEFAULT_IMPORT);
  };

  const hasImport = importPath.trim().length > 0;
  const canCopy = parsed.ok && resolution !== null && hasImport;
  const otherMatches = resolution?.matches.slice(1) ?? [];

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <Space wrap>
          <Tag color="blue">本地解析</Tag>
          <span className={styles.toolbarHint}>
            支持 JSON / JSONC 与直接 compilerOptions 对象
          </span>
        </Space>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadExample}>
            载入示例
          </Button>
          <Button icon={<ClearOutlined />} onClick={() => setConfigText("")}>
            清空配置
          </Button>
        </Space>
      </div>

      <div className={styles.panels}>
        <Card title="tsconfig 配置" className={styles.card}>
          <Input.TextArea
            className={styles.codeInput}
            value={configText}
            onChange={(event) => setConfigText(event.target.value)}
            status={!parsed.ok && configText.trim() ? "error" : undefined}
            autoSize={{ minRows: 18, maxRows: 32 }}
            spellCheck={false}
            placeholder={
              '{\n  "compilerOptions": {\n    "baseUrl": ".",\n    "paths": {}\n  }\n}'
            }
          />
          <div className={styles.hint}>
            仅读取当前文本中的 <code>baseUrl</code> 和 <code>paths</code>
            ；支持注释与尾随逗号。
          </div>
        </Card>

        <Card
          title="匹配过程与候选路径"
          className={styles.card}
          extra={
            <Button
              size="small"
              icon={<CopyOutlined />}
              disabled={!canCopy}
              onClick={() =>
                resolution && void handleCopy(formatResolution(resolution))
              }
            >
              复制结果
            </Button>
          }
        >
          <div className={styles.field}>
            <label htmlFor="tsconfig-import">待解析 import 模块说明符</label>
            <Input
              id="tsconfig-import"
              className={styles.codeInput}
              value={importPath}
              onChange={(event) => setImportPath(event.target.value)}
              spellCheck={false}
              placeholder="例如 @components/Button"
            />
          </div>
          <div className={styles.samples} aria-label="快捷示例">
            {IMPORT_SAMPLES.map((sample) => (
              <Tag
                key={sample}
                className={styles.sampleTag}
                onClick={() => setImportPath(sample)}
              >
                <code>{sample}</code>
              </Tag>
            ))}
          </div>

          <div className={styles.results}>
            {!parsed.ok ? (
              <Alert
                type="error"
                showIcon
                message="配置解析或校验失败"
                description={parsed.error}
              />
            ) : null}

            {parsed.ok
              ? parsed.warnings.map((warning) => (
                  <Alert
                    key={warning}
                    type="warning"
                    showIcon
                    message={warning}
                  />
                ))
              : null}

            {parsed.ok && resolution?.status === "empty-import" ? (
              <Empty
                description="输入 import 后查看 pattern 捕获和替换候选"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ) : null}

            {parsed.ok && resolution?.status === "relative-import" ? (
              <Alert type="info" showIcon message={resolution.message} />
            ) : null}

            {parsed.ok && resolution?.status === "no-match" ? (
              <Alert
                type="warning"
                showIcon
                message="没有匹配的 paths pattern"
                description={
                  <div className={styles.noMatch}>
                    <div>{resolution.message}</div>
                    {resolution.baseUrlFallback ? (
                      <div className={styles.fallback}>
                        <span>baseUrl 直接前缀（仅供排查）</span>
                        <code className={styles.code}>
                          {resolution.baseUrlFallback.resolvedDisplay ??
                            resolution.baseUrlFallback.target}
                        </code>
                      </div>
                    ) : (
                      <div>当前未配置 baseUrl，因此没有直接前缀候选。</div>
                    )}
                  </div>
                }
              />
            ) : null}

            {parsed.ok && resolution?.best ? (
              <div className={styles.resultStack}>
                <Alert type="success" showIcon message={resolution.message} />
                <PatternDetails
                  match={resolution.best}
                  isBest
                  hasBaseUrl={parsed.config.baseUrl !== undefined}
                  onCopy={(text) => void handleCopy(text)}
                />
                {otherMatches.length > 0 ? (
                  <Collapse
                    ghost
                    items={[
                      {
                        key: "other-patterns",
                        label: `其他也匹配但未采用的 pattern（${otherMatches.length}）`,
                        children: (
                          <div className={styles.otherMatches}>
                            {otherMatches.map((match) => (
                              <PatternDetails
                                key={match.pattern}
                                match={match}
                                hasBaseUrl={parsed.config.baseUrl !== undefined}
                                onCopy={(text) => void handleCopy(text)}
                              />
                            ))}
                          </div>
                        ),
                      },
                    ]}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </Card>
      </div>

      <Alert
        type="info"
        showIcon
        message="解析边界"
        description="本工具不解析 extends 或项目引用，不访问文件系统，也不判断文件、扩展名、index.ts 是否存在。候选仅表示 strings 替换及 baseUrl 前缀拼接结果，不等同于 TypeScript 已成功解析的真实文件路径。"
      />
    </div>
  );
};

export default TsconfigPathsDebugger;
