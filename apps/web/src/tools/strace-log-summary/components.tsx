import React from 'react';
import type { AggregateSortKey, CallAggregate, SortDirection } from './utils/types';
import styles from './index.module.css';

export function formatMs(value: number | null): string {
  if (value === null) return '未知';
  if (value >= 10_000) return `${(value / 1000).toFixed(2)} s`;
  if (value >= 100) return `${value.toFixed(1)} ms`;
  return `${value.toFixed(3)} ms`;
}

export function formatDurationWithCount(value: number | null, count: number): string {
  if (value === null) return '未知';
  const formatted = formatMs(value);
  return count > 0 ? `${formatted} (${count} 个样本)` : formatted;
}

export function formatRate(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function StatCard({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'error' | 'warning' }): React.JSX.Element {
  return (
    <div className={styles.statCard}>
      <div className={`${styles.statValue}${tone === 'error' ? styles.errorValue : ''}${tone === 'warning' ? styles.warningValue : ''}`}>
        {value}
      </div>
      <div className={styles.statLabel}>{label}</div>
    </div>
  );
}

interface SortableThProps<K extends string> {
  label: string;
  sortKey: K;
  currentKey: K;
  direction: SortDirection;
  onSort: (key: K) => void;
  numeric?: boolean;
  className?: string;
}

export function SortableTh<K extends string>({
  label,
  sortKey,
  currentKey,
  direction,
  onSort,
  numeric = false,
  className,
}: SortableThProps<K>): React.JSX.Element {
  const active = currentKey === sortKey;
  const ariaSort = active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`${numeric ? styles.numeric : ''}${className ? ` ${className}` : ''}`}
    >
      <button
        type="button"
        className={`${styles.sortButton}${active ? styles.sortActive : ''}`}
        onClick={() => onSort(sortKey)}
        aria-label={`按${label}${active && direction === 'asc' ? '降序' : '升序'}排序`}
      >
        {label}
        <span aria-hidden="true" className={styles.sortIndicator}>
          {active ? (direction === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );
}

interface AggregateTableProps {
  title: string;
  rows: CallAggregate[];
  sortKey: AggregateSortKey;
  direction: SortDirection;
  onSort: (key: AggregateSortKey) => void;
  visibleLimit?: number;
}

export function AggregateTable({
  title,
  rows,
  sortKey,
  direction,
  onSort,
  visibleLimit = 50,
}: AggregateTableProps): React.JSX.Element {
  const visibleRows = rows.slice(0, visibleLimit);
  return (
    <section className={styles.tableSection} aria-labelledby={`aggregate-${title}`}>
      <div className={styles.sectionHeading}>
        <h3 id={`aggregate-${title}`}>{title}</h3>
        <span className={styles.muted}>
          共 {rows.length} 项{rows.length > visibleRows.length ? `，此处显示前 ${visibleRows.length} 项` : ''}
        </span>
      </div>
      <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={`${title}表格，可横向滚动`}>
        <table className={styles.table}>
          <caption className={styles.srOnly}>{title}，点击列标题排序</caption>
          <thead>
            <tr>
              <SortableTh label="名称" sortKey="name" currentKey={sortKey} direction={direction} onSort={onSort} />
              <SortableTh label="调用" sortKey="callCount" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <SortableTh label="错误" sortKey="errorCount" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <SortableTh label="错误率" sortKey="errorRate" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <SortableTh label="已知总耗时" sortKey="totalDurationMs" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <SortableTh label="平均耗时" sortKey="averageDurationMs" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <SortableTh label="最大耗时" sortKey="maxDurationMs" currentKey={sortKey} direction={direction} onSort={onSort} numeric />
              <th scope="col" className={styles.numeric}>errno 分布</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.name}>
                <td className={styles.mono}>{row.name}</td>
                <td className={styles.numeric}>{row.callCount}</td>
                <td className={`${styles.numeric}${row.errorCount > 0 ? styles.errorText : ''}`}>{row.errorCount}</td>
                <td className={styles.numeric}>{formatRate(row.errorRate)}</td>
                <td className={styles.numeric} title={`${row.durationCount} 个已知耗时样本`}>
                  {formatDurationWithCount(row.totalDurationMs, row.durationCount)}
                </td>
                <td className={styles.numeric}>{formatMs(row.averageDurationMs)}</td>
                <td className={styles.numeric}>{formatMs(row.maxDurationMs)}</td>
                <td className={styles.mono}>
                  {row.errnoCounts.length > 0
                    ? row.errnoCounts.map((item) => `${item.key} ×${item.count}`).join(', ')
                    : '—'}
                </td>
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr><td colSpan={8} className={styles.emptyCell}>暂无已完成调用</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > visibleRows.length && <p className={styles.muted}>完整 {rows.length} 项请使用 JSON 或 CSV 导出。</p>}
    </section>
  );
}
