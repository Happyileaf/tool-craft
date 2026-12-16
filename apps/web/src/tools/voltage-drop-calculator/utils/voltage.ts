import {
  COMMON_METRIC_SIZES,
  MATERIAL_OPTIONS,
  STANDARD_AWG_SIZES,
  SYSTEM_OPTIONS,
  TEMPERATURE_OPTIONS,
} from '../constants';

/** 供电相制：DC 与单相的回路系数为 2，三相为 √3 */
export type PhaseSystem = 'dc' | 'single' | 'three';

/** 导体材料 */
export type ConductorMaterial = 'copper' | 'aluminum';

/** 首版支持的工作温度（°C） */
export type WorkingTemperature = 20 | 75 | 90;

/** 三种计算模式 */
export type CalculationMode = 'voltage' | 'area' | 'length';

/** 表单或纯函数输入中的数值；null、undefined 与非法值会在边界被拒绝 */
export type NumericInput = number | null | undefined;

/** 标准截面积规格 */
export interface StandardSize {
  kind: 'metric' | 'awg';
  /** mm² */
  areaMm2: number;
  label: string;
  /** AWG 内部序号，仅 AWG 规格存在；-3 表示 4/0 */
  awg?: number;
}

/** 与具体反算目标无关的输入 */
export interface CircuitInputs {
  system: PhaseSystem;
  material: ConductorMaterial;
  /** 缺省为 20°C */
  temperature?: WorkingTemperature;
  /** 系统标称电压，V */
  voltageV: NumericInput;
  /** 负载电流，A */
  currentA: NumericInput;
}

/** 所有计算共用的输入，长度均指电源到负载的单向长度 */
export interface CommonVoltageInputs extends CircuitInputs {
  /** 单向敷设长度，m */
  lengthM: NumericInput;
}

/** 已知截面求压降 */
export interface VoltageDropInputs extends CommonVoltageInputs {
  areaMm2: NumericInput;
}

/** 按允许压降求最小截面 */
export interface MinimumAreaInputs extends CommonVoltageInputs {
  maxDropPercent: NumericInput;
}

/** 按允许压降和给定截面求最大长度；此模式不需要预先给定敷设长度 */
export interface MaximumLengthInputs extends CircuitInputs {
  areaMm2: NumericInput;
  maxDropPercent: NumericInput;
  /** 若传入则忽略，不参与最大长度反算 */
  lengthM?: NumericInput;
}

/** 各输入字段的中文错误 */
export type VoltageFieldName =
  | 'system'
  | 'material'
  | 'temperature'
  | 'voltageV'
  | 'currentA'
  | 'lengthM'
  | 'areaMm2'
  | 'maxDropPercent';

export type VoltageFieldErrors = Partial<Record<VoltageFieldName, string>>;

/** 输入或计算失败；不返回 Infinity / NaN 作为计算结果 */
export interface VoltageCalculationFailure {
  ok: false;
  reason: string;
  fieldErrors?: VoltageFieldErrors;
}

interface CalculationBase {
  ok: true;
  /** 实际采用的工作温度，°C */
  temperatureC: number;
  /** 工作温度下的电阻率，Ω·mm²/m */
  rhoOhmMm2PerM: number;
  /** 温度修正系数 ρ(T)/ρ(20°C) */
  temperatureFactor: number;
  /** 回路系数：DC/单相为 2，三相为 √3 */
  circuitFactor: number;
}

export interface VoltageDropResult extends CalculationBase {
  ok: true;
  mode: 'voltage';
  /** 导体回路压降，V */
  voltageDropV: number;
  /** 压降占系统电压的百分比，% */
  voltageDropPercent: number;
  /** 系统电压减去压降，V；压降过大时可能为负，界面会明确警示 */
  endVoltageV: number;
}

export interface MinimumAreaResult extends CalculationBase {
  ok: true;
  mode: 'area';
  /** 公式连续解所需的最小截面，mm² */
  minimumAreaMm2: number;
  /** 允许压降对应的电压值，V */
  allowedDropV: number;
  /** 恰好达到允许压降时的末端电压，V */
  endVoltageAtLimitV: number;
  /** 常见公制规格中满足要求的最小一项；无覆盖时为 null */
  metricRecommendation: StandardSize | null;
  /** 支持的 AWG 规格中满足要求的最小一项；无覆盖时为 null */
  awgRecommendation: StandardSize | null;
}

export interface MaximumLengthResult extends CalculationBase {
  ok: true;
  mode: 'length';
  /** 最大单向敷设长度，m */
  maxLengthM: number;
  /** 允许压降对应的电压值，V */
  allowedDropV: number;
  /** 达到最大长度时的末端电压，V */
  endVoltageAtLimitV: number;
}

export type VoltageCalculationResult =
  | VoltageDropResult
  | MinimumAreaResult
  | MaximumLengthResult;

type ValidationResult =
  | (CalculationBase & {
      voltageV: number;
      currentA: number;
      lengthM: number | null;
      areaMm2: number | null;
      maxDropPercent: number | null;
    })
  | VoltageCalculationFailure;

