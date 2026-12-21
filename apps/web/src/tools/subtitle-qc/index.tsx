'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ClearOutlined,
  DownloadOutlined,
  FileSearchOutlined,
  ReloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ToolComponentProps } from '../loaders';
import {
  FORMAT_OPTIONS,
  INPUT_DEBOUNCE_MS,
  ISSUE_PAGE_SIZE,
  MAX_FILE_BYTES,
  MAX_INPUT_CHARACTERS,
  RULE_LABELS,
  SAMPLE_SUBTITLE,
  SEVERITY_LABELS,
} from './constants';
import {
  DEFAULT_QC_SETTINGS,
  analyzeSubtitle,
  formatQcTime,
  type QcIssue,
  type QcReport,
  type QcSettings,
  type QcSeverity,
  type SubtitleFormatOption,
} from './utils/qc';
import { reportToCsv, reportToJson } from './utils/report';
import styles from './index.module.css';

type SeverityFilter = 'all' | QcSeverity;

const SEVERITY_COLORS: Record<QcSeverity, string> = {
  error: 'red',
  warning: 'orange',
  info: 'blue',
};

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

function CuePreview({ report, issue }: { report: QcReport; issue: QcIssue | null }) {
  const previewRef = useRef<HTMLDivElement>(null);
  const cue = issue ? report.cues[issue.cueIndex - 1] : undefined;

  useEffect(() => {
    if (issue) previewRef.current?.scrollIntoView({ block: 'nearest' });
  }, [issue]);

  return (
    <div className={styles.preview} ref={previewRef}>
      <div className={styles.previewHeader}>
        <strong>定位字幕</strong>
        {cue ? (
          <Space size={6} wrap>
            <Tag color="blue">第 {cue.position} 条</Tag>
            {cue.sequence ? <Tag>序号 {cue.sequence}</Tag> : null}
            <span className={styles.muted}>
              {formatQcTime(cue.startMs)} → {formatQcTime(cue.endMs)}
            </span>
          </Space>
        ) : (
          <span className={styles.muted}>点击下方问题查看对应 cue 与原始行号</span>
        )}
      </div>
      {cue && issue ? (
        <>
          <div className={styles.previewMessage}>{issue.message}</div>
          <div className={styles.codeBlock}>
            {cue.raw.split('\n').map((text, index) => {
              const lineNumber = cue.startLine + index;
              const isIssueLine = lineNumber === issue.line;
              const isTimingLine = lineNumber === cue.timingLine;
              return (
                <div
                  key={`${lineNumber}-${index}`}
                  className={`${styles.codeLine} ${isIssueLine ? styles.issueLine : ''} ${isTimingLine ? styles.timingLine : ''}`}
                >
                  <span className={styles.lineNumber}>{lineNumber}</span>
                  <span className={styles.codeText}>{text || ' '}</span>
                </div>
              );
            })}
          </div>
          {issue.relatedCueIndexes.length > 0 ? (
            <div className={styles.relatedHint}>
              关联：第 {issue.relatedCueIndexes.join('、')} 条；可在问题消息中查看时间差。
            </div>
          ) : null}
        </>
      ) : (
        <div className={styles.previewEmpty}>尚未选择问题</div>
      )}
    </div>
  );
}

