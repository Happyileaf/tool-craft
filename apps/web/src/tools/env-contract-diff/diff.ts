import { parseEnvText } from './parser';
import type {
  AnalyzeEnvInput,
  EnvDefinition,
  EnvDiffReport,
  EnvIssue,
  EnvSide,
  IssueStatus,
} from './types';

interface KeyGroup {
  definitions: EnvDefinition[];
  lines: number[];
  emptyLines: number[];
}

function groupByKey(definitions: EnvDefinition[]): Map<string, KeyGroup> {
  const groups = new Map<string, KeyGroup>();

  for (const definition of definitions) {
    let group = groups.get(definition.key);
    if (!group) {
      group = { definitions: [], lines: [], emptyLines: [] };
      groups.set(definition.key, group);
    }
    group.definitions.push(definition);
    group.lines.push(definition.line);
    if (definition.isEmpty) group.emptyLines.push(definition.line);
  }

  return groups;
}

function emptyIssue(
  key: string,
  template: KeyGroup | undefined,
  current: KeyGroup | undefined,
): EnvIssue | null {
  const templateEmpty = (template?.emptyLines.length ?? 0) > 0;
  const currentEmpty = (current?.emptyLines.length ?? 0) > 0;
  if (!templateEmpty && !currentEmpty) return null;

  let status: IssueStatus;
  let side: EnvSide | 'both';
  if (templateEmpty && currentEmpty) {
    status = 'both-empty';
    side = 'both';
  } else if (templateEmpty) {
    status = 'template-empty';
    side = 'template';
  } else {
    status = 'current-empty';
    side = 'current';
  }

  return {
    key,
    category: 'empty',
    status,
    side,
    templateLines: templateEmpty ? template?.emptyLines ?? [] : [],
    currentLines: currentEmpty ? current?.emptyLines ?? [] : [],
  };
}

export function analyzeEnvContract({ template, current }: AnalyzeEnvInput): EnvDiffReport {
  const parsedTemplate = parseEnvText(template);
  const parsedCurrent = parseEnvText(current);
  const templateGroups = groupByKey(parsedTemplate.definitions);
  const currentGroups = groupByKey(parsedCurrent.definitions);
  const keys = [...new Set([...templateGroups.keys(), ...currentGroups.keys()])].sort();
  const issues: EnvIssue[] = [];
  let common = 0;

  for (const key of keys) {
    const templateGroup = templateGroups.get(key);
    const currentGroup = currentGroups.get(key);

    if (templateGroup && !currentGroup) {
      issues.push({
        key,
        category: 'missing',
        status: 'missing',
        side: 'template',
        templateLines: templateGroup.lines,
        currentLines: [],
      });
    }

    if (currentGroup && !templateGroup) {
      issues.push({
        key,
        category: 'extra',
        status: 'extra',
        side: 'current',
        templateLines: [],
        currentLines: currentGroup.lines,
      });
    }

    if (templateGroup && currentGroup) common += 1;

    const empty = emptyIssue(key, templateGroup, currentGroup);
    if (empty) issues.push(empty);

    if (templateGroup && templateGroup.lines.length > 1) {
      issues.push({
        key,
        category: 'duplicate',
        status: 'duplicate',
        side: 'template',
        templateLines: templateGroup.lines,
        currentLines: [],
      });
    }

    if (currentGroup && currentGroup.lines.length > 1) {
      issues.push({
        key,
        category: 'duplicate',
        status: 'duplicate',
        side: 'current',
        templateLines: [],
        currentLines: currentGroup.lines,
      });
    }
  }

  for (const [side, errors] of [
    ['template', parsedTemplate.errors],
    ['current', parsedCurrent.errors],
  ] as const) {
    for (const error of errors) {
      issues.push({
        key: null,
        category: 'invalid',
        status: 'invalid',
        side,
        templateLines: side === 'template' ? [error.line] : [],
        currentLines: side === 'current' ? [error.line] : [],
        errorCode: error.code,
      });
    }
  }

  return {
    stats: {
      missing: issues.filter((issue) => issue.category === 'missing').length,
      extra: issues.filter((issue) => issue.category === 'extra').length,
      empty: issues.filter((issue) => issue.category === 'empty').length,
      duplicate: issues.filter((issue) => issue.category === 'duplicate').length,
      invalid: parsedTemplate.errors.length + parsedCurrent.errors.length,
      common,
    },
    issues,
    template: {
      definitionCount: parsedTemplate.definitions.length,
      keyCount: templateGroups.size,
      errorCount: parsedTemplate.errors.length,
    },
    current: {
      definitionCount: parsedCurrent.definitions.length,
      keyCount: currentGroups.size,
      errorCount: parsedCurrent.errors.length,
    },
  };
}

export function filterEnvIssues(
  issues: EnvIssue[],
  category: 'all' | EnvIssue['category'],
  query = '',
): EnvIssue[] {
  const normalizedQuery = query.trim().toLowerCase();

  return issues.filter((issue) => {
    if (category !== 'all' && issue.category !== category) return false;
    if (!normalizedQuery) return true;
    return [issue.key, issue.status, issue.side, issue.errorCode]
      .filter((part): part is string => Boolean(part))
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery);
  });
}
