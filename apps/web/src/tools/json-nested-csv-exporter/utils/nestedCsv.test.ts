import { describe, expect, it } from "vitest";
import {
  collectHeaders,
  convertJsonToCsv,
  expandRecords,
  parseInput,
  toCsv,
  type CsvRow,
} from "./nestedCsv";

describe("parseInput", () => {
  it("空白输入返回 null，并去除 UTF-8 BOM", () => {
    expect(parseInput("  \n")).toBeNull();
    expect(parseInput('\uFEFF[{"id":1}]')?.selectedPath).toBe("$");
  });

  it("接受根对象数组", () => {
    const parsed = parseInput('[{"id":1},{"id":2}]');
    expect(parsed?.records).toEqual([{ id: 1 }, { id: 2 }]);
    expect(parsed?.selectedPath).toBe("$");
  });

  it("自动识别 data/items/list/records，并按固定优先级选择", () => {
    expect(parseInput('{"data":[{"id":1}]}')?.selectedPath).toBe("data");
    expect(parseInput('{"items":[{"id":1}]}')?.selectedPath).toBe("items");
    expect(parseInput('{"list":[{"id":1}]}')?.selectedPath).toBe("list");
    expect(parseInput('{"records":[{"id":1}]}')?.selectedPath).toBe("records");
    expect(
      parseInput('{"items":[{"id":1}],"records":[{"id":2}]}')?.selectedPath,
    ).toBe("items");
  });

  it("支持手动指定点路径和 $ 根路径", () => {
    const text = '{"response":{"result":{"rows":[{"id":7}]}}}';
    expect(
      parseInput(text, { dataPath: "response.result.rows" })?.records,
    ).toEqual([{ id: 7 }]);
    expect(parseInput('[{"id":1}]', { dataPath: "$" })?.selectedPath).toBe("$");
    expect(parseInput('{"data":[]}', { dataPath: "data" })?.records).toEqual(
      [],
    );
  });

  it("非法 JSON、错误根对象和错误路径给出可读错误", () => {
    expect(() => parseInput("{bad")).toThrow(/JSON 解析失败/);
    expect(() => parseInput('{"meta":{}}')).toThrow(/未找到记录数组/);
    expect(() => parseInput('{"data":{"id":1}}', { dataPath: "data" })).toThrow(
      /不是数组/,
    );
    expect(() => parseInput('{"data":[]}', { dataPath: "data.items" })).toThrow(
      /不存在/,
    );
    expect(() =>
      parseInput('{"data":[]}', { dataPath: "data..items" }),
    ).toThrow(/空片段/);
    expect(() => parseInput('{"data":{}}', { dataPath: "$" })).toThrow(
      /根节点不是数组/,
    );
  });

  it("主记录不是对象时明确报错", () => {
    expect(() => parseInput("[1,2]")).toThrow(/第 1 条主记录不是对象/);
  });
});

