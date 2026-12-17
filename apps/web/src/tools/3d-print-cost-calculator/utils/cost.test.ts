import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRINT_COST_INPUT,
  FIELD_LABELS,
  LIMITS,
  MATERIAL_PRESETS,
  getMaterialPreset,
  type PrintCostInput,
} from "../constants";
import {
  calculateElectricityCost,
  calculateMaterialCost,
  calculatePrintCost,
  calculateVolumeMaterialGrams,
  validatePrintCostInput,
  type PrintCostField,
} from "./cost";

const FIELDS = Object.keys(FIELD_LABELS) as PrintCostField[];

function input(overrides: Partial<PrintCostInput> = {}): PrintCostInput {
  return { ...DEFAULT_PRINT_COST_INPUT, ...overrides };
}

describe("验收向量：120 g、200 元/kg、6 h、150 W、0.6 元/kWh、损耗 10%、3 件", () => {
  it("单件材料 26.4 元、电费 0.54 元、合计 26.94 元", () => {
    const result = calculatePrintCost(input());

    expect(result.errors).toEqual([]);
    expect(result.unit?.materialCost).toBeCloseTo(26.4, 10);
    expect(result.unit?.electricityCost).toBeCloseTo(0.54, 10);
    expect(result.unit?.totalCost).toBeCloseTo(26.94, 10);
  });

  it("3 件材料 79.2 元、电费 1.62 元、总计 80.82 元", () => {
    const result = calculatePrintCost(input());

    expect(result.batch?.materialCost).toBeCloseTo(79.2, 10);
    expect(result.batch?.electricityCost).toBeCloseTo(1.62, 10);
    expect(result.batch?.totalCost).toBeCloseTo(80.82, 10);
  });

  it("数量为 1 时批量总计等于单件合计", () => {
    const result = calculatePrintCost(input({ quantity: 1 }));

    expect(result.batch?.totalCost).toBeCloseTo(
      result.unit?.totalCost ?? -1,
      10,
    );
  });
});

describe("成本公式", () => {
  it("材料公式包含 kg 换算与损耗率", () => {
    expect(calculateMaterialCost(120, 200, 10)).toBeCloseTo(26.4, 10);
    expect(calculateMaterialCost(1000, 200, 0)).toBe(200);
    expect(calculateMaterialCost(1000, 200, 100)).toBe(400);
  });

  it("电费公式包含 W 到 kW 的换算", () => {
    expect(calculateElectricityCost(150, 6, 0.6)).toBeCloseTo(0.54, 10);
    expect(calculateElectricityCost(1000, 2, 0.6)).toBeCloseTo(1.2, 10);
  });

  it("批量成本由未取整的单件成本乘数量得到", () => {
    const result = calculatePrintCost(
      input({ materialGrams: 1, materialPricePerKg: 333, wastePercent: 1 }),
    );

    expect(result.batch?.materialCost).toBeCloseTo(
      (1 / 1000) * 333 * 1.01 * 3,
      12,
    );
    expect(result.batch?.totalCost).toBeCloseTo(
      (result.unit?.totalCost ?? 0) * 3,
      12,
    );
  });
});

describe("合法边界与零值", () => {
  it("六项允许为 0 的输入均接受 0，成本也为 0；数量至少为 1", () => {
    const result = calculatePrintCost(
      input({
        materialGrams: 0,
        materialPricePerKg: 0,
        printHours: 0,
        printerPowerW: 0,
        electricityPricePerKwh: 0,
        wastePercent: 0,
        quantity: 1,
      }),
    );

    expect(result.errors).toEqual([]);
    expect(result.unit).toEqual({
      materialCost: 0,
      electricityCost: 0,
      totalCost: 0,
    });
    expect(result.batch).toEqual({
      materialCost: 0,
      electricityCost: 0,
      totalCost: 0,
    });
  });

  it("损耗 100% 合法，数量为整数时接受最小值与最大值", () => {
    expect(
      validatePrintCostInput(input({ wastePercent: 100, quantity: 1 })),
    ).toEqual([]);
    expect(
      validatePrintCostInput(input({ quantity: LIMITS.quantity.max })),
    ).toEqual([]);
  });

  it("所有字段取各自上限均通过校验且结果有限", () => {
    const result = calculatePrintCost(
      input({
        materialGrams: LIMITS.materialGrams.max,
        materialPricePerKg: LIMITS.materialPricePerKg.max,
        printHours: LIMITS.printHours.max,
        printerPowerW: LIMITS.printerPowerW.max,
        electricityPricePerKwh: LIMITS.electricityPricePerKwh.max,
        wastePercent: LIMITS.wastePercent.max,
        quantity: LIMITS.quantity.max,
      }),
    );

    expect(result.errors).toEqual([]);
    expect(Number.isFinite(result.batch?.totalCost)).toBe(true);
  });
});

