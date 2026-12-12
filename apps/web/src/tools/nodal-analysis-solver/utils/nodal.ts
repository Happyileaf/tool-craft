/**
 * 节点电压法（Nodal Analysis）核心：纯函数实现，不依赖 DOM / React，可直接在 Node 测试环境运行。
 *
 * 用户描述节点、节点间电阻（电导）连接与电流源注入，工具按 KCL 自动组装
 * 节点导纳矩阵 G（对角自导纳、非对角互导纳取负）与电流向量 I，
 * 经部分主元高斯消元求解 G·V=I，并回代支路电流与功耗、做功率平衡校验。
 */

/** 电导视为零（对应电阻无穷大 / 悬空）的阈值 */
const MIN_CONDUCTANCE = 1e-15;

/** 主元视为零（矩阵奇异）的阈值 */
const PIVOT_EPS = 1e-12;

/** 两节点间的电阻 / 电导连接 */
export interface ResistorConnection {
  /** 起始节点编号（1-based 用户编号） */
  from: number;
  /** 终止节点编号（1-based 用户编号；0 表示参考地） */
  to: number;
  /** 电阻值（欧姆，正数）；与 conductance 二选一 */
  resistance?: number;
  /** 电导值（西门子，正数）；与 resistance 二选一 */
  conductance?: number;
}

/** 独立电流源：注入节点的电流（A，正表示向该节点注入） */
export interface CurrentSource {
  /** 注入节点编号（1-based；接参考地时直接注入该节点） */
  node: number;
  /** 电流（A），正值注入节点、负值抽出节点 */
  current: number;
}

/** 求解后的单条支路结果 */
export interface BranchResult {
  /** 原始连接序号，从 1 开始 */
  index: number;
  from: number;
  to: number;
  /** 该支路电导（S） */
  conductance: number;
  /** 该支路电阻（Ω） */
  resistance: number;
  /** 支路电流（A），方向 from → to：G·(V_from − V_to)，地节点电压取 0 */
  current: number;
  /** 电阻耗散功率（W）：G·(ΔV)² */
  power: number;
}

/** 节点电压法求解结果 */
export interface NodalResult {
  /** 非参考节点电压（V），按节点编号升序 */
  nodeVoltages: { node: number; voltage: number }[];
  /** 组装出的节点导纳矩阵 G（方阵，行列均按非参考节点升序） */
  conductanceMatrix: number[][];
  /** 电流注入向量 I（A） */
  currentVector: number[];
  /** 各支路电流与功耗 */
  branches: BranchResult[];
  /** 所有电阻耗散功率之和（W） */
  totalResistorPower: number;
  /** 所有电流源提供功率之和（W），按 P=V_node·I 注入计 */
  totalSourcePower: number;
  /** 功率平衡残差（W），理想情况下接近 0 */
  powerBalanceError: number;
}

/**
 * 把一条连接的电阻 / 电导输入统一换算为电导（S）
 *
 * @param connection - 电阻或电导连接
 * @returns 电导值
 */
export function toConductance(connection: ResistorConnection): number {
  if (connection.conductance !== undefined) {
    if (!(connection.conductance > 0) || !Number.isFinite(connection.conductance)) {
      throw new Error(`节点 ${connection.from}→${connection.to} 的电导必须为正有限值`);
    }
    return connection.conductance;
  }
  if (connection.resistance === undefined) {
    throw new Error(`节点 ${connection.from}→${connection.to} 的连接必须提供电阻或电导`);
  }
  if (!(connection.resistance > 0) || !Number.isFinite(connection.resistance)) {
    throw new Error(`节点 ${connection.from}→${connection.to} 的电阻必须为正有限值（零电阻短路不允许）`);
  }
  return 1 / connection.resistance;
}

/**
 * 部分主元高斯消元求解线性方程组 A·x = b
 *
 * @param matrix - 方阵 A（会被复制，不修改入参）
 * @param vector - 右端向量 b
 * @returns 解向量 x
 */
export function gaussianElimination(matrix: number[][], vector: number[]): number[] {
  const n = matrix.length;
  if (n === 0) {
    return [];
  }
  const a = matrix.map((row) => [...row]);
  const b = [...vector];

  for (let col = 0; col < n; col += 1) {
    // 部分主元：在当前列找绝对值最大的行
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) {
        pivot = row;
      }
    }
    if (Math.abs(a[pivot]![col]!) < PIVOT_EPS) {
      throw new Error('导纳矩阵奇异：电路可能不连通、存在悬空节点或缺少有效参考地，无法唯一求解');
    }
    if (pivot !== col) {
      [a[col], a[pivot]] = [a[pivot]!, a[col]!];
      [b[col], b[pivot]] = [b[pivot]!, b[col]!];
    }

    // 前向消元
    for (let row = col + 1; row < n; row += 1) {
      const factor = a[row]![col]! / a[col]![col]!;
      for (let k = col; k < n; k += 1) {
        a[row]![k]! -= factor * a[col]![k]!;
      }
      b[row]! -= factor * b[col]!;
    }
  }

  // 回代
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = b[row]!;
    for (let k = row + 1; k < n; k += 1) {
      sum -= a[row]![k]! * x[k]!;
    }
    x[row] = sum / a[row]![row]!;
  }
  return x;
}

