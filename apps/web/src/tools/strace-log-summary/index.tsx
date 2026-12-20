'use client';

import React from 'react';
import { Alert, Button, Card, Checkbox, Input, Select } from 'antd';
import type { ToolComponentProps } from '../loaders';
import {
  ALL_FILTER,
  CALL_PAGE_SIZE,
  DEFAULT_FILTERS,
  DIAGNOSTIC_PREVIEW_LIMIT,
  NO_ERRNO_FILTER,
  NO_PID_FILTER,
  SAMPLE_INPUT,
} from './constants';
import { AggregateTable, formatDurationWithCount, formatMs, formatRate, SortableTh, StatCard } from './components';
import { filterCalls, parseStraceLog, sortAggregates, sortCalls } from './utils/parser';
import { resultToCsv, summaryToJson } from './utils/exporters';
import type {
  AggregateSortKey,
  CallFilters,
  CallSortKey,
  SortDirection,
} from './utils/types';
import styles from './index.module.css';

const CODE_LABELS: Record<string, string> = {
  unfinished: '未闭合调用',
  'unmatched-resume': '恢复行缺少起始调用',
  'duplicate-resume': '重复恢复行',
  'truncated-call': '调用结果截断',
  'truncated-resume': '恢复结果截断',
  'malformed-line': '无法识别',
  'invalid-duration': '耗时无效',
  'invalid-timestamp': '时间戳无效',
  'invalid-return': '返回值无效',
};

function nextSortDirection(current: SortDirection): SortDirection {
  return current === 'asc' ? 'desc' : 'asc';
}

