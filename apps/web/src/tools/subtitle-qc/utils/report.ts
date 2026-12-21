import { RULE_LABELS, SEVERITY_LABELS } from '../constants';
import { formatQcTime, type QcReport } from './qc';

export interface QcReportIssue {
  id: string;
  severity: QcReport['issues'][number]['severity'];
  rule: QcReport['issues'][number]['rule'];
  ruleLabel: string;
  cuePosition: number;
  relatedCuePositions: number[];
  line: number;
  startMs: number | null;
  endMs: number | null;
  start: string;
  end: string;
  message: string;
  originalText: string;
}

export interface QcReportPayload {
  tool: 'subtitle-qc';
  format: QcReport['format'];
  settings: QcReport['settings'];
  summary: QcReport['counts'] & {
    cueCount: number;
    affectedCueCount: number;
  };
  issues: QcReportIssue[];
}

export function buildReportPayload(report: QcReport): QcReportPayload {
  return {
    tool: 'subtitle-qc',
    format: report.format,
    settings: report.settings,
    summary: {
      ...report.counts,
      cueCount: report.cues.length,
      affectedCueCount: report.affectedCueCount,
    },
    issues: report.issues.map((issue) => {
      const cue = report.cues[issue.cueIndex - 1];
      return {
        id: issue.id,
        severity: issue.severity,
        rule: issue.rule,
        ruleLabel: RULE_LABELS[issue.rule],
        cuePosition: issue.cueIndex,
        relatedCuePositions: issue.relatedCueIndexes,
        line: issue.line,
        startMs: cue?.startMs ?? null,
        endMs: cue?.endMs ?? null,
        start: formatQcTime(cue?.startMs ?? null),
        end: formatQcTime(cue?.endMs ?? null),
        message: issue.message,
        originalText: cue?.raw ?? '',
      };
    }),
  };
}

export function reportToJson(report: QcReport): string {
  return `${JSON.stringify(buildReportPayload(report), null, 2)}\n`;
}

export function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function reportToCsv(report: QcReport): string {
  const payload = buildReportPayload(report);
  const header = ['级别', '规则', '字幕条目', '关联条目', '行号', '开始时间', '结束时间', '消息', '原文'];
  const rows = payload.issues.map((issue) => [
    SEVERITY_LABELS[issue.severity],
    issue.ruleLabel,
    issue.cuePosition,
    issue.relatedCuePositions.join(' '),
    issue.line,
    issue.start,
    issue.end,
    issue.message,
    issue.originalText,
  ]);
  return [header, ...rows]
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
}