describe("expandRecords", () => {
  it("嵌套对象使用点路径，标量数组与空对象序列化为紧凑 JSON", () => {
    const rows = expandRecords([
      {
        id: 1,
        profile: { name: "Ada", address: { city: "上海" } },
        tags: ["json", "csv"],
        emptyObject: {},
        emptyArray: [],
        nil: null,
      },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: 1,
      "profile.name": "Ada",
      "profile.address.city": "上海",
      tags: '["json","csv"]',
      emptyObject: "{}",
      emptyArray: "[]",
      nil: null,
    });
    expect(collectHeaders(rows)).toEqual([
      "id",
      "profile.name",
      "profile.address.city",
      "tags",
      "emptyObject",
      "emptyArray",
      "nil",
    ]);
  });

  it("对象数组展开为多行，列路径不含数组索引并复制主记录", () => {
    const rows = expandRecords([
      {
        orderId: "o-1",
        orders: [
          { sku: "a", price: 10 },
          { sku: "b", price: 20 },
        ],
        paid: true,
      },
    ]);

    expect(rows).toEqual([
      { orderId: "o-1", "orders.sku": "a", "orders.price": 10, paid: true },
      { orderId: "o-1", "orders.sku": "b", "orders.price": 20, paid: true },
    ]);
    expect(collectHeaders(rows)).toEqual([
      "orderId",
      "orders.sku",
      "orders.price",
      "paid",
    ]);
    expect(collectHeaders(rows).join(",")).not.toMatch(/\[\d+\]/);
  });

  it("多个对象数组按键遍历顺序做笛卡尔积，内层数组变化更快", () => {
    const rows = expandRecords([
      {
        id: 1,
        a: [{ x: 1 }, { x: 2 }],
        b: [{ y: "p" }, { y: "q" }],
      },
    ]);

    expect(rows.map((row) => [row.id, row["a.x"], row["b.y"]])).toEqual([
      [1, 1, "p"],
      [1, 1, "q"],
      [1, 2, "p"],
      [1, 2, "q"],
    ]);
  });

  it("对象数组内部的嵌套对象数组继续展开", () => {
    const rows = expandRecords([
      {
        orderId: "o-1",
        orders: [
          { items: [{ price: 1 }, { price: 2 }] },
          { items: [{ price: 3 }] },
        ],
      },
    ]);

    expect(rows.map((row) => row["orders.items.price"])).toEqual([1, 2, 3]);
    expect(rows.map((row) => row.orderId)).toEqual(["o-1", "o-1", "o-1"]);
  });

  it("混合标量与对象的数组不拆行，整体保留为 JSON", () => {
    const rows = expandRecords([{ value: [1, { a: 2 }] }]);
    expect(rows).toEqual([{ value: '[1,{"a":2}]' }]);
  });

  it("异构键取并集，缺失路径与 null 都为空，表头保持首次出现顺序", () => {
    const rows = expandRecords([
      { a: 1 },
      { b: 2, nested: { c: 3 } },
      { a: 4, nil: null },
    ]);
    const headers = collectHeaders(rows);

    expect(headers).toEqual(["a", "b", "nested.c", "nil"]);
    expect(
      rows.map((row) => headers.map((header) => row[header] ?? "")),
    ).toEqual([
      [1, "", "", ""],
      ["", 2, 3, ""],
      [4, "", "", ""],
    ]);
  });

  it("同一条记录中字面点号键与嵌套路径冲突时报错", () => {
    expect(() => expandRecords([{ "a.b": 1, a: { b: 2 } }])).toThrow(
      /列路径.*发生冲突/,
    );
  });
});

describe("toCsv", () => {
  it("按 RFC 4180 转义逗号、双引号、CR 与 LF", () => {
    const rows: CsvRow[] = [
      { name: "Doe, John", note: 'say "hi"', lines: "a\nb\r\nc\r" },
    ];
    expect(toCsv(rows)).toBe(
      'name,note,lines\n"Doe, John","say ""hi""","a\nb\r\nc\r"',
    );
  });

  it("缺失键和 null 输出空单元格，表头也会转义", () => {
    const rows: CsvRow[] = [{ "a,b": 1 }, { "a,b": null, c: "x" }];
    expect(toCsv(rows)).toBe('"a,b",c\n1,\n,x');
  });

  it("支持分号、Tab 与 UTF-8 BOM", () => {
    const rows: CsvRow[] = [{ a: "x;y", b: 1 }];
    expect(toCsv(rows, { delimiter: ";" })).toBe('a;b\n"x;y";1');
    expect(toCsv([{ a: "x\ty", b: 1 }], { delimiter: "\t" })).toBe(
      'a\tb\n"x\ty"\t1',
    );
    expect(toCsv(rows, { includeBom: true })).toBe("\uFEFFa,b\nx;y,1");
  });

  it("空行集合或没有任何列时返回空字符串", () => {
    expect(toCsv([])).toBe("");
    expect(toCsv([{}])).toBe("");
  });

  it("非法分隔符报错", () => {
    expect(() => toCsv([{ a: 1 }], { delimiter: "|" })).toThrow(/分隔符/);
  });
});

