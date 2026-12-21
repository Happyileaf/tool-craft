'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { DEFAULT_SAMPLE_INPUT } from './constants';
import {
  analyzeWorkflow,
  buildCsvExport,
  buildJsonExport,
  type JobInfo,
  type WorkflowGraph,
} from './utils/checker';
import styles from './index.module.css';

function downloadText(content: string, filename: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('clipboard unavailable');
}

function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number;
  hint: string;
  tone?: 'warning' | 'danger' | 'success';
}) {
  return (
    <Card size="small" className={styles.statCard}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={styles.statValue} data-tone={tone}>{value}</strong>
      <span className={styles.statHint}>{hint}</span>
    </Card>
  );
}

function JobName({ name, danger = false }: { name: string; danger?: boolean }) {
  return <code className={danger ? styles.jobNameDanger : styles.jobName}>{name}</code>;
}

function DiagnosticList({ children }: { children: React.ReactNode }) {
  return <div className={styles.diagnosticList}>{children}</div>;
}

function Classification({
  graph,
  type,
  title,
  description,
}: {
  graph: WorkflowGraph;
  type: 'entry' | 'sink' | 'isolated';
  title: string;
  description: string;
}) {
  const jobs = type === 'entry' ? graph.entryJobs : type === 'sink' ? graph.sinkJobs : graph.isolatedJobs;
  return (
    <div className={styles.classificationItem}>
      <div className={styles.classificationHeading}>
        <strong>{title}</strong>
        <Tag>{jobs.length}</Tag>
      </div>
      <Typography.Text type="secondary" className={styles.classificationDescription}>
        {description}
      </Typography.Text>
      <div className={styles.jobChips}>
        {jobs.length === 0 ? <span className={styles.emptyHint}>暂无</span> : jobs.map((job) => (
          <Tag key={job} className={styles.jobTag}>{job}</Tag>
        ))}
      </div>
      {!graph.classificationComplete ? (
        <Typography.Text type="warning" className={styles.unknownHint}>
          存在无法解析的 needs，此列表仅包含可确定项，不是完整集合。
        </Typography.Text>
      ) : null}
    </div>
  );
}

interface GithubActionsNeedsCheckerProps {
  defaultInput?: string;
}

