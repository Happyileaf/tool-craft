"use client";

import React from "react";
import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Input,
  Select,
  Space,
  Switch,
  Tag,
  message,
} from "antd";
import {
  ClearOutlined,
  CopyOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { copyToClipboard } from "@/lib/utils";
import {
  DATA_PATH_AUTO,
  DATA_PATH_OPTIONS,
  DEFAULT_CSV_FILE_NAME,
  DEFAULT_DATA_PATH,
  DEFAULT_DELIMITER,
  DEFAULT_INCLUDE_BOM,
  DEFAULT_JSON_SAMPLE,
  DELIMITER_OPTIONS,
  ARRAY_MODE_OPTIONS,
} from "./constants";
import {
  convertJsonToCsv,
  type CsvDelimiter,
  type ObjectArrayMode,
} from "./utils/nestedCsv";
import styles from "./index.module.css";

interface JsonNestedCsvExporterProps {
  /** 工具首次载入时填入的样例内容 */
  defaultInput?: string;
}

/**
 * 嵌套 JSON → CSV 导出器：自动解包常见 API 响应，展开点路径与对象数组，
 * 并在浏览器本地完成 CSV 预览、复制和下载。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选默认 JSON 输入
 * @returns 嵌套 JSON 导出界面
 */
const JsonNestedCsvExporter: React.FC<JsonNestedCsvExporterProps> = ({
  defaultInput,
}) => {
  const [input, setInput] = React.useState(defaultInput || DEFAULT_JSON_SAMPLE);
  const [dataPath, setDataPath] = React.useState(DEFAULT_DATA_PATH);
  const [delimiter, setDelimiter] =
    React.useState<CsvDelimiter>(DEFAULT_DELIMITER);
  const [includeBom, setIncludeBom] = React.useState(DEFAULT_INCLUDE_BOM);
  const [arrayMode, setArrayMode] =
    React.useState<ObjectArrayMode>("expand");

  const conversion = React.useMemo(() => {
    try {
      return {
        result: convertJsonToCsv(input, {
          dataPath,
          delimiter,
          includeBom,
          arrayMode,
        }),
        error: null,
      };
    } catch (caught) {
      return {
        result: null,
        error:
          caught instanceof Error ? caught.message : "转换失败，请检查输入",
      };
    }
  }, [input, dataPath, delimiter, includeBom, arrayMode]);

  const { result, error } = conversion;
  const isEmptyInput = result === null && !error;

  const handleLoadSample = () => {
    setInput(DEFAULT_JSON_SAMPLE);
    setDataPath(DATA_PATH_AUTO);
  };

  const handleClear = () => {
    setInput("");
  };

  const handleCopy = async () => {
    if (!result?.csv) return;
    try {
      await copyToClipboard(result.csv);
      message.success("CSV 已复制");
    } catch {
      message.error("复制失败，请手动选择预览文本复制");
    }
  };

  const handleDownload = () => {
    if (!result?.csv) return;
    const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = DEFAULT_CSV_FILE_NAME;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    message.success("CSV 已开始下载");
  };

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div className={styles.optionGroup}>
          <label className={styles.optionItem}>
            <span>记录数组路径</span>
            <AutoComplete
              value={dataPath}
              onChange={setDataPath}
              options={DATA_PATH_OPTIONS}
              style={{ width: 280 }}
              placeholder="auto 或 data.items"
              filterOption={(inputValue, option) =>
                String(option?.value ?? "")
                  .toLowerCase()
                  .includes(inputValue.toLowerCase()) ||
                String(option?.label ?? "")
                  .toLowerCase()
                  .includes(inputValue.toLowerCase())
              }
            />
          </label>
          <label className={styles.optionItem}>
            <span>对象数组</span>
            <Select
              value={arrayMode}
              onChange={setArrayMode}
              options={ARRAY_MODE_OPTIONS}
              style={{ width: 230 }}
            />
          </label>
          <label className={styles.optionItem}>
            <span>分隔符</span>
            <Select
              value={delimiter}
              onChange={setDelimiter}
              options={DELIMITER_OPTIONS}
              style={{ width: 130 }}
            />
          </label>
          <label className={styles.switchOption}>
            <Switch
              checked={includeBom}
              onChange={setIncludeBom}
              size="small"
            />
            <span>UTF-8 BOM（便于 Excel 识别中文）</span>
          </label>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={handleLoadSample}>
            载入示例
          </Button>
          <Button icon={<ClearOutlined />} onClick={handleClear}>
            清空
          </Button>
        </Space>
      </div>

      <div className={styles.stats}>
        {result ? (
          <>
            <Tag color="blue">来源：{result.selectedPath}</Tag>
            <Tag>{result.inputRecordCount} 条主记录</Tag>
            <Tag color="geekblue">{result.rows.length} 行数据</Tag>
            <Tag>{result.headers.length} 列</Tag>
          </>
        ) : (
          <Tag>等待有效 JSON</Tag>
        )}
        <span>处理均在浏览器本地完成，输入不会上传</span>
      </div>

      {error ? (
        <Alert
          className={styles.error}
          type="error"
          showIcon
          message="无法生成 CSV"
          description={error}
        />
      ) : null}

      <div className={styles.panels}>
        <Card title="输入 JSON" className={styles.card}>
          <Input.TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="粘贴对象数组，或包含 data / items / list / records 数组的 JSON 对象..."
            autoSize={{ minRows: 14, maxRows: 28 }}
            spellCheck={false}
          />
        </Card>

        <Card
          title="CSV 预览"
          className={styles.card}
          extra={
            result?.csv ? (
              <Space>
                <Button
                  size="small"
                  icon={<CopyOutlined />}
                  onClick={handleCopy}
                >
                  复制
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={handleDownload}
                >
                  下载 CSV
                </Button>
              </Space>
            ) : null
          }
        >
          {error ? (
            <div className={styles.placeholder}>
              修正左侧 JSON 或数据路径后，将自动重新生成。
            </div>
          ) : (
            <Input.TextArea
              value={result?.csv ?? ""}
              readOnly
              placeholder={
                isEmptyInput
                  ? "输入 JSON 后，CSV 将实时显示在这里"
                  : result && result.headers.length === 0
                    ? "记录数组为空，或记录中没有可导出的字段，因此 CSV 没有表头与正文。"
                    : "正在生成 CSV..."
              }
              autoSize={{ minRows: 14, maxRows: 28 }}
              spellCheck={false}
            />
          )}
        </Card>
      </div>

      <div className={styles.hint}>
        <p>
          <strong>展开规则：</strong>嵌套对象使用点路径（如{" "}
          <code>customer.address.city</code>
          ）；默认将非空且元素全部为对象的数组展开为多行，路径不保留数组下标（如{" "}
          <code>orders.items.price</code>），并复制其他字段。也可切换为将整个对象数组序列化为一个
          JSON 单元格。
        </p>
        <p>
          多个可展开数组按字段首次遍历顺序做笛卡尔积，例如 2 个 orders × 3 个
          payments 得到 6
          行；嵌套对象数组继续递归展开。标量数组、混合数组、空数组和空对象不拆行，序列化为紧凑
          JSON 字符串。所有行的键按首次出现顺序取并集，缺失值与{" "}
          <code>null</code> 输出为空。
        </p>
        <p>
          单元格按 RFC 4180 转义；可切换分号、Tab 和 UTF-8
          BOM。为避免浏览器内存耗尽，主记录、展开行、 单元格、单字段长度及 CSV
          正文均设有上限，超限时明确报错，不会静默截断。
        </p>
      </div>
    </div>
  );
};

export default JsonNestedCsvExporter;