const POSITIVE_FIELDS: Record<
  'voltageV' | 'currentA' | 'lengthM' | 'areaMm2',
  string
> = {
  voltageV: '系统电压',
  currentA: '负载电流',
  lengthM: '敷设长度',
  areaMm2: '导体截面积',
};

function invalid(
  reason: string,
  fieldErrors?: VoltageFieldErrors,
): VoltageCalculationFailure {
  return { ok: false, reason, fieldErrors };
}

function firstIssue(fieldErrors: VoltageFieldErrors): VoltageCalculationFailure {
  const reason = Object.values(fieldErrors).find(Boolean) ?? '输入参数不合法';
  return invalid(reason, fieldErrors);
}

/** 校验并转换正数；空值、非数值、0、负数与非有限数均给出中文原因 */
function readPositiveNumber(
  value: NumericInput,
  label: string,
  field: VoltageFieldName,
  errors: VoltageFieldErrors,
): number | null {
  if (value === null || value === undefined) {
    errors[field] = `请填写${label}`;
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors[field] = `${label}必须是有效且有限的数值，不能留空或使用 Infinity / NaN`;
    return null;
  }
  if (value === 0) {
    errors[field] = `${label}不能为 0，请输入大于 0 的数值`;
    return null;
  }
  if (value < 0) {
    errors[field] = `${label}不能为负数，请输入大于 0 的数值`;
    return null;
  }
  return value;
}

