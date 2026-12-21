'use client';

import React from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  SearchOutlined,
  SafetyCertificateOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import { copyToClipboard } from '@/lib/utils';
import RecordCard from './RecordCard';
import {
  NETRC_DEFAULT_SAMPLE_INPUT,
  NETRC_FILTER_OPTIONS,
} from './constants';
import type { NetrcFilter } from './constants';
import {
  analyzeNetrc,
  buildNetrcCsvExport,
  buildNetrcJsonExport,
} from './utils/netrcParser';
import { filterNetrcRecords } from './utils/filterRecords';
import styles from './index.module.css';

const REVEAL_DURATION_MS = 15_000;
const MAX_FILE_BYTES = 1024 * 1024;

function downloadText(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const NetrcConfigDiagnostics: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? NETRC_DEFAULT_SAMPLE_INPUT);
  const [filter, setFilter] = React.useState<NetrcFilter>('all');
  const [query, setQuery] = React.useState('');
  const [revealedPasswords, setRevealedPasswords] = React.useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const revealTimerRef = React.useRef<number | null>(null);

  const analysis = React.useMemo(() => analyzeNetrc(input), [input]);
  const filteredRecords = React.useMemo(
    () => filterNetrcRecords(analysis.records, filter, query),
    [analysis.records, filter, query],
  );

  const clearRevealTimer = React.useCallback(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearRevealTimer, [clearRevealTimer]);

  const handleInputChange = (value: string) => {
    clearRevealTimer();
    setRevealedPasswords(new Set<string>());
    setInput(value);
  };

  const handleLoadSample = () => {
    handleInputChange(NETRC_DEFAULT_SAMPLE_INPUT);
    setFilter('all');
    setQuery('');
  };

  const handleClear = () => {
    handleInputChange('');
  };

  const handleFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      message.error('文件超过 1 MiB 限制；请截取需要诊断的内容后粘贴。');
      return;
    }

    try {
      const content = await file.text();
      handleInputChange(content);
      message.success(`已在本地读取 ${file.name}，未上传文件。`);
    } catch {
      message.error('无法读取该文件，请确认浏览器有权读取，或直接粘贴内容。');
    }
  };

  const handleTogglePassword = (key: string) => {
    clearRevealTimer();
    if (revealedPasswords.has(key)) {
      setRevealedPasswords(new Set<string>());
      return;
    }

    setRevealedPasswords(new Set([key]));
    revealTimerRef.current = window.setTimeout(() => {
      setRevealedPasswords(new Set<string>());
      revealTimerRef.current = null;
    }, REVEAL_DURATION_MS);
  };

  const buildExport = (format: 'json' | 'csv') =>
    format === 'json'
      ? buildNetrcJsonExport(filteredRecords)
      : buildNetrcCsvExport(filteredRecords);

  const handleCopy = async (format: 'json' | 'csv') => {
    try {
      await copyToClipboard(buildExport(format));
      message.success(`已复制当前筛选记录的 ${format.toUpperCase()} 诊断，密码始终遮蔽。`);
    } catch {
      message.error('复制失败，请使用下载导出；导出文件同样不包含密码原文。');
    }
  };

  const handleDownload = (format: 'json' | 'csv') => {
    const content = buildExport(format);
    if (format === 'json') {
      downloadText(content, 'netrc-diagnostics.json', 'application/json;charset=utf-8');
    } else {
      downloadText(`\uFEFF${content}`, 'netrc-diagnostics.csv', 'text/csv;charset=utf-8');
    }
    message.success(`已导出当前筛选记录的 ${format.toUpperCase()}，密码始终遮蔽。`);
  };

  const stats = [
    { label: '全部记录', value: analysis.stats.recordCount, tone: '' },
    { label: 'machine', value: analysis.stats.machineCount, tone: '' },
    { label: 'default', value: analysis.stats.defaultCount, tone: 'info' },
    { label: 'macdef 宏', value: analysis.stats.macroCount, tone: '' },
    { label: '错误', value: analysis.stats.errorCount, tone: 'error' },
    { label: '警告', value: analysis.stats.warningCount, tone: 'warning' },
  ];

  const hasActiveFilter = filter !== 'all' || query.trim().length > 0;
  const blankInput = input.trim().length === 0;

  return (
    <div className={styles.container}>
      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        message="仅在当前浏览器本地分析，不上传、不联网、不验证凭据，也不检查真实文件权限。"
        description="支持 machine、default、login、password、account、macdef。指令和所需值需位于同一物理行；双引号与反斜杠转义可用，暂不支持跨行引号和单引号语法。"
      />

      <Card
        title={
          <span className={styles.cardTitle}>
            <FileSearchOutlined /> netrc 配置内容
          </span>
        }
        extra={
          <Space wrap>
            <Upload
              accept=".netrc,netrc,.txt,text/plain"
              showUploadList={false}
              beforeUpload={(file) => {
                void handleFile(file);
                return false;
              }}
            >
              <Button icon={<UploadOutlined />}>本地导入</Button>
            </Upload>
            <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={handleClear} disabled={blankInput}>
              清空
            </Button>
          </Space>
        }
      >
        <Input.TextArea
          value={input}
          onChange={(event) => handleInputChange(event.target.value)}
          className={styles.editor}
          rows={15}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          placeholder={'在此粘贴 .netrc 内容，例如：\nmachine example.test login user password secret'}
          aria-label="netrc 配置内容"
        />
        <div className={styles.inputFooter}>
          <span>
            {analysis.stats.lineCount} 行 · {input.length} 字符 · # 仅在 token 起始处开始注释
          </span>
          <span className={styles.privacyNote}>密码默认遮蔽；任何复制 / JSON / CSV 导出均不含密码原文或宏正文。</span>
        </div>
      </Card>

      {!blankInput && (
        <section className={styles.statsGrid} aria-label="诊断统计">
          {stats.map((stat) => (
            <div
              className={`${styles.statCard} ${stat.tone ? styles[stat.tone] : ''}`}
              key={stat.label}
            >
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
            </div>
          ))}
        </section>
      )}

      {analysis.onlyComments && (
        <Alert
          type="success"
          showIcon
          message="输入仅包含注释和空白行，没有可诊断的 netrc 记录。"
        />
      )}

      {analysis.records.length > 0 && (
        <Card
          title={
            <div className={styles.resultsTitle}>
              <span>诊断记录</span>
              <Tag>{filteredRecords.length} / {analysis.records.length}</Tag>
              <span className={styles.resultsHint}>
                {analysis.stats.recordsWithIssues} 条记录存在问题；重复 machine 分别列出，不自动合并。
              </span>
            </div>
          }
        >
          <div className={styles.toolbar}>
            <div className={styles.filters}>
              <Input
                allowClear
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                prefix={<SearchOutlined />}
                placeholder="搜索主机、账号、宏名、行号或问题"
                className={styles.searchInput}
                aria-label="搜索诊断记录"
              />
              <Select<NetrcFilter>
                value={filter}
                onChange={setFilter}
                options={NETRC_FILTER_OPTIONS}
                className={styles.filterSelect}
                aria-label="按问题筛选"
              />
              {hasActiveFilter && (
                <Button
                  type="link"
                  onClick={() => {
                    setFilter('all');
                    setQuery('');
                  }}
                >
                  重置筛选
                </Button>
              )}
            </div>
            <Space wrap className={styles.exportActions}>
              <Tooltip title="复制当前筛选记录；密码始终遮蔽">
                <Button
                  icon={<CopyOutlined />}
                  disabled={filteredRecords.length === 0}
                  onClick={() => void handleCopy('json')}
                >
                  复制 JSON
                </Button>
              </Tooltip>
              <Tooltip title="复制当前筛选记录；密码始终遮蔽">
                <Button
                  icon={<CopyOutlined />}
                  disabled={filteredRecords.length === 0}
                  onClick={() => void handleCopy('csv')}
                >
                  复制 CSV
                </Button>
              </Tooltip>
              <Button
                type="primary"
                ghost
                icon={<DownloadOutlined />}
                disabled={filteredRecords.length === 0}
                onClick={() => handleDownload('json')}
              >
                导出 JSON
              </Button>
              <Button
                type="primary"
                ghost
                icon={<DownloadOutlined />}
                disabled={filteredRecords.length === 0}
                onClick={() => handleDownload('csv')}
              >
                导出 CSV
              </Button>
            </Space>
          </div>

          <div className={styles.recordList}>
            {filteredRecords.map((record) => (
              <RecordCard
                key={record.id}
                record={record}
                revealedPasswords={revealedPasswords}
                onTogglePassword={handleTogglePassword}
              />
            ))}
          </div>

          {filteredRecords.length === 0 && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={hasActiveFilter ? '没有符合当前筛选条件的记录' : '暂无可展示记录'}
            />
          )}
        </Card>
      )}

      {blankInput && (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="输入为空。粘贴 .netrc 内容，或载入内置示例开始诊断。"
          >
            <Button type="primary" icon={<ReloadOutlined />} onClick={handleLoadSample}>
              载入示例
            </Button>
          </Empty>
        </Card>
      )}

      <Alert
        type="warning"
        showIcon
        message="诊断范围与语义边界"
        description={
          <ul className={styles.limitList}>
            <li>不验证主机、账号、密码或 account 是否有效，也不判断 .netrc 文件权限。</li>
            <li>default 的实际匹配顺序、重复记录的覆盖行为取决于 FTP / 客户端实现；本工具只提示风险，不模拟凭据选择。</li>
            <li>macdef 从宏名后的下一行开始，到首个仅含空白字符的行结束；EOF 也视为结束，宏体不按配置解析。</li>
            <li>machine 重复按名称精确比较（区分大小写）并逐条保留；字段缺值与孤立字段按错误报告。</li>
          </ul>
        }
      />
    </div>
  );
};

export default NetrcConfigDiagnostics;
