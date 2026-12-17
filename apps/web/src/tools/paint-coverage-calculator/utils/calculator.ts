/**
 * 房间墙面 / 天花板涂料用量计算（零依赖纯函数）。
 *
 * 面积单位为平方米，容量单位为升，价格单位为元。
 * 墙面毛面积 = 周长 × 层高；天花板面积 = 长 × 宽。
 * 洞口仅在涂刷墙面时扣除，天花板不扣除洞口。
 */

/** 涂刷模式 */
export type PaintMode = 'walls' | 'ceiling' | 'both';

/** 单个洞口：直接填写门或窗的面积 */
export interface PaintOpening {
  /** 洞口面积（m²），必须为有限非负数 */
  area: number;
}

/** 涂料用量计算输入 */
export interface PaintCoverageInput {
  /** 房间长度（m），大于 0 */
  length: number;
  /** 房间宽度（m），大于 0 */
  width: number;
  /** 房间层高（m），大于 0 */
  height: number;
  /** 涂刷模式 */
  mode: PaintMode;
  /** 门、窗等洞口；ceiling 模式下不参与扣除 */
  openings?: readonly PaintOpening[];
  /** 涂刷遍数，正整数 */
  coats: number;
  /** 每升涂料单遍涂布率（m²/L），大于 0 */
  coverageRate: number;
  /** 损耗百分比界面值（10 表示 10%），范围 0–100 */
  wastePercent: number;
  /** 每桶容量（L），大于 0 */
  bucketSize: number;
  /** 每桶价格（元）；null / undefined 表示不估算成本 */
  bucketPrice?: number | null;
}

/** 计算成功结果 */
export interface PaintCoverageSuccess {
  ok: true;
  error: null;
  /** 本次计入涂刷范围的墙面毛面积；ceiling 模式为 0 */
  wallGrossArea: number;
  /** 所有已填写洞口的面积合计；ceiling 模式仍返回原始合计但不扣除 */
  openingTotalArea: number;
  /** 实际从墙面扣除的洞口面积；ceiling 模式为 0 */
  openingDeduction: number;
  /** 扣除洞口后本次计入的墙面净面积；ceiling 模式为 0 */
  wallNetArea: number;
  /** 本次计入的天花板面积；walls 模式为 0 */
  ceilingArea: number;
  /** 单遍有效涂刷面积 = 墙面净面积 + 天花板面积 */
  effectiveArea: number;
  /** 总施工面积 = 有效面积 × 涂刷遍数 */
  totalConstructionArea: number;
  /** 未计损耗的理论漆量（L） */
  theoreticalLiters: number;
  /** 计入损耗后的采购量（L） */
  purchaseLiters: number;
  /** 按桶容量向上取整的采购桶数 */
  bucketCount: number;
  /** 预计材料成本；未提供单价时为 null */
  estimatedCost: number | null;
}

/** 计算失败结果 */
export interface PaintCoverageFailure {
  ok: false;
  error: string;
}

/** 计算结果 */
export type PaintCoverageResult = PaintCoverageSuccess | PaintCoverageFailure;