/**
 * 节点电压法主入口：组装 G·V=I 并求解
 *
 * @param nodeCount - 节点总数（不含参考地，节点编号 1…nodeCount）
 * @param connections - 电阻 / 电导连接（to=0 表示接地）
 * @param sources - 独立电流源注入
 * @param referenceNode - 参考地节点编号；默认 0（虚拟地，所有编号节点均为未知量）
 * @returns 节点电压、导纳矩阵、支路结果与功率平衡
 */
export function solveNodal(
  nodeCount: number,
  connections: ReadonlyArray<ResistorConnection>,
  sources: ReadonlyArray<CurrentSource>,
  referenceNode = 0,
): NodalResult {
  if (!Number.isInteger(nodeCount) || nodeCount <= 0) {
    throw new Error('节点数必须为正整数');
  }
  if (referenceNode < 0 || referenceNode > nodeCount) {
    throw new Error(`参考地节点编号必须在 0…${nodeCount} 之间`);
  }

  // 未知节点：1…nodeCount 中排除参考地
  const unknownNodes = Array.from({ length: nodeCount }, (_, i) => i + 1).filter(
    (node) => node !== referenceNode,
  );
  const indexOf = new Map<number, number>();
  unknownNodes.forEach((node, index) => indexOf.set(node, index));
  const n = unknownNodes.length;

  const g: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const current = new Array<number>(n).fill(0);

  const branches: BranchResult[] = connections.map((connection, connectionIndex) => {
    const { from, to } = connection;
    if (from < 1 || from > nodeCount || to < 0 || to > nodeCount || from === to) {
      throw new Error(`第 ${connectionIndex + 1} 条连接的节点编号非法（from=${from}, to=${to}）`);
    }
    const conductance = toConductance(connection);
    if (conductance < MIN_CONDUCTANCE) {
      throw new Error(`第 ${connectionIndex + 1} 条连接电导接近零，等同于悬空，请检查电阻是否过大`);
    }

    // Stamp 到导纳矩阵：接地只填自导纳，否则填自导纳并填负互导纳
    const i = indexOf.get(from);
    const j = indexOf.get(to);
    if (i !== undefined) {
      g[i]![i]! += conductance;
    }
    if (j !== undefined) {
      g[j]![j]! += conductance;
    }
    if (i !== undefined && j !== undefined) {
      g[i]![j]! -= conductance;
      g[j]![i]! -= conductance;
    }

    return {
      index: connectionIndex + 1,
      from,
      to,
      conductance,
      resistance: 1 / conductance,
      current: 0,
      power: 0,
    };
  });

  // 电流源注入向量
  sources.forEach((source) => {
    if (source.node < 1 || source.node > nodeCount) {
      throw new Error(`电流源节点编号非法：${source.node}`);
    }
    const idx = indexOf.get(source.node);
    if (idx === undefined) {
      // 注入参考地的电流不参与未知节点方程
      return;
    }
    current[idx]! += source.current;
  });

  const voltages = gaussianElimination(g, current);
  const voltageOf = (node: number): number => (node === referenceNode ? 0 : voltages[indexOf.get(node)!]!);

  // 回代支路电流与功耗
  let totalResistorPower = 0;
  branches.forEach((branch) => {
    const vFrom = voltageOf(branch.from);
    const vTo = voltageOf(branch.to);
    const delta = vFrom - vTo;
    branch.current = branch.conductance * delta;
    branch.power = branch.conductance * delta * delta;
    totalResistorPower += branch.power;
  });

  // 电流源提供功率：P = V_node · I（地节点电压为 0）
  const totalSourcePower = sources.reduce((sum, source) => {
    if (source.node === referenceNode) {
      return sum;
    }
    return sum + voltageOf(source.node) * source.current;
  }, 0);

  return {
    nodeVoltages: unknownNodes.map((node) => ({ node, voltage: voltageOf(node) })),
    conductanceMatrix: g,
    currentVector: current,
    branches,
    totalResistorPower,
    totalSourcePower,
    powerBalanceError: Math.abs(totalSourcePower - totalResistorPower),
  };
}
