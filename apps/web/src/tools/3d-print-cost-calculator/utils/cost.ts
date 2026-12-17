import {
  FIELD_LABELS,
  LIMITS,
  OPTIONAL_NUMERIC_FIELD_LABELS,
  getMaterialPreset,
  type PrintCostInput,
  type PrintWeightSource,
} from "../constants";

export type { PrintCostInput } from "../constants";
export type PrintCostField = keyof typeof FIELD_LABELS;
export type { NumericPrintCostField, PrintWeightSource } from "../constants";

export interface PrintCostBreakdown {
  materialCost: number;
  electricityCost: number;
  totalCost: number;
}

export interface PrintWeightDetails {
  source: PrintWeightSource;
  /** 切片克数，或体积 × 密度；尚未计入填充、支撑与损耗。 */
  baseGrams: number;
  infillPercent: number;
  supportPercent: number;
  infillGrams: number;
  supportGrams: number;
  /** 计入填充和支撑、但尚未计入损耗的重量。 */
  gramsBeforeWaste: number;
  wastePercent: number;
  wasteGrams: number;
  /** 最终计价克重：已计入填充、支撑与损耗。 */
  finalGrams: number;
}

export interface PrintCostResult {
  unit: PrintCostBreakdown | null;
  batch: PrintCostBreakdown | null;
  weight: PrintWeightDetails | null;
  errors: string[];
}

const BASE_FIELDS = Object.keys(FIELD_LABELS) as PrintCostField[];
const OPTIONAL_FIELDS = Object.keys(
  OPTIONAL_NUMERIC_FIELD_LABELS,
) as (keyof typeof OPTIONAL_NUMERIC_FIELD_LABELS)[];

/** 材料成本：克数 ÷ 1000 × 元/kg ×（1 + 损耗率 ÷ 100）。 */
export function calculateMaterialCost(
  materialGrams: number,
  materialPricePerKg: number,
  wastePercent: number,
): number {
  return (materialGrams / 1000) * materialPricePerKg * (1 + wastePercent / 100);
}

/** 体积换算基础克重：体积 cm³ × 密度 g/cm³。 */
export function calculateVolumeMaterialGrams(
  printVolumeCm3: number,
  materialDensityGPerCm3: number,
): number {
  return printVolumeCm3 * materialDensityGPerCm3;
}

export function resolveWeightSource(
  input: Pick<PrintCostInput, "weightSource">,
): PrintWeightSource {
  return input.weightSource === "volume" ? "volume" : "grams";
}

/** 电费：功率 ÷ 1000 × 小时 × 元/kWh。 */
export function calculateElectricityCost(
  printerPowerW: number,
  printHours: number,
  electricityPricePerKwh: number,
): number {
  return (printerPowerW / 1000) * printHours * electricityPricePerKwh;
}

function validateNumberField(
  value: unknown,
  label: string,
  limit: { readonly min: number; readonly max: number; readonly unit: string },
): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return `${label}必须是有效数字`;
  }

  if (value < limit.min || value > limit.max) {
    return `${label}需在 ${limit.min}–${limit.max} ${limit.unit}之间`;
  }

  return null;
}

/** 校验全部输入；返回可读错误列表，无错误时为空数组。 */
export function validatePrintCostInput(input: PrintCostInput): string[] {
  const errors: string[] = [];
  const source = resolveWeightSource(input);

  if (
    input.weightSource !== undefined &&
    input.weightSource !== null &&
    input.weightSource !== "grams" &&
    input.weightSource !== "volume"
  ) {
    errors.push("重量来源必须是切片克数或打印体积");
  }

  if (
    input.material !== undefined &&
    input.material !== null &&
    input.material !== "custom" &&
    !getMaterialPreset(input.material)
  ) {
    errors.push("耗材类型无效，请选择常见材料或自定义");
  }

  for (const field of BASE_FIELDS) {
    const value = input[field];

    // 体积模式由体积和密度得到克重，不要求另填切片克数。
    if (field === "materialGrams" && source === "volume" && value == null) {
      continue;
    }

    const error = validateNumberField(
      value,
      FIELD_LABELS[field],
      LIMITS[field],
    );
    if (error) {
      errors.push(error);
      continue;
    }

    if (field === "quantity" && !Number.isInteger(value)) {
      errors.push("批量数量必须是整数");
    }
  }

  for (const field of OPTIONAL_FIELDS) {
    const value = input[field];

    // 新增数值字段全部可选；旧调用缺省时按 0 或当前模式所需值处理。
    if (value === undefined) {
      continue;
    }

    // 非当前重量来源的体积/密度可留空；若填写仍检查其合法性。
    if (
      value === null &&
      (field === "printVolumeCm3" ||
        field === "materialDensityGPerCm3")
    ) {
      continue;
    }

    const error = validateNumberField(
      value,
      OPTIONAL_NUMERIC_FIELD_LABELS[field],
      LIMITS[field],
    );
    if (error) {
      errors.push(error);
    }
  }

  if (source === "volume") {
    if (input.printVolumeCm3 === undefined || input.printVolumeCm3 === null) {
      errors.push("打印体积必须是有效数字");
    }
    if (
      input.materialDensityGPerCm3 === undefined ||
      input.materialDensityGPerCm3 === null
    ) {
      errors.push("材料密度必须是有效数字");
    }
  }

  return errors;
}

function multiplyCost(
  cost: PrintCostBreakdown,
  quantity: number,
): PrintCostBreakdown {
  return {
    materialCost: cost.materialCost * quantity,
    electricityCost: cost.electricityCost * quantity,
    totalCost: cost.totalCost * quantity,
  };
}

/** 计算单件重量明细、成本及整批成本；任一输入无效时不输出结果。 */
export function calculatePrintCost(input: PrintCostInput): PrintCostResult {
  const errors = validatePrintCostInput(input);
  if (errors.length > 0) {
    return { unit: null, batch: null, weight: null, errors };
  }

  const source = resolveWeightSource(input);
  const baseGrams =
    source === "volume"
      ? calculateVolumeMaterialGrams(
          input.printVolumeCm3 as number,
          input.materialDensityGPerCm3 as number,
        )
      : (input.materialGrams as number);
  const infillPercent = input.infillPercent ?? 0;
  const supportPercent = input.supportPercent ?? 0;
  const wastePercent = input.wastePercent as number;
  const infillGrams = (baseGrams * infillPercent) / 100;
  const supportGrams = (baseGrams * supportPercent) / 100;
  const gramsBeforeWaste = baseGrams + infillGrams + supportGrams;
  const wasteGrams = (gramsBeforeWaste * wastePercent) / 100;
  const finalGrams = gramsBeforeWaste + wasteGrams;
  const weight: PrintWeightDetails = {
    source,
    baseGrams,
    infillPercent,
    supportPercent,
    infillGrams,
    supportGrams,
    gramsBeforeWaste,
    wastePercent,
    wasteGrams,
    finalGrams,
  };

  const materialCost = calculateMaterialCost(
    gramsBeforeWaste,
    input.materialPricePerKg as number,
    wastePercent,
  );
  const electricityCost = calculateElectricityCost(
    input.printerPowerW as number,
    input.printHours as number,
    input.electricityPricePerKwh as number,
  );
  const unit: PrintCostBreakdown = {
    materialCost,
    electricityCost,
    totalCost: materialCost + electricityCost,
  };
  const quantity = input.quantity as number;

  return {
    unit,
    batch: multiplyCost(unit, quantity),
    weight,
    errors: [],
  };
}

/** 兼容 calculateCost 命名的公开入口。 */
export const calculateCost = calculatePrintCost;
