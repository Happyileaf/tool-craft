/** 注册表 defaultSampleInput 可直接使用的双文件小型 LCOV 示例。 */
export const DEFAULT_SAMPLE_INPUT = `TN:demo-service
SF:src/math.ts
FN:2,add
FN:6,divide
FNDA:3,add
FNDA:0,divide
FNF:2
FNH:1
DA:2,3
DA:3,3
DA:6,0
DA:7,0
LF:4
LH:2
BRDA:3,0,0,2
BRDA:3,0,1,0
BRDA:6,0,0,-
BRF:3
BRH:1
end_of_record
SF:src/logger.ts
FN:1,log
FNDA:1,log
DA:1,1
DA:2,1
BRDA:1,0,0,1
BRDA:2,0,0,0
end_of_record
`;

export const DEFAULT_THRESHOLD = 80;

export const SORT_OPTIONS = [
  { label: '行覆盖率：低到高', value: 'line-asc' },
  { label: '分支覆盖率：低到高', value: 'branch-asc' },
  { label: '文件名', value: 'name' },
] as const;
