export type PrintMaterialId = "PLA" | "PETG" | "ABS" | "ASA" | "TPU" | "custom";
export type PrintWeightSource = "grams" | "volume";

export interface PrintCostInput {
  /** 重量来源；省略时按切片克数处理 */
  weightSource?: PrintWeightSource | null;
  /** 耗材类型，仅用于填入常见参考密度与单价 */
  material?: PrintMaterialId | null;
  /** 单件切片克数（基础重量，计入填充、支撑与损耗前）；体积模式可省略 */
  materialGrams?: number | null;
  /** 单件打印体积，cm³；体积模式必填 */
  printVolumeCm3?: number | null;
  /** 材料密度，g/cm³；体积模式必填 */
  materialDensityGPerCm3?: number | null;
  /** 填充带来的额外重量占基础重量的百分比；省略按 0 处理 */
  infillPercent?: number | null;
  /** 支撑带来的额外重量占基础重量的百分比；省略按 0 处理 */
  supportPercent?: number | null;
  /** 耗材单价，元/kg */
  materialPricePerKg: number | null;
  /** 单件打印时长，小时 */
  printHours: number | null;
  /** 打印机平均功率，W */
  printerPowerW: number | null;
  /** 电价，元/kWh */
  electricityPricePerKwh: number | null;
  /** 耗材损耗率，0–100 */
  wastePercent: number | null;
  /** 批量数量，正整数 */
  quantity: number | null;
}

export const LIMITS = {
  materialGrams: { min: 0, max: 1_000_000, unit: "g" },
  printVolumeCm3: { min: 0, max: 1_000_000, unit: "cm³" },
  materialDensityGPerCm3: { min: 0, max: 20, unit: "g/cm³" },
  infillPercent: { min: 0, max: 100, unit: "%" },
  supportPercent: { min: 0, max: 100, unit: "%" },
  materialPricePerKg: { min: 0, max: 100_000, unit: "元/kg" },
  printHours: { min: 0, max: 10_000, unit: "小时" },
  printerPowerW: { min: 0, max: 100_000, unit: "W" },
  electricityPricePerKwh: { min: 0, max: 10, unit: "元/kWh" },
  wastePercent: { min: 0, max: 100, unit: "%" },
  quantity: { min: 1, max: 10_000, unit: "件" },
} as const;

/** 保留原有数值字段集合，供既有调用与测试遍历。 */
export const FIELD_LABELS = {
  materialGrams: "耗材克数",
  materialPricePerKg: "耗材单价",
  printHours: "打印时长",
  printerPowerW: "打印机功率",
  electricityPricePerKwh: "电价",
  wastePercent: "损耗率",
  quantity: "批量数量",
} as const;

export const OPTIONAL_NUMERIC_FIELD_LABELS = {
  printVolumeCm3: "打印体积",
  materialDensityGPerCm3: "材料密度",
  infillPercent: "填充比例",
  supportPercent: "支撑比例",
} as const;

export const NUMERIC_FIELD_LABELS = {
  ...FIELD_LABELS,
  ...OPTIONAL_NUMERIC_FIELD_LABELS,
} as const;

export type NumericPrintCostField = keyof typeof NUMERIC_FIELD_LABELS;

export interface PrintMaterialPreset {
  id: Exclude<PrintMaterialId, "custom">;
  label: string;
  densityGPerCm3: number;
  /** 常见参考零售价，不是实时报价。 */
  referencePricePerKg: number;
}

export const MATERIAL_PRESETS: readonly PrintMaterialPreset[] = [
  {
    id: "PLA",
    label: "PLA",
    densityGPerCm3: 1.24,
    referencePricePerKg: 100,
  },
  {
    id: "PETG",
    label: "PETG",
    densityGPerCm3: 1.27,
    referencePricePerKg: 120,
  },
  {
    id: "ABS",
    label: "ABS",
    densityGPerCm3: 1.04,
    referencePricePerKg: 110,
  },
  {
    id: "ASA",
    label: "ASA",
    densityGPerCm3: 1.07,
    referencePricePerKg: 150,
  },
  {
    id: "TPU",
    label: "TPU",
    densityGPerCm3: 1.21,
    referencePricePerKg: 160,
  },
];

export function getMaterialPreset(
  material: string | null | undefined,
): PrintMaterialPreset | undefined {
  if (!material) {
    return undefined;
  }

  const normalized = material.toUpperCase();
  return MATERIAL_PRESETS.find((preset) => preset.id === normalized);
}

/** 首屏示例：120 g、200 元/kg（0.2 元/g）、6 h、150 W、0.6 元/kWh、损耗 10%、3 件。 */
export const DEFAULT_PRINT_COST_INPUT: PrintCostInput = {
  materialGrams: 120,
  materialPricePerKg: 200,
  printHours: 6,
  printerPowerW: 150,
  electricityPricePerKwh: 0.6,
  wastePercent: 10,
  quantity: 3,
};