function downloadText(content: string, filename: string, type: string, bom = false): void {
  const blob = new Blob([bom ? `\uFEFF${content}` : content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

const StraceLogSummary: React.FC<ToolComponentProps> = ({ defaultInput }) => {
  const [input, setInput] = React.useState(defaultInput ?? SAMPLE_INPUT);
  const deferredInput = React.useDeferredValue(input);
  const result = React.useMemo(() => parseStraceLog(deferredInput), [deferredInput]);
  const updating = input !== deferredInput;

  const [filters, setFilters] = React.useState<CallFilters>(DEFAULT_FILTERS);
  const [durationText, setDurationText] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [callSort, setCallSort] = React.useState<{ key: CallSortKey; direction: SortDirection }>({
    key: 'line',
    direction: 'asc',
  });
  const [aggregateSort, setAggregateSort] = React.useState<{ key: AggregateSortKey; direction: SortDirection }>({
    key: 'callCount',
    direction: 'desc',
  });
  const [operationError, setOperationError] = React.useState<string | null>(null);
  const [copyStatus, setCopyStatus] = React.useState('');
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const syscallOptions = React.useMemo(() => result.syscalls.map((row) => ({ value: row.syscall, label: row.syscall })), [result.syscalls]);
  const pidOptions = React.useMemo(() => result.pids.flatMap((row) => (
    row.pid === null ? [] : [{ value: row.pid, label: `PID ${row.pid}` }]
  )), [result.pids]);
  const errnoOptions = React.useMemo(() => result.errno.map((row) => ({ value: row.errno, label: row.errno })), [result.errno]);

  React.useEffect(() => {
    setCopyStatus('');
  }, [input]);

  React.useEffect(() => {
    setPage(1);
    setFilters((current) => {
      const syscall = current.syscall !== ALL_FILTER && !result.syscalls.some((row) => row.syscall === current.syscall)
        ? ALL_FILTER
        : current.syscall;
      const pid = current.pid !== ALL_FILTER && !result.pids.some((row) => (row.pid ?? NO_PID_FILTER) === current.pid)
        ? ALL_FILTER
        : current.pid;
      const errno = current.errno !== ALL_FILTER && current.errno !== NO_ERRNO_FILTER
        && !result.errno.some((row) => row.errno === current.errno)
        ? ALL_FILTER
        : current.errno;
      if (syscall === current.syscall && pid === current.pid && errno === current.errno) return current;
      return { ...current, syscall, pid, errno };
    });
  }, [result]);

  const filteredCalls = React.useMemo(() => filterCalls(result.calls, filters), [result.calls, filters]);
  const sortedCalls = React.useMemo(
    () => sortCalls(filteredCalls, callSort.key, callSort.direction),
    [filteredCalls, callSort],
  );
  const pageCount = Math.max(1, Math.ceil(sortedCalls.length / CALL_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = sortedCalls.slice((currentPage - 1) * CALL_PAGE_SIZE, currentPage * CALL_PAGE_SIZE);

  const sortedSyscalls = React.useMemo(
    () => sortAggregates(result.syscalls, aggregateSort.key, aggregateSort.direction),
    [result.syscalls, aggregateSort],
  );
  const sortedPids = React.useMemo(
    () => sortAggregates(result.pids, aggregateSort.key, aggregateSort.direction),
    [result.pids, aggregateSort],
  );
  const sortedErrnos = React.useMemo(
    () => sortAggregates(result.errno, aggregateSort.key, aggregateSort.direction),
    [result.errno, aggregateSort],
  );
  const sortedReturnValues = React.useMemo(
    () => sortAggregates(result.returnValues, aggregateSort.key, aggregateSort.direction),
    [result.returnValues, aggregateSort],
  );

  const maxDuration = React.useMemo(
    () => result.calls.reduce((max, call) => Math.max(max, call.durationMs ?? 0), 0),
    [result.calls],
  );
  const durationKnown = result.stats.durationSamples > 0;
  const unfinishedCount = result.stats.diagnosticsByCode.unfinished;
  const resumeIssueCount = result.stats.diagnosticsByCode['unmatched-resume']
    + result.stats.diagnosticsByCode['duplicate-resume']
    + result.stats.diagnosticsByCode['truncated-resume'];
  const otherDiagnosticCount = result.stats.diagnostics - unfinishedCount - resumeIssueCount;
  const canExport = !result.rejected && result.status !== 'empty' && !updating;
  const invalidDuration = durationText.trim() !== '' && filters.minDurationMs === null;

  function updateFilters(patch: Partial<CallFilters>): void {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  function changeDuration(text: string): void {
    setDurationText(text);
    const trimmed = text.trim();
    if (trimmed === '') {
      updateFilters({ minDurationMs: null });
      return;
    }
    const value = Number(trimmed);
    const valid = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed) && Number.isFinite(value) && value >= 0;
    updateFilters({ minDurationMs: valid ? value : null });
  }

  function toggleCallSort(key: CallSortKey): void {
    setCallSort((current) => ({
      key,
      direction: current.key === key ? nextSortDirection(current.direction) : key === 'line' || key === 'syscall' || key === 'errno' || key === 'pid' || key === 'returnValue' ? 'asc' : 'desc',
    }));
    setPage(1);
  }

  function toggleAggregateSort(key: AggregateSortKey): void {
    setAggregateSort((current) => ({
      key,
      direction: current.key === key
        ? nextSortDirection(current.direction)
        : key === 'name' ? 'asc' : 'desc',
    }));
  }

  async function readFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setOperationError(null);
    try {
      const text = await file.text();
      setInput(text);
    } catch {
      setOperationError('无法读取该文件，请确认它是可访问的文本日志后重试。');
    }
  }

  async function copyReport(format: 'json' | 'csv'): Promise<void> {
    if (!canExport) return;
    setOperationError(null);
    const content = format === 'json' ? summaryToJson(result, filters) : resultToCsv(result);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = content;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        textarea.remove();
        if (!copied) throw new Error('copy command unavailable');
      }
      setCopyStatus(`已复制完整 ${format.toUpperCase()} 报告`);
    } catch {
      setCopyStatus('');
      setOperationError('浏览器未允许复制，请使用 JSON / CSV 下载。');
    }
  }

  function loadSample(): void {
    setOperationError(null);
    setInput(SAMPLE_INPUT);
  }

  function clear(): void {
    setOperationError(null);
    setInput('');
    setDurationText('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  }

  return (
    <div className={styles.container} aria-busy={updating}>
      <Card
        title="strace 日志汇总"
        extra={(
          <div className={styles.toolbar}>
            <Button size="small" onClick={() => fileInputRef.current?.click()}>上传日志</Button>
            <Button size="small" onClick={loadSample}>载入示例</Button>
            <Button size="small" disabled={input === ''} onClick={clear}>清空</Button>
            <Button size="small" disabled={!canExport} onClick={() => void copyReport('json')}>复制 JSON</Button>
            <Button size="small" disabled={!canExport} onClick={() => void copyReport('csv')}>复制 CSV</Button>
            <Button
              size="small"
              type="primary"
              disabled={!canExport}
              onClick={() => downloadText(summaryToJson(result, filters), 'strace-summary.json', 'application/json;charset=utf-8')}
            >
              下载 JSON
            </Button>
            <Button
              size="small"
              disabled={!canExport}
              onClick={() => downloadText(resultToCsv(result), 'strace-summary.csv', 'text/csv;charset=utf-8', true)}
            >
              下载 CSV
            </Button>
          </div>
        )}
      >
        <p className={styles.hint}>
          仅在浏览器中解析已有文本，不执行 strace，也不上传日志。支持常见 PID、时间戳、errno、
          <code> &lt;耗时秒&gt;</code>、unfinished/resumed 与退出信号；不展示或导出调用参数和原始整行。
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".log,.txt,.trace,text/plain"
          className={styles.fileInput}
          aria-label="上传 strace 文本日志"
          onChange={(event) => {
            void readFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <label className={styles.inputLabel} htmlFor="strace-log-input">strace 文本</label>
        <Input.TextArea
          id="strace-log-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          className={styles.logInput}
          autoSize={{ minRows: 8, maxRows: 18 }}
          spellCheck={false}
          placeholder="粘贴 strace 输出，例如：[pid 123] read(3, ..., 4096) = 128 <0.001234>"
        />
        <div className={styles.inputMeta}>
          <span>{input.length.toLocaleString()} / {result.limits.maxCharacters.toLocaleString()} 字符</span>
          <span>{updating ? '正在更新解析结果…' : `已读取 ${result.stats.totalLines.toLocaleString()} 行`}</span>
        </div>
        {operationError && <Alert className={styles.alert} type="error" showIcon message={operationError} />}
        {copyStatus && <p className={styles.copyStatus} role="status">{copyStatus}</p>}
        {result.rejected && (
          <Alert
            className={styles.alert}
            type="error"
            showIcon
            message="输入超过安全处理上限，未生成部分统计或导出"
            description={result.limitFailure === 'characters'
              ? `请将文本控制在 ${result.limits.maxCharacters.toLocaleString()} 字符以内，再分段分析。`
              : `请将文本控制在 ${result.limits.maxLines.toLocaleString()} 行以内，再分段分析。`}
          />
        )}
      </Card>

      {!result.rejected && result.status !== 'empty' && (
        <>
          <section className={styles.statsGrid} aria-label="总体统计">
            <StatCard label="已完成调用" value={result.stats.completedCalls.toLocaleString()} />
            <StatCard label="错误调用" value={result.stats.errorCalls.toLocaleString()} tone={result.stats.errorCalls > 0 ? 'error' : undefined} />
            <StatCard
              label="错误率"
              value={formatRate(result.stats.completedCalls > 0 ? result.stats.errorCalls / result.stats.completedCalls : 0)}
            />
            <StatCard
              label="已知总耗时"
              value={result.stats.totalDurationMs === null ? '未知' : formatMs(result.stats.totalDurationMs)}
            />
            <StatCard label="最大单次耗时" value={result.stats.durationSamples > 0 ? formatMs(maxDuration) : '未知'} />
            <StatCard label="耗时样本" value={result.stats.durationSamples.toLocaleString()} />
            <StatCard label="未闭合 / 恢复异常" value={`${unfinishedCount} / ${resumeIssueCount}`} tone={unfinishedCount + resumeIssueCount > 0 ? 'warning' : undefined} />
            <StatCard label="退出 / 信号事件" value={`${result.stats.exitEvents} / ${result.stats.signalEvents}`} />
          </section>

          {result.stats.diagnostics > 0 && (
            <Alert
              className={styles.alert}
              type="warning"
              showIcon
              message={`发现 ${result.stats.diagnostics} 条解析告警`}
              description={`${unfinishedCount} 条 unfinished 未闭合，${resumeIssueCount} 条恢复行异常，${otherDiagnosticCount} 条其他异常。异常或未完成记录不计入已完成调用；没有显式 <...> 耗时时保持“未知”，不会按 0 或时间戳差值补算。`}
            />
          )}

          <Card title="调用筛选" size="small">
            <div className={styles.filters}>
              <label className={styles.field}>
                <span>Syscall</span>
                <Select
                  value={filters.syscall}
                  options={[{ value: ALL_FILTER, label: '全部 syscall' }, ...syscallOptions]}
                  onChange={(value) => updateFilters({ syscall: value })}
                  aria-label="按 syscall 筛选"
                  showSearch
                  optionFilterProp="label"
                />
              </label>
              <label className={styles.field}>
                <span>PID</span>
                <Select
                  value={filters.pid}
                  options={[
                    { value: ALL_FILTER, label: '全部 PID' },
                    ...pidOptions,
                    { value: NO_PID_FILTER, label: '无 PID' },
                  ]}
                  onChange={(value) => updateFilters({ pid: value })}
                  aria-label="按 PID 筛选"
                />
              </label>
              <label className={styles.field}>
                <span>Errno</span>
                <Select
                  value={filters.errno}
                  options={[
                    { value: ALL_FILTER, label: '全部 errno' },
                    ...errnoOptions,
                    { value: NO_ERRNO_FILTER, label: '无 errno' },
                  ]}
                  onChange={(value) => updateFilters({ errno: value })}
                  aria-label="按 errno 筛选"
                  showSearch
                  optionFilterProp="label"
                />
              </label>
              <label className={styles.field}>
                <span>最小耗时（ms，含等于）</span>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={durationText}
                  status={invalidDuration ? 'error' : undefined}
                  placeholder="例如 10"
                  aria-label="最小耗时阈值，毫秒"
                  aria-invalid={invalidDuration}
                  onChange={(event) => changeDuration(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span>搜索</span>
                <Input.Search
                  value={filters.query}
                  allowClear
                  placeholder="syscall / PID / errno / 行号 / 时间"
                  aria-label="搜索结构化调用字段"
                  onChange={(event) => updateFilters({ query: event.target.value })}
                />
              </label>
              <div className={styles.filterActions}>
                <Checkbox checked={filters.errorsOnly} onChange={(event) => updateFilters({ errorsOnly: event.target.checked })}>
                  仅看错误
                </Checkbox>
                <Button size="small" onClick={() => { setFilters(DEFAULT_FILTERS); setDurationText(''); setPage(1); }}>
                  重置筛选
                </Button>
              </div>
            </div>
            {invalidDuration && <p className={styles.validation}>请输入大于等于 0 的有限数字；当前未应用耗时阈值。</p>}
            <p className={styles.muted}>耗时筛选只保留具有显式耗时的记录；搜索不匹配调用参数。</p>
          </Card>

          <Card title={`调用明细（${sortedCalls.length.toLocaleString()} 条）`} size="small">
            <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="调用明细表格，可横向滚动">
              <table className={styles.table}>
                <caption className={styles.srOnly}>已完成系统调用，点击列标题排序；空耗时始终排在最后</caption>
                <thead>
                  <tr>
                    <SortableTh label="行号" sortKey="line" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} numeric />
                    <SortableTh label="PID" sortKey="pid" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} />
                    <SortableTh label="Syscall" sortKey="syscall" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} />
                    <SortableTh label="返回值" sortKey="returnValue" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} numeric />
                    <SortableTh label="Errno" sortKey="errno" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} />
                    <SortableTh label="耗时" sortKey="durationMs" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} numeric />
                    <SortableTh label="时间戳" sortKey="timestamp" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} />
                    <SortableTh label="错误" sortKey="isError" currentKey={callSort.key} direction={callSort.direction} onSort={toggleCallSort} />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((call) => (
                    <tr key={call.id} className={call.isError ? styles.errorRow : undefined}>
                      <td className={styles.numeric}>
                        {call.line}
                        {call.resumeLine !== null && <span className={styles.resumeLine}> → {call.resumeLine}</span>}
                      </td>
                      <td className={styles.mono}>{call.pid ?? '—'}</td>
                      <td className={styles.mono}>
                        {call.syscall}
                        {call.resumed && <span className={styles.resumeBadge}>resumed</span>}
                      </td>
                      <td className={`${styles.mono} ${styles.numeric}`}>{call.returnValue}</td>
                      <td className={`${styles.mono}${call.errno ? styles.errorText : ''}`}>{call.errno ?? '—'}</td>
                      <td className={styles.numeric}>{formatMs(call.durationMs)}</td>
                      <td className={styles.mono}>{call.timestamp ?? '—'}</td>
                      <td>{call.isError ? <span className={styles.errorText}>错误</span> : '成功'}</td>
                    </tr>
                  ))}
                  {pageRows.length === 0 && (
                    <tr><td colSpan={8} className={styles.emptyCell}>没有符合当前筛选条件的已完成调用</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {sortedCalls.length > CALL_PAGE_SIZE && (
              <nav className={styles.pagination} aria-label="调用明细分页">
                <Button size="small" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button>
                <span>第 {currentPage} / {pageCount} 页，每页 {CALL_PAGE_SIZE} 条</span>
                <Button size="small" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</Button>
              </nav>
            )}
            <p className={styles.muted}>此处仅显示当前页；JSON / CSV 导出包含全部 {result.calls.length} 条已完成调用，不受筛选、排序或分页影响。</p>
          </Card>

          <Card title="聚合统计" size="small">
            <AggregateTable
              title="按 syscall"
              rows={sortedSyscalls}
              sortKey={aggregateSort.key}
              direction={aggregateSort.direction}
              onSort={toggleAggregateSort}
            />
            <AggregateTable
              title="按 PID"
              rows={sortedPids}
              sortKey={aggregateSort.key}
              direction={aggregateSort.direction}
              onSort={toggleAggregateSort}
            />
            <section className={styles.tableSection} aria-labelledby="errno-summary-title">
              <div className={styles.sectionHeading}>
                <h3 id="errno-summary-title">按 errno</h3>
                <span className={styles.muted}>仅统计带显式 errno 的调用，共 {result.errno.length} 种，此处最多预览 50 种</span>
              </div>
              <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="errno 汇总表格，可横向滚动">
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <SortableTh label="Errno" sortKey="name" currentKey={aggregateSort.key} direction={aggregateSort.direction} onSort={toggleAggregateSort} />
                      <SortableTh label="调用" sortKey="callCount" currentKey={aggregateSort.key} direction={aggregateSort.direction} onSort={toggleAggregateSort} numeric />
                      <SortableTh label="错误" sortKey="errorCount" currentKey={aggregateSort.key} direction={aggregateSort.direction} onSort={toggleAggregateSort} numeric />
                      <SortableTh label="已知总耗时" sortKey="totalDurationMs" currentKey={aggregateSort.key} direction={aggregateSort.direction} onSort={toggleAggregateSort} numeric />
                      <SortableTh label="最大耗时" sortKey="maxDurationMs" currentKey={aggregateSort.key} direction={aggregateSort.direction} onSort={toggleAggregateSort} numeric />
                      <th scope="col">syscall 分布</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedErrnos.slice(0, 50).map((item) => (
                      <tr key={item.errno}>
                        <td className={`${styles.mono} ${styles.errorText}`}>{item.errno}</td>
                        <td className={styles.numeric}>{item.callCount}</td>
                        <td className={styles.numeric}>{item.errorCount}</td>
                        <td className={styles.numeric} title={`${item.durationCount} 个已知耗时样本`}>
                          {formatDurationWithCount(item.totalDurationMs, item.durationCount)}
                        </td>
                        <td className={styles.numeric}>{formatMs(item.maxDurationMs)}</td>
                        <td className={styles.mono}>{item.syscallCounts.map((syscall) => `${syscall.key} ×${syscall.count}`).join(', ')}</td>
                      </tr>
                    ))}
                    {result.errno.length === 0 && <tr><td colSpan={6} className={styles.emptyCell}>未出现显式 errno</td></tr>}
                  </tbody>
                </table>
              </div>
              {result.errno.length > 50 && <p className={styles.muted}>完整 errno 汇总请使用 JSON 或 CSV 导出。</p>}
            </section>
            <AggregateTable
              title="按返回值"
              rows={sortedReturnValues}
              sortKey={aggregateSort.key}
              direction={aggregateSort.direction}
              onSort={toggleAggregateSort}
            />
          </Card>

          <Card title={`解析诊断（${result.diagnostics.length}）`} size="small">
            {result.diagnostics.length === 0 ? (
              <p className={styles.muted}>未发现未完成、无法解析或字段异常记录。</p>
            ) : (
              <>
                <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="解析诊断表格，可横向滚动">
                  <table className={styles.table}>
                    <thead><tr><th scope="col">原始行号</th><th scope="col">PID</th><th scope="col">Syscall</th><th scope="col">类型</th><th scope="col">说明</th></tr></thead>
                    <tbody>
                      {result.diagnostics.slice(0, DIAGNOSTIC_PREVIEW_LIMIT).map((item) => (
                        <tr key={`${item.line}-${item.code}`}>
                          <td className={styles.numeric}>{item.line}</td>
                          <td className={styles.mono}>{item.pid ?? '—'}</td>
                          <td className={styles.mono}>{item.syscall ?? '—'}</td>
                          <td><span className={styles.diagnosticBadge}>{CODE_LABELS[item.code] ?? item.code}</span></td>
                          <td>{item.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {result.diagnostics.length > DIAGNOSTIC_PREVIEW_LIMIT && (
                  <p className={styles.muted}>此处仅显示前 {DIAGNOSTIC_PREVIEW_LIMIT} 条；完整诊断请导出 JSON 或 CSV。</p>
                )}
              </>
            )}
            {result.events.length > 0 && (
              <details className={styles.events}>
                <summary>查看退出、信号与进程事件（{result.events.length}）</summary>
                <ul>
                  {result.events.slice(0, 50).map((event) => (
                    <li key={`${event.line}-${event.kind}`} className={styles.mono}>
                      行 {event.line} · PID {event.pid ?? '—'} · {event.kind}
                      {event.exitCode !== null ? ` · exit ${event.exitCode}` : ''}
                      {event.signal ? ` · ${event.signal}` : ''}
                      {event.action ? ` · ${event.action}` : ''}
                    </li>
                  ))}
                </ul>
                {result.events.length > 50 && <p className={styles.muted}>仅预览前 50 条，完整事件见导出。</p>}
              </details>
            )}
          </Card>

          <p className={styles.limitations}>
            限制：resumed 行没有唯一调用 ID，因此按“同 PID + 同 syscall + 先进先出”配对；缺 PID 的交错调用可能无法唯一还原。
            时间戳仅保留可确定的信息，不跨日推算；总/平均耗时只统计显式耗时样本，不根据起止时间补算。
          </p>
        </>
      )}

      {!result.rejected && result.status === 'empty' && (
        <Card><p className={styles.muted}>输入为空或只有空白行。粘贴日志或载入示例后开始分析。</p></Card>
      )}
      {!result.rejected && result.status === 'no-calls' && result.stats.diagnostics === 0 && (
        <Alert type="info" showIcon message="尚未识别到 syscall 调用" description="请确认粘贴的是 strace 文本输出；其他跟踪器格式、纯参数片段或只有元信息的内容不会生成调用统计。" />
      )}
    </div>
  );
};

export default StraceLogSummary;
