/**
 * 节点电压法求解器常量
 */

/** 允许的最大节点数 */
export const MAX_NODES = 12;

/** 允许的最大连接条数 */
export const MAX_CONNECTIONS = 24;

/** 允许的最大电流源数量 */
export const MAX_SOURCES = 12;

/** 一键示例电路：单节点经电阻接地 */
export interface NodalExample {
  key: string;
  label: string;
  nodeCount: number;
  referenceNode: number;
  connections: { from: number; to: number; resistance: number }[];
  sources: { node: number; current: number }[];
}

export const EXAMPLES: readonly NodalExample[] = [
  {
    key: 'single',
    label: '单节点：10Ω 接地 + 2A 注入',
    nodeCount: 1,
    referenceNode: 0,
    connections: [{ from: 1, to: 0, resistance: 10 }],
    sources: [{ node: 1, current: 2 }],
  },
  {
    key: 'divider',
    label: '两节点分压：2Ω + 4Ω，3A 注入',
    nodeCount: 2,
    referenceNode: 0,
    connections: [
      { from: 1, to: 2, resistance: 2 },
      { from: 2, to: 0, resistance: 4 },
    ],
    sources: [{ node: 1, current: 3 }],
  },
  {
    key: 'three',
    label: '三节点（节点 3 为参考地）',
    nodeCount: 3,
    referenceNode: 3,
    connections: [
      { from: 1, to: 3, resistance: 1 },
      { from: 2, to: 3, resistance: 1 },
      { from: 1, to: 2, resistance: 2 },
    ],
    sources: [{ node: 1, current: 1 }],
  },
];
