'use client';

import React from 'react';
import type { ToolComponentProps } from '../loaders';
import { AlertCircle, CheckCircle2, RotateCcw, Zap } from 'lucide-react';
import {
  DEFAULT_FORM_VALUES,
  DROP_PERCENT_PRESETS,
  MATERIAL_OPTIONS,
  MODE_OPTIONS,
  STANDARD_AWG_SIZES,
  SYSTEM_OPTIONS,
  TEMPERATURE_OPTIONS,
} from './constants';
import {
  calculateMaximumLength,
  calculateMinimumArea,
  calculateVoltageDrop,
  type CalculationMode,
  type CircuitInputs,
  type ConductorMaterial,
  type PhaseSystem,
  type VoltageFieldErrors,
  type WorkingTemperature,
} from './utils/voltage';

type FormState = typeof DEFAULT_FORM_VALUES;

interface NumberFieldProps {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
}

const inputClassName =
  'w-full rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2.5 font-mono text-sm text-slate-100 outline-none transition placeholder:text-slate-600 hover:border-slate-600 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/15';

const selectClassName =
  'w-full appearance-none rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-sm text-slate-100 outline-none transition hover:border-slate-600 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/15';

/** 文本输入可保留并提示非法字符，避免浏览器静默清空 NumberInput */
function parseNumeric(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) {
    return Number.NaN;
  }
  return Number(value);
}

function formatNumber(value: number, maximumFractionDigits = 4): string {
  if (!Number.isFinite(value)) return '—';
  if (Object.is(value, -0) || value === 0) return '0';
  const absolute = Math.abs(value);
  if (absolute >= 1e9 || absolute < 1e-5) return value.toExponential(4);
  return value.toLocaleString('zh-CN', { maximumFractionDigits });
}

