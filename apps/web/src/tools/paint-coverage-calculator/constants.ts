/** 涂料用量估算器的默认值、选项与计算说明 */

import type { PaintMode } from './utils/calculator';

/** 默认房间长度（m） */
export const DEFAULT_LENGTH = 5;

/** 默认房间宽度（m） */
export const DEFAULT_WIDTH = 4;

/** 默认房间层高（m） */
export const DEFAULT_HEIGHT = 2.8;

/** 默认涂刷模式 */
export const DEFAULT_MODE: PaintMode = 'both';

/** 默认涂刷遍数 */
export const DEFAULT_COATS = 2;

/** 默认单遍涂布率（m²/L） */
export const DEFAULT_COVERAGE_RATE = 10;

/** 默认损耗百分比 */
export const DEFAULT_WASTE_PERCENT = 10;

/** 默认每桶容量（L） */
export const DEFAULT_BUCKET_SIZE = 5;

/** 新增洞口的默认面积（m²） */
export const DEFAULT_OPENING_AREA = 1;

/** 初始门洞与窗洞面积（m²） */
export const DEFAULT_OPENING_AREAS = [1.8, 1.5];

/** 涂刷模式选项 */
export const PAINT_MODE_OPTIONS: { label: string; value: PaintMode }[] = [
  { label: '仅墙面', value: 'walls' },
  { label: '仅天花板', value: 'ceiling' },
  { label: '墙面 + 天花板', value: 'both' },
];

/** 计算假设与公式 */
export const CALCULATION_NOTES = [
  '墙面毛面积 = 2 ×（长 + 宽）× 层高；天花板面积 = 长 × 宽。按规整矩形房间计算，未扣除踢脚线，也不考虑墙面斜坡、楼梯间或异形结构。',
  '仅墙面和墙面 + 天花板模式会扣除全部门窗洞口面积；仅天花板模式不扣洞口。若洞口总面积超过墙面毛面积，工具会提示检查输入，而不会把负面积带入计算。',
  '总施工面积 = 单遍有效面积 × 涂刷遍数；理论漆量 = 总施工面积 ÷ 每升单遍涂布率；采购量 = 理论漆量 ×（1 + 损耗率）。',
  '桶数按采购量 ÷ 每桶容量向上取整；有涂刷面积时至少计 1 桶，单遍有效面积为 0 时桶数为 0。预计成本 = 桶数 × 每桶价格，价格留空时不估算成本。',
  '涂布率、遍数、损耗与实际遮盖力、基层吸水率、施工方式及产品说明有关。结果是采购参考值，建议按产品说明书并结合现场情况适当预留补漆用量。',
];
