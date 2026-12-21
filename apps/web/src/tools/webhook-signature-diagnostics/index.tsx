'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clipboard,
  Clock3,
  Copy,
  FlaskConical,
  KeyRound,
  MinusCircle,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { cn, copyToClipboard } from '@/lib/utils';
import {
  DEFAULT_CLOCK_TOLERANCE_SECONDS,
  PLATFORM_OPTIONS,
  SAMPLE_NOW_SECONDS,
  createSampleInput,
} from './constants';
import {
  buildReportJson,
  buildReportText,
  diagnoseWebhook,
  type DiagnosticReport,
  type DiagnosticStage,
  type DiagnosticStatus,
  type OverallDiagnosis,
  type WebhookPlatform,
} from './utils/diagnostics';

interface FormState {
  platform: WebhookPlatform;
  signatureHeader: string;
  timestamp: string;
  body: string;
  secret: string;
  clockTolerance: string;
  now: string;
}

const INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500';
const LABEL_CLASS = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200';
const HELP_CLASS = 'mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400';

const STATUS_META: Record<
  DiagnosticStatus,
  { label: string; className: string; Icon: typeof CheckCircle2 }
> = {
  pass: {
    label: '通过',
    className: 'text-emerald-600 dark:text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    label: '警告',
    className: 'text-amber-600 dark:text-amber-400',
    Icon: AlertCircle,
  },
  error: {
    label: '错误',
    className: 'text-rose-600 dark:text-rose-400',
    Icon: XCircle,
  },
  skip: {
    label: '跳过',
    className: 'text-slate-400 dark:text-slate-500',
    Icon: MinusCircle,
  },
};

const OVERALL_STYLES: Record<OverallDiagnosis, string> = {
  success:
    'border-emerald-200 bg-emerald-50/80 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100',
  warning:
    'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100',
  mismatch:
    'border-rose-200 bg-rose-50/90 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100',
  'format-error':
    'border-orange-200 bg-orange-50/90 text-orange-950 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-100',
  'timestamp-error':
    'border-orange-200 bg-orange-50/90 text-orange-950 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-100',
  incomplete:
    'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
  error:
    'border-rose-200 bg-rose-50/90 text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100',
};

function toFormState(input: ReturnType<typeof createSampleInput>): FormState {
  return {
    platform: input.platform,
    signatureHeader: input.signatureHeader,
    timestamp: input.timestamp == null ? '' : String(input.timestamp),
    body: input.body,
    secret: input.secret,
    clockTolerance: String(input.clockToleranceSeconds),
    now: String(input.now),
  };
}

function createEmptyForm(platform: WebhookPlatform): FormState {
  return {
    platform,
    signatureHeader: '',
    timestamp: '',
    body: '',
    secret: '',
    clockTolerance: String(DEFAULT_CLOCK_TOLERANCE_SECONDS),
    now: '',
  };
}

