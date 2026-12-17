export interface PrintCostInput {
  /** 单件成品的耗材克数（计入损耗前） */
  materialGrams: number | null;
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
  materialPricePerKg: { min: 0, max: 100_000, unit: "元/kg" },
  printHours: { min: 0, max: 10_000, unit: "小时" },
  printerPowerW: { min: 0, max: 100_000, unit: "W" },
  electricityPricePerKwh: { min: 0, max: 10, unit: "元/kWh" },
  wastePercent: { min: 0, max: 100, unit: "%" },
  quantity: { min: 1, max: 10_000, unit: "件" },
} as const;

export const FIELD_LABELS: Record<keyof PrintCostInput, string> = {
  materialGrams: "耗材克数",
  materialPricePerKg: "耗材单价",
  printHours: "打印时长",
  printerPowerW: "打印机功率",
  electricityPricePerKwh: "电价",
  wastePercent: "损耗率",
  quantity: "批量数量",
};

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