describe("上限与完整转换", () => {
  it("输入主记录数超限报错且不截断", () => {
    expect(() =>
      parseInput('[{"a":1},{"a":2}]', { limits: { maxInputRecords: 1 } }),
    ).toThrow(/输入主记录数为 2.*上限 1/);
  });

  it("对象数组展开行数超限报错", () => {
    const records = [{ items: [{ x: 1 }, { x: 2 }, { x: 3 }] }];
    expect(() =>
      expandRecords(records, { limits: { maxExpandedRows: 2 } }),
    ).toThrow(/超过上限 2.*不会静默截断/);
  });

  it("单元格总数、单单元格长度和 CSV 长度超限报错", () => {
    const rows: CsvRow[] = [
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ];
    expect(() => toCsv(rows, { limits: { maxCells: 3 } })).toThrow(
      /4 个单元格.*上限 3/,
    );
    expect(() =>
      expandRecords([{ a: "12345" }], { limits: { maxCellLength: 4 } }),
    ).toThrow(/单单元格上限 4/);
    expect(() =>
      toCsv([{ a: "12345" }], { limits: { maxCsvLength: 6 } }),
    ).toThrow(/CSV 正文长度超过上限/);
  });

  it("完整转换自动解包 data 并返回统计信息", () => {
    const result = convertJsonToCsv(
      JSON.stringify({ data: [{ id: 1, meta: { city: "上海" } }] }),
    );
    expect(result?.csv).toBe("id,meta.city\n1,上海");
    expect(result?.inputRecordCount).toBe(1);
    expect(result?.selectedPath).toBe("data");
    expect(result?.headers).toEqual(["id", "meta.city"]);
  });

  it("空输入、空数组与空对象数组可区分地返回", () => {
    expect(convertJsonToCsv("")).toBeNull();
    expect(convertJsonToCsv("[]")?.csv).toBe("");
    expect(convertJsonToCsv('{"data":[]}')?.selectedPath).toBe("data");
    expect(convertJsonToCsv("[{}]")?.rows).toEqual([{}]);
  });

  it("对象数组可整体序列化为 JSON 单元格而不拆行", () => {
    const records = [
      { id: 1, orders: [{ sku: "A" }, { sku: "B" }] },
      { id: 2, orders: [] },
    ];

    const expanded = expandRecords(records, { arrayMode: "json" });

    expect(expanded).toHaveLength(2);
    expect(expanded[0]).toEqual({
      id: 1,
      orders: '[{"sku":"A"},{"sku":"B"}]',
    });
    expect(expanded[1]).toEqual({ id: 2, orders: "[]" });

    const result = convertJsonToCsv(JSON.stringify(records), {
      arrayMode: "json",
      includeBom: false,
    });
    if (!result) throw new Error("Expected CSV conversion result");
    expect(result.rows).toHaveLength(2);
    expect(result.headers).toEqual(["id", "orders"]);
    expect(result.csv).toContain('"[{""sku"":""A""},{""sku"":""B""}]"');
    expect(result.csv).not.toContain("orders.sku");
  });

  it("嵌套对象中的对象数组也遵循 JSON 单元格模式", () => {
    const rows = expandRecords(
      [{ customer: { addresses: [{ city: "上海" }, { city: "北京" }] } }],
      { arrayMode: "json" },
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.["customer.addresses"]).toBe(
      '[{"city":"上海"},{"city":"北京"}]',
    );
    expect(rows[0]?.["customer.addresses.city"]).toBeUndefined();
  });

  it("拒绝未知对象数组模式", () => {
    expect(() =>
      expandRecords([{ id: 1 }], {
        arrayMode: "unknown" as "expand",
      }),
    ).toThrow("对象数组处理方式");
  });
});