function StageRow({ item }: { item: DiagnosticStage }) {
  const meta = STATUS_META[item.status];
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      <div className="flex flex-col items-center">
        <meta.Icon className={cn('mt-0.5 h-5 w-5 shrink-0', meta.className)} aria-hidden="true" />
        <span className="mt-1 w-px flex-1 bg-slate-200 last:hidden dark:bg-slate-800" />
      </div>
      <div className="min-w-0 flex-1 pb-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {item.title}
          </h3>
          <span className={cn('text-[11px] font-medium', meta.className)}>{meta.label}</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
          {item.summary}
        </p>
        {item.details.length > 0 && (
          <ul className="mt-1.5 space-y-1.5">
            {item.details.map((detail, index) => (
              <li
                key={`${item.id}-detail-${index}`}
                className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs leading-5 text-slate-500 dark:bg-slate-950/50 dark:text-slate-400"
              >
                {detail}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function WebhookSignatureDiagnostics() {
  const [form, setForm] = useState<FormState>(() =>
    toFormState(createSampleInput('github')),
  );
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [computeError, setComputeError] = useState('');
  const [copyMessage, setCopyMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    const tolerance =
      form.clockTolerance.trim() === '' ? Number.NaN : Number(form.clockTolerance);
    const now = form.now.trim() === '' ? undefined : Number(form.now);

    diagnoseWebhook({
      platform: form.platform,
      signatureHeader: form.signatureHeader,
      timestamp: form.timestamp,
      body: form.body,
      secret: form.secret,
      clockToleranceSeconds: tolerance,
      now,
    })
      .then((nextReport) => {
        if (cancelled) return;
        setReport(nextReport);
        setComputeError('');
      })
      .catch(() => {
        if (cancelled) return;
        setComputeError('诊断未能完成，请检查浏览器的 Web Crypto 支持后重试。');
      });

    return () => {
      cancelled = true;
    };
  }, [form]);

  useEffect(() => {
    if (!copyMessage) return;
    const timer = window.setTimeout(() => setCopyMessage(''), 2600);
    return () => window.clearTimeout(timer);
  }, [copyMessage]);

  const platformOption = PLATFORM_OPTIONS.find((item) => item.value === form.platform)!;
  const timestampRequired = form.platform === 'slack';

  function updateForm(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }));
    setCopyMessage('');
  }

  function handlePlatformChange(platform: WebhookPlatform) {
    if (platform === form.platform) return;
    setForm((current) => ({
      ...current,
      platform,
      signatureHeader: '',
      timestamp: '',
    }));
    setCopyMessage('');
  }

  async function handleCopy(text: string, successMessage: string) {
    try {
      await copyToClipboard(text);
      setCopyMessage(successMessage);
    } catch {
      setCopyMessage('复制失败，请选择文本后手动复制。');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-cyan-200/70 bg-cyan-50/70 px-4 py-3 text-sm leading-6 text-cyan-950 dark:border-cyan-900/70 dark:bg-cyan-950/20 dark:text-cyan-100 sm:flex-row sm:items-center">
        <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-400" />
        <p>
          HMAC 全部在当前浏览器主线程计算，不发网络请求、不写本地存储。secret
          以密码框输入，不进入诊断报告或导出内容。
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                原始请求与密钥
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                请从服务端收到的原始 HTTP 请求中复制，不要使用格式化后的 JSON。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForm(createEmptyForm(form.platform))}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <span className={LABEL_CLASS}>平台</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950/70">
                {PLATFORM_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={form.platform === option.value}
                    onClick={() => handlePlatformChange(option.value)}
                    className={cn(
                      'rounded-md px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500',
                      form.platform === option.value
                        ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-200 p-2.5 dark:border-slate-700">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                <FlaskConical className="h-3.5 w-3.5" />
                测试示例
              </span>
              <button
                type="button"
                onClick={() => setForm(toFormState(createSampleInput(form.platform)))}
                className="rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                填入匹配示例
              </button>
              <button
                type="button"
                onClick={() => setForm(toFormState(createSampleInput(form.platform, true)))}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-amber-700 transition hover:bg-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300 dark:hover:bg-amber-950/40"
              >
                过期但匹配示例
              </button>
              <span className="w-full text-[11px] leading-4 text-slate-400 dark:text-slate-500">
                仅使用虚构测试 secret，并把诊断时间固定为 {SAMPLE_NOW_SECONDS}（Unix 秒）。
              </span>
            </div>

            <div>
              <label htmlFor="signature-header" className={LABEL_CLASS}>
                {platformOption.header}
                <span className="ml-1 text-rose-500">*</span>
              </label>
              <textarea
                id="signature-header"
                value={form.signatureHeader}
                onChange={(event) => updateForm({ signatureHeader: event.target.value })}
                placeholder={
                  form.platform === 'stripe'
                    ? 't=1767225600,v1=…,v1=…'
                    : `${platformOption.scheme}<64 位小写 hex>`
                }
                rows={3}
                spellCheck={false}
                autoComplete="off"
                className={cn(INPUT_CLASS, 'resize-y font-mono text-xs leading-5')}
              />
              <p className={HELP_CLASS}>
                粘贴完整 header value 即可，也可附带 {platformOption.header}: 名称；不要一次粘贴多个请求头。
              </p>
            </div>

            <div>
              <label htmlFor="timestamp" className={LABEL_CLASS}>
                {platformOption.timestampLabel}
                {timestampRequired && <span className="ml-1 text-rose-500">*</span>}
              </label>
              <input
                id="timestamp"
                value={form.timestamp}
                onChange={(event) => updateForm({ timestamp: event.target.value })}
                placeholder={
                  form.platform === 'stripe'
                    ? '通常留空，使用头部 t'
                    : '例如 1767225600（Unix 秒）'
                }
                inputMode="numeric"
                spellCheck={false}
                className={cn(INPUT_CLASS, 'font-mono')}
              />
              {form.platform === 'stripe' && (
                <p className={HELP_CLASS}>
                  签名原文只使用 Stripe 头部的 t；这里仅用于发现复制不一致，不提供 t 时仍可诊断。
                </p>
              )}
            </div>

            <div>
              <label htmlFor="raw-body" className={LABEL_CLASS}>
                原始请求体文本
              </label>
              <textarea
                id="raw-body"
                value={form.body}
                onChange={(event) => updateForm({ body: event.target.value })}
                placeholder="空 body 可直接留空；空格、换行和 Unicode 都会原样参与计算"
                rows={8}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className={cn(INPUT_CLASS, 'resize-y font-mono text-xs leading-5')}
              />
              <p className={HELP_CLASS}>
                核心计算不做 JSON parse、格式化、字符规范化或首尾 trim；但浏览器文本框可能把 CRLF 规范化为 LF。若框架已消费 body、代理重写内容或字符编码发生变化，这里的文本也可能与实际签名字节不同。
              </p>
            </div>

            <div>
              <label htmlFor="webhook-secret" className={LABEL_CLASS}>
                HMAC secret
                <span className="ml-1 text-rose-500">*</span>
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="webhook-secret"
                  type="password"
                  value={form.secret}
                  onChange={(event) => updateForm({ secret: event.target.value })}
                  placeholder="粘贴当前环境的签名密钥"
                  autoComplete="new-password"
                  spellCheck={false}
                  className={cn(INPUT_CLASS, 'pl-9 font-mono')}
                />
              </div>
              <p className={HELP_CLASS}>
                按原始 UTF-8 文本使用，不会自动去除首尾空白或进行 hex/base64 解码；请勿使用真实生产 secret 做演示。
              </p>
            </div>

            <div className="grid gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/40 sm:grid-cols-2">
              <div>
                <label htmlFor="clock-tolerance" className={LABEL_CLASS}>
                  允许时钟偏差（秒）
                </label>
                <input
                  id="clock-tolerance"
                  type="number"
                  min="0"
                  step="1"
                  value={form.clockTolerance}
                  onChange={(event) => updateForm({ clockTolerance: event.target.value })}
                  className={cn(INPUT_CLASS, 'font-mono')}
                />
              </div>
              <div>
                <label htmlFor="diagnosis-now" className={LABEL_CLASS}>
                  诊断当前时间（Unix 秒，可覆盖）
                </label>
                <div className="flex gap-2">
                  <input
                    id="diagnosis-now"
                    value={form.now}
                    onChange={(event) => updateForm({ now: event.target.value })}
                    placeholder="留空使用实际当前时间"
                    inputMode="numeric"
                    spellCheck={false}
                    className={cn(INPUT_CLASS, 'min-w-0 flex-1 font-mono')}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateForm({ now: String(Math.floor(Date.now() / 1000)) })
                    }
                    className="shrink-0 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-slate-600 transition hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    设为当前
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="min-w-0 space-y-4 xl:sticky xl:top-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  诊断结果
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  修改输入后自动重新计算
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!report}
                  onClick={() => report && void handleCopy(buildReportJson(report), '已复制 JSON 诊断报告')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Clipboard className="h-3.5 w-3.5" />
                  复制 JSON
                </button>
                <button
                  type="button"
                  disabled={!report}
                  onClick={() => report && void handleCopy(buildReportText(report), '已复制文本诊断报告')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制文本
                </button>
              </div>
            </div>

            <div role="status" aria-live="polite" className="min-h-5 text-xs text-cyan-700 dark:text-cyan-300">
              {copyMessage}
            </div>

            {computeError && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                {computeError}
              </div>
            )}

            {!report && !computeError && (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                <Clock3 className="h-4 w-4 animate-pulse" />
                正在计算签名与诊断阶段…
              </div>
            )}

            {report && (
              <div className="space-y-5">
                <div className={cn('rounded-xl border p-4', OVERALL_STYLES[report.overall])}>
                  <div className="flex items-start gap-3">
                    {report.signatureMatched ? (
                      <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-6 w-6 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold leading-6">{report.headline}</h3>
                      <p className="mt-1.5 text-xs leading-5 opacity-80">
                        {report.recommendation}
                      </p>
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">签名比较</dt>
                    <dd className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {report.expectedSignature === null
                        ? '未计算'
                        : report.signatureMatched
                          ? `${report.matchCount} 个匹配`
                          : '不匹配'}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">时间戳</dt>
                    <dd className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {report.timestamp.fresh === null
                        ? report.timestamp.value === null
                          ? '未提供/无效'
                          : '未判定'
                        : report.timestamp.fresh
                          ? '偏差内'
                          : '超出偏差'}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">原始 body</dt>
                    <dd className="mt-1 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {report.body.utf8Bytes} B
                      {report.body.isEmpty ? ' · 空' : report.body.isBlank ? ' · 空白' : ''}
                    </dd>
                  </div>
                </dl>

                <ol className="space-y-0 border-l border-slate-100 pl-4 dark:border-slate-800">
                  {report.stages.map((item) => (
                    <StageRow key={item.id} item={item} />
                  ))}
                </ol>

                <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-500 dark:bg-slate-950/50 dark:text-slate-400">
                  {report.disclaimer}
                </p>
              </div>
            )}
          </div>

          {report && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <ChevronRight className="h-4 w-4 text-cyan-600" />
                    待复制的 signed payload
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                    用于逐字节核对签名原文；复制不会添加引号、换行或格式化。
                  </p>
                </div>
                <button
                  type="button"
                  disabled={report.signedPayload === null}
                  onClick={() =>
                    report.signedPayload !== null &&
                    void handleCopy(report.signedPayload, '已复制 signed payload；分享前请检查请求体内容')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-cyan-600 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                >
                  {copyMessage.startsWith('已复制 signed') ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  复制 payload
                </button>
              </div>
              {report.signedPayload === null ? (
                <p className="mt-3 rounded-lg border border-dashed border-slate-200 px-3 py-4 text-xs text-slate-400 dark:border-slate-700">
                  当前缺少可构造 payload 的必需时间戳或输入。
                </p>
              ) : (
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-200">
                  {report.signedPayload.length === 0
                    ? '（空字符串；实际复制内容为 0 字节）'
                    : report.signedPayload}
                </pre>
              )}
              <p className="mt-2 text-[11px] leading-5 text-amber-600 dark:text-amber-400">
                payload 可能含敏感请求体。此区域仅供你手动复制；JSON/文本报告不会自动包含它，也不会包含 secret 或原始签名头。
              </p>
              {report.expectedSignature && (
                <div className="mt-3">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    计算得到的 HMAC-SHA-256
                  </span>
                  <code className="mt-1 block break-all rounded-md bg-slate-50 px-2.5 py-2 font-mono text-[11px] leading-5 text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
                    {report.expectedSignature}
                  </code>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-6 text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 sm:p-5">
            <h2 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
              为什么“看起来一样”仍然验签失败？
            </h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>框架的 JSON parser/body parser 已消费或重新序列化请求体，空白、字段顺序、Unicode 或末尾换行发生变化。</li>
              <li>反向代理、网关或字符编码转换改变了原始字节；应以服务端实际用于 HMAC 的 raw body 为准。</li>
              <li>Stripe 的 t、Slack 的 X-Slack-Request-Timestamp 与签名时不一致，或误把毫秒时间戳当作秒。</li>
              <li>使用了其他环境的 secret、遗漏 whsec_ 等前缀、误复制 secret 首尾空白，或把密钥当成 hex/base64 解码。</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

export default WebhookSignatureDiagnostics;
