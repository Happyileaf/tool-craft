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
  Statistic,
  message,
} from "antd";
import { CopyOutlined } from "@ant-design/icons";
import type { ToolComponentProps } from "../loaders";
import { copyToClipboard } from "@/lib/utils";
import {
  DEFAULT_PRINT_COST_INPUT,
  LIMITS,
  type PrintCostInput,
} from "./constants";
import { calculatePrintCost, type PrintCostField } from "./utils/cost";
import styles from "./index.module.css";

function formatMoney(value: number): string {
  return `¥${value.toFixed(2)}`;
}

const PrintCostCalculator: React.FC<ToolComponentProps> = () => {
  const [values, setValues] = React.useState<PrintCostInput>({
    ...DEFAULT_PRINT_COST_INPUT,
  });
  const [copying, setCopying] = React.useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const result = React.useMemo(() => calculatePrintCost(values), [values]);

  const updateField = (field: PrintCostField, value: number | null) => {
    setValues((current) => ({ ...current, [field]: value }));
  };

  const handleCopy = async () => {
    if (!result.unit || !result.batch) {
      return;
    }

    setCopying(true);
    try {
      await copyToClipboard(
        [
          "3D 打印成本估算",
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
            <span>耗材克数（单件）</span>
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

          <label className={styles.field}>
            <span>耗材单价</span>
            <InputNumber
              min={LIMITS.materialPricePerKg.min}
              max={LIMITS.materialPricePerKg.max}
              step={1}
              value={values.materialPricePerKg}
              onChange={(value) => updateField("materialPricePerKg", value)}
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
          克数与打印时长均按单件填写；批量成本按相同参数乘以数量估算。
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

      {result.unit && result.batch ? (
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
              key: "material",
              label: "材料成本",
              children: "克数 ÷ 1000 × 耗材单价（元/kg）×（1 + 损耗率 ÷ 100）",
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