function overflowFailure(): VoltageCalculationFailure {
  return invalid(
    '计算结果超出可表示范围，请减小电流或长度，或增大截面积、系统电压后重试',
  );
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** 统一边界校验，并解析相制、材料与温度系数 */
function validateInputs(
  input: CircuitInputs & {
    lengthM?: NumericInput;
    areaMm2?: NumericInput;
    maxDropPercent?: NumericInput;
  },
  requirements: { area: boolean; drop: boolean; length: boolean },
): ValidationResult {
  if (!input || typeof input !== 'object') {
    return invalid('请提供完整的计算参数');
  }

  const errors: VoltageFieldErrors = {};
  const systemOption = SYSTEM_OPTIONS.find((item) => item.value === input.system);
  if (!systemOption) {
    errors.system = '请选择有效的供电相制：DC、单相或三相';
  }

  const materialOption = MATERIAL_OPTIONS.find(
    (item) => item.value === input.material,
  );
  if (!materialOption) {
    errors.material = '请选择有效的导体材料：铜或铝';
  }

  const temperature = input.temperature === undefined ? 20 : input.temperature;
  const temperatureOption = TEMPERATURE_OPTIONS.find(
    (item) => item.value === temperature,
  );
  if (!temperatureOption) {
    errors.temperature = '工作温度仅支持 20、75 或 90°C';
  }

  const voltageV = readPositiveNumber(
    input.voltageV,
    POSITIVE_FIELDS.voltageV,
    'voltageV',
    errors,
  );
  const currentA = readPositiveNumber(
    input.currentA,
    POSITIVE_FIELDS.currentA,
    'currentA',
    errors,
  );
  const lengthM = requirements.length
    ? readPositiveNumber(
        input.lengthM,
        POSITIVE_FIELDS.lengthM,
        'lengthM',
        errors,
      )
    : null;
  const areaMm2 = requirements.area
    ? readPositiveNumber(
        input.areaMm2,
        POSITIVE_FIELDS.areaMm2,
        'areaMm2',
        errors,
      )
    : null;

  let maxDropPercent: number | null = null;
  if (requirements.drop) {
    const rawDrop = input.maxDropPercent;
    if (rawDrop === null || rawDrop === undefined) {
      errors.maxDropPercent = '请填写允许压降百分比';
    } else if (typeof rawDrop !== 'number' || !Number.isFinite(rawDrop)) {
      errors.maxDropPercent =
        '允许压降百分比必须是有效且有限的数值，不能留空或使用 Infinity / NaN';
    } else if (rawDrop <= 0) {
      errors.maxDropPercent = '允许压降百分比必须大于 0，不能为 0 或负数';
    } else if (rawDrop >= 100) {
      errors.maxDropPercent = '允许压降百分比必须小于 100%';
    } else {
      maxDropPercent = rawDrop;
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    !systemOption ||
    !materialOption ||
    !temperatureOption ||
    voltageV === null ||
    currentA === null ||
    (requirements.length && lengthM === null)
  ) {
    return firstIssue(errors);
  }

  const temperatureFactor =
    1 + materialOption.temperatureAlpha * (temperature - 20);
  const rhoOhmMm2PerM = materialOption.rho20 * temperatureFactor;
  if (
    !Number.isFinite(temperatureFactor) ||
    !Number.isFinite(rhoOhmMm2PerM) ||
    rhoOhmMm2PerM <= 0
  ) {
    return invalid('材料电阻率或温度修正系数无效，请检查材料和工作温度');
  }

  return {
    ok: true,
    temperatureC: temperature,
    rhoOhmMm2PerM,
    temperatureFactor,
    circuitFactor: systemOption.k,
    voltageV,
    currentA,
    lengthM,
    areaMm2,
    maxDropPercent,
  };
}

/**
 * 在给定规格表中找满足 requiredAreaMm2 的最小截面。
 * 不加入浮点容差，避免把略小于理论需求的规格判为合格。
 */
export function findMinimumStandardSize(
  requiredAreaMm2: number,
  sizes: readonly StandardSize[],
): StandardSize | null {
  if (!isFinitePositive(requiredAreaMm2)) {
    return null;
  }

  let best: StandardSize | null = null;
  for (const size of sizes) {
    if (
      !Number.isFinite(size.areaMm2) ||
      size.areaMm2 <= 0 ||
      size.areaMm2 < requiredAreaMm2
    ) {
      continue;
    }
    if (best === null || size.areaMm2 < best.areaMm2) {
      best = size;
    }
  }
  return best;
}

/**
 * 正向压降计算。ρ 使用 Ω·mm²/m，因此无需再对 mm² 与 m 做单位换算：
 * DC / 单相 ΔU = 2ρLI/S；三相 ΔU = √3ρLI/S。
 */
export function calculateVoltageDrop(
  input: VoltageDropInputs,
): VoltageDropResult | VoltageCalculationFailure {
  const base = validateInputs(input, { area: true, drop: false, length: true });
  if (!base.ok) {
    return base;
  }
  if (base.areaMm2 === null || base.lengthM === null) {
    return invalid('请完整填写导体截面积和敷设长度');
  }

  const voltageDropV =
    (base.circuitFactor * base.rhoOhmMm2PerM * base.currentA * base.lengthM) /
    base.areaMm2;
  const voltageDropPercent = (voltageDropV / base.voltageV) * 100;
  const endVoltageV = base.voltageV - voltageDropV;

  if (
    !Number.isFinite(voltageDropV) ||
    voltageDropV < 0 ||
    !Number.isFinite(voltageDropPercent) ||
    !Number.isFinite(endVoltageV)
  ) {
    return overflowFailure();
  }

  return {
    ok: true,
    mode: 'voltage',
    temperatureC: base.temperatureC,
    rhoOhmMm2PerM: base.rhoOhmMm2PerM,
    temperatureFactor: base.temperatureFactor,
    circuitFactor: base.circuitFactor,
    voltageDropV,
    voltageDropPercent,
    endVoltageV,
  };
}

/** 求满足 ΔU ≤ U·p%/100 的理论最小截面 S_min = kρLI/ΔU_allow */
export function calculateMinimumArea(
  input: MinimumAreaInputs,
): MinimumAreaResult | VoltageCalculationFailure {
  const base = validateInputs(input, { area: false, drop: true, length: true });
  if (!base.ok) {
    return base;
  }
  if (base.maxDropPercent === null || base.lengthM === null) {
    return invalid('请完整填写敷设长度和允许压降百分比');
  }

  const allowedDropV = base.voltageV * (base.maxDropPercent / 100);
  const minimumAreaMm2 =
    (base.circuitFactor * base.rhoOhmMm2PerM * base.currentA * base.lengthM) /
    allowedDropV;

  if (
    !isFinitePositive(allowedDropV) ||
    !isFinitePositive(minimumAreaMm2)
  ) {
    return overflowFailure();
  }

  return {
    ok: true,
    mode: 'area',
    temperatureC: base.temperatureC,
    rhoOhmMm2PerM: base.rhoOhmMm2PerM,
    temperatureFactor: base.temperatureFactor,
    circuitFactor: base.circuitFactor,
    minimumAreaMm2,
    allowedDropV,
    endVoltageAtLimitV: base.voltageV - allowedDropV,
    metricRecommendation: findMinimumStandardSize(
      minimumAreaMm2,
      COMMON_METRIC_SIZES,
    ),
    awgRecommendation: findMinimumStandardSize(
      minimumAreaMm2,
      STANDARD_AWG_SIZES,
    ),
  };
}

/** 给定截面时，L_max = ΔU_allow·S/(kρI)，L 为单向长度 */
export function calculateMaximumLength(
  input: MaximumLengthInputs,
): MaximumLengthResult | VoltageCalculationFailure {
  const base = validateInputs(input, { area: true, drop: true, length: false });
  if (!base.ok) {
    return base;
  }
  if (base.areaMm2 === null || base.maxDropPercent === null) {
    return invalid('请完整填写导体截面积和允许压降百分比');
  }

  const allowedDropV = base.voltageV * (base.maxDropPercent / 100);
  const maxLengthM =
    (allowedDropV * base.areaMm2) /
    (base.circuitFactor * base.rhoOhmMm2PerM * base.currentA);

  if (!isFinitePositive(allowedDropV) || !isFinitePositive(maxLengthM)) {
    return overflowFailure();
  }

  return {
    ok: true,
    mode: 'length',
    temperatureC: base.temperatureC,
    rhoOhmMm2PerM: base.rhoOhmMm2PerM,
    temperatureFactor: base.temperatureFactor,
    circuitFactor: base.circuitFactor,
    maxLengthM,
    allowedDropV,
    endVoltageAtLimitV: base.voltageV - allowedDropV,
  };
}
