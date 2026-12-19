'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowRightOutlined,
  ClearOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import {
  EDGE_KIND_LABELS,
  analyzePackageJson,
  getScriptInspection,
  type ReachableNode,
  type ScriptEdge,
} from './utils/scriptsGraph';
import styles from './index.module.css';

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint: string;
  tone?: 'warning' | 'danger';
}) {
  return (
    <Card size="small" className={styles.statCard}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={styles.statValue} data-tone={tone}>
        {value}
      </strong>
      <span className={styles.statHint}>{hint}</span>
    </Card>
  );
}

function CallPath({
  path,
  onSelect,
}: {
  path: string[];
  onSelect: (name: string) => void;
}) {
  return (
    <span className={styles.path}>
      {path.map((name, index) => (
        <React.Fragment key={`${name}-${index}`}>
          {index > 0 ? <ArrowRightOutlined className={styles.pathArrow} /> : null}
          {index === path.length - 1 && path[0] === name ? (
            <span className={styles.pathNode}>{name}</span>
          ) : (
            <button
              type="button"
              className={styles.inlineScriptButton}
              onClick={() => onSelect(name)}
            >
              {name}
            </button>
          )}
        </React.Fragment>
      ))}
    </span>
  );
}

function ReachableList({
  nodes,
  emptyText,
  onSelect,
}: {
  nodes: ReachableNode[];
  emptyText: string;
  onSelect: (name: string) => void;
}) {
  return (
    <div className={styles.relationList}>
      {nodes.length === 0 ? <span className={styles.emptyHint}>{emptyText}</span> : null}
      {nodes.map((node) => (
        <div className={styles.relationItem} key={`${node.name}-${node.depth}`}>
          <div className={styles.relationHeading}>
            <button
              type="button"
              className={styles.scriptLink}
              onClick={() => onSelect(node.name)}
            >
              {node.name}
            </button>
            <Tag color={node.depth === 1 ? 'blue' : 'default'}>
              {node.depth === 1 ? '直接' : `${node.depth} 跳`}
            </Tag>
            {node.missing ? <Tag color="red">缺失</Tag> : null}
          </div>
          {node.depth > 1 ? (
            <div className={styles.relationPath}>
              <CallPath path={node.path} onSelect={onSelect} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default function NpmScriptsGraph({ defaultInput }: ToolComponentProps) {
  const initialInput = defaultInput ?? DEFAULT_SAMPLE_INPUT;
  const [input, setInput] = React.useState(initialInput);
  const [selectedName, setSelectedName] = React.useState('');
  const [query, setQuery] = React.useState('');

  const analysis = React.useMemo(
    () => (input.trim() === '' ? null : analyzePackageJson(input)),
    [input],
  );
  const graph = analysis?.ok ? analysis.graph : null;

  const selected = React.useMemo(() => {
    if (!graph) return null;
    const hasSelected =
      graph.scripts.some((script) => script.name === selectedName) ||
      graph.missing.some((missing) => missing.name === selectedName);
    const fallback = graph.scripts[0]?.name ?? graph.missing[0]?.name ?? '';
    return getScriptInspection(graph, hasSelected ? selectedName : fallback);
  }, [graph, selectedName]);

  const lifecycleRelations =
    selected && graph
      ? graph.edges.filter(
          (edge) =>
            (edge.kind === 'pre' || edge.kind === 'post') &&
            (edge.source === selected.name || edge.target === selected.name),
        )
      : [];

  const filteredScripts = React.useMemo(() => {
    if (!graph) return [];
    const keyword = query.trim().toLocaleLowerCase();
    if (!keyword) return graph.scripts;
    return graph.scripts.filter(
      (script) =>
        script.name.toLocaleLowerCase().includes(keyword) ||
        script.command.toLocaleLowerCase().includes(keyword),
    );
  }, [graph, query]);

  const filteredMissing = React.useMemo(() => {
    if (!graph) return [];
    const keyword = query.trim().toLocaleLowerCase();
    if (!keyword) return graph.missing;
    return graph.missing.filter((missing) =>
      missing.name.toLocaleLowerCase().includes(keyword),
    );
  }, [graph, query]);

  const handleLoadSample = (): void => {
    setInput(defaultInput ?? DEFAULT_SAMPLE_INPUT);
    setSelectedName('');
  };

  const handleClear = (): void => {
    setInput('');
    setSelectedName('');
  };

  const columns: ColumnsType<ScriptEdge> = [
    {
      title: '源脚本',
      dataIndex: 'source',
      width: 180,
      render: (name: string) => (
        <button
          type="button"
          className={styles.scriptLink}
          onClick={() => setSelectedName(name)}
        >
          {name}
        </button>
      ),
    },
    {
      title: '关系',
      dataIndex: 'kind',
      width: 120,
      render: (kind: ScriptEdge['kind']) => (
        <Tag color={kind === 'pre' || kind === 'post' ? 'purple' : 'blue'}>
          {EDGE_KIND_LABELS[kind]}
        </Tag>
      ),
    },
    {
      title: '目标',
      dataIndex: 'target',
      width: 190,
      render: (name: string, edge) => (
        <span className={styles.targetCell}>
          <button
            type="button"
            className={styles.scriptLink}
            onClick={() => setSelectedName(name)}
          >
            {name}
          </button>
          {graph?.missing.some((missing) => missing.name === name) ? (
            <Tag color="red">缺失</Tag>
          ) : null}
          {edge.optional ? <Tag color="orange">可选</Tag> : null}
        </span>
      ),
    },
    {
      title: '识别依据',
      dataIndex: 'reference',
      render: (reference: string, edge) => (
        <span className={styles.reference}>
          {reference}
          {edge.occurrences > 1 ? ` · 出现 ${edge.occurrences} 次` : ''}
        </span>
      ),
    },
  ];

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        message="只分析当前 package.json，不执行脚本或访问网络"
        description="支持固定的 npm run、npm 自定义脚本简写与 pre/post 自动关联。主动调用与生命周期关联分开理解：pre 边表示先于主脚本，不表示 pre 脚本调用主脚本；循环按实际执行触发判断。不展开变量、命令替换或外部 workspace 调用，也不检查依赖是否安装。"
      />

      <Card
        size="small"
        title="package.json 的 scripts"
        extra={
          <div className={styles.editorActions}>
            <Button size="small" icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button size="small" icon={<ClearOutlined />} onClick={handleClear}>
              清空
            </Button>
          </div>
        }
      >
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          autoSize={{ minRows: 12, maxRows: 24 }}
          spellCheck={false}
          className={styles.editor}
          placeholder={'在此粘贴 package.json，例如：\n{\n  "scripts": {\n    "build": "tsc"\n  }\n}'}
          aria-label="package.json 输入"
        />
      </Card>

      {input.trim() === '' ? (
        <Card size="small">
          <Empty description="粘贴 package.json 或载入示例后开始分析" />
        </Card>
      ) : null}

      {analysis && !analysis.ok ? (
        <Alert type="error" showIcon message="无法分析 scripts" description={analysis.error} />
      ) : null}

      {graph ? (
        <>
          {graph.warnings.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              message={`${graph.warnings.length} 条调用无法完全静态确定`}
              description={
                <div className={styles.warningList}>
                  {graph.warnings.map((warning) => (
                    <div key={`${warning.script}-${warning.code}`} className={styles.warningItem}>
                      <button
                        type="button"
                        className={styles.inlineScriptButton}
                        onClick={() => setSelectedName(warning.script)}
                      >
                        {warning.script}
                      </button>
                      <span>{warning.message}</span>
                    </div>
                  ))}
                </div>
              }
            />
          ) : null}

          <div className={styles.statsGrid}>
            <StatCard
              label="全部脚本"
              value={graph.summary.scriptCount}
              hint="包含没有任何调用的孤立脚本"
            />
            <StatCard
              label="调用 / 关联边"
              value={graph.summary.edgeCount}
              hint="同一来源、目标和类型合并"
            />
            <StatCard
              label="缺失目标"
              value={graph.summary.missingCount}
              hint="仅统计明确引用的不存在脚本"
              tone="danger"
            />
            <StatCard
              label="循环路径"
              value={graph.summary.cycleCount}
              hint="按实际执行触发检测，可能已截断"
              tone="warning"
            />
            <StatCard
              label="不确定项"
              value={graph.summary.warningCount}
              hint="动态 Shell、特殊参数或语法"
              tone="warning"
            />
          </div>

          <div className={styles.workspace}>
            <Card
              size="small"
              title={`脚本节点（${graph.scripts.length}）`}
              className={styles.nodeCard}
            >
              <Input
                allowClear
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                prefix={<SearchOutlined />}
                placeholder="筛选脚本名或命令"
                aria-label="筛选脚本"
                className={styles.searchInput}
              />
              <div className={styles.nodeList}>
                {filteredScripts.map((script) => {
                  const outgoingCount = graph.edges.filter(
                    (edge) => edge.source === script.name,
                  ).length;
                  const incomingCount = graph.edges.filter(
                    (edge) => edge.target === script.name,
                  ).length;
                  return (
                    <button
                      type="button"
                      key={script.name}
                      className={styles.nodeButton}
                      data-active={selected?.name === script.name}
                      aria-pressed={selected?.name === script.name}
                      onClick={() => setSelectedName(script.name)}
                    >
                      <span className={styles.nodeName}>{script.name}</span>
                      <span className={styles.nodeMeta}>
                        <span>出 {outgoingCount}</span>
                        <span>入 {incomingCount}</span>
                        {script.lifecycle ? <Tag>{script.lifecycle}</Tag> : null}
                      </span>
                    </button>
                  );
                })}
                {filteredMissing.map((missing) => (
                  <button
                    type="button"
                    key={`missing-${missing.name}`}
                    className={`${styles.nodeButton} ${styles.missingNode}`}
                    data-active={selected?.name === missing.name}
                    aria-pressed={selected?.name === missing.name}
                    onClick={() => setSelectedName(missing.name)}
                  >
                    <span className={styles.nodeName}>{missing.name}</span>
                    <span className={styles.nodeMeta}>
                      <Tag color="red">缺失</Tag>
                      {missing.optional ? <Tag color="orange">可选</Tag> : null}
                    </span>
                  </button>
                ))}
                {filteredScripts.length === 0 && filteredMissing.length === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="没有匹配的脚本"
                  />
                ) : null}
              </div>
            </Card>

            <Card
              size="small"
              title={selected ? `脚本详情 · ${selected.name}` : '脚本详情'}
              className={styles.detailCard}
            >
              {selected ? (
                <>
                  {selected.exists ? (
                    <pre className={styles.commandBlock}>{selected.command}</pre>
                  ) : (
                    <Alert
                      type={selected.outgoing.length > 0 ? 'warning' : 'error'}
                      showIcon
                      message="当前清单中没有这个脚本"
                      description={
                        selected.incoming.some((edge) => edge.optional)
                          ? '对它的引用包含 --if-present；它可能是可选缺失，不一定会导致运行失败。'
                          : '它由当前 scripts 中的固定命令引用，但没有对应定义。'
                      }
                    />
                  )}

                  <section className={styles.detailSection}>
                    <div className={styles.sectionHeading}>
                      <h4>直接主动调用</h4>
                      <span>{selected.direct.length} 个不同目标</span>
                    </div>
                    <ReachableList
                      nodes={selected.direct}
                      emptyText="没有通过 npm run 或 npm 简写直接调用的目标"
                      onSelect={setSelectedName}
                    />
                  </section>

                  <section className={styles.detailSection}>
                    <div className={styles.sectionHeading}>
                      <h4>生命周期自动关联</h4>
                      <span>不计入主动调用</span>
                    </div>
                    {lifecycleRelations.length === 0 ? (
                      <span className={styles.emptyHint}>没有与当前节点相关的 pre/post 自动关联</span>
                    ) : (
                      <div className={styles.relationList}>
                        {lifecycleRelations.map((edge) => {
                          const otherName =
                            edge.source === selected.name ? edge.target : edge.source;
                          const description =
                            edge.kind === 'pre'
                              ? edge.source === selected.name
                                ? `${edge.source} 先于 ${edge.target} 执行；不是 ${edge.source} 主动调用 ${edge.target}`
                                : `运行 ${edge.target} 时通常会先自动执行 ${edge.source}`
                              : `${edge.source} 完成后通常会自动执行 ${edge.target}`;
                          return (
                            <div className={styles.relationItem} key={edge.id}>
                              <div className={styles.relationHeading}>
                                <button
                                  type="button"
                                  className={styles.scriptLink}
                                  onClick={() => setSelectedName(otherName)}
                                >
                                  {otherName}
                                </button>
                                <Tag color="purple">
                                  {edge.kind === 'pre' ? 'pre 先于关联' : 'post 完成后关联'}
                                </Tag>
                              </div>
                              <div className={styles.relationPath}>{description}</div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className={styles.detailSection}>
                    <div className={styles.sectionHeading}>
                      <h4>间接主动调用可达</h4>
                      <span>仅沿 npm 调用，最短路径，不含直接目标</span>
                    </div>
                    <ReachableList
                      nodes={selected.indirect}
                      emptyText="没有额外的间接可达脚本"
                      onSelect={setSelectedName}
                    />
                  </section>

                  <section className={styles.detailSection}>
                    <div className={styles.sectionHeading}>
                      <h4>指向当前节点</h4>
                      <span>{selected.incoming.length} 条关系</span>
                    </div>
                    {selected.incoming.length === 0 ? (
                      <span className={styles.emptyHint}>没有其他脚本指向这里</span>
                    ) : (
                      <div className={styles.incomingList}>
                        {selected.incoming.map((edge) => (
                          <div key={edge.id} className={styles.incomingItem}>
                            <button
                              type="button"
                              className={styles.scriptLink}
                              onClick={() => setSelectedName(edge.source)}
                            >
                              {edge.source}
                            </button>
                            <Tag>{EDGE_KIND_LABELS[edge.kind]}</Tag>
                            {edge.optional ? <Tag color="orange">可选</Tag> : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              ) : (
                <Empty description="请选择一个脚本节点" />
              )}
            </Card>
          </div>

          <div className={styles.panelsTwo}>
            <Card size="small" title={`执行循环路径（${graph.cycles.length}）`}>
              {graph.cyclesTruncated ? (
                <Alert
                  type="warning"
                  showIcon
                  message="环数量或遍历步数达到上限，当前仅展示部分简单环"
                  className={styles.truncationAlert}
                />
              ) : null}
              {graph.cycles.length === 0 && !graph.cyclesTruncated ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="按主动调用与 pre/post 自动执行触发检测，未发现循环"
                />
              ) : null}
              <div className={styles.cycleList}>
                {graph.cycles.map((cycle, index) => (
                  <div className={styles.cycleItem} key={cycle.path.join('|')}>
                    <span className={styles.cycleIndex}>{index + 1}</span>
                    <CallPath path={cycle.path} onSelect={setSelectedName} />
                    {cycle.self ? <Tag color="volcano">自调用</Tag> : null}
                  </div>
                ))}
              </div>
            </Card>

            <Card size="small" title={`缺失脚本（${graph.missing.length}）`}>
              {graph.missing.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="固定引用的目标均已定义"
                />
              ) : (
                <div className={styles.missingList}>
                  {graph.missing.map((missing) => (
                    <div className={styles.missingItem} key={missing.name}>
                      <div className={styles.missingHeading}>
                        <button
                          type="button"
                          className={styles.scriptLink}
                          onClick={() => setSelectedName(missing.name)}
                        >
                          {missing.name}
                        </button>
                        <Tag color={missing.optional ? 'orange' : 'red'}>
                          {missing.optional ? '仅可选引用' : '必需引用缺失'}
                        </Tag>
                      </div>
                      <span className={styles.missingSources}>
                        {missing.requiredReferences + missing.optionalReferences} 次引用，来自{' '}
                        {missing.sources.map((source, index) => (
                          <React.Fragment key={source}>
                            {index > 0 ? '、' : ''}
                            <button
                              type="button"
                              className={styles.inlineScriptButton}
                              onClick={() => setSelectedName(source)}
                            >
                              {source}
                            </button>
                          </React.Fragment>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card size="small" title={`全部调用与生命周期关联（${graph.edges.length}）`}>
            <Table<ScriptEdge>
              rowKey="id"
              size="small"
              columns={columns}
              dataSource={graph.edges}
              scroll={{ x: 760 }}
              pagination={{ pageSize: 8, hideOnSinglePage: true, showSizeChanger: false }}
              locale={{ emptyText: '未识别到固定的 npm 调用或 pre/post 关联' }}
            />
          </Card>

          <p className={styles.footerNote}>
            pre/post 仅在主脚本存在时建立展示关联：pre 边表示“先于主脚本”，不是 pre 脚本主动调用主脚本；post
            边表示主脚本完成后触发。循环检测会把自动执行触发与脚本内 npm
            调用合并为执行图，而直接、间接调用列表只统计脚本内的主动调用。实际执行顺序与是否触发生命周期脚本取决于
            npm 版本、配置和运行上下文。`npm run a b` 中的 b
            是传给 a 的参数；`--` 后的 --if-present 等内容只传给脚本。本工具不是完整 Shell 或 npm
            执行器，缺失检查也不代表依赖包、workspace 或系统命令不存在。
          </p>
        </>
      ) : null}
    </div>
  );
}