export default function SubtitleQcTool({ defaultInput }: ToolComponentProps) {
  const [input, setInput] = useState(defaultInput ?? SAMPLE_SUBTITLE);
  const [formatOption, setFormatOption] = useState<SubtitleFormatOption>('auto');
  const [settings, setSettings] = useState<QcSettings>({ ...DEFAULT_QC_SETTINGS });
  const [report, setReport] = useState<QcReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [filter, setFilter] = useState<SeverityFilter>('all');
  const [visibleCount, setVisibleCount] = useState(ISSUE_PAGE_SIZE);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (input.trim() === '') {
      setReport(null);
      setError(null);
      setAnalyzing(false);
      return;
    }
    if (input.length > MAX_INPUT_CHARACTERS) {
      setReport(null);
      setError(`输入超过 ${MAX_INPUT_CHARACTERS.toLocaleString()} 字符上限，请拆分后检查`);
      setAnalyzing(false);
      return;
    }

    let cancelled = false;
    setAnalyzing(true);
    const timer = window.setTimeout(() => {
      const result = analyzeSubtitle(input, settings, formatOption);
      if (cancelled) return;
      if (result.ok) {
        setReport(result.report);
        setError(null);
      } else {
        setReport(null);
        setError(result.error);
      }
      setAnalyzing(false);
    }, INPUT_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [input, settings, formatOption]);

  useEffect(() => {
    setVisibleCount(ISSUE_PAGE_SIZE);
    setSelectedIssueId(null);
  }, [report]);

  const filteredIssues = useMemo(
    () => report?.issues.filter((issue) => filter === 'all' || issue.severity === filter) ?? [],
    [report, filter],
  );
  const visibleIssues = filteredIssues.slice(0, visibleCount);
  const selectedIssue = report?.issues.find((issue) => issue.id === selectedIssueId) ?? null;
  const inputTooLong = input.length > MAX_INPUT_CHARACTERS;
  const invalidDurationRange = settings.minDurationMs > settings.maxDurationMs;

  const updateNumber = (key: keyof Pick<QcSettings, 'minDurationMs' | 'maxDurationMs' | 'maxCps' | 'minGapMs'>, value: number | null) => {
    if (value !== null) setSettings((current) => ({ ...current, [key]: value }));
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      message.error(`文件不能超过 ${(MAX_FILE_BYTES / 1_000_000).toFixed(0)}MB`);
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setInput(text);
    } catch {
      message.error('读取文件失败，请重试或直接粘贴文本');
    }
  };

  const loadSample = () => {
    setFileName(null);
    setInput(SAMPLE_SUBTITLE);
  };

  const clear = () => {
    setFileName(null);
    setInput('');
    setReport(null);
    setError(null);
    setSelectedIssueId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const exportReport = (type: 'json' | 'csv') => {
    if (!report) return;
    if (type === 'json') {
      downloadText(reportToJson(report), 'subtitle-qc-report.json', 'application/json;charset=utf-8');
    } else {
      downloadText(reportToCsv(report), 'subtitle-qc-report.csv', 'text/csv;charset=utf-8');
    }
  };

  const filterOptions = [
    { value: 'all', label: `全部 ${report?.counts.total ?? 0}` },
    { value: 'error', label: `错误 ${report?.counts.error ?? 0}` },
    { value: 'warning', label: `警告 ${report?.counts.warning ?? 0}` },
    { value: 'info', label: `提示 ${report?.counts.info ?? 0}` },
  ];

  return (
    <div className={styles.container}>
      <Card size="small" className={styles.inputCard}>
        <div className={styles.toolbar}>
          <Space wrap>
            <Button icon={<UploadOutlined />} onClick={() => fileInputRef.current?.click()}>
              上传 .srt / .vtt
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".srt,.vtt,text/plain"
              hidden
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <Button icon={<FileSearchOutlined />} onClick={loadSample}>
              载入示例
            </Button>
            <Button icon={<ClearOutlined />} onClick={clear}>
              清空
            </Button>
          </Space>
          <Space wrap>
            <Segmented
              value={formatOption}
              options={FORMAT_OPTIONS}
              onChange={(value) => setFormatOption(value as SubtitleFormatOption)}
            />
            {analyzing ? <Spin size="small" /> : null}
          </Space>
        </div>
        <Input.TextArea
          value={input}
          onChange={(event) => {
            setFileName(null);
            setInput(event.target.value);
          }}
          placeholder="在此粘贴 SRT 或 WebVTT 字幕内容…"
          className={styles.textArea}
          spellCheck={false}
        />
        <div className={styles.inputFooter}>
          <span className={inputTooLong ? styles.errorText : styles.muted}>
            {input.length.toLocaleString()} / {MAX_INPUT_CHARACTERS.toLocaleString()} 字符
          </span>
          <span className={styles.muted}>
            {fileName ? `${fileName} · ` : ''}文件仅在本机读取，不会上传或持久化
          </span>
        </div>
      </Card>

      <Card size="small" title="检查规则" className={styles.settingsCard}>
        <div className={styles.settingsGrid}>
          <label className={styles.settingItem}>
            <span>最短时长（ms）</span>
            <InputNumber
              min={0}
              max={60_000}
              step={100}
              value={settings.minDurationMs}
              onChange={(value) => updateNumber('minDurationMs', value)}
            />
          </label>
          <label className={styles.settingItem}>
            <span>最长时长（ms）</span>
            <InputNumber
              min={100}
              max={3_600_000}
              step={500}
              value={settings.maxDurationMs}
              onChange={(value) => updateNumber('maxDurationMs', value)}
            />
          </label>
          <label className={styles.settingItem}>
            <span>最大 CPS（整体 / 每行）</span>
            <InputNumber
              min={1}
              max={100}
              step={1}
              value={settings.maxCps}
              onChange={(value) => updateNumber('maxCps', value)}
            />
          </label>
          <label className={styles.settingItem}>
            <span>最小相邻间隔（ms，0 关闭）</span>
            <InputNumber
              min={0}
              max={10_000}
              step={10}
              value={settings.minGapMs}
              onChange={(value) => updateNumber('minGapMs', value)}
            />
          </label>
          <label className={styles.switchItem}>
            <Switch
              checked={settings.checkSequence}
              onChange={(checked) => setSettings((current) => ({ ...current, checkSequence: checked }))}
            />
            <span>检查序号连续性并计入结果</span>
          </label>
          <Button
            type="text"
            icon={<ReloadOutlined />}
            onClick={() => setSettings({ ...DEFAULT_QC_SETTINGS })}
          >
            恢复默认
          </Button>
        </div>
        <div className={styles.ruleNote}>
          CPS 按去除 HTML/ASS 标签、样式覆盖及空白后的字符数计算；时长与 CPS 阈值使用严格“超过/低于”判断。
        </div>
        {invalidDurationRange ? (
          <Alert
            type="warning"
            showIcon
            message="最短时长大于最长时长，同一条正常 cue 可能同时出现过短和过长提示"
          />
        ) : null}
      </Card>

      {error ? <Alert type="error" showIcon message={error} /> : null}

      {report ? (
        <Card
          size="small"
          className={styles.resultCard}
          title={
            <Space wrap>
              <span>检查结果</span>
              <Tag>{report.format === 'srt' ? 'SRT' : 'WebVTT'}</Tag>
              <span className={styles.muted}>共 {report.cues.length} 条 cue</span>
            </Space>
          }
          extra={
            <Space wrap>
              <Button size="small" icon={<DownloadOutlined />} onClick={() => exportReport('json')}>
                导出 JSON
              </Button>
              <Button size="small" icon={<DownloadOutlined />} onClick={() => exportReport('csv')}>
                导出 CSV
              </Button>
            </Space>
          }
        >
          <div className={styles.summary}>
            <div className={styles.summaryItem}>
              <span className={styles.summaryValue}>{report.counts.total}</span>
              <span className={styles.muted}>问题总数</span>
            </div>
            {(['error', 'warning', 'info'] as const).map((severity) => (
              <div key={severity} className={styles.summaryItem}>
                <span className={`${styles.summaryValue} ${styles[severity]}`}>
                  {report.counts[severity]}
                </span>
                <span className={styles.muted}>{SEVERITY_LABELS[severity]}</span>
              </div>
            ))}
            <div className={styles.summaryItem}>
              <span className={styles.summaryValue}>{report.affectedCueCount}</span>
              <span className={styles.muted}>受影响 cue</span>
            </div>
          </div>

          <div className={styles.filterBar}>
            <Segmented
              value={filter}
              options={filterOptions}
              onChange={(value) => {
                setFilter(value as SeverityFilter);
                setSelectedIssueId(null);
                setVisibleCount(ISSUE_PAGE_SIZE);
              }}
            />
            <Typography.Text type="secondary">
              导出始终包含全部级别与规则，不受筛选影响
            </Typography.Text>
          </div>

          <CuePreview report={report} issue={selectedIssue} />

          {filteredIssues.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={report.counts.total === 0 ? '未发现符合当前规则的问题' : '当前级别下没有问题'}
            />
          ) : (
            <div className={styles.issueList}>
              {visibleIssues.map((issue) => {
                const cue = report.cues[issue.cueIndex - 1];
                const excerpt = cue?.textLines.map((line) => line.text).join(' / ') || cue?.raw || '';
                return (
                  <button
                    type="button"
                    key={issue.id}
                    className={`${styles.issueRow} ${selectedIssueId === issue.id ? styles.selectedIssue : ''}`}
                    onClick={() => setSelectedIssueId(issue.id)}
                    aria-pressed={selectedIssueId === issue.id}
                  >
                    <div className={styles.issueTopline}>
                      <Tag color={SEVERITY_COLORS[issue.severity]}>{SEVERITY_LABELS[issue.severity]}</Tag>
                      <strong>{RULE_LABELS[issue.rule]}</strong>
                      <span className={styles.cueLink}>第 {issue.cueIndex} 条</span>
                      <span className={styles.lineNumberLabel}>第 {issue.line} 行</span>
                      <span className={styles.muted}>
                        {formatQcTime(cue?.startMs ?? null)} → {formatQcTime(cue?.endMs ?? null)}
                      </span>
                    </div>
                    <div className={styles.issueMessage}>{issue.message}</div>
                    <div className={styles.issueExcerpt}>{excerpt}</div>
                  </button>
                );
              })}
            </div>
          )}
          {filteredIssues.length > visibleCount ? (
            <div className={styles.loadMore}>
              <Button onClick={() => setVisibleCount((count) => count + ISSUE_PAGE_SIZE)}>
                再显示 {Math.min(ISSUE_PAGE_SIZE, filteredIssues.length - visibleCount)} 条（剩余 {filteredIssues.length - visibleCount} 条）
              </Button>
              <div className={styles.muted}>为保持页面流畅，列表分页显示；导出包含全部问题。</div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {!input.trim() && !error ? (
        <Card size="small">
          <Empty description="粘贴字幕或选择本地文件后自动检查；不会修改原字幕，也不提供自动偏移" />
        </Card>
      ) : null}
    </div>
  );
}