const NumberField: React.FC<NumberFieldProps> = ({
  label,
  unit,
  value,
  onChange,
  error,
  placeholder,
}) => {
  const id = React.useId();
  const errorId = `${id}-error`;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-slate-400">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={`${inputClassName} ${unit ? 'pr-14' : ''} ${
            error ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-400/10' : ''
          }`}
        />
        {unit ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-500">
            {unit}
          </span>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs leading-5 text-rose-400">
          {error}
        </p>
      ) : null}
    </div>
  );
};

interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string; label: string }>;
  error?: string;
}

const SelectField: React.FC<SelectFieldProps> = ({
  label,
  value,
  onChange,
  options,
  error,
}) => {
  const id = React.useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-slate-400">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        className={`${selectClassName} ${error ? 'border-rose-500/70' : ''}`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-slate-900">
            {option.label}
          </option>
        ))}
      </select>
      {error ? <p className="mt-1.5 text-xs text-rose-400">{error}</p> : null}
    </div>
  );
};

const Metric: React.FC<{
  label: string;
  value: string;
  unit?: string;
  emphasis?: boolean;
}> = ({ label, value, unit, emphasis = false }) => (
  <div
    className={`rounded-xl border p-4 ${
      emphasis
        ? 'border-cyan-400/25 bg-cyan-400/[0.07]'
        : 'border-slate-800 bg-slate-950/45'
    }`}
  >
    <dt className="text-xs text-slate-400">{label}</dt>
    <dd className="mt-2 break-words font-mono text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
      {value}
      {unit ? <span className="ml-1 text-xs font-normal text-slate-400">{unit}</span> : null}
    </dd>
  </div>
);

/** 线缆压降、最小截面与最大单向长度计算器 */
const VoltageDropCalculator: React.FC<ToolComponentProps> = () => {
  const [mode, setMode] = React.useState<CalculationMode>('voltage');
  const [form, setForm] = React.useState<FormState>({ ...DEFAULT_FORM_VALUES });
  const [awgSelection, setAwgSelection] = React.useState('');

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]): void {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  const common: CircuitInputs = {
    system: form.system,
    material: form.material,
    temperature: form.temperature,
    voltageV: parseNumeric(form.voltageV),
    currentA: parseNumeric(form.currentA),
  };
  const lengthM = parseNumeric(form.lengthM);
  const areaMm2 = parseNumeric(form.areaMm2);
  const maxDropPercent = parseNumeric(form.maxDropPercent);

  const result = React.useMemo(() => {
    if (mode === 'area') {
      return calculateMinimumArea({ ...common, lengthM, maxDropPercent });
    }
    if (mode === 'length') {
      return calculateMaximumLength({ ...common, areaMm2, maxDropPercent });
    }
    return calculateVoltageDrop({ ...common, lengthM, areaMm2 });
    // common 每次渲染均重新构造，因此直接依赖原始表单与模式。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, form]);

  const fieldErrors: VoltageFieldErrors = result.ok ? {} : (result.fieldErrors ?? {});
  const activeSystem = SYSTEM_OPTIONS.find((item) => item.value === form.system);
  const activeMaterial = MATERIAL_OPTIONS.find((item) => item.value === form.material);
  const temperatureFactor =
    1 + (activeMaterial?.temperatureAlpha ?? 0) * (form.temperature - 20);
  const activeRho = (activeMaterial?.rho20 ?? 0) * temperatureFactor;
  const formula =
    form.system === 'three'
      ? 'ΔU = √3 · ρ · L · I / S'
      : 'ΔU = 2 · ρ · L · I / S';

  const reset = (): void => {
    setForm({ ...DEFAULT_FORM_VALUES });
    setMode('voltage');
    setAwgSelection('');
  };

  const applyAwg = (value: string): void => {
    setAwgSelection(value);
    if (!value) return;
    const awg = Number(value);
    const size = STANDARD_AWG_SIZES.find((item) => item.awg === awg);
    if (size) {
      updateField('areaMm2', String(Number(size.areaMm2.toFixed(6))));
    }
  };

  return (
    <div className="min-h-full bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <header className="mb-6 flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/[0.07] px-3 py-1 text-[11px] font-medium tracking-wide text-cyan-300">
              <Zap size={13} aria-hidden="true" />
              导体回路 · 单相 / 三相 / DC
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              线缆电压降计算器
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
              估算负载端电压损失，或按允许压降反算最小线径与最大单向敷设长度。
              所有计算均在本地完成。
            </p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 transition hover:border-slate-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
          >
            <RotateCcw size={14} aria-hidden="true" />
            恢复示例
          </button>
        </header>

        <div className="mb-5 grid gap-2 sm:grid-cols-3" role="group" aria-label="计算模式">
          {MODE_OPTIONS.map((option) => {
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(option.value)}
                className={`rounded-xl border px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-cyan-400/30 ${
                  active
                    ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-100'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="mt-1 block text-xs leading-5 opacity-75">
                  {option.description}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 shadow-xl shadow-black/10 sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">输入参数</h2>
              <span className="text-[11px] text-slate-500">长度均按单向计</span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                label="供电相制"
                value={form.system}
                onChange={(value) => updateField('system', value as PhaseSystem)}
                options={SYSTEM_OPTIONS}
                error={fieldErrors.system}
              />
              <SelectField
                label="导体材料"
                value={form.material}
                onChange={(value) => updateField('material', value as ConductorMaterial)}
                options={MATERIAL_OPTIONS}
                error={fieldErrors.material}
              />
              <SelectField
                label="工作温度"
                value={String(form.temperature)}
                onChange={(value) =>
                  updateField('temperature', Number(value) as WorkingTemperature)
                }
                options={TEMPERATURE_OPTIONS.map((item) => ({
                  value: String(item.value),
                  label: item.label,
                }))}
                error={fieldErrors.temperature}
              />
            </div>

            <div className="my-5 h-px bg-slate-800" />

            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField
                label="系统标称电压 U₀"
                unit="V"
                value={form.voltageV}
                onChange={(value) => updateField('voltageV', value)}
                error={fieldErrors.voltageV}
                placeholder="如 24、220、380"
              />
              <NumberField
                label="负载电流 I"
                unit="A"
                value={form.currentA}
                onChange={(value) => updateField('currentA', value)}
                error={fieldErrors.currentA}
                placeholder="大于 0"
              />

              {mode !== 'length' ? (
                <NumberField
                  label="单向敷设长度 L"
                  unit="m"
                  value={form.lengthM}
                  onChange={(value) => updateField('lengthM', value)}
                  error={fieldErrors.lengthM}
                  placeholder="电源到负载的距离"
                />
              ) : null}

              {mode !== 'area' ? (
                <div className="space-y-3">
                  <NumberField
                    label="导体截面积 S"
                    unit="mm²"
                    value={form.areaMm2}
                    onChange={(value) => {
                      updateField('areaMm2', value);
                      setAwgSelection('');
                    }}
                    error={fieldErrors.areaMm2}
                    placeholder="可输入小数"
                  />
                  <div>
                    <label
                      htmlFor="awg-presets"
                      className="mb-1.5 block text-[11px] text-slate-500"
                    >
                      或填入 AWG 线规（自动换算面积）
                    </label>
                    <select
                      id="awg-presets"
                      value={awgSelection}
                      onChange={(event) => applyAwg(event.target.value)}
                      className={`${selectClassName} py-2 text-xs`}
                    >
                      <option value="" className="bg-slate-900">
                        选择 AWG 线号…
                      </option>
                      {STANDARD_AWG_SIZES.slice()
                        .reverse()
                        .map((size) => (
                          <option
                            key={size.awg}
                            value={String(size.awg)}
                            className="bg-slate-900"
                          >
                            {size.label} · {formatNumber(size.areaMm2!, 3)} mm²
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ) : null}

              {mode !== 'voltage' ? (
                <div>
                  <NumberField
                    label="允许压降占系统电压"
                    unit="%"
                    value={form.maxDropPercent}
                    onChange={(value) => updateField('maxDropPercent', value)}
                    error={fieldErrors.maxDropPercent}
                    placeholder="如 3 或 5"
                  />
                  <div className="mt-2 flex gap-2">
                    {DROP_PERCENT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateField('maxDropPercent', String(preset))}
                        className="rounded-md border border-slate-700/80 px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-cyan-400/40 hover:text-cyan-300 focus:outline-none focus:ring-1 focus:ring-cyan-400/40"
                      >
                        {preset}% 参考值
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 shadow-xl shadow-black/10 sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-200">计算结果</h2>
              {result.ok ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  计算完成
                </span>
              ) : null}
            </div>

            {!result.ok ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/25 bg-rose-500/[0.07] p-4 text-sm leading-6 text-rose-200"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-medium">
                      {Object.keys(fieldErrors).length > 0
                        ? '请检查标出的输入项'
                        : result.reason}
                    </p>
                    {Object.keys(fieldErrors).length > 0 ? (
                      <p className="mt-1 text-xs text-rose-300/75">
                        空值、非数字、0、负数及非有限数均不参与计算。
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {result.ok && result.mode === 'voltage' ? (
              <>
                <dl className="grid gap-3">
                  <Metric
                    label="线缆压降 ΔU"
                    value={formatNumber(result.voltageDropV)}
                    unit="V"
                    emphasis
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Metric
                      label="压降百分比"
                      value={formatNumber(result.voltageDropPercent)}
                      unit="%"
                    />
                    <Metric
                      label="负载末端电压"
                      value={formatNumber(result.endVoltageV)}
                      unit="V"
                    />
                  </div>
                </dl>
                {result.endVoltageV < 0 ? (
                  <p className="mt-4 rounded-lg border border-rose-500/25 bg-rose-500/[0.07] p-3 text-xs leading-5 text-rose-300">
                    计算压降已高于系统电压，得到负的末端电压。这说明当前截面或长度明显不合理，不能作为实际供电方案。
                  </p>
                ) : result.voltageDropPercent > 5 ? (
                  <p className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] p-3 text-xs leading-5 text-amber-200">
                    压降超过常用的 5% 参考值，请结合设备允许范围考虑增大截面或缩短长度。
                  </p>
                ) : (
                  <p className="mt-4 text-xs leading-5 text-slate-500">
                    末端电压 = {formatNumber(form.voltageV === '' ? 0 : Number(form.voltageV))} V
                    − {formatNumber(result.voltageDropV)} V。是否合格仍应以负载设备和当地规范为准。
                  </p>
                )}
              </>
            ) : null}

            {result.ok && result.mode === 'area' ? (
              <>
                <dl className="grid gap-3">
                  <Metric
                    label="理论最小截面积 Sₘᵢₙ"
                    value={formatNumber(result.minimumAreaMm2)}
                    unit="mm²"
                    emphasis
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Metric
                      label="允许压降"
                      value={formatNumber(result.allowedDropV)}
                      unit="V"
                    />
                    <Metric
                      label="该压降时末端电压"
                      value={formatNumber(result.endVoltageAtLimitV)}
                      unit="V"
                    />
                  </div>
                </dl>
                <div className="mt-4 space-y-2">
                  {[
                    ['常见公制', result.metricRecommendation],
                    ['AWG', result.awgRecommendation],
                  ].map(([label, recommendation]) => {
                    const size = recommendation as
                      | NonNullable<typeof result.metricRecommendation>
                      | null;
                    return (
                      <div
                        key={label as string}
                        className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2.5 text-xs"
                      >
                        <span className="text-slate-400">{label}最小建议</span>
                        {size ? (
                          <span className="font-mono font-medium text-emerald-300">
                            {size.label}
                            <span className="ml-2 text-slate-500">
                              {formatNumber(size.areaMm2, 3)} mm²
                            </span>
                          </span>
                        ) : (
                          <span className="text-amber-300">规格表内无满足项</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  公制与 AWG 建议是两套并列选型，并非同时使用。理论值未含敷设裕量，选定规格后还应校核载流量、温升、短路保护与电压降。
                </p>
              </>
            ) : null}

            {result.ok && result.mode === 'length' ? (
              <>
                <dl className="grid gap-3">
                  <Metric
                    label="最大单向敷设长度 Lₘₐₓ"
                    value={formatNumber(result.maxLengthM)}
                    unit="m"
                    emphasis
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Metric
                      label="允许压降"
                      value={formatNumber(result.allowedDropV)}
                      unit="V"
                    />
                    <Metric
                      label="最大长度时末端电压"
                      value={formatNumber(result.endVoltageAtLimitV)}
                      unit="V"
                    />
                  </div>
                </dl>
                <p className="mt-4 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-3 text-xs leading-5 text-amber-200/90">
                  该长度恰好达到允许压降上限，未预留老化、连接电阻和负载波动裕量。实际设计应更短，并校核导体载流量与保护器件。
                </p>
              </>
            ) : null}

            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-4 text-[11px] text-slate-500">
              <span>计算电阻率 ρ</span>
              <span className="text-right font-mono text-slate-400">
                {result.ok
                  ? formatNumber(result.rhoOhmMm2PerM, 6)
                  : formatNumber(activeRho, 6)}{' '}
                Ω·mm²/m
              </span>
              <span>温度修正系数</span>
              <span className="text-right font-mono text-slate-400">
                ×{result.ok ? formatNumber(result.temperatureFactor, 6) : formatNumber(temperatureFactor, 6)}
              </span>
              <span>回路系数 k</span>
              <span className="text-right font-mono text-slate-400">
                {form.system === 'three' ? '√3 ≈ 1.732051' : '2'}
              </span>
            </div>
          </section>
        </div>

        <section className="mt-5 rounded-2xl border border-slate-800 bg-slate-900/40 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-slate-200">公式、温度与使用边界</h2>
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            <div>
              <p className="font-mono text-sm leading-7 text-cyan-300">{formula}</p>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                Sₘᵢₙ = kρLI / ΔU允许；Lₘₐₓ = ΔU允许S / (kρI)。
                其中 DC / 单相 k = 2，三相 k = √3；ΔU允许 = U₀ × 允许百分比 / 100。
              </p>
            </div>
            <div>
              <p className="font-mono text-sm leading-7 text-cyan-300">
                ρ(T) = ρ₂₀[1 + α(T − 20)]
              </p>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                铜：ρ₂₀ = 0.017241 Ω·mm²/m，α = 0.00393/°C；
                铝：ρ₂₀ = 0.028264 Ω·mm²/m，α = 0.00403/°C。
                75°C 与 90°C 为线性温度修正估算，并非具体电缆的厂家实测值。
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-slate-300">简化假设</p>
              <p className="mt-2 text-xs leading-6 text-slate-500">
                三相公式按平衡三相、线电压与线电流计算；单相和 DC 的长度包含去、回导体。
                首版假设 cosφ = 1、电抗 X ≈ 0，忽略连接点电阻、集肤效应、谐波及多根并联导体。
                因此结果是估算，不替代电气设计、载流量与保护校验。
              </p>
            </div>
          </div>
          <p className="mt-4 border-t border-slate-800/80 pt-4 text-[11px] leading-5 text-slate-600">
            AWG 截面积由现有 AWG 几何公式换算；本工具的电阻仍统一使用上述铜/铝材料参数。标准规格建议仅取规格表中满足理论最小截面的最小项，不代表载流量合格。
          </p>
        </section>
      </div>
    </div>
  );
};

export default VoltageDropCalculator;
