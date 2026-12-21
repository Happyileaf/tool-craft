# Idea 池（活动索引）

> 本文件是所有**未终态 Idea**的唯一活动索引，由「Idea Generation SOP」（`docs/sop/idea-generation/idea-generation-sop.md`）与「Tool Development SOP」（`docs/sop/tool-development/tool-development-sop.md`）共同维护。格式规范、类型、来源与状态机见 [README.md](./README.md)。

## 规则

- 只有状态为 `Pending`、`Claimed`、`In Progress` 的 Idea 出现在本表，并占用 Idea 池容量。
- `Completed` / `Rejected` 必须从本表移除，分别归档至 [completed.md](./completed.md) / [rejected.md](./rejected.md)，不再占用容量；详情文件保留在 `idea-details/` 中，原始 ID 不删除、不复用。
- 每行的「状态」必须与对应详情文档中的状态严格一致；描述、设计内容与验收标准写在详情文件中，本表只保留索引字段。
- 容量上限以 README 配置（`MAX_PENDING_IDEAS`）为准，只统计 `Pending` 状态的 Idea。
- 详情链接使用相对路径 `./idea-details/<ID>.md`，新增或移动文件时必须保持链接有效。

## Idea 列表

| ID | Idea | Type | Source | Status | Created At | Claimed By | 详情 |
|---|---|---|---|---|---|---|---|
| 20260928103001 | CSV to JSON/JSON to CSV converter | Web Tool | Exploration | In Progress | 2026-09-28 | trae-agent | [详情](./idea-details/20260928103001.md) |
| 20260928103005 | HTML entity encoder/decoder | Web Tool | Exploration | In Progress | 2026-09-28 | trae-agent | [详情](./idea-details/20260928103005.md) |
| 20260928103007 | Lorem Ipsum generator | Web Tool | Exploration | In Progress | 2026-09-28 | trae-agent | [详情](./idea-details/20260928103007.md) |
| 20260928103009 | CRON expression parser | Web Tool | Exploration | In Progress | 2026-09-28 | trae-agent | [详情](./idea-details/20260928103009.md) |
| 20261017075143 | JSON to YAML converter | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017075143.md) |
| 20261017100231 | JSON to TypeScript interface generator | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100231.md) |
| 20261017100232 | Text case converter | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100232.md) |
| 20261017100233 | Number base and bit converter | Web Tool | Exploration | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100233.md) |
| 20261017100234 | TOTP (2FA) code generator | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100234.md) |
| 20261017100237 | CIDR / IP subnet calculator | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100237.md) |
| 20261017100238 | cURL to code converter | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017100238.md) |
| 20261017125916 | URL parser & query string editor | Web Tool | Exploration | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017125916.md) |
| 20261017125917 | Line operations (sort, dedupe, reverse, filter) | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017125917.md) |
| 20261017125919 | Random data generator | Web Tool | Exploration | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017125919.md) |
| 20261017140151 | Unix file permission (chmod) calculator | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017140151.md) |
| 20261017140152 | .gitignore generator | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017140152.md) |
| 20261017140154 | Base32 encoder/decoder | Web Tool | Existing Gap | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017140154.md) |
| 20261017140155 | Programming string literal escape/unescape | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017140155.md) |
| 20261017160149 | CSS unit converter (px / rem / em / pt) | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017160149.md) |
| 20261017160151 | Semantic version (SemVer) parser & comparator | Web Tool | Exploration | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017160151.md) |
| 20261017160152 | Unit & measurement converter | Web Tool | Existing Gap | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017160152.md) |
| 20261017160153 | Unicode character inspector & invisible character detector | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017160153.md) |
| 20261017183430 | RSA / 非对称密钥对生成器与加解密 | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183430.md) |
| 20261017183431 | Base58 & Base58Check 编解码器 | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183431.md) |
| 20261017183432 | 摩尔斯电码编解码器 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183432.md) |
| 20261017183434 | 数字转中文大写金额 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183434.md) |
| 20261017183437 | 百分比计算器 | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183437.md) |
| 20261017183438 | 图片与 Base64 Data URI 互转 | Web Tool | Existing Gap | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017183438.md) |
| 20261017200232 | 字符集解码与乱码修复 | Web Tool | Existing Gap | Pending | 2026-10-17 | | [详情](./idea-details/20261017200232.md) |
| 20261017200238 | Markdown 表格生成器 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017200238.md) |
| 20261017200239 | robots.txt 生成器 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017200239.md) |
| 20261017200240 | MIME 类型速查与识别 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017200240.md) |
| 20261017220043 | 地理坐标格式转换（十进制 ↔ 度分秒） | Web Tool | Exploration | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261017220043.md) |
| 20261017220045 | vCard（VCF）名片生成器 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017220045.md) |
| 20261017220047 | 开源许可证生成器 | Web Tool | Exploration | Claimed | 2026-10-17 | trae-agent | [详情](./idea-details/20261017220047.md) |
| 20261017220048 | HTTP 安全响应头生成器（CSP / HSTS 等） | Web Tool | Existing Gap | In Progress | 2026-10-17 | trae-agent @ 2026-11-03 18:05 CST | [详情](./idea-details/20261017220048.md) |
| 20261017220049 | 列表集合运算（交集 / 并集 / 差集） | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017220049.md) |
| 20261017220050 | 小数与分数互转 | Web Tool | Exploration | In Progress | 2026-10-17 | trae-agent | [详情](./idea-details/20261017220050.md) |
| 20261018000142 | Open Graph / SEO 元标签生成器 | Web Tool | Exploration | In Progress | 2026-10-18 | trae-agent @ 2026-11-03 18:05 CST | [详情](./idea-details/20261018000142.md) |
| 20261018000143 | JSON 结构化差异对比 | Web Tool | Existing Gap | In Progress | 2026-10-18 | trae-agent | [详情](./idea-details/20261018000143.md) |
| 20261018000145 | MAC 地址格式转换与校验 | Web Tool | Exploration | In Progress | 2026-10-18 | trae-agent | [详情](./idea-details/20261018000145.md) |
| 20261018000146 | Markdown 目录（TOC）生成器 | Web Tool | Exploration | In Progress | 2026-10-18 | trae-agent | [详情](./idea-details/20261018000146.md) |
| 20261018000148 | 哈希类型识别器 | Web Tool | Existing Gap | In Progress | 2026-10-18 | trae-agent | [详情](./idea-details/20261018000148.md) |
| 20261018000149 | CSS clamp() 流式排版生成器 | Web Tool | Exploration | Claimed | 2026-10-18 | trae-agent | [详情](./idea-details/20261018000149.md) |
| 20261021180759 | JSON flatten / unflatten（嵌套对象与点路径互转） | Web Tool | Existing Gap | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021180759.md) |
| 20261021180800 | Cookie 字符串解析与生成器 | Web Tool | Exploration | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021180800.md) |
| 20261021180803 | 贷款 / 月供计算器（等额本息与等额本金） | Web Tool | Exploration | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021180803.md) |
| 20261021180804 | JSON to CSV flatten 导出（嵌套数组展开） | Web Tool | Existing Gap | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021180804.md) |
| 20261021221301 | 本地文件哈希校验（拖拽文件计算 MD5/SHA 校验和） | Web Tool | Existing Gap | Claimed | 2026-10-21 | trae-agent | [详情](./idea-details/20261021221301.md) |
| 20261021221302 | UUID 解析校验器（版本/变体/时间戳提取与合法性检查） | Web Tool | Existing Gap | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021221302.md) |
| 20261021221304 | Flexbox 布局可视化生成器（输出 CSS） | Web Tool | Exploration | Pending | 2026-10-21 | | [详情](./idea-details/20261021221304.md) |
| 20261021221306 | IBAN 银行账号校验与格式化（校验位算法） | Web Tool | External Reference | In Progress | 2026-10-21 | trae-agent | [详情](./idea-details/20261021221306.md) |
| 20261021221308 | docker run 命令转 docker-compose.yml | Web Tool | External Reference | In Progress | 2026-10-21 | 20261112180415 (trae-agent) | [详情](./idea-details/20261021221308.md) |
| 20261022221403 | 全角/半角字符批量转换器 | Web Tool | Existing Gap | In Progress | 2026-10-22 | trae-agent | [详情](./idea-details/20261022221403.md) |
| 20261022221408 | ASCII 文件树生成器 | Web Tool | Exploration | In Progress | 2026-10-22 | trae-agent | [详情](./idea-details/20261022221408.md) |
| 20261022221409 | ANSI 终端颜色码生成器 | Web Tool | Exploration | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261022221409.md) |
| 20261023020508 | iCalendar (.ics) 日历事件文件生成器 | Web Tool | Exploration | In Progress | 2026-10-23 | 20261112180415 (trae-agent) | [详情](./idea-details/20261023020508.md) |
| 20261023020509 | Web App Manifest 生成器 | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023020509.md) |
| 20261023020510 | CSS 形状生成器 | Web Tool | Exploration | Claimed | 2026-10-23 | trae-agent | [详情](./idea-details/20261023020510.md) |
| 20261023020513 | sitemap.xml 生成器 | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023020513.md) |
| 20261023040530 | CSS Grid 布局可视化生成器 | Web Tool | Existing Gap | Pending | 2026-10-23 | | [详情](./idea-details/20261023040530.md) |
| 20261023040531 | SVG 源码预览与 PNG 导出 | Web Tool | Existing Gap | Pending | 2026-10-23 | | [详情](./idea-details/20261023040531.md) |
| 20261023040532 | CSS @keyframes 动画生成器 | Web Tool | Existing Gap | Pending | 2026-10-23 | | [详情](./idea-details/20261023040532.md) |
| 20261023040533 | 排列组合计算器 | Web Tool | Exploration | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023040533.md) |
| 20261023040535 | nginx server 配置生成器 | Web Tool | External Reference | Pending | 2026-10-23 | | [详情](./idea-details/20261023040535.md) |
| 20261023040539 | ISBN-10 ↔ ISBN-13 校验与互转 | Web Tool | Exploration | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023040539.md) |
| 20261023081556 | CHANGELOG.md 生成器（Keep a Changelog） | Web Tool | Exploration | Claimed | 2026-10-23 | trae-agent | [详情](./idea-details/20261023081556.md) |
| 20261023141142 | CSS transform 矩阵计算器 | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023141142.md) |
| 20261023141143 | 日出日落与晨昏时刻计算器 | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023141143.md) |
| 20261023141144 | 屏幕 PPI / 像素密度计算器 | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023141144.md) |
| 20261023141145 | 文件下载时间估算器 | Web Tool | Exploration | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023141145.md) |
| 20261023141146 | JSON-LD 结构化数据生成器 | Web Tool | Existing Gap | Pending | 2026-10-23 | | [详情](./idea-details/20261023141146.md) |
| 20261023141147 | BPM 音符时长与延迟时间计算器 | Web Tool | Exploration | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023141147.md) |
| 20261023200245 | OAuth2 PKCE 生成器（code_verifier / code_challenge） | Web Tool | Existing Gap | In Progress | 2026-10-23 | trae-agent | [详情](./idea-details/20261023200245.md) |
| 20261026020134 | Ascii85 / Base85 编解码器 | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026020134.md) |
| 20261026020135 | 统一社会信用代码校验与解析器 | Web Tool | Exploration | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026020135.md) |
| 20261026020137 | 密码学安全随机整数 / 抽签 / 分组 / 洗牌工具 | Web Tool | Exploration | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026020137.md) |
| 20261026020139 | JSON ↔ JSON Lines（NDJSON）互转器 | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026020139.md) |
| 20261026082024 | Nano ID 字符串标识符生成器 | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026082024.md) |
| 20261026082025 | Base45（RFC 9285）编解码器 | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026082025.md) |
| 20261026082026 | Bencode 编解码器（.torrent 数据解析与生成） | Web Tool | External Reference | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026082026.md) |
| 20261026082027 | 非加密哈希计算器（FNV / MurmurHash3 / djb2 等） | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026082027.md) |
| 20261026082028 | 复利与定投收益计算器 | Web Tool | Exploration | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026082028.md) |
| 20261026140923 | 数字英文读法转换器（Number to English Words） | Web Tool | Exploration | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026140923.md) |
| 20261026140924 | MessagePack ↔ JSON 双向编解码器 | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026140924.md) |
| 20261026140926 | 换行符检测与批量转换器（LF / CRLF / CR） | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026140926.md) |
| 20261026140927 | 知名 TCP/UDP 端口号速查表 | Web Tool | External Reference | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026140927.md) |
| 20261026200350 | 原始 HTTP 报文解析器（请求 / 响应） | Web Tool | Existing Gap | In Progress | 2026-10-26 | trae-agent | [详情](./idea-details/20261026200350.md) |
| 20261027020214 | DMARC 记录生成与校验器 | Web Tool | Existing Gap | Claimed | 2026-10-27 | trae-agent | [详情](./idea-details/20261027020214.md) |
| 20261027020216 | 多时区会议时间规划器 | Web Tool | Exploration | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027020216.md) |
| 20261027040226 | 色温 ↔ RGB/HEX 双向转换器（开尔文色温计算器） | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027040226.md) |
| 20261027081101 | 文件魔数（Magic Number）签名识别器 | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027081101.md) |
| 20261027081102 | 线性回归与相关系数计算器 | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027081102.md) |
| 20261027081103 | 个人所得税计算器（工资薪金 / 年终奖） | Web Tool | Exploration | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027081103.md) |
| 20261027081105 | RSS / Atom Feed 生成器 | Web Tool | Exploration | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027081105.md) |
| 20261027140131 | PBKDF2 密钥派生计算器（RFC 8018） | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027140131.md) |
| 20261027140132 | Bech32 / Bech32m 编解码器（BIP-173 / BIP-350） | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027140132.md) |
| 20261027140134 | IP 地址范围 → 最小 CIDR 列表聚合器（IPv4 / IPv6） | Web Tool | Existing Gap | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027140134.md) |
| 20261027201026 | ASCII 码表查询器（字符 / 十进制 / 十六进制 / 二进制对照） | Web Tool | External Reference | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027201026.md) |
| 20261027201028 | 概率分布计算器（正态 / 二项 / 泊松 PMF、PDF、CDF 与分位） | Web Tool | Exploration | Claimed | 2026-10-27 | trae-agent | [详情](./idea-details/20261027201028.md) |
| 20261027201029 | 欧姆定律与功率计算器（V / I / R / P 知二求二） | Web Tool | Exploration | In Progress | 2026-10-27 | trae-agent | [详情](./idea-details/20261027201029.md) |
| 20261028020202 | Sqids / Hashids 短 ID 编解码器 | Web Tool | External Reference | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028020202.md) |
| 20261028020204 | BIP-39 助记词生成与校验器 | Web Tool | External Reference | Pending | 2026-10-28 | | [详情](./idea-details/20261028020204.md) |
| 20261028020206 | Java .properties 配置与 JSON 双向转换器 | Web Tool | Existing Gap | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028020206.md) |
| 20261028081033 | 以太坊地址 EIP-55 校验和编码与校验器 | Web Tool | Existing Gap | Claimed | 2026-10-28 | trae-agent | [详情](./idea-details/20261028081033.md) |
| 20261028081035 | BMI 身体质量指数计算器（中国 / WHO 双标准分级） | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028081035.md) |
| 20261028140205 | JSONC / 宽松 JSON 转标准 JSON（注释与尾随逗号剥离） | Web Tool | Existing Gap | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028140205.md) |
| 20261028140206 | 二进制 ↔ Gray 码（格雷码）双向转换器 | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028140206.md) |
| 20261028140207 | WebSocket Sec-WebSocket-Accept 握手头计算器 | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028140207.md) |
| 20261028140208 | MongoDB ObjectId 生成与解析器（时间戳 / 随机 / 计数器拆解） | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028140208.md) |
| 20261028140209 | 以太坊 RLP（Recursive Length Prefix）递归长度前缀编解码器 | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028140209.md) |
| 20261028202203 | JSON 键名命名风格批量递归转换器（camelCase / snake_case / kebab-case 等） | Web Tool | Existing Gap | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028202203.md) |
| 20261028202205 | 三角形求解器（已知三边/两边夹角/两角一边解三角形） | Web Tool | Exploration | In Progress | 2026-10-28 | trae-agent | [详情](./idea-details/20261028202205.md) |
| 20261029020231 | Base91（basE91）文本与字节编解码器 | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029020231.md) |
| 20261029020232 | 增值税计算器（含税 / 不含税互算与税额拆分） | Web Tool | Exploration | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029020232.md) |
| 20261029020233 | 跑步配速、完赛时间与速度互算计算器 | Web Tool | Exploration | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029020233.md) |
| 20261029020234 | 分贝 dB 与增益 / 衰减倍数互转器 | Web Tool | Exploration | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029020234.md) |
| 20261029020235 | mailto 邮件链接生成器（收件人 / 抄送 / 密送 / 主题 / 正文） | Web Tool | Exploration | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029020235.md) |
| 20261029080301 | Magnet 磁力链接解析与生成器 | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029080301.md) |
| 20261029080302 | Web Mercator 瓦片坐标计算器 | Web Tool | External Reference | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029080302.md) |
| 20261029080304 | 儒略日（JD / MJD）与公历日期互转器 | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261029080304.md) |
| 20261029080306 | 一元二次 / 三次方程求根计算器 | Web Tool | Exploration | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029080306.md) |
| 20261029140201 | SRI 子资源完整性哈希生成器（Subresource Integrity） | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029140201.md) |
| 20261029140202 | HKDF 密钥派生计算器（RFC 5869） | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029140202.md) |
| 20261029140203 | JSON Patch 应用器（RFC 6902） | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029140203.md) |
| 20261029140204 | Plus Codes（Open Location Code）编解码器 | Web Tool | Exploration | Claimed | 2026-10-29 | trae-agent | [详情](./idea-details/20261029140204.md) |
| 20261029140205 | 中文数字 ↔ 阿拉伯数字双向转换器（含大写金额用字） | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029140205.md) |
| 20261029200825 | UUID v3 / v5 名称型 UUID 生成器（RFC 9562 命名空间哈希） | Web Tool | Existing Gap | In Progress | 2026-10-29 | trae-agent | [详情](./idea-details/20261029200825.md) |
| 20261029200826 | JWK Thumbprint 指纹计算器（RFC 7638） | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261029200826.md) |
| 20261030021004 | AWS SigV4 请求签名生成器 | Web Tool | Exploration | Pending | 2026-10-30 | | [详情](./idea-details/20261030021004.md) |
| 20261030021006 | JSON 转 Zod schema 生成器 | Web Tool | Existing Gap | Claimed | 2026-10-30 | trae-agent | [详情](./idea-details/20261030021006.md) |
| 20261030021007 | multipart/form-data 请求体构造器 | Web Tool | Existing Gap | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030021007.md) |
| 20261030021008 | SHA-3 / Keccak 哈希计算器（FIPS 202） | Web Tool | Existing Gap | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030021008.md) |
| 20261030080719 | Intel HEX 解析与校验和工具 | Web Tool | Existing Gap | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030080719.md) |
| 20261030080720 | UTM ↔ WGS84 经纬度坐标互转器 | Web Tool | Existing Gap | Pending | 2026-10-30 | | [详情](./idea-details/20261030080720.md) |
| 20261030080721 | ISIN 证券识别码校验器 | Web Tool | External Reference | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030080721.md) |
| 20261030140201 | JSON 转 Go struct 生成器 | Web Tool | Existing Gap | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030140201.md) |
| 20261030140202 | Maidenhead 网格定位（QTH Locator）编解码器 | Web Tool | External Reference | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030140202.md) |
| 20261030140203 | EUI-64 / SLAAC IPv6 链路本地地址计算器 | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261030140203.md) |
| 20261030140204 | Verhoeff / Damm 校验位计算器 | Web Tool | Exploration | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030140204.md) |
| 20261030140205 | BMR 基础代谢与 TDEE 每日热量消耗计算器 | Web Tool | Exploration | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030140205.md) |
| 20261030200911 | systemd .service 单元文件生成器 | Web Tool | Exploration | In Progress | 2026-10-30 | trae-agent | [详情](./idea-details/20261030200911.md) |
| 20261031020750 | Unified Diff / Patch 解析与统计查看器 | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031020750.md) |
| 20261031020752 | ELF 文件头解析器 | Web Tool | Exploration | Pending | 2026-10-31 | | [详情](./idea-details/20261031020752.md) |
| 20261031020753 | C 结构体位域打包 / 解包器 | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031020753.md) |
| 20261031080655 | ZIP 归档结构解析器（只读列目录与元数据展示） | Web Tool | Exploration | Pending | 2026-10-31 | | [详情](./idea-details/20261031080655.md) |
| 20261031080656 | MRZ 机读旅行证件校验器（TD1 / TD2 / TD3 护照机读码校验） | Web Tool | External Reference | Claimed | 2026-10-31 | trae-agent | [详情](./idea-details/20261031080656.md) |
| 20261031080657 | AA 分账计算器（多人费用分摊与最小转账结算） | Web Tool | Exploration | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031080657.md) |
| 20261031140456 | PNG 文件 chunk 结构解析器（IHDR / IDAT / IEND 等） | Web Tool | Existing Gap | Pending | 2026-10-31 | | [详情](./idea-details/20261031140456.md) |
| 20261031140457 | TAR 归档结构解析器（512 字节头与文件目录树展示） | Web Tool | Existing Gap | Pending | 2026-10-31 | | [详情](./idea-details/20261031140457.md) |
| 20261031140458 | 四元数 ↔ 欧拉角 ↔ 旋转矩阵互转器 | Web Tool | Exploration | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031140458.md) |
| 20261031140459 | 英文文本可读性评分器（Flesch Reading Ease / Grade Level） | Web Tool | Exploration | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031140459.md) |
| 20261031201036 | WAV（RIFF）音频文件头与 chunk 解析器 | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031201036.md) |
| 20261031201037 | SQLite 数据库文件头解析器（前 100 字节只读） | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031201037.md) |
| 20261031201039 | 定点数 Qm.n / Q 格式转换与运算可视化器 | Web Tool | Existing Gap | Claimed | 2026-10-31 | trae-agent | [详情](./idea-details/20261031201039.md) |
| 20261031201040 | HTTP Digest 认证响应计算器（RFC 2617 / RFC 7616） | Web Tool | Existing Gap | In Progress | 2026-10-31 | trae-agent | [详情](./idea-details/20261031201040.md) |
| 20261101020825 | MP4 / ISO-BMFF atom（box）结构解析器（只读树） | Web Tool | Existing Gap | Pending | 2026-11-01 | | [详情](./idea-details/20261101020825.md) |
| 20261101020827 | Shamir 秘密分片与恢复工具（GF(2⁸)，Shamir's Secret Sharing） | Web Tool | Existing Gap | Pending | 2026-11-01 | | [详情](./idea-details/20261101020827.md) |
| 20261101080346 | CIE Lab 色差计算器（ΔE76 / ΔE94 / ΔE2000，sRGB ↔ Lab） | Web Tool | Existing Gap | Pending | 2026-11-01 | | [详情](./idea-details/20261101080346.md) |
| 20261101140214 | RFC 2047 邮件头编码字解码器（=?…?= encoded-word） | Web Tool | Existing Gap | In Progress | 2026-11-01 | trae-agent | [详情](./idea-details/20261101140214.md) |
| 20261101140216 | TypeID 标识符生成与解析器（typeid 规范） | Web Tool | External Reference | Claimed | 2026-11-01 | trae-agent | [详情](./idea-details/20261101140216.md) |
| 20261101140217 | PHP serialize ↔ JSON 双向转换器 | Web Tool | Existing Gap | In Progress | 2026-11-01 | trae-agent @ 2026-11-03 18:05 CST | [详情](./idea-details/20261101140217.md) |
| 20261101140218 | HTTP Cache-Control 指令解析与缓存新鲜度计算器（RFC 9111） | Web Tool | Existing Gap | In Progress | 2026-11-01 | trae-agent | [详情](./idea-details/20261101140218.md) |
| 20261101201002 | Encoded Polyline Algorithm Format 折线编解码器（Google 精度 5 / 精度 6） | Web Tool | External Reference | In Progress | 2026-11-01 | trae-agent @ 2026-11-03 18:05 CST | [详情](./idea-details/20261101201002.md) |
| 20261101201003 | Redis RESP2/RESP3 协议编解码器（含 inline 与 RESP3 类型） | Web Tool | Existing Gap | In Progress | 2026-11-01 | 2026-11-13 · feat/tool-development-20261113060152-trae-agent | [详情](./idea-details/20261101201003.md) |
| 20261101201004 | HAR 1.2 / 1.3 归档文件解析与请求摘要查看器（JSON 安全解析） | Web Tool | Existing Gap | Pending | 2026-11-01 | | [详情](./idea-details/20261101201004.md) |
| 20261102020124 | Git 底层对象哈希计算器（blob / tree / commit / tag，git hash-object 等价） | Web Tool | Exploration | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102020124.md) |
| 20261102020125 | Java .class 字节码文件头解析器（魔数 / 版本 / 常量池计数与条目只读树） | Web Tool | Exploration | Pending | 2026-11-02 | | [详情](./idea-details/20261102020125.md) |
| 20261102020126 | CAS 化学物质登记号校验器（CAS Registry Number 模 10 校验位） | Web Tool | Exploration | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102020126.md) |
| 20261102020127 | RC 滤波器参数计算器（一阶低通 / 高通截止频率、时间常数与电阻电容互求） | Web Tool | Exploration | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102020127.md) |
| 20261102020128 | Apple .strings 本地化文件 ↔ JSON 双向转换器（iOS / macOS Localizable.strings） | Web Tool | Existing Gap | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102020128.md) |
| 20261102080701 | Enigma 转子密码机加解密模拟器 | Web Tool | External Reference | Pending | 2026-11-02 | | [详情](./idea-details/20261102080701.md) |
| 20261102080704 | 体感温度计算器（热指数 Heat Index / 风寒 Wind Chill） | Web Tool | Exploration | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102080704.md) |
| 20261102080705 | ECDH 密钥协商与 Ed25519 签名 / 验签工具 | Web Tool | Existing Gap | Pending | 2026-11-02 | | [详情](./idea-details/20261102080705.md) |
| 20261102200311 | WebAssembly 二进制模块（.wasm）section 结构只读解析器 | Web Tool | Existing Gap | Pending | 2026-11-02 | | [详情](./idea-details/20261102200311.md) |
| 20261102200313 | PE 文件头只读解析器（DOS header / COFF header / Optional header / Section table） | Web Tool | Existing Gap | Pending | 2026-11-02 | | [详情](./idea-details/20261102200313.md) |
| 20261102200314 | Source Map（.map）查看器与 VLQ mappings 解码器 | Web Tool | Existing Gap | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102200314.md) |
| 20261102200315 | 露点 / 湿球温度与气压海拔计算器 | Web Tool | Existing Gap | In Progress | 2026-11-02 | trae-agent | [详情](./idea-details/20261102200315.md) |
| 20261103081157 | JSON5 ↔ JSON 双向转换器 | Web Tool | Existing Gap | In Progress | 2026-11-03 | trae-agent @ 2026-11-03 18:05 CST | [详情](./idea-details/20261103081157.md) |
| 20261103081158 | BibTeX 条目解析器（.bib ↔ JSON / 格式化引用） | Web Tool | External Reference | Pending | 2026-11-03 | | [详情](./idea-details/20261103081158.md) |
| 20261103140201 | 假设检验计算器（t 检验 / 卡方检验） | Web Tool | External Reference | In Progress | 2026-11-03 | trae-agent | [详情](./idea-details/20261103140201.md) |
| 20261103140202 | 月相查询与月龄计算器 | Web Tool | External Reference | In Progress | 2026-11-03 | trae-agent | [详情](./idea-details/20261103140202.md) |
| 20261103140204 | Syslog 日志行解析与字段拆分器 | Web Tool | External Reference | In Progress | 2026-11-03 | trae-agent | [详情](./idea-details/20261103140204.md) |
| 20261103140205 | 加班工资计算器（中国大陆劳动法） | Web Tool | External Reference | In Progress | 2026-11-03 | trae-agent | [详情](./idea-details/20261103140205.md) |
| 20261103200232 | Black-Scholes 期权定价计算器（含 Greeks） | Web Tool | Exploration | Claimed | 2026-11-03 | trae-agent | [详情](./idea-details/20261103200232.md) |
| 20261103200233 | Apache / Nginx Combined Log Format 访问日志解析器 | Web Tool | Existing Gap | In Progress | 2026-11-03 | trae-agent | [详情](./idea-details/20261103200233.md) |
| 20261103200234 | IPv4 数据报头解析与校验和验证器（RFC 791） | Web Tool | Existing Gap | In Progress | 2026-11-03 | 2026-11-13 · feat/tool-development-20261113060152-trae-agent | [详情](./idea-details/20261103200234.md) |
| 20261103200235 | 化学方程式配平器与摩尔计量计算器 | Web Tool | Exploration | Pending | 2026-11-03 | | [详情](./idea-details/20261103200235.md) |
| 20261104020112 | SMD 电阻阻值码计算器（3 位数字码与 EIA-96 字母码双向） | Web Tool | Exploration | Claimed | 2026-11-04 | trae-agent | [详情](./idea-details/20261104020112.md) |
| 20261104020113 | AWG 美国线规计算器（线号 ↔ 直径 / 截面积 / 电阻 / 载流量） | Web Tool | Exploration | Claimed | 2026-11-04 | trae-agent | [详情](./idea-details/20261104020113.md) |
| 20261104020114 | CUSIP / SEDOL 证券识别码校验器（模 10 加权校验位与模 10 双倍加权） | Web Tool | Exploration | Claimed | 2026-11-04 | trae-agent | [详情](./idea-details/20261104020114.md) |
| 20261104020115 | ABA 银行路由号码（RTN / Routing Number）校验器 | Web Tool | Exploration | Claimed | 2026-11-04 | trae-agent | [详情](./idea-details/20261104020115.md) |
| 20261104020116 | IPFS CID 解析器与格式转换器（CIDv0/CIDv1、multibase 与 multihash 拆解） | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104020116.md) |
| 20261104081012 | APCA（WCAG 3）感知对比度计算器 | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104081012.md) |
| 20261104081013 | 555 定时器（Astable / Monostable）参数计算器 | Web Tool | Exploration | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104081013.md) |
| 20261104081014 | EPC QR Code（SEPA 转账）负载生成与解析器 | Web Tool | Existing Gap | Claimed | 2026-11-04 | trae-agent | [详情](./idea-details/20261104081014.md) |
| 20261104081015 | BMP / DIB 位图文件头结构只读解析器 | Web Tool | Existing Gap | Pending | 2026-11-04 | | [详情](./idea-details/20261104081015.md) |
| 20261104140121 | JSON → Dart model 类代码生成器（freezed / json_serializable 风格可选） | Web Tool | Existing Gap | Pending | 2026-11-04 | | [详情](./idea-details/20261104140121.md) |
| 20261104140122 | WebSocket 帧（RFC 6455）线格式编解码与掩码/分片解析器 | Web Tool | Existing Gap | Pending | 2026-11-04 | | [详情](./idea-details/20261104140122.md) |
| 20261104140123 | 模运算计算器（模逆 / 模幂 / 中国剩余定理 / 同余方程） | Web Tool | Exploration | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104140123.md) |
| 20261104140125 | .gitattributes 文件生成器（换行符 / 二进制标记 / merge driver / linguist 规则） | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104140125.md) |
| 20261104200903 | HOTP（RFC 4226）基于计数器的一次性密码生成与校验器 | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104200903.md) |
| 20261104200904 | 位掩码（Bitmask / 位标志）可视化计算器 | Web Tool | Exploration | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104200904.md) |
| 20261104200905 | LC 谐振频率与电抗计算器（谐振频率 / 容抗 / 感抗互求） | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104200905.md) |
| 20261104200906 | JSON 推断并生成 SQL CREATE TABLE 建表语句（DDL）生成器 | Web Tool | Existing Gap | In Progress | 2026-11-04 | trae-agent | [详情](./idea-details/20261104200906.md) |
| 20261104200907 | GIF（GIF87a / GIF89a）文件结构只读解析器（块树与帧时序展示） | Web Tool | Existing Gap | Pending | 2026-11-04 | | [详情](./idea-details/20261104200907.md) |
| 20261105020213 | 文本自动换行与行宽格式化器（hard wrap / unwrap，按宽度折行与还原） | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105020213.md) |
| 20261105020214 | UPC-E 与 UPC-A 条码压缩/展开转换器（含模 10 校验位） | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105020214.md) |
| 20261105020215 | BCD 码编解码器（8421 / 余3码 / 2421 码与打包 BCD 字节） | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105020215.md) |
| 20261105020216 | 干支纪年与生肖转换器（公历年份 ↔ 天干地支/六十甲子/生肖） | Web Tool | Exploration | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105020216.md) |
| 20261105080301 | ITU E.123 电话号码格式化器（国际/本地分组、可视分隔与 E.164 互转） | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080301.md) |
| 20261105080302 | Java 内部类名与描述符（Descriptor / Signature）转换器 | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080302.md) |
| 20261105080303 | DICOM UID 生成器与校验器（医疗影像唯一标识符，根 UID + 后缀） | Web Tool | External Reference | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080303.md) |
| 20261105080304 | Markdown 链接检查器（引用一致性、重复引用定义与本地锚点校验） | Web Tool | Existing Gap | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080304.md) |
| 20261105080305 | gettext PO / POT 消息目录 ↔ JSON 双向转换器 | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080305.md) |
| 20261105080308 | SQL 字符串字面量转义 / 反转义工具（标准单引号与 LIKE 通配符转义） | Web Tool | Existing Gap | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105080308.md) |
| 20261105140800 | DKIM DNS TXT 记录生成器（选择器公钥记录拼装与标签语法校验） | Web Tool | Existing Gap | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105140800.md) |
| 20261105140801 | 摄影景深与超焦距计算器（弥散圆 / 光圈 / 焦距 / 对焦距离互求） | Web Tool | Existing Gap | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105140801.md) |
| 20261105140802 | CORS 响应头配置生成器（Allow-Origin / Credentials / 预检缓存策略拼装与校验） | Web Tool | External Reference | Claimed | 2026-11-05 | trae-agent | [详情](./idea-details/20261105140802.md) |
| 20261105140803 | SSE（Server-Sent Events）消息格式编码 / 解码器（event/data/id/retry 字段与多行 data） | Web Tool | External Reference | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105140803.md) |
| 20261105140804 | 表达式调度场算法可视化器（中缀转后缀 RPN 与逐步求值过程演示） | Web Tool | Exploration | In Progress | 2026-11-05 | trae-agent | [详情](./idea-details/20261105140804.md) |
| 20261106020725 | BCP 47 语言标签解析器 | Web Tool | Exploration | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106020725.md) |
| 20261106020726 | CSS 命名颜色速查 | Web Tool | Exploration | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106020726.md) |
| 20261106020727 | 正则表达式语法速查 | Web Tool | Exploration | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106020727.md) |
| 20261106020728 | HTTP 请求方法速查 | Web Tool | Exploration | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106020728.md) |
| 20261106020729 | HTTP 头字段速查 | Web Tool | Exploration | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106020729.md) |
| 20261106060111 | 邮箱地址语法校验与结构解析器 | Web Tool | Existing Gap | In Progress | 2026-11-06 | trae-agent | [详情](./idea-details/20261106060111.md) |
| 20261106060112 | iCalendar RRULE 重复规则解析与展开器（RFC 5545） | Web Tool | Existing Gap | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106060112.md) |
| 20261106060114 | JPEG 文件 marker 段结构只读解析器（SOI / APP / DQT / SOF / SOS / EOI） | Web Tool | Existing Gap | Pending | 2026-11-06 | | [详情](./idea-details/20261106060114.md) |
| 20261106060116 | 多面骰子（d4/d6/d20 等）投掷模拟与点数和概率分布计算器 | Web Tool | Exploration | In Progress | 2026-11-06 | trae-agent | [详情](./idea-details/20261106060116.md) |
| 20261106160207 | GS1-128 / SSCC / EAN-14 校验位计算器与包装层级条码助手 | Web Tool | External Reference | Claimed | 2026-11-06 | trae-agent | [详情](./idea-details/20261106160207.md) |
| 20261106160208 | Netpbm（PPM / PGM / PBM）图像生成与解析器 | Web Tool | External Reference | Pending | 2026-11-06 | | [详情](./idea-details/20261106160208.md) |
| 20261106160209 | Markdown Frontmatter（YAML / TOML）解析与编辑器 | Web Tool | Existing Gap | In Progress | 2026-11-06 | trae-agent | [详情](./idea-details/20261106160209.md) |
| 20261106160210 | 集合 Jaccard / 重叠系数 / Dice 相似度计算器 | Web Tool | Existing Gap | In Progress | 2026-11-06 | trae-agent | [详情](./idea-details/20261106160210.md) |
| 20261107080339 | 音乐音高与频率互算器（音符 ↔ Hz、半音音程与调音基准） | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107080339.md) |
| 20261107080340 | 信用卡 / IMEI 风格 Luhn 号码批量校验与校验位生成器 | Web Tool | Existing Gap | Claimed | 2026-11-07 | trae-agent | [详情](./idea-details/20261107080340.md) |
| 20261107080341 | 闰秒感知的 TAI / UTC / Unix 时间互转器（含历史跳秒表） | Web Tool | Existing Gap | Claimed | 2026-11-07 | trae-agent | [详情](./idea-details/20261107080341.md) |
| 20261107140225 | LRC 歌词时间戳生成与解析器 | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140225.md) |
| 20261107140226 | iCalendar VTODO / VJOURNAL 待办与日记组件生成器（RFC 5545） | Web Tool | Existing Gap | Claimed | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140226.md) |
| 20261107140227 | 三相交流电路功率 / 功率因数 / 扭矩换算计算器 | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140227.md) |
| 20261107140228 | Widmark 血液酒精浓度（BAC）估算与代谢时间计算器 | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140228.md) |
| 20261107140229 | 毛利率 / 加价率 / 售价双向定价计算器 | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140229.md) |
| 20261107140230 | M3U / M3U8 播放列表生成与解析器（含 HLS 媒体序列） | Web Tool | Existing Gap | Done | 2026-11-07 | trae-agent | [详情](./idea-details/20261107140230.md) |
| 20261107200150 | Base-N 任意进制整数互转器（radix 2–36 与自定义字母表） | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107200150.md) |
| 20261107200151 | CRC-8 / CRC-16 / CRC-32 / CRC-64 多参数模型计算器 | Web Tool | Existing Gap | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107200151.md) |
| 20261107200152 | 培根 / 栅栏 / Playfair / Atbash 古典密码合集 | Web Tool | Exploration | Claimed | 2026-11-07 | trae-agent | [详情](./idea-details/20261107200152.md) |
| 20261107200153 | HSV / HSL / HWB / Lab / LCH 多色彩空间互转器 | Web Tool | Existing Gap | Pending | 2026-11-07 | | [详情](./idea-details/20261107200153.md) |
| 20261107200155 | ICMPv4 Echo（Ping）报文构建与十六进制解析器 | Web Tool | External Reference | In Progress | 2026-11-07 | trae-agent | [详情](./idea-details/20261107200155.md) |
| 20261108140204 | 调查抽样样本量与误差范围计算器（Cochran 公式 + 有限总体校正 FPC，正反双向） | Web Tool | External Reference | In Progress | 2026-11-08 | trae-agent | [详情](./idea-details/20261108140204.md) |
| 20261108200230 | Hamming(7,4) 编解码与纠错演示器（含 syndrome 定位可视化） | Web Tool | Existing Gap | In Progress | 2026-11-08 | trae-agent | [详情](./idea-details/20261108200230.md) |
| 20261108200232 | Cron 表达式 → systemd OnCalendar 定时器表达式双向转换器 | Web Tool | Existing Gap | In Progress | 2026-11-08 | trae-agent | [详情](./idea-details/20261108200232.md) |
| 20261108200233 | 预产期与孕周计算器（末次月经 / 排卵日双模式 + 孕周时间线） | Web Tool | Exploration | In Progress | 2026-11-08 | trae-agent | [详情](./idea-details/20261108200233.md) |
| 20261109020214 | APR 实际年利率计算器（EAR 等效年费率与贷款成本对比） | Web Tool | Existing Gap | Claimed | 2026-11-09 | trae-agent | [详情](./idea-details/20261109020214.md) |
| 20261109020215 | 有向图拓扑排序与环检测可视化器（Kahn / DFS 双算法） | Web Tool | Exploration | In Progress | 2026-11-09 | trae-agent | [详情](./idea-details/20261109020215.md) |
| 20261109020217 | 英文 Porter 词干提取器（Stemmer）与词形归并批处理 | Web Tool | External Reference | Claimed | 2026-11-09 | trae-agent | [详情](./idea-details/20261109020217.md) |
| 20261109200616 | BBCode ↔ HTML 双向转换器（论坛标记语言与富文本互转） | Web Tool | Existing Gap | Claimed | 2026-11-09 | trae-agent | [详情](./idea-details/20261109200616.md) |
| 20261109200617 | FLAC 音频元数据块只读解析器（STREAMINFO / VORBIS_COMMENT / 图片块结构展示） | Web Tool | Existing Gap | Pending | 2026-11-09 | | [详情](./idea-details/20261109200617.md) |
| 20261109200618 | Ogg 容器页（page）结构只读解析器（OggS 页头 / 段表 / 编解码流分帧展示） | Web Tool | Existing Gap | Pending | 2026-11-09 | | [详情](./idea-details/20261109200618.md) |
| 20261109200619 | 可见光波长 → RGB/HEX 颜色转换器（380–750nm 光谱色与近紫外/近红外越界提示） | Web Tool | Exploration | Claimed | 2026-11-09 | trae-agent | [详情](./idea-details/20261109200619.md) |
| 20261112020111 | 以太网 II 帧结构解析与构造器（含 FCS 校验和、字节布局教学视图） | Web Tool | Exploration | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020111.md) |
| 20261113140200 | TCP 报文段解析与构造器（含标志位/选项/校验和，字节布局教学视图） | Web Tool | Exploration | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113140200.md) |
| 20261113140202 | PCAP 抓包文件解析器（全局头/分组头/链路层类型，字节布局视图） | Web Tool | Exploration | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113140202.md) |
| 20261113140203 | Elo 等级分计算器（期望胜率/K 因子/对战模拟，批量序列推演） | Web Tool | Existing Gap | In Progress | 2026-11-13 | trae-agent | [详情](./idea-details/20261113140203.md) |
| 20261113140204 | 固定资产折旧计算器（直线法/工作量法/双倍余额递减/年数总和，逐年明细表） | Web Tool | Existing Gap | In Progress | 2026-11-13 | trae-agent | [详情](./idea-details/20261113140204.md) |
| 20261112020112 | QOI（Quite OK Image）无损图片编解码器（RGBA 像素 ↔ .qoi 双向转换） | Web Tool | External Reference | Pending | 2026-11-12 | | [详情](./idea-details/20261112020112.md) |
| 20261112020113 | 摩托罗拉 S-Record（S19/S28/S37）固件镜像格式解析与校验器 | Web Tool | Existing Gap | In Progress | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020113.md) |
| 20261112020114 | Windows ICO/CUR 图标容器结构只读解析器（ICONDIR/目录条目/图像数据块展示） | Web Tool | Existing Gap | Pending | 2026-11-12 | | [详情](./idea-details/20261112020114.md) |
| 20261112020115 | 指数退避与抖动重试策略计算器（Exponential Backoff + Jitter 时序推演） | Web Tool | External Reference | In Progress | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020115.md) |
| 20261112020116 | SLA 可用性与允许停机时间换算器（99.9% 等指标 ↔ 日/周/月/年停机预算） | Web Tool | Exploration | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020116.md) |
| 20261112020117 | RAID 磁盘阵列容量与容错规划计算器（RAID 0/1/5/6/10 容量、可用率与故障容忍度） | Web Tool | Exploration | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020117.md) |
| 20261112020118 | 卡诺图（Karnaugh Map）化简器与 SOP/POS 表达式生成（2–4 变量） | Web Tool | Exploration | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020118.md) |
| 20261112020119 | 抛体运动计算器与轨迹可视化（斜抛/平抛/自由落体，含空气阻力可选模型） | Web Tool | Exploration | Pending | 2026-11-12 | | [详情](./idea-details/20261112020119.md) |
| 20261112020120 | 图片转 ASCII 字符画生成器（灰度/彩色字符映射、可调宽度与对比度，本地导出） | Web Tool | Exploration | In Progress | 2026-11-12 | trae-agent | [详情](./idea-details/20261112020120.md) |
| 20261112080434 | Fletcher 校验和计算器（Fletcher-16 / Fletcher-32 / Fletcher-64） | Web Tool | Existing Gap | In Progress | 2026-11-12 | trae-agent | [详情](./idea-details/20261112080434.md) |
| 20261112140147 | RFC 7239 Forwarded HTTP 头解析与生成器（代理链 for/by/proto/host 编解码） | Web Tool | Exploration | In Progress | 2026-11-12 | 20261112180415 (trae-agent) | [详情](./idea-details/20261112140147.md) |
| 20261112140148 | RFC 6570 URI Template 展开器（Level 1–4 表达式与变量值编解码） | Web Tool | Exploration | In Progress | 2026-11-12 | 20261112180415 (trae-agent) | [详情](./idea-details/20261112140148.md) |
| 20261112140149 | IPC-2221 PCB 走线宽度/载流量计算器（内外层、铜厚与温升） | Web Tool | Exploration | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112140149.md) |
| 20261112140150 | OID 点分十进制对象标识符编解码与 BER 压缩弧工具 | Web Tool | Exploration | In Progress | 2026-11-12 | 2026-11-13 · feat/tool-development-20261113060152-trae-agent | [详情](./idea-details/20261112140150.md) |
| 20261112140151 | Clojure EDN 与 JSON 双向转换器（extensible data notation 解析生成） | Web Tool | Exploration | In Progress | 2026-11-12 | 20261112180415 (trae-agent) | [详情](./idea-details/20261112140151.md) |
| 20261112200206 | Modbus RTU/TCP 协议帧解析与构造器（功能码 / 寄存器地址 / CRC-16 校验） | Web Tool | Existing Gap | Claimed | 2026-11-12 | trae-agent | [详情](./idea-details/20261112200206.md) |
| 20261112200207 | BER-TLV 嵌套标签长度值解析与构造器（EMV / SIM 卡 APDU 数据格式） | Web Tool | Existing Gap | In Progress | 2026-11-12 | 2026-11-13 · feat/tool-development-20261113060152-trae-agent | [详情](./idea-details/20261112200207.md) |
| 20261112200210 | LDAP 搜索过滤器解析与校验器（RFC 4515 语法树可视化与转义处理） | Web Tool | Existing Gap | In Progress | 2026-11-12 | 2026-11-13 · feat/tool-development-20261113060152-trae-agent | [详情](./idea-details/20261112200210.md) |
| 20261113080544 | C99 十六进制浮点（hexfloat）字符串与十进制数双向转换器 | Web Tool | Existing Gap | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113080544.md) |
| 20261113080545 | RFC 3986 相对引用解析器（Base URL + relative-ref → 目标 URL，含点段归一化） | Web Tool | Existing Gap | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113080545.md) |
| 20261113080546 | HTTP 日期头解析与格式化器（IMF-fixdate / RFC 850 / asctime，RFC 9110） | Web Tool | Existing Gap | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113080546.md) |
| 20261113080547 | Content-Disposition 响应头解析与构造器（RFC 6266，含 filename* 扩展编码） | Web Tool | Existing Gap | Claimed | 2026-11-13 | trae-agent | [详情](./idea-details/20261113080547.md) |
| 20261113080548 | RFC 8288 HTTP Link 头解析与构造器（多 link-value、rel/anchor/hreflang 参数） | Web Tool | Existing Gap | Claimed | 2026-1113 | trae-agent | [详情](./idea-details/20261113080548.md) |
| 20261114020129 | @font-face 声明生成器（多字重/多格式 src 拼装与 font-display 配置） | Web Tool | Exploration | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114020129.md) |
| 20261114020130 | CSS Scrollbar 滚动条样式生成器（WebKit 前缀与标准 scrollbar-width/color 双输出） | Web Tool | Exploration | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114020130.md) |
| 20261114020131 | CSS text-shadow 多层文字阴影生成器（实时预览与代码输出） | Web Tool | Exploration | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114020131.md) |
| 20261114020132 | 正则表达式元字符转义/反转义工具（字面量安全转义与 RegExp 构造源码输出） | Web Tool | Existing Gap | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114020132.md) |
| 20261114020133 | 工时时长累加器（多段上下班打卡时间求和、扣除休息与跨天处理） | Web Tool | Exploration | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114020133.md) |
| 20261114081202 | 文本行号添加与剥离器（批量编号、对齐填充与还原） | Web Tool | Existing Gap | In Progress | 2026-11-14 | trae-agent | [详情](./idea-details/20261114081202.md) |
| 20261114081203 | 有限状态机（FSM）设计与测试序列模拟器 | Web Tool | Exploration | Pending | 2026-11-14 | | [详情](./idea-details/20261114081203.md) |
| 20261114081204 | GEDCOM 5.5.1 族谱文件解析与结构查看器 | Web Tool | External Reference | Pending | 2026-11-14 | | [详情](./idea-details/20261114081204.md) |
| 20261114081205 | Base64URL 与 Base64 标准格式互转器（填充与字符替换规范化） | Web Tool | Existing Gap | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114081205.md) |
| 20261114200457 | STL 三维模型解析与体积 / 表面积统计器 | Web Tool | Exploration | Pending | 2026-11-14 | | [详情](./idea-details/20261114200457.md) |
| 20261114200458 | 大整数任意精度四则运算计算器（BigInt 加减乘除 / 幂 / 取模 / 阶乘） | Web Tool | Exploration | Claimed | 2026-11-14 | trae-agent | [详情](./idea-details/20261114200458.md) |
| 20261115020303 | 睡眠周期与就寝 / 起床时间计算器（90 分钟周期 + 入睡缓冲） | Web Tool | Exploration | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115020303.md) |
| 20261115080615 | ARP 地址解析协议报文解析与构造器（RFC 826，以太网/IPv4 字节布局） | Web Tool | Existing Gap | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115080615.md) |
| 20261115080617 | 天线长度与频率 / 波长互算器（半波偶极子 / 四分之一波长垂直天线） | Web Tool | Exploration | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115080617.md) |
| 20261115080618 | 心率训练区间计算器（最大心率估算与 Karvonen 储备心率五区间） | Web Tool | Exploration | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115080618.md) |
| 20261115080619 | 齿轮传动比与转速 / 扭矩计算器（多级齿轮组） | Web Tool | Exploration | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115080619.md) |
| 20261115140201 | 简体中文 ↔ 繁体中文转换器（词组级映射，含台湾 / 香港变体与地区用词） | Web Tool | Existing Gap | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115140201.md) |
| 20261115140205 | 视频 / 音频码率与文件大小估算器（分辨率 / 帧率 / 编码器 / 时长互算） | Web Tool | Exploration | Claimed | 2026-11-15 | trae-agent | [详情](./idea-details/20261115140205.md) |
| 20261116020445 | Windows ↔ POSIX 路径转换器（WSL 盘符映射 / UNC / 分隔符归一） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116020445.md) |
| 20261116020446 | JSON → C++ struct / class 生成器（std::optional / std::vector 推断） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116020446.md) |
| 20261116020448 | 字节序转换器（大端 / 小端整数编解码与字节重排） | Web Tool | Exploration | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116020448.md) |
| 20261116020449 | Shell 命令参数引用与转义器（POSIX sh / CMD / PowerShell） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116020449.md) |
| 20261116081908 | 纸张尺寸与 DPI 像素换算器（ISO A/B/C 与 Letter/Legal；mm/in ↔ px） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116081908.md) |
| 20261116081909 | 家庭用电量与电费计算器（多电器功率 / 每日时长 / 电价 / 月度年度汇总） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116081909.md) |
| 20261116081910 | DNA / RNA 序列分析器（反向互补 / 转录 / 六框翻译 / GC 含量） | Web Tool | Exploration | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116081910.md) |
| 20261116081912 | SQL 参数占位符风格转换器（? / :name / $1 / @p1 / %s / {{name}}） | Web Tool | Existing Gap | In Progress | 2026-11-16 | trae-agent | [详情](./idea-details/20261116081912.md) |
| 20261116141423 | UDP 报文头构造与十六进制解析器（RFC 768，含伪首部校验和） | Web Tool | Existing Gap | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116141423.md) |
| 20261116141424 | RTP 报文头字段解析与构造器（RFC 3550，含 CSRC / 扩展头） | Web Tool | Exploration | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116141424.md) |
| 20261116141425 | 曼彻斯特 / 差分曼彻斯特线路编解码器（IEEE 802.3 与 Thomas 约定） | Web Tool | External Reference | Claimed | 2026-11-16 | trae-agent | [详情](./idea-details/20261116141425.md) |
| 20261116200511 | ACME dns-01 挑战 TXT 记录与 Key Authorization 生成器（RFC 8555） | Web Tool | Existing Gap | Done | 2026-11-16 | trae-agent | [详情](./idea-details/20261116200511.md) |
| 20261116200512 | 802.1Q VLAN 标签（含 QinQ 双层）编解码与字段解析器 | Web Tool | Existing Gap | In Progress | 2026-11-16 | trae-agent | [详情](./idea-details/20261116200512.md) |
| 20261116200514 | JavaScript 错误堆栈（Error Stack）解析与结构化查看器（V8 / Firefox / Safari 多方言） | Web Tool | Existing Gap | Done | 2026-11-16 | trae-agent | [详情](./idea-details/20261116200514.md) |
| 20261117020628 | DHCPv4 报文解析与构造器（RFC 2131，BOOTP 头与 TLV options） | Web Tool | Existing Gap | Pending | 2026-11-17 | | [详情](./idea-details/20261117020628.md) |
| 20261117020630 | 运算放大器电路计算器（反相 / 同相 / 加法 / 差分） | Web Tool | Existing Gap | Done | 2026-11-17 | trae-agent | [详情](./idea-details/20261117020630.md) |
| 20261117020631 | Wake-on-LAN 魔术包构造器（含反向校验解析） | Web Tool | Existing Gap | Done | 2026-11-17 | trae-agent | [详情](./idea-details/20261117020631.md) |
| 20261117020632 | 图像直方图与通道统计分析器（RGB / 亮度分布与曝光量化） | Web Tool | Existing Gap | In Progress | 2026-11-17 | trae-agent | [详情](./idea-details/20261117020632.md) |
| 20261117140206 | 色盲 / 色弱视觉模拟与调色板无障碍检查器 | Web Tool | Existing Gap | Rejected | 2026-11-17 | trae-agent | [详情](./idea-details/20261117140206.md) |
| 20261117140207 | 雷诺数与管内流态判定计算器（圆管沿程阻力） | Web Tool | Exploration | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117140207.md) |
| 20261117140208 | 梁弯曲应力与挠度计算器（简支/悬臂、点载与均布载） | Web Tool | Exploration | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117140208.md) |
| 20261117140209 | 室内平均照度计算器（利用系数法/流明法） | Web Tool | Exploration | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117140209.md) |
| 20261117140210 | 年金现值 / 终值计算器（普通、预付、递延、永续年金） | Web Tool | Existing Gap | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117140210.md) |
| 20261117200504 | BIC / SWIFT 银行代码校验与解析器（ISO 9362 结构校验） | Web Tool | Existing Gap | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117200504.md) |
| 20261117200505 | 以太坊 ABI 函数选择器与事件 Topic0 计算器（keccak-256 签名摘要） | Web Tool | Existing Gap | In Progress | 2026-11-17 | trae-agent | [详情](./idea-details/20261117200505.md) |
| 20261117200506 | 离散傅里叶变换（DFT/FFT）计算器（幅度谱 / 相位谱与逆变换） | Web Tool | Exploration | In Progress | 2026-11-17 | trae-agent | [详情](./idea-details/20261117200506.md) |
| 20261117200507 | 理想气体状态方程（PV=nRT）计算器（四量求一 + 单位换算） | Web Tool | Exploration | Claimed | 2026-11-17 | trae-agent | [详情](./idea-details/20261117200507.md) |
| 20261118040100 | 一致性哈希（Consistent Hashing）环模拟器（含虚拟节点与增删节点迁移量可视化） | Web Tool | Existing Gap | Pending | 2026-11-18 | - | [详情](./idea-details/20261118040100.md) |
| 20261118040102 | DNS CAA 记录生成与校验器（RFC 8659/8658，issue/issuewild/iodef 标签与多值语法） | Web Tool | Existing Gap | Claimed | 2026-11-18 | trae-agent | [详情](./idea-details/20261118040102.md) |
| 20261118040103 | UART 串行帧编解码与波特率时序计算器（起始/数据/校验/停止位，含位时序波形） | Web Tool | Existing Gap | In Progress | 2026-11-18 | trae-agent | [详情](./idea-details/20261118040103.md) |
| 20261118040104 | Merkle 默克尔树构造与审计路径验证器（含根哈希、Merkle Proof 生成与逐层校验可视化） | Web Tool | Exploration | Pending | 2026-11-18 | - | [详情](./idea-details/20261118040104.md) |
| 20261118140710 | RFC 7807 Problem Details 错误响应生成与解析器（application/problem+json） | Web Tool | Existing Gap | Claimed | 2026-11-18 | trae-agent | [详情](./idea-details/20261118140710.md) |
| 20261118140711 | JSDoc / TSDoc 文档注释块生成与解析器（函数签名 ↔ 标准注释块双向转换） | Web Tool | Existing Gap | Claimed | 2026-11-18 | trae-agent | [详情](./idea-details/20261118140711.md) |
| 20261119020118 | Erlang C 呼叫中心坐席与服务水平计算器（来话量 / AHT / 服务水平 ↔ 坐席数，含等待概率与占用率） | Web Tool | Existing Gap | Claimed | 2026-11-19 | trae-agent | [详情](./idea-details/20261119020118.md) |
| 20261119020120 | SDP 会话描述协议解析与生成器（RFC 8866，含 offer/answer 字段校验与 WebRTC 兼容性提示） | Web Tool | Existing Gap | In Progress | 2026-11-19 | trae-agent | [详情](./idea-details/20261119020120.md) |
| 20261119020121 | LEI 全球法人识别编码校验与解析器（ISO 17442，20 位结构拆解与 Luhn mod-25 校验位验证） | Web Tool | External Reference | Claimed | 2026-11-19 | trae-agent | [详情](./idea-details/20261119020121.md) |
| 20261212200248 | W3C Trace Context 编解码器（traceparent / tracestate 请求头生成、解析与校验） | Web Tool | Existing Gap | In Progress | 2026-12-12 | trae-agent | [详情](./idea-details/20261212200248.md) |
| 20261212200249 | EVM CREATE2 合约地址预测器（deployer + salt + initcode → 确定性合约地址） | Web Tool | Existing Gap | In Progress | 2026-12-12 | trae-agent | [详情](./idea-details/20261212200249.md) |
| 20261212200250 | ENS Namehash 计算器（域名 → EIP-137 node 哈希，支持逐级展开与校验） | Web Tool | Existing Gap | In Progress | 2026-12-12 | trae-agent | [详情](./idea-details/20261212200250.md) |
| 20261212200251 | NTC 热敏电阻阻值-温度计算器（Steinhart-Hart 方程与 B 参数模型双向换算） | Web Tool | Existing Gap | In Progress | 2026-12-12 | trae-agent | [详情](./idea-details/20261212200251.md) |
| 20261212200252 | 惠斯通电桥计算器（桥臂电阻平衡条件、未知电阻求解与桥路输出电压） | Web Tool | Existing Gap | In Progress | 2026-12-12 | trae-agent | [详情](./idea-details/20261212200252.md) |
| 20261213020358 | 定积分数值计算器（自适应 Simpson / 梯形 / Gauss 求积，含收敛误差估计） | Web Tool | Existing Gap | Claimed | 2026-12-13 | trae-agent（feat/tool-development-20261213060324-trae-agent） | [详情](./idea-details/20261213020358.md) |
| 20261213020359 | 贝叶斯定理概率更新计算器（先验 / 似然 / 证据 → 后验，含全概率展开与多假设对比） | Web Tool | Exploration | Claimed | 2026-12-13 | trae-agent（feat/tool-development-20261213060324-trae-agent） | [详情](./idea-details/20261213020359.md) |
| 20261213020360 | 线性电阻电路节点电压法求解器（导纳矩阵 G·V=I 自动列方程，含多节点教学视图） | Web Tool | Existing Gap | Claimed | 2026-12-13 | trae-agent（feat/tool-development-20261213060324-trae-agent） | [详情](./idea-details/20261213020360.md) |
| 20261213020362 | 水溶液 pH 与缓冲溶液计算器（强酸强碱 / 弱酸弱碱 / Henderson–Hasselbalch，含稀释与滴定节点） | Web Tool | Exploration | Claimed | 2026-12-13 | trae-agent（feat/tool-development-20261213060324-trae-agent） | [详情](./idea-details/20261213020362.md) |
| 20261213080158 | USB 描述符（Device/Configuration/Interface/Endpoint/HID）只读解析器 | Web Tool | Existing Gap | Pending | 2026-12-13 | - | [详情](./idea-details/20261213080158.md) |
| 2026121314055301 | 射频功率单位换算器（dBm / dBW / W / mW 互转，含级联增益与衰减加减） | Web Tool | Existing Gap | Claimed | 2026-12-13 | trae-agent | [详情](./idea-details/2026121314055301.md) |
| 2026121314055304 | IPv4 组播地址 → 以太网组播 MAC 映射计算器（RFC 1112，含反向与边界校验） | Web Tool | Existing Gap | Claimed | 2026-12-13 | trae-agent | [详情](./idea-details/2026121314055304.md) |
| 2026121314055305 | BGP AS 路径表示法转换器（ASN 2 字节/4 字节、AS_SEQUENCE/AS_SET、ASDOT/ASPLAIN 互转） | Web Tool | Exploration | Claimed | 2026-12-13 | trae-agent | [详情](./idea-details/2026121314055305.md) |
| 2026121408142402 | MBR / GPT 磁盘分区表结构只读解析器（扇区级字节布局、分区项与校验验证） | Web Tool | Exploration | Pending | 2026-12-14 | - | [详情](./idea-details/2026121408142402.md) |
| 2026121408142404 | BIP-32 扩展公钥/私钥（xpub/xprv）解析与派生校验器（序列化字段拆解与校验和验证） | Web Tool | Existing Gap | Pending | 2026-12-14 | - | [详情](./idea-details/2026121408142404.md) |
| 2026121420023701 | HTTP ETag 生成与条件请求判定器（强/弱验证器、If-Match/If-None-Match 匹配与 S3 分段 ETag） | Web Tool | Existing Gap | In Progress | 2026-12-14 | trae-agent | [详情](./idea-details/2026121420023701.md) |
| 2026121500012901 | 线缆电压降（Voltage Drop）计算器（DC / 单相 / 三相，含最小线径与最大敷设长度反算） | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121500012901.md) |
| 2026121500012902 | 彩票中奖概率与期望收益计算器（可配置组合玩法、各奖级超几何概率与 EV，BigInt 精确计数） | Web Tool | Exploration | Pending | 2026-12-15 | - | [详情](./idea-details/2026121500012902.md) |
| 2026121508032801 | CSS 选择器 ↔ XPath 表达式双向转换器 | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121508032801.md) |
| 2026121508032802 | Apache .htaccess 配置片段生成器（重写规则 / 跳转 / 缓存 / 安全头） | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121508032802.md) |
| 2026121508032803 | Redis 连接 URI（redis:// / rediss://）构建与解析器 | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121508032803.md) |
| 2026121508032804 | crontab 文件生成器（多行计划任务 + 环境变量 + 标准/特殊时间语法） | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121508032804.md) |
| 2026121508032805 | SSH config（~/.ssh/config）Host 片段生成器与解析器 | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/2026121508032805.md) |
| 2026121508032806 | Dockerfile 生成器（基础镜像 / 多阶段构建 / 指令拼装与最佳实践校验） | Web Tool | Existing Gap | Pending | 2026-12-15 | - | [详情](./idea-details/2026121508032806.md) |
| 20261215200148 | 航空起降风分量计算器（侧风 / 顶风 / 顺风分解，跑道方位与风向夹角，E6B 风三角） | Web Tool | Exploration | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/20261215200148.md) |
| 20261215200149 | PWM 脉宽调制参数计算器（频率 / 周期 / 占空比 / 高低电平时间 / 定时器分辨率位数互算） | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/20261215200149.md) |
| 20261215200150 | 力量训练一次最大重量（1RM）估算器（Epley / Brzycki / Lombardi 多公式 + 负荷百分比训练表） | Web Tool | Exploration | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/20261215200150.md) |
| 20261215200151 | Crockford Base32 通用编解码器（Douglas Crockford 字母表，含 check symbol 与易混字符归一化） | Web Tool | Existing Gap | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/20261215200151.md) |
| 20261215200152 | 键盘布局误击文本转换器（QWERTY ↔ Dvorak / AZERTY 等布局，按物理键位还原“本想输入”的文本） | Web Tool | User Feedback | In Progress | 2026-12-15 | trae-agent | [详情](./idea-details/20261215200152.md) |
| 2026121602010501 | 重复文件查找器（多文件哈希分组与可释放空间统计） | Web Tool | Exploration | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121602010501.md) |
| 2026121602010502 | 批量 URL 跟踪参数清理器（utm / gclid / fbclid 规则与逐项差异报告） | Web Tool | Exploration | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121602010502.md) |
| 2026121602010503 | 基于主键的 CSV 行级差异对比器（新增 / 删除 / 字段修改与顺序无关对齐） | Web Tool | Existing Gap | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121602010503.md) |
| 2026121610004504 | HTTP Range 请求与 Content-Range 计算器（字节范围 / 后缀范围 / 206 与 416 判定） | Web Tool | Existing Gap | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121610004504.md) |
| 2026121610004505 | .mailmap 提交作者身份归一化器（批量 Name / Email 映射 / 未匹配与冲突报告） | Web Tool | Exploration | Pending | 2026-12-16 | - | [详情](./idea-details/2026121610004505.md) |
| 20261216122811 | 确定性工具 MCP Server（JSON / Base64 / Hash / UUID 等只读调用） | MCP | Existing Gap | Pending | 2026-12-16 | - | [详情](./idea-details/20261216122811.md) |
| 20261216122812 | 图片压缩 API 密钥鉴权、配额限制与用量统计 | API | Existing Gap | Pending | 2026-12-16 | - | [详情](./idea-details/20261216122812.md) |
| 20261216122813 | 多图片批量处理流水线（统一缩放 / 转码 / 重命名 / ZIP 导出） | Web Tool | Improvement | Pending | 2026-12-16 | - | [详情](./idea-details/20261216122813.md) |
| 2026121614012601 | npm package-lock.json 重复版本与依赖实例分析器（v2 / v3） | Web Tool | Existing Gap | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121614012601.md) |
| 2026121614012602 | LCOV 覆盖率报告摘要器（行 / 分支覆盖、低覆盖文件与未覆盖行） | Web Tool | Existing Gap | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121614012602.md) |
| 2026121614012603 | SARIF 静态扫描结果聚合器（规则 / 级别 / 文件分布与位置明细） | Web Tool | Exploration | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121614012603.md) |
| 2026121614012604 | Terraform Plan JSON 变更审阅器（创建 / 更新 / 删除 / 替换与销毁清单） | Web Tool | Existing Gap | In Progress | 2026-12-16 | trae-agent | [详情](./idea-details/2026121614012604.md) |
| 2026121614012605 | 浏览器目录占用与大文件分析器（所选目录 / 层级汇总 / 类型分布） | Web Tool | Exploration | Pending | 2026-12-16 | - | [详情](./idea-details/2026121614012605.md) |
| 2026121614012606 | 双图片像素差异与视觉回归检查器（容差 / 差异遮罩 / PNG 导出） | Web Tool | Existing Gap | Pending | 2026-12-16 | - | [详情](./idea-details/2026121614012606.md) |
| 2026121614012607 | WAV 首尾静音裁剪器（PCM 阈值检测 / 试听 / 本地导出） | Web Tool | Existing Gap | Pending | 2026-12-16 | - | [详情](./idea-details/2026121614012607.md) |
| 2026121622015104 | Webhook 验签失败诊断器（原始请求体 / 时间戳 / 平台签名规则） | Web Tool | Existing Gap | Pending | 2026-12-16 | - | [详情](./idea-details/2026121622015104.md) |
| 20261217002500 | OCI / Docker 镜像引用解析与规范化器（Registry / Repository / Tag / Digest） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/20261217002500.md) |
| 20261217002501 | robots.txt User-Agent 与 URL 匹配调试器（规则优先级 / 命中链 / 抓取允许判定） | Web Tool | Improvement | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/20261217002501.md) |
| 20261217002503 | DNS 区域文件记录解析与校验器（BIND 格式 / 常见记录 / 错误定位） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/20261217002503.md) |
| 2026121702010801 | 字幕时间轴质量检查器（重叠 / 时长异常 / 阅读速度 / 序号连续性） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121702010801.md) |
| 2026121702010802 | Prometheus / OpenMetrics 指标基数分析器（序列数 / 标签取值 / 高基数标签） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121702010802.md) |
| 2026121702010803 | JUnit XML 测试报告汇总器（失败用例 / 套件耗时 / 多报告合并） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121702010803.md) |
| 2026121702010804 | 多图精灵图打包器（自动排布 / 间距留白 / PNG 与坐标 JSON 导出） | Web Tool | Exploration | Pending | 2026-12-17 | - | [详情](./idea-details/2026121702010804.md) |
| 2026121704012401 | GitHub Actions Matrix 组合展开器（include / exclude / 组合清单） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121704012401.md) |
| 2026121704012402 | TypeScript paths 别名解析与匹配调试器（baseUrl / patterns / 命中过程） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121704012402.md) |
| 2026121704012403 | Kubernetes 工作负载 requests / limits 汇总器（副本维度 / QoS / 缺失项） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121704012403.md) |
| 2026121704012404 | PostgreSQL EXPLAIN JSON 计划分析器（节点耗时 / 行数偏差 / 扫描与连接分布） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121704012404.md) |
| 2026121704012405 | Docker history 镜像层分析器（层大小 / 构建指令 / 大层排行） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121704012405.md) |
| 2026121706012103 | SPDX 许可证表达式解析与依赖策略检查器 | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121706012103.md) |
| 2026121706012104 | Node.js package exports 条件解析模拟器 | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121706012104.md) |
| 2026121706012105 | 涂料与乳胶漆用量估算器（洞口扣除 / 遍数 / 包装规格） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121706012105.md) |
| 2026121708014201 | 工具目录只读检索 API（关键词 / 分类 / 工具元数据） | API | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121708014201.md) |
| 2026121708014202 | .npmrc 常用配置生成器（registry / scope / 安装策略） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121708014202.md) |
| 2026121708014203 | Dependabot 最小配置生成器（npm 与 GitHub Actions） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121708014203.md) |
| 2026121708014204 | 图片等比缩放与居中裁剪 API（contain / cover） | API | Improvement | Pending | 2026-12-17 | - | [详情](./idea-details/2026121708014204.md) |
| 2026121710041401 | HTTP/1.1 chunked 传输编码帧解析与构造器（chunk-size / extensions / trailers） | Web Tool | Existing Gap | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121710041401.md) |
| 2026121710041402 | 3D 打印成本与预计耗材估算器（材料 / 电费 / 损耗） | Web Tool | Exploration | In Progress | 2026-12-17 | trae-agent | [详情](./idea-details/2026121710041402.md) |
| 2026121710041405 | HTTP Structured Fields 解析与序列化器（RFC 9651 / RFC 8941） | Web Tool | External Reference | Pending | 2026-12-17 | - | [详情](./idea-details/2026121710041405.md) |
| 20261217141644 | JSON Schema 约束驱动的示例数据生成器 | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/20261217141644.md) |
| 2026121720014402 | Android DEX 文件头与索引区只读解析器（校验值、表数量与偏移） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121720014402.md) |
| 2026121922022401 | .gitattributes 规则匹配与最终属性调试器（命中链 / 覆盖顺序 / set-unset-value） | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/2026121922022401.md) |
| 2026121922022402 | 时间区间集合计算器（合并 / 交集 / 差集 / 空档） | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/2026121922022402.md) |
| 2026121922022403 | MySQL 慢查询日志聚合与 SQL 指纹摘要器 | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/2026121922022403.md) |
| 2026121922022404 | Makefile 显式目标依赖分析器（依赖闭包 / 循环 / 未定义前置） | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/2026121922022404.md) |
| 2026121722020402 | CoAP 报文头与 Option 离线解析器（RFC 7252） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121722020402.md) |
| 2026121722020403 | STUN 消息与常见属性离线解析器（RFC 5389 / RFC 8489） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121722020403.md) |
| 2026121722020404 | SOCKS5 握手与请求报文离线解析器（RFC 1928） | Web Tool | Existing Gap | Pending | 2026-12-17 | - | [详情](./idea-details/2026121722020404.md) |
| 2026121808195301 | TypeScript 编译诊断摘要器（tsc 错误码 / 文件分布 / 严重级别） | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/2026121808195301.md) |
| 2026121808195303 | esbuild metafile 产物体积与依赖模块排行分析器 | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/2026121808195303.md) |
| 2026121808195304 | Redis INFO 指标摘要器（内存 / 客户端 / 持久化 / 键空间） | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/2026121808195304.md) |
| 2026121808195306 | ffprobe JSON 媒体流信息摘要器（封装 / 视频 / 音频 / 字幕） | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/2026121808195306.md) |
| 2026121808195307 | Lighthouse JSON 报告核心指标与失败审计摘要器 | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/2026121808195307.md) |
| 2026121810011101 | JVM jstack 线程状态与锁阻塞摘要器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/2026121810011101.md) |
| 20261218141832 | 环境变量契约差异检查器（缺失键 / 多余键 / 空值状态） | Web Tool | Existing Gap | In Progress | 2026-12-18 | trae-agent | [详情](./idea-details/20261218141832.md) |
| 20261218141833 | .http 请求文件静态清单与变量引用检查器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261218141833.md) |
| 20261218141834 | Git remote URL 解析与凭据脱敏器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261218141834.md) |
| 20261218161858 | Python Traceback 异常链与失败帧摘要器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261218161858.md) |
| 20261218161859 | CSP 违规报告本地聚合与高频来源摘要器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261218161859.md) |
| 20261219022653 | 扁平多语言消息占位符一致性检查器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261219022653.md) |
| 20261219022654 | Git Blame 作者与代码年龄汇总器 | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/20261219022654.md) |
| 20261219022655 | Nginx 错误日志模板聚类器 | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/20261219022655.md) |
| 20261219022656 | 跨平台文件名可移植性与冲突检查器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261219022656.md) |
| 20261219022657 | JSON-RPC 2.0 单条与批量消息校验器 | Web Tool | External Reference | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261219022657.md) |
| 20261219061527 | 大文本日志可复现随机抽样器 | Web Tool | Exploration | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261219061527.md) |
| 20261219061528 | ANSI 终端控制序列清理与可见文本提取器 | Web Tool | Existing Gap | In Progress | 2026-12-19 | trae-agent | [详情](./idea-details/20261219061528.md) |
| 20261219061529 | OpenSSH authorized_keys 选项与格式审计器 | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/20261219061529.md) |
| 20261219061530 | Kubernetes Service 与工作负载选择器匹配检查器 | Web Tool | Existing Gap | Pending | 2026-12-19 | - | [详情](./idea-details/20261219061530.md) |
| 2026122002011701 | JavaScript 错误堆栈 Source Map 批量还原器 | Web Tool | Existing Gap | Pending | 2026-12-20 | - | [详情](./idea-details/2026122002011701.md) |
| 2026122002011702 | OpenAPI 有限破坏性变更检查器（端点删除 / 参数必填） | Web Tool | Existing Gap | Pending | 2026-12-20 | - | [详情](./idea-details/2026122002011702.md) |
| 2026122002011703 | WebAuthn authenticatorData 只读解码器 | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122002011703.md) |
| 2026122004010601 | Git 引用名称批量校验器（branch / tag / ref 规则与路径冲突） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122004010601.md) |
| 2026122004010602 | hosts 文件语法与主机地址冲突诊断器 | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122004010602.md) |
| 20261220082512 | CSV 分组汇总器（多字段分组 / 求和计数均值 / CSV 导出） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/20261220082512.md) |
| 20261220082513 | 视频联系表生成器（均匀抽帧 / 时间码 / PNG 网格导出） | Web Tool | Exploration | Pending | 2026-12-20 | - | [详情](./idea-details/20261220082513.md) |
| 20261220082514 | WAV 电平与削波检查器（分声道峰值 / RMS / 异常时间区间） | Web Tool | Existing Gap | Pending | 2026-12-20 | - | [详情](./idea-details/20261220082514.md) |
| 20261220082515 | BlurHash 图片占位编码生成器（模糊预览 / 参数调节 / 代码导出） | Web Tool | External Reference | Pending | 2026-12-20 | - | [详情](./idea-details/20261220082515.md) |
| 20261220082516 | 订阅续费与年度成本汇总器（月付年付归一 / 续费清单 / 分类统计） | Web Tool | Exploration | Pending | 2026-12-20 | - | [详情](./idea-details/20261220082516.md) |
| 2026122016223301 | Go panic 与 goroutine 崩溃栈摘要器（多协程状态 / 顶部业务帧 / 相似栈分组） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122016223301.md) |
| 2026122016223302 | Python requirements / constraints 约束审计器（重复条目 / pin 冲突 / 无效行） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122016223302.md) |
| 2026122016223303 | compile_commands.json 编译参数诊断器（源文件覆盖 / include / 宏 / 标准一致性） | Web Tool | Existing Gap | Pending | 2026-12-20 | - | [详情](./idea-details/2026122016223303.md) |
| 2026122016223304 | Maven dependency:tree 冲突摘要器（多版本 / omitted / managed-from / 冲突路径） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122016223304.md) |
| 2026122016223305 | strace 系统调用日志聚合器（错误 / errno / 耗时 / 慢调用 / PID 维度） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122016223305.md) |
| 2026122016223306 | HTTP Server-Timing 响应头解析器（多指标 / dur / desc / 语法错误定位） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/2026122016223306.md) |
| 20261220203406 | CSV 列选择与顺序重排器（保留数据行 / 表头映射 / 新 CSV 导出） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/20261220203406.md) |
| 20261220203407 | Git 合并冲突标记扫描器（多文件定位 / ours-theirs 块清单 / 未闭合诊断） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/20261220203407.md) |
| 20261220203408 | git status --porcelain 输出解析器（XY 状态 / 暂存未暂存 / 冲突与重命名统计） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/20261220203408.md) |
| 20261220203409 | Jest JSON 测试报告摘要器（失败套件与断言 / 耗时排行 / 结果导出） | Web Tool | Existing Gap | In Progress | 2026-12-20 | trae-agent | [详情](./idea-details/20261220203409.md) |
| 20261220203410 | GitHub Actions needs 依赖与循环检查器（Job DAG / 缺失依赖 / 拓扑层级） | Web Tool | Existing Gap | Pending | 2026-12-20 | - | [详情](./idea-details/20261220203410.md) |
| 20261221102711 | pcapng 抓包容器块结构摘要器（接口 / 分组 / 时间范围 / 异常块） | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102711.md) |
| 20261221102712 | SQLite WAL 帧与提交事务审计器（页号 / salt / 提交边界 / 校验异常） | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102712.md) |
| 20261221102713 | GNU ld 链接映射内存占用分析器（区域余量 / 目标文件贡献 / 大符号排行） | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102713.md) |
| 20261221102714 | CAN candump 日志聚合器（帧 ID / 载荷频次 / 周期抖动 / 错误帧） | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102714.md) |
| 20261221102715 | CycloneDX SBOM 组件清单与引用完整性检查器 | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102715.md) |
| 20261221102716 | Git numstat 历史变更热点分析器（文件 churn / 提交频次 / 二进制与重命名记录） | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221102716.md) |
| 20261221121042 | .netrc 账户配置解析与安全诊断器 | Web Tool | Existing Gap | In Progress | 2026-12-21 | trae-agent | [详情](./idea-details/20261221121042.md) |
| 20261221121043 | resolv.conf 解析与配置校验器 | Web Tool | Existing Gap | Pending | 2026-12-21 | - | [详情](./idea-details/20261221121043.md) |

