"use client";

import React from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  InputNumber,
  Row,
  Segmented,
  Select,
  Statistic,
  message,
} from "antd";
import { CopyOutlined } from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import { copyToClipboard } from "@/lib/utils";
import {
  DEFAULT_PRINT_COST_INPUT,
  LIMITS,
  MATERIAL_PRESETS,
  type NumericPrintCostField,
  type PrintCostInput,
  type PrintMaterialId,
  type PrintWeightSource,
} from "./constants";
import { calculatePrintCost } from "./utils/cost";
import styles from "./index.module.css";

function formatMoney(value: number): string {
  return `¥${value.toFixed(2)}`;
}

const PrintCostCalculator: React.FC<ToolComponentProps> = () => {
  const [values, setValues] = React.useState<PrintCostInput>({
    ...DEFAULT_PRINT_COST_INPUT,
    weightSource: "grams",
    material: "custom",
    printVolumeCm3: null,
    materialDensityGPerCm3: 1.24,
    infillPercent: 0,
    supportPercent: 0,
  });
  const [copying, setCopying] = React.useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const result = React.useMemo(() => calculatePrintCost(values), [values]);

  const updateField = (field: NumericPrintCostField, value: number | null) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  const updateMaterialParameter = (
    field: "materialPricePerKg" | "materialDensityGPerCm3",
    value: number | null,
  ) => {
    setValues((current) => ({
      ...current,
      [field]: value,
      material: "custom",
    }));
  };

  const handleMaterialChange = (material: PrintMaterialId) => {
    const preset = MATERIAL_PRESETS.find((item) => item.id === material);
    setValues((current) => ({
      ...current,
      material,
      ...(preset
        ? {
            materialDensityGPerCm3: preset.densityGPerCm3,
            materialPricePerKg: preset.referencePricePerKg,
          }
        : {}),
    }));
  };

  const handleWeightSourceChange = (weightSource: PrintWeightSource) => {
    setValues((current) => ({ ...current, weightSource }));
  };

  const handleCopy = async () => {
    if (!result.unit || !result.batch || !result.weight) {
      return;
    }

    setCopying(true);
    try {
      await copyToClipboard(
        [
          "3D 打印成本估算",
          `单件计价克重（含填充、支撑与损耗）：${result.weight?.finalGrams.toFixed(2)} g`,
          `单件材料费：${formatMoney(result.unit.materialCost)}`,
          `单件电费：${formatMoney(result.unit.electricityCost)}`,
          `单件合计：${formatMoney(result.unit.totalCost)}`,
          `批量数量：${values.quantity} 件`,
          `批量材料费：${formatMoney(result.batch.materialCost)}`,
          `批量电费：${formatMoney(result.batch.electricityCost)}`,
          `批量总成本：${formatMoney(result.batch.totalCost)}`,
        ].join("\n"),
      );
      messageApi.success("成本摘要已复制");
    } catch {
      messageApi.error("复制失败，请手动选择结果复制");
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <Card title="打印与材料参数">
        <div className={styles.fieldGrid}>
          <label className={styles.field}>
            <span>耗材类型</span>
            <Select<PrintMaterialId>
              value={values.material ?? "custom"}
              onChange={handleMaterialChange}
              options={[
                ...MATERIAL_PRESETS.map((preset) => ({
                  value: preset.id,
                  label: `${preset.label} · ${preset.densityGPerCm3} g/cm³ · ${preset.referencePricePerKg} 元/kg`,
                })),
                { value: "custom", label: "自定义 / 手动输入" },
              ]}
            />
          </label>

          <div className={`${styles.field} ${styles.wideField}`}>
            <span>基础重量来源（单件）</span>
            <Segmented<PrintWeightSource>
              value={values.weightSource ?? "grams"}
              onChange={handleWeightSourceChange}
              options={[
                { value: "grams", label: "切片软件克数" },
                { value: "volume", label: "打印体积 × 材料密度" },
              ]}
            />
          </div>

          {values.weightSource === "volume" ? (
            <label className={styles.field}>
              <span>打印体积（单件）</span>
              <InputNumber
                min={LIMITS.printVolumeCm3.min}
                max={LIMITS.printVolumeCm3.max}
                step={1}
                value={values.printVolumeCm3}
                onChange={(value) => updateField("printVolumeCm3", value)}
                addonAfter="cm³"
                placeholder="如 100"
              />
            </label>
          ) : (
            <label className={styles.field}>
              <span>切片克数（单件基础重量）</span>
              <InputNumber
                min={LIMITS.materialGrams.min}
                max={LIMITS.materialGrams.max}
                step={1}
                value={values.materialGrams}
                onChange={(value) => updateField("materialGrams", value)}
                addonAfter="g"
                placeholder="如 120"
              />
            </label>
          )}

          <label className={styles.field}>
            <span>材料密度{values.weightSource === "volume" ? "（必填）" : ""}</span>
            <InputNumber
              min={LIMITS.materialDensityGPerCm3.min}
              max={LIMITS.materialDensityGPerCm3.max}
              step={0.01}
              value={values.materialDensityGPerCm3}
              onChange={(value) =>
                updateMaterialParameter("materialDensityGPerCm3", value)
              }
              addonAfter="g/cm³"
              placeholder="如 1.24"
            />
          </label>

          <label className={styles.field}>
            <span>填充比例（额外）</span>
            <InputNumber
              min={LIMITS.infillPercent.min}
              max={LIMITS.infillPercent.max}
              step={5}
              value={values.infillPercent}
              onChange={(value) => updateField("infillPercent", value)}
              addonAfter="%"
              placeholder="0–100"
            />
          </label>

          <label className={styles.field}>
            <span>支撑比例（额外）</span>
            <InputNumber
              min={LIMITS.supportPercent.min}
              max={LIMITS.supportPercent.max}
              step={5}
              value={values.supportPercent}
              onChange={(value) => updateField("supportPercent", value)}
              addonAfter="%"
              placeholder="0–100"
            />
          </label>

          <label className={styles.field}>
            <span>耗材单价（可手动修改）</span>
            <InputNumber
              min={LIMITS.materialPricePerKg.min}
              max={LIMITS.materialPricePerKg.max}
              step={1}
              value={values.materialPricePerKg}
              onChange={(value) =>
                updateMaterialParameter("materialPricePerKg", value)
              }
              addonAfter="元/kg"
              placeholder="如 200"
            />
          </label>

          <label className={styles.field}>
            <span>打印时长（单件）</span>
            <InputNumber
              min={LIMITS.printHours.min}
              max={LIMITS.printHours.max}
              step={0.5}
              value={values.printHours}
              onChange={(value) => updateField("printHours", value)}
              addonAfter="小时"
              placeholder="如 6"
            />
          </label>

          <label className={styles.field}>
            <span>打印机平均功率</span>
            <InputNumber
              min={LIMITS.printerPowerW.min}
              max={LIMITS.printerPowerW.max}
              step={10}
              value={values.printerPowerW}
              onChange={(value) => updateField("printerPowerW", value)}
              addonAfter="W"
              placeholder="如 150"
            />
          </label>

          <label className={styles.field}>
            <span>电价</span>
            <InputNumber
              min={LIMITS.electricityPricePerKwh.min}
              max={LIMITS.electricityPricePerKwh.max}
              step={0.05}
              value={values.electricityPricePerKwh}
              onChange={(value) => updateField("electricityPricePerKwh", value)}
              addonAfter="元/kWh"
              placeholder="如 0.6"
            />
          </label>

          <label className={styles.field}>
            <span>耗材损耗率</span>
            <InputNumber
              min={LIMITS.wastePercent.min}
              max={LIMITS.wastePercent.max}
              step={1}
              value={values.wastePercent}
              onChange={(value) => updateField("wastePercent", value)}
              addonAfter="%"
              placeholder="0–100"
            />
          </label>

          <label className={styles.field}>
            <span>批量数量</span>
            <InputNumber
              min={LIMITS.quantity.min}
              max={LIMITS.quantity.max}
              step={1}
              value={values.quantity}
              onChange={(value) => updateField("quantity", value)}
              addonAfter="件"
              placeholder="正整数"
            />
          </label>
        </div>
        <p className={styles.hint}>
          材料预设只填入常见密度与参考单价，价格不是实时报价，均可手动修改。
          克数/体积与打印时长均按单件填写；批量成本按相同参数乘以数量估算。
        </p>
        <p className={styles.hint}>
          填充与支撑比例是相对基础重量的<strong>额外百分比</strong>
          ，分别增加“基础克数 × 比例”的材料；若切片克数已包含填充/支撑则填
          0。损耗率再对计入填充与支撑后的重量计损耗。体积模式下，基础克重 =
          打印体积 × 材料密度。
        </p>
      </Card>

      {result.errors.length > 0 ? (
        <Alert
          type="error"
          showIcon
          message="输入有误，请修正后查看成本"
          description={
            <ul className={styles.errorList}>
              {result.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          }
        />
      ) : null}

      {result.unit && result.batch && result.weight ? (
        <Card
          title="成本估算结果"
          extra={
            <Button
              icon={<CopyOutlined />}
              loading={copying}
              onClick={handleCopy}
            >
              复制结果
            </Button>
          }
        >
          <div className={styles.weightSummary}>
            <div>
              <span>单件基础重量</span>
              <strong>{result.weight.baseGrams.toFixed(2)} g</strong>
              <small>
                {result.weight.source === "volume"
                  ? "体积 × 密度，未计填充/支撑/损耗"
                  : "切片克数，未计额外填充/支撑/损耗"}
              </small>
            </div>
            <div>
              <span>填充 + 支撑后</span>
              <strong>{result.weight.gramsBeforeWaste.toFixed(2)} g</strong>
              <small>
                填充 {result.weight.infillGrams.toFixed(2)} g + 支撑{" "}
                {result.weight.supportGrams.toFixed(2)} g
              </small>
            </div>
            <div className={styles.finalWeight}>
              <span>最终计价克重（含损耗）</span>
              <strong>{result.weight.finalGrams.toFixed(2)} g</strong>
              <small>
                损耗 {result.weight.wasteGrams.toFixed(2)} g（
                {result.weight.wastePercent}%）
              </small>
            </div>
          </div>

          <Row gutter={[16, 24]}>
            <Col xs={24} md={12}>
              <section className={styles.resultSection}>
                <h3>每件成本</h3>
                <Row gutter={[12, 16]}>
                  <Col span={12}>
                    <Statistic
                      title="材料费"
                      value={result.unit.materialCost}
                      precision={2}
                      prefix="¥"
                    />
                  </Col>
                  <Col span={12}>
                    <Statistic
                      title="电费"
                      value={result.unit.electricityCost}
                      precision={2}
                      prefix="¥"
                    />
                  </Col>
                  <Col span={24}>
                    <Statistic
                      title="单件合计"
                      value={result.unit.totalCost}
                      precision={2}
                      prefix="¥"
                      valueStyle={{ color: "#1677ff", fontWeight: 650 }}
                    />
                  </Col>
                </Row>
              </section>
            </Col>

            <Col xs={24} md={12}>
              <section className={styles.resultSection}>
                <h3>批量总成本（{values.quantity} 件）</h3>
                <Row gutter={[12, 16]}>
                  <Col span={12}>
                    <Statistic
                      title="材料费"
                      value={result.batch.materialCost}
                      precision={2}
                      prefix="¥"
                    />
                  </Col>
                  <Col span={12}>
                    <Statistic
                      title="电费"
                      value={result.batch.electricityCost}
                      precision={2}
                      prefix="¥"
                    />
                  </Col>
                  <Col span={24}>
                    <Statistic
                      title="批量总成本"
                      value={result.batch.totalCost}
                      precision={2}
                      prefix="¥"
                      valueStyle={{ color: "#1677ff", fontWeight: 650 }}
                    />
                  </Col>
                </Row>
              </section>
            </Col>
          </Row>

          <Descriptions
            className={styles.details}
            title="计算明细"
            size="small"
            column={{ xs: 1, sm: 2, lg: 4 }}
            items={[
              {
                key: "beforeWaste",
                label: "损耗前克重（含填充/支撑）",
                children: `${result.weight.gramsBeforeWaste.toFixed(2)} g`,
              },
              {
                key: "finalWeight",
                label: "单件最终计价克重（含损耗）",
                children: `${result.weight.finalGrams.toFixed(2)} g`,
              },
              {
                key: "batchWeight",
                label: "整批计价克重",
                children: `${(result.weight.finalGrams * (values.quantity ?? 0)).toFixed(2)} g`,
              },
              {
                key: "waste",
                label: "耗材损耗率",
                children: `${values.wastePercent}%`,
              },
              {
                key: "quantity",
                label: "批量数量",
                children: `${values.quantity} 件`,
              },
              {
                key: "material",
                label: "单件材料费",
                children: formatMoney(result.unit.materialCost),
              },
              {
                key: "electricity",
                label: "单件电费",
                children: formatMoney(result.unit.electricityCost),
              },
            ]}
          />
        </Card>
      ) : null}

      <Card title="计算口径">
        <Descriptions
          size="small"
          column={1}
          items={[
            {
              key: "weight",
              label: "计价克重",
              children:
                "基础克重 = 切片克数，或打印体积（cm³）× 密度（g/cm³）；填充/支撑增量 = 基础克重 × 对应比例。损耗前克重 = 基础克重 + 填充增量 + 支撑增量；最终计价克重 = 损耗前克重 ×（1 + 损耗率 ÷ 100）。若切片克数已包含填充/支撑，两项额外比例应填 0。",
            },
            {
              key: "material",
              label: "材料成本",
              children:
                "损耗前克重 ÷ 1000 × 耗材单价（元/kg）×（1 + 损耗率 ÷ 100），即最终计价克重 ÷ 1000 × 单价。",
            },
            {
              key: "electricity",
              label: "电费",
              children:
                "打印机功率（W）÷ 1000 × 打印时长（小时）× 电价（元/kWh）",
            },
            {
              key: "unit",
              label: "单件与批量",
              children:
                "单件合计 = 材料费 + 电费；批量总成本 = 单件合计 × 数量。",
            },
            {
              key: "scope",
              label: "估算范围",
              children:
                "仅含耗材与打印用电，不含人工、设备折旧、维护、失败重打、物流及税费；按恒定平均功率估算。",
            },
          ]}
        />
        <p className={styles.hint}>
          金额展示保留两位小数，计算过程不提前取整；实际账单可能因电价规则与打印功耗波动而不同。
        </p>
      </Card>
    </div>
  );
};

export default PrintCostCalculator;
