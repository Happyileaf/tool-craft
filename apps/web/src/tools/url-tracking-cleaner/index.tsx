'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Trash2,
} from 'lucide-react';
import { copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_TRACKING_KEYS,
  DEFAULT_TRACKING_PREFIXES,
  OPTIONAL_REF_KEYS,
  SAMPLE_URLS,
} from './constants';
import { cleanUrls, resultsToText, toCsv } from './utils/cleaner';

const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700';
const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50';

interface UrlTrackingCleanerProps {
  defaultInput?: string;
}

/**
 * 批量 URL 跟踪参数清理器：逐行解析绝对 URL，按内置及自定义规则移除
 * 查询参数与可选的 fragment 参数，并展示每行差异、错误及 CSV 导出。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选的默认 URL 列表
 * @returns URL 清理工具界面
 */
export default function UrlTrackingCleaner({ defaultInput }: UrlTrackingCleanerProps) {
  const [input, setInput] = useState(defaultInput ?? '');
  const [customKeys, setCustomKeys] = useState('');
  const [customPrefixes, setCustomPrefixes] = useState('');
  const [includeRef, setIncludeRef] = useState(false);
  const [cleanFragment, setCleanFragment] = useState(false);
  const [deduplicate, setDeduplicate] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const result = useMemo(
    () =>
      cleanUrls(input, {
        exactKeys: customKeys,
        prefixes: customPrefixes,
        includeRef,
        cleanFragment,
        deduplicate,
      }),
    [input, customKeys, customPrefixes, includeRef, cleanFragment, deduplicate],
  );

  const outputText = useMemo(() => resultsToText(result.rows), [result.rows]);
  const csv = useMemo(() => toCsv(result.rows), [result.rows]);

  async function handleCopy() {
    if (!outputText) return;
    try {
      await copyToClipboard(outputText);
      setCopyStatus('success');
    } catch {
      setCopyStatus('error');
    }
    window.setTimeout(() => setCopyStatus('idle'), 2000);
  }

  function handleDownloadCsv() {
    if (!csv) return;
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = 'cleaned-urls.csv';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }

  function handleClear() {
    setInput('');
    setCopyStatus('idle');
  }

  return (
    <div className="flex flex-col gap-4 text-slate-800 dark:text-slate-200">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div>
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              清理规则
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              匹配不区分大小写；非跟踪参数、重复键及原始顺序均会保留。
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
            纯本地处理，不发起网络请求
          </span>
        </div>

        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-slate-500 dark:text-slate-400">默认清理</span>
            {DEFAULT_TRACKING_PREFIXES.map((prefix) => (
              <code
                key={prefix}
                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {prefix}*
              </code>
            ))}
            {DEFAULT_TRACKING_KEYS.map((key) => (
              <code
                key={key}
                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {key}
              </code>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                自定义精确 key
              </span>
              <textarea
                value={customKeys}
                onChange={(event) => setCustomKeys(event.target.value)}
                placeholder="例如 cmpid, custom_key（逗号或换行分隔）"
                spellCheck={false}
                rows={2}
                className="resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-200 dark:placeholder:text-slate-500"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                自定义前缀
              </span>
              <textarea
                value={customPrefixes}
                onChange={(event) => setCustomPrefixes(event.target.value)}
                placeholder="例如 pk_, mtm_（逗号或换行分隔）"
                spellCheck={false}
                rows={2}
                className="resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-200 dark:placeholder:text-slate-500"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2.5 text-xs text-slate-600 dark:text-slate-300 sm:flex-row sm:flex-wrap sm:gap-x-6">
            <label className="flex cursor-pointer items-start gap-2">
              <input
                type="checkbox"
                checked={includeRef}
                onChange={(event) => setIncludeRef(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
              />
              <span>
                同时清理{' '}
                {OPTIONAL_REF_KEYS.map((key) => (
                  <code key={key} className="font-mono text-[11px]">
                    {key}{' '}
                  </code>
                ))}
                <span className="text-slate-400 dark:text-slate-500">
                  （可能有业务来源语义）
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={cleanFragment}
                onChange={(event) => setCleanFragment(event.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              <span>清理 fragment 中的跟踪参数</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={deduplicate}
                onChange={(event) => setDeduplicate(event.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-600"
              />
              <span>清理后结果去重（保留首次出现）</span>
            </label>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <label
            htmlFor="url-tracking-input"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            URL 列表
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => setInput(SAMPLE_URLS.join('\n'))}
            >
              载入示例
            </button>
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={handleClear}
              disabled={input === ''}
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
          </div>
        </div>
        <textarea
          id="url-tracking-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={'每行粘贴一个绝对 URL，例如：\nhttps://example.com/article?utm_source=newsletter&id=42'}
          spellCheck={false}
          className="min-h-[180px] w-full resize-y bg-transparent px-4 py-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-0 dark:text-slate-200 dark:placeholder:text-slate-500 sm:text-sm"
        />
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] text-slate-400 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-500">
          <span>每行一个 URL，空行自动跳过；支持 http、https 等绝对地址。</span>
          <span className="shrink-0">非空 {result.totalCount} 行</span>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            逐项清理结果
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={handleCopy}
              disabled={!outputText}
            >
              {copyStatus === 'success' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copyStatus === 'success' ? '已复制' : '复制全部有效结果'}
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              onClick={handleDownloadCsv}
              disabled={!csv}
            >
              <Download className="h-3.5 w-3.5" />
              下载 CSV
            </button>
          </div>
        </div>

        {result.totalCount > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-slate-100 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>共 {result.totalCount} 行</span>
            <span className="text-emerald-600 dark:text-emerald-400">
              有效输出 {result.validCount} 行
            </span>
            <span className={result.errorCount > 0 ? 'text-rose-600 dark:text-rose-400' : ''}>
              错误 {result.errorCount} 行
            </span>
            <span>移除参数 {result.removedCount} 项</span>
            {deduplicate && result.duplicateCount > 0 && (
              <span>跳过重复 {result.duplicateCount} 行</span>
            )}
          </div>
        )}

        {copyStatus === 'error' && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-400">
            复制失败，请手动选择清理后的 URL 进行复制。
          </div>
        )}

        {result.rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <FileText className="h-8 w-8 text-slate-300 dark:text-slate-700" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {input.trim() === '' ? '还没有输入 URL' : '没有可处理的非空行'}
            </p>
            <p className="max-w-md text-xs leading-relaxed text-slate-400 dark:text-slate-500">
              在上方每行粘贴一个链接，清理后的地址、移除项和错误会在这里逐行显示。
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-slate-100 dark:divide-slate-800">
            {result.rows.map((row) => (
              <li key={row.lineNumber} className="flex flex-col gap-2 px-4 py-3">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    第 {row.lineNumber} 行
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      原始 URL
                    </span>
                    <p className="break-all font-mono text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {row.original}
                    </p>
                  </div>
                </div>

                {row.ok ? (
                  <div className="ml-0 flex items-start gap-2 sm:ml-14">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                          清理后
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          {row.removed.length === 0
                            ? '未发现匹配参数'
                            : `移除 ${row.removed.length} 项`}
                        </span>
                      </div>
                      <p className="break-all font-mono text-xs leading-relaxed text-emerald-700 dark:text-emerald-300">
                        {row.cleanedUrl}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="ml-0 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-950/30 dark:text-rose-400 sm:ml-14">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-all">{row.error}</span>
                  </div>
                )}

                {row.removed.length > 0 && (
                  <div className="ml-0 flex flex-col gap-1.5 sm:ml-14">
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      已移除参数（键 / 值）
                    </span>
                    <ul className="flex flex-wrap gap-1.5">
                      {row.removed.map((item, index) => (
                        <li
                          key={`${item.location}-${item.key}-${index}`}
                          className="max-w-full break-all rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
                          title={item.location === 'fragment' ? '来自 fragment' : '来自查询字符串'}
                        >
                          {item.location === 'fragment' && (
                            <span className="mr-1 text-[9px] uppercase text-slate-400">hash</span>
                          )}
                          {item.key}={item.value}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}

        {result.rows.length > 0 && (
          <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] leading-relaxed text-slate-400 dark:border-slate-800 dark:bg-slate-800/30 dark:text-slate-500">
            CSV 包含原始 URL、清理后 URL、移除参数与错误四列；失败行会保留在导出结果中。
          </div>
        )}
      </section>
    </div>
  );
}