function failure(error: string): PaintCoverageFailure {
  return { ok: false, error };
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * 计算涂刷面积、理论漆量、采购量、整桶数与可选成本。
 * 非法输入或洞口面积超出墙面毛面积时返回 { ok: false, error }，不产生负面积。
 */
export function calculatePaintCoverage(input: PaintCoverageInput): PaintCoverageResult {
  const {
    length,
    width,
    height,
    mode,
    openings = [],
    coats,
    coverageRate,
    wastePercent,
    bucketSize,
    bucketPrice = null,
  } = input;

  if (!isPositiveFinite(length)) {
    return failure('房间长度必须为大于 0 的有限数字');
  }
  if (!isPositiveFinite(width)) {
    return failure('房间宽度必须为大于 0 的有限数字');
  }
  if (!isPositiveFinite(height)) {
    return failure('房间层高必须为大于 0 的有限数字');
  }
  if (mode !== 'walls' && mode !== 'ceiling' && mode !== 'both') {
    return failure('请选择有效的涂刷模式');
  }
  if (!Number.isSafeInteger(coats) || coats <= 0) {
    return failure('涂刷遍数必须为大于 0 的整数');
  }
  if (!isPositiveFinite(coverageRate)) {
    return failure('每升单遍涂布率必须为大于 0 的有限数字');
  }
  if (!Number.isFinite(wastePercent) || wastePercent < 0 || wastePercent > 100) {
    return failure('损耗百分比必须为 0–100 之间的有限数字');
  }
  if (!isPositiveFinite(bucketSize)) {
    return failure('每桶容量必须为大于 0 的有限数字');
  }
  if (
    bucketPrice !== null &&
    bucketPrice !== undefined &&
    (!Number.isFinite(bucketPrice) || bucketPrice < 0)
  ) {
    return failure('每桶价格必须为不小于 0 的有限数字，或留空');
  }

  let openingTotalArea = 0;
  for (let index = 0; index < openings.length; index += 1) {
    const area = openings[index]?.area;
    if (typeof area !== 'number' || !Number.isFinite(area) || area < 0) {
      return failure(`第 ${index + 1} 个洞口面积必须为不小于 0 的有限数字`);
    }
    openingTotalArea += area;
  }
  if (!Number.isFinite(openingTotalArea)) {
    return failure('洞口面积合计过大，请缩小输入数值');
  }

  const includesWalls = mode === 'walls' || mode === 'both';
  const includesCeiling = mode === 'ceiling' || mode === 'both';

  const wallGrossArea = includesWalls ? 2 * (length + width) * height : 0;
  if (!Number.isFinite(wallGrossArea)) {
    return failure('墙面毛面积超出可计算范围，请缩小房间尺寸');
  }

  // 仅容忍浮点运算末位误差；相对容差随面积缩放，不放行实际更大的洞口。
  const wallAreaTolerance =
    16 * Number.EPSILON * Math.max(wallGrossArea, openingTotalArea);
  if (includesWalls && openingTotalArea - wallGrossArea > wallAreaTolerance) {
    return failure(
      `洞口总面积 ${formatInputNumber(openingTotalArea)} m² 超过墙面毛面积 ${formatInputNumber(wallGrossArea)} m²，请检查洞口尺寸`,
    );
  }

  let openingDeduction = includesWalls
    ? Math.min(openingTotalArea, wallGrossArea)
    : 0;
  let wallNetArea = includesWalls ? Math.max(0, wallGrossArea - openingDeduction) : 0;
  if (includesWalls && openingTotalArea > 0 && wallNetArea <= wallAreaTolerance) {
    openingDeduction = wallGrossArea;
    wallNetArea = 0;
  }
  const ceilingArea = includesCeiling ? length * width : 0;
  const effectiveArea = wallNetArea + ceilingArea;

  if (!Number.isFinite(ceilingArea) || !Number.isFinite(effectiveArea)) {
    return failure('涂刷面积超出可计算范围，请缩小房间尺寸');
  }

  const totalConstructionArea = effectiveArea * coats;
  if (!Number.isFinite(totalConstructionArea)) {
    return failure('总施工面积超出可计算范围，请减少涂刷遍数或缩小房间尺寸');
  }

  const theoreticalLiters = totalConstructionArea / coverageRate;
  if (!Number.isFinite(theoreticalLiters)) {
    return failure('理论漆量超出可计算范围，请检查涂布率与涂刷面积');
  }

  const purchaseLiters = theoreticalLiters * (1 + wastePercent / 100);
  if (!Number.isFinite(purchaseLiters)) {
    return failure('采购漆量超出可计算范围，请检查损耗率与涂布率');
  }

  const rawBucketCount = purchaseLiters / bucketSize;
  if (!Number.isFinite(rawBucketCount)) {
    return failure('桶数超出可计算范围，请检查桶容量与采购漆量');
  }

  // 有实际涂刷面积时至少购买 1 桶；有效面积为 0 时无需购漆。
  const bucketCount = effectiveArea > 0 ? Math.max(1, Math.ceil(rawBucketCount)) : 0;
  if (!Number.isSafeInteger(bucketCount)) {
    return failure('所需桶数过大，请检查输入数值');
  }

  const estimatedCost =
    bucketPrice === null || bucketPrice === undefined ? null : bucketCount * bucketPrice;
  if (estimatedCost !== null && !Number.isFinite(estimatedCost)) {
    return failure('预计成本超出可计算范围，请检查每桶价格');
  }

  return {
    ok: true,
    error: null,
    wallGrossArea,
    openingTotalArea,
    openingDeduction,
    wallNetArea,
    ceilingArea,
    effectiveArea,
    totalConstructionArea,
    theoreticalLiters,
    purchaseLiters,
    bucketCount,
    estimatedCost,
  };
}

/** 错误信息中的数值格式，避免把长浮点尾数直接展示给用户 */
function formatInputNumber(value: number): string {
  return Number(value.toFixed(2)).toString();
}