describe("非法输入给出明确错误且不输出结果", () => {
  it.each(FIELDS)("%s 为 null 或 NaN 时提示有效数字", (field) => {
    const nullErrors = validatePrintCostInput(input({ [field]: null }));
    const nanErrors = validatePrintCostInput(input({ [field]: Number.NaN }));

    expect(nullErrors).toContain(`${FIELD_LABELS[field]}必须是有效数字`);
    expect(nanErrors).toContain(`${FIELD_LABELS[field]}必须是有效数字`);
  });

  it.each(FIELDS)("%s 为负数时提示范围错误", (field) => {
    const errors = validatePrintCostInput(input({ [field]: -1 }));

    expect(
      errors.some(
        (error) =>
          error.includes(FIELD_LABELS[field]) && error.includes("需在"),
      ),
    ).toBe(true);
  });

  it.each(FIELDS)("%s 超过上限时提示范围错误", (field) => {
    const errors = validatePrintCostInput(
      input({ [field]: LIMITS[field].max + 1 }),
    );

    expect(
      errors.some(
        (error) =>
          error.includes(FIELD_LABELS[field]) && error.includes("需在"),
      ),
    ).toBe(true);
  });

  it.each([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "非有限值 %s 无效",
    (value) => {
      expect(validatePrintCostInput(input({ materialGrams: value }))).toContain(
        "耗材克数必须是有效数字",
      );
    },
  );

  it("数量必须是大于等于 1 的整数，小数单独提示", () => {
    expect(validatePrintCostInput(input({ quantity: 1.5 }))).toContain(
      "批量数量必须是整数",
    );
    expect(validatePrintCostInput(input({ quantity: 0 })).join("\n")).toMatch(
      /批量数量需在 1–10000/,
    );
  });

  it("损耗率大于 100 或小于 0 均无效", () => {
    expect(
      validatePrintCostInput(input({ wastePercent: 100.1 })).join("\n"),
    ).toMatch(/损耗率需在 0–100/);
    expect(
      validatePrintCostInput(input({ wastePercent: -0.1 })).join("\n"),
    ).toMatch(/损耗率需在 0–100/);
  });

  it("存在任一错误时 unit 与 batch 都为 null，并汇总全部错误", () => {
    const result = calculatePrintCost(
      input({ materialGrams: null, printHours: -1, quantity: 2.5 }),
    );

    expect(result.unit).toBeNull();
    expect(result.batch).toBeNull();
    expect(result.errors).toHaveLength(3);
  });
});

describe("材料预设与换算", () => {
  it("提供 PLA/PETG/ABS/ASA/TPU 的常见密度和参考单价", () => {
    expect(MATERIAL_PRESETS.map((preset) => preset.id)).toEqual([
      "PLA",
      "PETG",
      "ABS",
      "ASA",
      "TPU",
    ]);

    for (const preset of MATERIAL_PRESETS) {
      expect(preset.densityGPerCm3).toBeGreaterThan(0);
      expect(preset.referencePricePerKg).toBeGreaterThan(0);
      expect(getMaterialPreset(preset.id)).toEqual(preset);
    }
  });

  it("体积乘密度得到基础克重，单位为 g", () => {
    expect(calculateVolumeMaterialGrams(100, 1.24)).toBeCloseTo(124, 12);
    expect(calculateVolumeMaterialGrams(0, 1.24)).toBe(0);
    expect(calculateVolumeMaterialGrams(100, 0)).toBe(0);
  });
});

describe("填充与支撑额外比例", () => {
  it("按基础克重分别增加填充和支撑，再计损耗与材料费", () => {
    const result = calculatePrintCost(
      input({
        materialGrams: 100,
        infillPercent: 20,
        supportPercent: 10,
        wastePercent: 10,
        materialPricePerKg: 100,
      }),
    );

    expect(result.errors).toEqual([]);
    expect(result.weight?.baseGrams).toBe(100);
    expect(result.weight?.infillGrams).toBeCloseTo(20, 12);
    expect(result.weight?.supportGrams).toBeCloseTo(10, 12);
    expect(result.weight?.gramsBeforeWaste).toBeCloseTo(130, 12);
    expect(result.weight?.wasteGrams).toBeCloseTo(13, 12);
    expect(result.weight?.finalGrams).toBeCloseTo(143, 12);
    expect(result.unit?.materialCost).toBeCloseTo(14.3, 12);
  });

  it("比例为 0 表示切片克数已包含填充/支撑，不额外增加重量", () => {
    const result = calculatePrintCost(
      input({ infillPercent: 0, supportPercent: 0, wastePercent: 0 }),
    );

    expect(result.weight?.gramsBeforeWaste).toBe(120);
    expect(result.weight?.finalGrams).toBe(120);
    expect(result.unit?.materialCost).toBeCloseTo(24, 12);
  });

  it("省略新增比例与密度时，旧克数用法结果保持不变", () => {
    const legacyInput = input();
    delete legacyInput.infillPercent;
    delete legacyInput.supportPercent;
    delete legacyInput.printVolumeCm3;
    delete legacyInput.materialDensityGPerCm3;

    const result = calculatePrintCost(legacyInput);

    expect(result.errors).toEqual([]);
    expect(result.weight?.infillPercent).toBe(0);
    expect(result.weight?.supportPercent).toBe(0);
    expect(result.weight?.finalGrams).toBeCloseTo(132, 12);
    expect(result.unit?.materialCost).toBeCloseTo(26.4, 12);
  });
});

describe("体积重量来源", () => {
  it("体积模式不要求切片克数，并以体积和密度计算材料及批量成本", () => {
    const result = calculatePrintCost(
      input({
        weightSource: "volume",
        materialGrams: undefined,
        printVolumeCm3: 100,
        materialDensityGPerCm3: 1.24,
        infillPercent: 0,
        supportPercent: 0,
        wastePercent: 0,
        materialPricePerKg: 100,
        quantity: 2,
      }),
    );

    expect(result.errors).toEqual([]);
    expect(result.weight?.source).toBe("volume");
    expect(result.weight?.baseGrams).toBeCloseTo(124, 12);
    expect(result.weight?.finalGrams).toBeCloseTo(124, 12);
    expect(result.unit?.materialCost).toBeCloseTo(12.4, 12);
    expect(result.batch?.materialCost).toBeCloseTo(24.8, 12);
  });

  it("体积模式下留空切片克数也有效；克数模式不要求体积和密度", () => {
    expect(
      validatePrintCostInput(
        input({
          weightSource: "volume",
          materialGrams: null,
          printVolumeCm3: 100,
          materialDensityGPerCm3: 1.24,
        }),
      ),
    ).toEqual([]);

    expect(
      validatePrintCostInput(
        input({
          weightSource: "grams",
          printVolumeCm3: null,
          materialDensityGPerCm3: null,
        }),
      ),
    ).toEqual([]);
  });
});

describe("新增参数非法输入", () => {
  it("体积模式缺少体积或密度时给出中文错误且不输出成本", () => {
    const missingVolume = calculatePrintCost(
      input({
        weightSource: "volume",
        materialGrams: undefined,
        printVolumeCm3: null,
        materialDensityGPerCm3: 1.24,
      }),
    );
    const missingDensity = calculatePrintCost(
      input({
        weightSource: "volume",
        materialGrams: undefined,
        printVolumeCm3: 100,
        materialDensityGPerCm3: null,
      }),
    );

    expect(missingVolume.errors).toContain("打印体积必须是有效数字");
    expect(missingDensity.errors).toContain("材料密度必须是有效数字");
    expect(missingVolume.unit).toBeNull();
    expect(missingDensity.unit).toBeNull();
    expect(missingVolume.weight).toBeNull();
    expect(missingDensity.weight).toBeNull();
  });

  it.each([
    ["printVolumeCm3", "打印体积"],
    ["materialDensityGPerCm3", "材料密度"],
    ["infillPercent", "填充比例"],
    ["supportPercent", "支撑比例"],
  ] as const)("%s 为 NaN、负数或超上限时提示明确范围", (field, label) => {
    const nanErrors = validatePrintCostInput(input({ [field]: Number.NaN }));
    const negativeErrors = validatePrintCostInput(input({ [field]: -1 }));
    const max = LIMITS[field].max;
    const upperErrors = validatePrintCostInput(input({ [field]: max + 1 }));

    expect(nanErrors).toContain(`${label}必须是有效数字`);
    expect(negativeErrors.join("\n")).toMatch(
      new RegExp(`${label}需在 0–${max}`),
    );
    expect(upperErrors.join("\n")).toMatch(
      new RegExp(`${label}需在 0–${max}`),
    );
  });

  it("无穷大、非法重量来源和非法材料类型无效", () => {
    expect(
      validatePrintCostInput(
        input({ printVolumeCm3: Number.POSITIVE_INFINITY }),
      ),
    ).toContain("打印体积必须是有效数字");
    expect(
      validatePrintCostInput(
        input({ weightSource: "unknown" as PrintCostInput["weightSource"] }),
      ),
    ).toContain("重量来源必须是切片克数或打印体积");
    expect(
      validatePrintCostInput(
        input({ material: "unknown" as PrintCostInput["material"] }),
      ),
    ).toContain("耗材类型无效，请选择常见材料或自定义");
  });
});