export default function GithubActionsNeedsChecker({ defaultInput }: GithubActionsNeedsCheckerProps) {
  const [input, setInput] = React.useState(defaultInput ?? DEFAULT_SAMPLE_INPUT);
  const [messageApi, contextHolder] = message.useMessage();

  const analysis = React.useMemo(() => analyzeWorkflow(input), [input]);
  const graph = analysis.ok ? analysis.graph : null;

  const handleCopyJson = React.useCallback(async () => {
    if (!graph) return;
    try {
      await copyToClipboard(buildJsonExport(graph));
      messageApi.success('已复制完整 JSON 分析结果');
    } catch {
      messageApi.error('复制失败，请使用“导出 JSON”');
    }
  }, [graph, messageApi]);

  const handleExportJson = React.useCallback(() => {
    if (!graph) return;
    downloadText(buildJsonExport(graph), 'github-actions-needs.json', 'application/json;charset=utf-8');
  }, [graph]);

  const handleExportCsv = React.useCallback(() => {
    if (!graph) return;
    downloadText(`\uFEFF${buildCsvExport(graph)}`, 'github-actions-needs.csv', 'text/csv;charset=utf-8');
  }, [graph]);

  const columns: ColumnsType<JobInfo> = React.useMemo(() => [
    {
      title: 'Job',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      fixed: 'left',
      render: (name: string, record) => (
        <div className={styles.jobCell}>
          <JobName name={name} danger={record.level === null} />
          {record.blockedReason ? (
            <span className={styles.blockedReason}>{record.blockedReason}</span>
          ) : null}
        </div>
      ),
    },
    {
      title: '直接 needs（按声明顺序）',
      dataIndex: 'needs',
      key: 'needs',
      render: (needs: string[], record) => {
        if (needs.length === 0) {
          return record.entry === null
            ? <Tag color="orange">needs 未解析</Tag>
            : <Typography.Text type="secondary">无（入口）</Typography.Text>;
        }
        const counts = new Map<string, number>();
        needs.forEach((need) => counts.set(need, (counts.get(need) ?? 0) + 1));
        const missingNames = new Set(graph?.missing.filter((item) => item.source === record.name).map((item) => item.name));
        return (
          <div className={styles.needsCell}>
            {needs.map((need, index) => {
              const missing = missingNames.has(need);
              const duplicate = (counts.get(need) ?? 0) > 1;
              const self = need === record.name;
              return (
                <Tag
                  key={`${need}-${index}`}
                  color={missing || self ? 'red' : duplicate ? 'orange' : 'default'}
                  className={styles.jobTag}
                >
                  {need}
                  {missing ? ' · 缺失' : self ? ' · 自依赖' : duplicate ? ' · 重复' : ''}
                </Tag>
              );
            })}
          </div>
        );
      },
    },
    {
      title: '直接下游',
      dataIndex: 'dependents',
      key: 'dependents',
      render: (dependents: string[]) => dependents.length === 0
        ? <Typography.Text type="secondary">无</Typography.Text>
        : <span className={styles.monoText}>{dependents.join(', ')}</span>,
    },
    {
      title: '层级',
      dataIndex: 'level',
      key: 'level',
      width: 96,
      sorter: (a, b) => (a.level ?? Number.MAX_SAFE_INTEGER) - (b.level ?? Number.MAX_SAFE_INTEGER),
      render: (level: number | null) => level === null
        ? <Tag color="red">未分层</Tag>
        : <Tag color="blue">L{level}</Tag>,
    },
    {
      title: '分类',
      key: 'classification',
      width: 210,
      render: (_, record) => (
        <Space size={[4, 4]} wrap>
          {record.entry === true ? <Tag color="green">入口</Tag> : null}
          {record.sink === true ? <Tag color="geekblue">汇聚</Tag> : null}
          {record.isolated === true ? <Tag>孤立</Tag> : null}
          {record.entry === false && record.sink === false ? <Tag>中间 Job</Tag> : null}
          {record.entry === null || record.sink === null ? <Tag color="orange">分类不完整</Tag> : null}
        </Space>
      ),
    },
  ], [graph]);

  const edgeColumns: ColumnsType<WorkflowGraph['edges'][number]> = [
    {
      title: '声明 needs 的 Job',
      dataIndex: 'source',
      key: 'source',
      render: (name: string) => <JobName name={name} />,
    },
    {
      title: '',
      key: 'arrow',
      width: 56,
      render: () => <ArrowRightOutlined className={styles.pathArrow} />,
    },
    {
      title: '被依赖的已定义 Job',
      dataIndex: 'target',
      key: 'target',
      render: (name: string) => <JobName name={name} />,
    },
    {
      title: '层级方向',
      key: 'levels',
      render: (_, edge) => {
        const sourceLevel = graph?.jobs.find((job) => job.name === edge.source)?.level;
        const targetLevel = graph?.jobs.find((job) => job.name === edge.target)?.level;
        return typeof sourceLevel === 'number' && typeof targetLevel === 'number'
          ? `L${targetLevel} → L${sourceLevel}`
          : '至少一端暂未分层';
      },
    },
  ];

  const issueCount = graph
    ? graph.missing.length + graph.cycles.length + graph.duplicates.length + graph.invalidNeeds.length
    : 0;

  return (
    <div className={styles.tool}>
      {contextHolder}
      <Card
        size="small"
        title={(
          <Space wrap>
            <ExperimentOutlined />
            <span>单个 workflow YAML</span>
            <Tag icon={<SafetyCertificateOutlined />} color="green">仅本地静态分析</Tag>
          </Space>
        )}
        extra={(
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => setInput(DEFAULT_SAMPLE_INPUT)}>
              载入示例
            </Button>
            <Button onClick={() => setInput('')}>清空</Button>
          </Space>
        )}
      >
        <Input.TextArea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          className={styles.editor}
          autoSize={{ minRows: 14, maxRows: 28 }}
          spellCheck={false}
          aria-label="GitHub Actions workflow YAML"
          placeholder="粘贴包含 jobs.<job_id>.needs 的 workflow YAML…"
        />
        <div className={styles.editorFooter}>
          <Typography.Text type="secondary">
            不执行表达式或 Action，不展开矩阵，不访问 GitHub；uses、if 与 needs.*.result 不会生成额外依赖边。
          </Typography.Text>
          <Typography.Text type="secondary" className={styles.characterCount}>
            {input.length.toLocaleString()} 字符
          </Typography.Text>
        </div>
      </Card>

      {!analysis.ok ? (
        <Alert
          type="error"
          showIcon
          title="暂时无法构建依赖图"
          description={(
            <DiagnosticList>
              {analysis.errors.map((error, index) => (
                <div key={`${error}-${index}`} className={styles.errorLine}>{error}</div>
              ))}
              <div>请先修正上述 YAML / jobs 结构问题。此状态不提供“无循环”或完整拓扑结论。</div>
            </DiagnosticList>
          )}
        />
      ) : null}

      {graph ? (
        <>
          <div className={styles.statsGrid}>
            <StatCard label="Job 总数" value={graph.summary.jobCount} hint="jobs 下的已定义 Job" />
            <StatCard label="有效依赖边" value={graph.summary.edgeCount} hint="仅已定义目标，重复声明去重" />
            <StatCard
              label="拓扑层级"
              value={graph.summary.levelCount}
              hint={graph.topologyComplete ? '所有 Job 均已分层' : '仅含可确定的无环部分'}
              tone={graph.topologyComplete ? 'success' : 'warning'}
            />
            <StatCard
              label="缺失依赖"
              value={graph.summary.missingCount}
              hint={`${graph.summary.missingReferenceCount} 处 needs 引用不存在的 Job`}
              tone={graph.missing.length > 0 ? 'danger' : undefined}
            />
            <StatCard
              label="环 / 自依赖"
              value={graph.summary.cycleCount}
              hint={`${graph.summary.multiNodeCycleCount} 个多节点环 · ${graph.summary.selfCount} 个自依赖`}
              tone={graph.cycles.length > 0 ? 'danger' : undefined}
            />
            <StatCard
              label="暂未分层 Job"
              value={graph.blockedJobs.length}
              hint="受缺失、环、非法 needs 或其上游影响"
              tone={graph.blockedJobs.length > 0 ? 'warning' : 'success'}
            />
          </div>

          {!graph.topologyComplete ? (
            <Alert
              type="warning"
              showIcon
              title="以下层级和顺序只是可确定的局部拓扑，不是完整执行顺序"
              description={(
                <div>
                  未分层：{graph.blockedJobs.map((job) => <JobName key={job} name={job} danger />)}
                  <div className={styles.alertSpacing}>
                    修正缺失依赖、环或非法 needs 后，才会给出覆盖全部 Job 的拓扑。
                  </div>
                </div>
              )}
            />
          ) : issueCount > 0 ? (
            <Alert
              type="warning"
              showIcon
              title="所有 Job 均可分层，但仍有需要检查的配置诊断"
              description="重复 needs 不会重复建边；请结合下方明细确认是否为冗余声明。"
            />
          ) : graph.acyclic === true ? (
            <Alert
              type="success"
              showIcon
              icon={<CheckCircleOutlined />}
              title="依赖图完整：未发现缺失依赖、环、自依赖、重复 needs 或类型错误"
              description="所有 Job 均已按最长依赖路径分层。这只是静态 needs 顺序，不代表实际运行耗时、矩阵或部署结果。"
            />
          ) : null}

          {graph.acyclic === null ? (
            <Alert
              type="warning"
              showIcon
              title="不能给出完整的“无循环”结论"
              description="至少一个 Job 的 needs 或配置形态无法解析。下方仅基于已识别的字符串依赖建图。"
            />
          ) : null}

          <div className={styles.exportBar}>
            <Typography.Text strong>分析结果</Typography.Text>
            <Space wrap>
              <Button icon={<CopyOutlined />} onClick={handleCopyJson}>复制 JSON</Button>
              <Button icon={<DownloadOutlined />} onClick={handleExportJson}>导出 JSON</Button>
              <Button icon={<DownloadOutlined />} onClick={handleExportCsv}>导出 CSV</Button>
            </Space>
          </div>

          <div className={styles.diagnosticGrid}>
            <Card size="small" title={`缺失依赖（${graph.missing.length}）`} className={styles.diagnosticCard}>
              {graph.missing.length === 0 ? <Typography.Text type="secondary">未发现引用不存在的 Job。</Typography.Text> : (
                <DiagnosticList>
                  {graph.missing.map((item) => (
                    <div key={`${item.source}-${item.name}`} className={styles.diagnosticItem}>
                      <JobName name={item.source} />
                      <ArrowRightOutlined className={styles.pathArrow} />
                      <JobName name={item.name} danger />
                      <Tag color="red">缺失 ×{item.occurrences}</Tag>
                    </div>
                  ))}
                </DiagnosticList>
              )}
            </Card>

            <Card size="small" title={`自依赖与多节点环（${graph.cycles.length}）`} className={styles.diagnosticCard}>
              {graph.cycles.length === 0 ? <Typography.Text type="secondary">已识别的 Job 依赖中未发现环。</Typography.Text> : (
                <DiagnosticList>
                  {graph.cycles.map((cycle, index) => (
                    <div key={`${cycle.path.join('-')}-${index}`} className={styles.cycleItem}>
                      <Tag color={cycle.self ? 'red' : 'volcano'}>{cycle.self ? '自依赖' : `${cycle.length} 节点环`}</Tag>
                      <span className={styles.cyclePath}>
                        {cycle.path.map((job, pathIndex) => (
                          <React.Fragment key={`${job}-${pathIndex}`}>
                            {pathIndex > 0 ? <ArrowRightOutlined className={styles.pathArrow} /> : null}
                            <JobName name={job} danger />
                          </React.Fragment>
                        ))}
                      </span>
                    </div>
                  ))}
                </DiagnosticList>
              )}
            </Card>

            <Card size="small" title={`重复 needs（${graph.duplicates.length}）`} className={styles.diagnosticCard}>
              {graph.duplicates.length === 0 ? <Typography.Text type="secondary">未发现重复依赖声明。</Typography.Text> : (
                <DiagnosticList>
                  {graph.duplicates.map((item) => (
                    <div key={`${item.job}-${item.name}`} className={styles.diagnosticItem}>
                      <JobName name={item.job} />
                      <span>声明了</span>
                      <JobName name={item.name} />
                      <Tag color="orange">{item.occurrences} 次</Tag>
                    </div>
                  ))}
                </DiagnosticList>
              )}
            </Card>

            <Card size="small" title={`needs 类型 / Job 配置错误（${graph.invalidNeeds.length}）`} className={styles.diagnosticCard}>
              {graph.invalidNeeds.length === 0 ? <Typography.Text type="secondary">所有 needs 均为合法字符串或字符串数组。</Typography.Text> : (
                <DiagnosticList>
                  {graph.invalidNeeds.map((item, index) => (
                    <div key={`${item.job}-${item.index ?? 'value'}-${index}`} className={styles.errorLine}>
                      {item.message}
                    </div>
                  ))}
                </DiagnosticList>
              )}
            </Card>
          </div>

          <Card size="small" title="入口、汇聚与孤立 Job" className={styles.classificationCard}>
            <div className={styles.classificationGrid}>
              <Classification graph={graph} type="entry" title="入口 Job" description="自身未声明 needs；空 needs 数组也算入口。" />
              <Classification graph={graph} type="sink" title="汇聚 Job" description="有 needs，且没有任何已定义 Job 直接依赖它（自依赖也会计入下游）；不含孤立 Job。" />
              <Classification graph={graph} type="isolated" title="孤立 Job" description="无 needs，也没有任何已定义 Job 依赖它。" />
            </div>
          </Card>

          <Card size="small">
            <Tabs
              defaultActiveKey="levels"
              items={[
                {
                  key: 'levels',
                  label: `拓扑层级与顺序（${graph.levels.length}）`,
                  children: (
                    <div className={styles.topologyWrap}>
                      {graph.levels.length === 0 ? <Empty description="没有可确定层级的 Job" /> : graph.levels.map((level) => (
                        <div key={level.level} className={styles.levelRow}>
                          <div className={styles.levelBadge}>L{level.level}</div>
                          <div className={styles.levelContent}>
                            <div className={styles.levelJobs}>
                              {level.jobs.map((job) => <Tag color="blue" key={job} className={styles.jobTag}>{job}</Tag>)}
                            </div>
                            <Typography.Text type="secondary" className={styles.levelRule}>
                              第 {level.level} 层：其已知依赖均位于更低层；同层 Job 之间无先后依赖，可并行。
                            </Typography.Text>
                          </div>
                        </div>
                      ))}
                      <div className={styles.orderBlock}>
                        <Typography.Text strong>按层展开的{graph.topologyComplete ? '执行顺序' : '局部顺序'}</Typography.Text>
                        <div className={styles.orderList}>
                          {graph.order.map((job, index) => (
                            <span key={job} className={styles.orderItem}>
                              <span className={styles.orderIndex}>{index + 1}</span>
                              <JobName name={job} />
                              {index < graph.order.length - 1 ? <ArrowRightOutlined className={styles.pathArrow} /> : null}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'jobs',
                  label: `Job 明细（${graph.jobs.length}）`,
                  children: (
                    <Table<JobInfo>
                      rowKey="name"
                      columns={columns}
                      dataSource={graph.jobs}
                      size="small"
                      pagination={false}
                      scroll={{ x: 900, y: 460 }}
                    />
                  ),
                },
                {
                  key: 'edges',
                  label: `依赖边（${graph.edges.length}）`,
                  children: (
                    <Table
                      rowKey={(edge) => `${edge.source}-${edge.target}`}
                      columns={edgeColumns}
                      dataSource={graph.edges}
                      size="small"
                      pagination={false}
                      scroll={{ y: 460 }}
                      locale={{ emptyText: '没有已定义 Job 之间的有效依赖边' }}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}
