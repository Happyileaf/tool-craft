/** 默认示例覆盖多字段分组、空组、空值、非数值、特殊字符和 CRLF 之外的常规输入。 */
export const DEFAULT_SAMPLE_INPUT = [
  '大区,月份,城市,销售员,金额,订单数,备注',
  '华东,2026-01,上海,林岚,1200,3,"优先,客户"',
  '华东,2026-01,上海,周远,800,2,已完成',
  '华北,2026-01,北京,陈晨,1500,4,"含""引号"""',
  '华东,2026-02,上海,林岚,,1,待补金额',
  '华北,2026-01,北京,陈晨,abc,2,非数值示例',
  '华东,2026-02,杭州,许宁,900,1,',
  '华南,2026-02,深圳,赵安,1100,3,"多行\n备注"',
  ',2026-02,未知,赵安,300,1,空地区归入空组',
].join('\n');

export const DEFAULT_GROUP_COLUMNS = ['大区', '月份'];

export const DEFAULT_METRIC_COLUMN = '金额';

export const PREVIEW_PAGE_SIZE = 10;

export const PAGE_SIZE_OPTIONS = [10, 20, 50];

export const MAX_DECIMAL_PLACES = 6;

export const INPUT_CHARACTER_LIMIT = 5_000_000;
export const INPUT_ROW_LIMIT = 100_000;
export const INPUT_CELL_LIMIT = 1_000_000;
