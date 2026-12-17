import { FIELD_LABELS, LIMITS, type PrintCostInput } from "../constants";

export type { PrintCostInput } from "../constants";
export type PrintCostField = keyof PrintCostInput;

export interface PrintCostBreakdown {
  materialCost: number;
  electricityCost: number;
  totalCost: number;
}

export interface PrintCostResult {
  unit: PrintCostBreakdown | null;
  batch: PrintCostBreakdown | null;
  errors: string[];
}

const FIELDS = Object.keys(FIELD_LABELS) as PrintCostField[];

/** 材料成本：克数 ÷ 1000 × 元/kg ×（1 + 损耗率 ÷ 100）。 */
export function calculateMaterialCost(
  materialGrams: number,
  materialPricePerKg: number,
  wastePercent: number,
): number {
  return (materialGrams / 1000) * materialPricePerKg * (1 + wastePercent / 100);
}

/** 电费：功率 ÷ 1000 × 小时 × 元/kWh。 */
export function calculateElectricityCost(
  printerPowerW: number,
  printHours: number,
  electricityPricePerKwh: number,
): number {
  return (printerPowerW / 1000) * printHours * electricityPricePerKwh;
}

/** 校验全部输入；返回可读错误列表，无错误时为空数组。 */
export function validatePrintCostInput(input: PrintCostInput): string[] {
  const errors: string[] = [];

  for (const field of FIELDS) {
    const value = input[field];
    const label = FIELD_LABELS[field];
    const limit = LIMITS[field];

    if (typeof value !== "number" || !Number.isFinite(value)) {
      errors.push(`${label}必须是有效数字`);
      continue;
    }

    if (value < limit.min || value > limit.max) {
      errors.push(`${label}需在 ${limit.min}–${limit.max} ${limit.unit}之间`);
      continue;
    }

    if (field === "quantity" && !Number.isInteger(value)) {
      errors.push("批量数量必须是整数");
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

/** 计算单件及整批成本；任一输入无效时不输出成本。 */
export function calculatePrintCost(input: PrintCostInput): PrintCostResult {
  const errors = validatePrintCostInput(input);
  if (errors.length > 0) {
    return { unit: null, batch: null, errors };
  }

  const materialCost = calculateMaterialCost(
    input.materialGrams as number,
    input.materialPricePerKg as number,
    input.wastePercent as number,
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
    errors: [],
  };
}
