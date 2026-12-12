import { describe, it, expect } from 'vitest';
import {
  gaussianElimination,
  solveNodal,
  toConductance,
  type ResistorConnection,
} from './nodal';

describe('toConductance 电阻/电导换算与校验', () => {
  it('电阻换算为电导并拒绝非正值', () => {
    expect(toConductance({ from: 1, to: 0, resistance: 10 })).toBeCloseTo(0.1, 12);
    expect(toConductance({ from: 1, to: 0, conductance: 0.25 })).toBe(0.25);
    expect(() => toConductance({ from: 1, to: 0, resistance: 0 })).toThrow(/正有限值/);
    expect(() => toConductance({ from: 1, to: 0 })).toThrow(/电阻或电导/);
  });
});

describe('gaussianElimination 高斯消元', () => {
  it('求解一般线性方程组并处理行交换', () => {
    // [1 2; 3 4] x = [5; 11] → x=[1,2]
    const x = gaussianElimination(
      [
        [1, 2],
        [3, 4],
      ],
      [5, 11],
    );
    expect(x[0]).toBeCloseTo(1, 10);
    expect(x[1]).toBeCloseTo(2, 10);
  });

  it('奇异矩阵抛错', () => {
    expect(() =>
      gaussianElimination(
        [
          [1, 1],
          [2, 2],
        ],
        [1, 2],
      ),
    ).toThrow(/奇异/);
  });
});

describe('solveNodal 节点电压法', () => {
  it('单节点经电阻接地 + 电流注入：V = I·R', () => {
    // 节点 1 经 10Ω 接地，注入 2A → V1 = 20V，电阻功率 = V²/R = 40W
    const result = solveNodal(
      1,
      [{ from: 1, to: 0, resistance: 10 }],
      [{ node: 1, current: 2 }],
    );
    expect(result.nodeVoltages[0]!.voltage).toBeCloseTo(20, 9);
    expect(result.branches[0]!.current).toBeCloseTo(2, 9);
    expect(result.totalResistorPower).toBeCloseTo(40, 9);
    expect(result.totalSourcePower).toBeCloseTo(40, 9);
    expect(result.powerBalanceError).toBeLessThan(1e-9);
  });

  it('两节点分压电路：电导矩阵自/互导纳符号正确', () => {
    // 节点1—节点2 为 2Ω，节点2 经 4Ω 接地；节点1 注入 3A
    const connections: ResistorConnection[] = [
      { from: 1, to: 2, resistance: 2 },
      { from: 2, to: 0, resistance: 4 },
    ];
    const result = solveNodal(2, connections, [{ node: 1, current: 3 }]);
    // G = [0.5 -0.5; -0.5 0.75], I=[3,0]
    expect(result.conductanceMatrix[0]![0]).toBeCloseTo(0.5, 12);
    expect(result.conductanceMatrix[0]![1]).toBeCloseTo(-0.5, 12);
    expect(result.conductanceMatrix[1]![1]).toBeCloseTo(0.75, 12);
    // 解：0.5(V1−V2)=3；−0.5V1+0.75V2=0 → V1=18, V2=12
    expect(result.nodeVoltages[0]!.voltage).toBeCloseTo(18, 9);
    expect(result.nodeVoltages[1]!.voltage).toBeCloseTo(12, 9);
    // 支路电流方向 1→2：(18−12)/2=3A
    expect(result.branches[0]!.current).toBeCloseTo(3, 9);
    expect(result.powerBalanceError).toBeLessThan(1e-9);
  });

  it('显式参考地节点被排除，三节点电路可解', () => {
    // 节点3 设为参考地；节点1、2 各经电阻与地及彼此相连
    const connections: ResistorConnection[] = [
      { from: 1, to: 3, resistance: 1 },
      { from: 2, to: 3, resistance: 1 },
      { from: 1, to: 2, resistance: 2 },
    ];
    const result = solveNodal(
      3,
      connections,
      [
        { node: 1, current: 1 },
        { node: 2, current: 0 },
      ],
      3,
    );
    expect(result.nodeVoltages.find((v) => v.node === 3)).toBeUndefined();
    const v1 = result.nodeVoltages.find((v) => v.node === 1)!.voltage;
    const v2 = result.nodeVoltages.find((v) => v.node === 2)!.voltage;
    // 节点1 KCL：1 = (V1)/1 + (V1−V2)/2；节点2：0 = V2 + (V2−V1)/2
    expect(1 - (v1 + (v1 - v2) / 2)).toBeCloseTo(0, 9);
    expect(v2 + (v2 - v1) / 2).toBeCloseTo(0, 9);
    expect(result.powerBalanceError).toBeLessThan(1e-9);
  });

  it('悬空节点（无任何连接）导致奇异矩阵并报错', () => {
    expect(() =>
      solveNodal(
        2,
        [{ from: 1, to: 0, resistance: 5 }],
        [{ node: 1, current: 1 }],
      ),
    ).toThrow(/奇异/);
  });

  it('非法节点编号与零电阻短路报错', () => {
    expect(() =>
      solveNodal(1, [{ from: 1, to: 5, resistance: 2 }], []),
    ).toThrow(/节点编号非法/);
    expect(() =>
      solveNodal(2, [{ from: 1, to: 2, resistance: 0 }], []),
    ).toThrow(/正有限值/);
  });
});
