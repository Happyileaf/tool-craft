/**
 * 单个 server 内的 Nginx location 解析与选择推演。
 * 不调用 nginx，也不实现 rewrite、try_files 或嵌套 location 的执行过程。
 */

export type LocationModifier = "" | "=" | "^~" | "~" | "~*";
export type RegexStatus = "matched" | "not-matched" | "skipped";
export type SelectionKind = "exact" | "prefix" | "regex" | "none";
export type ChainStage = "path" | "exact" | "prefix" | "regex" | "decision";
export type ChainStatus = "info" | "hit" | "miss" | "skip" | "selected";

export interface LocationRule {
  /** location 块在输入中的顺序，从 1 开始 */
  index: number;
  lineNumber: number;
  /** 去掉注释和开括号后的 location 头原文 */
  raw: string;
  modifier: LocationModifier;
  pattern: string;
  /** 普通前缀长度或正则 pattern 的字符长度 */
  length: number;
  isRegex: boolean;
  regex?: RegExp;
}

export interface PrefixCandidate {
  rule: LocationRule;
  matched: boolean;
  /** 是否为最长命中前缀；精确命中后的仅展示候选不会参与评选 */
  longest: boolean;
  selected: boolean;
  reason: string;
}

export interface RegexCandidate {
  rule: LocationRule;
  /** 正则在配置中的序号，从 1 开始 */
  order: number;
  status: RegexStatus;
  matchedText?: string;
  reason: string;
}

export interface MatchChainItem {
  stage: ChainStage;
  status: ChainStatus;
  message: string;
  detail: string;
  lineNumber?: number;
  ruleIndex?: number;
}

export interface LocationMatchResult {
  originalPath: string;
  /** 去除 query、空路径补 / 后的匹配对象 */
  requestPath: string;
  queryRemoved: boolean;
  rules: LocationRule[];
  selectedRule: LocationRule | null;
  selectionKind: SelectionKind;
  longestPrefix: LocationRule | null;
  prefixCandidates: PrefixCandidate[];
  regexCandidates: RegexCandidate[];
  chain: MatchChainItem[];
}

interface ConfigToken {
  value: string;
  line: number;
  start: number;
  end: number;
  quoted: boolean;
}

export class NginxLocationError extends Error {
  lineNumber?: number;

  constructor(message: string, lineNumber?: number) {
    super(
      lineNumber === undefined ? message : `第 ${lineNumber} 行：${message}`,
    );
    this.name = "NginxLocationError";
    this.lineNumber = lineNumber;
  }
}

const SUPPORTED_MODIFIERS = new Set(["=", "^~", "~", "~*"]);

/**
 * 将配置切成 token。引号外的 # 到行尾为注释；花括号在多数情况下作为块标点，
 * 但正则中的 {2}、{2,4} 等量词保留在 token 内。
 */
function tokenizeConfig(input: string): ConfigToken[] {
  const tokens: ConfigToken[] = [];
  let cursor = 0;
  let line = 1;

  while (cursor < input.length) {
    const character = input[cursor] ?? "";

    if (/\s/.test(character)) {
      if (character === "\n") {
        line += 1;
      }
      cursor += 1;
      continue;
    }

    if (character === "#") {
      while (cursor < input.length && input[cursor] !== "\n") {
        cursor += 1;
      }
      continue;
    }

    const start = cursor;
    const startLine = line;

    if (character === '"' || character === "'") {
      const quote = character;
      let value = "";
      let closed = false;
      cursor += 1;

      while (cursor < input.length) {
        const current = input[cursor] ?? "";
        if (current === quote) {
          cursor += 1;
          closed = true;
          break;
        }
        if (current === "\\") {
          const next = input[cursor + 1];
          if (next === quote || next === "\\") {
            value += next;
            cursor += 2;
            continue;
          }
        }
        value += current;
        if (current === "\n") {
          line += 1;
        }
        cursor += 1;
      }

      if (!closed) {
        throw new NginxLocationError(
          "引号未闭合，请检查 location 匹配模式。",
          startLine,
        );
      }

      tokens.push({ value, line: startLine, start, end: cursor, quoted: true });
      continue;
    }

    if (character === "{" || character === "}" || character === ";") {
      cursor += 1;
      tokens.push({
        value: character,
        line: startLine,
        start,
        end: cursor,
        quoted: false,
      });
      continue;
    }

    let value = "";
    let containsBraceQuantifier = false;

    while (cursor < input.length) {
      const current = input[cursor] ?? "";
      if (/\s/.test(current) || current === "#" || current === ";") {
        break;
      }

      if (current === "\\") {
        const next = input[cursor + 1];
        value += current;
        cursor += 1;
        if (next !== undefined) {
          value += next;
          if (next === "\n") {
            line += 1;
          }
          cursor += 1;
        }
        continue;
      }

      if (current === "{") {
        const next = input[cursor + 1] ?? "";
        if (next === "" || /\s/.test(next) || next === "}") {
          break;
        }
        containsBraceQuantifier = true;
      }

      if (
        current === "}" &&
        !containsBraceQuantifier &&
        (cursor + 1 >= input.length || /\s/.test(input[cursor + 1] ?? ""))
      ) {
        break;
      }

      if (current === "{" || current === "}") {
        containsBraceQuantifier = current === "{";
      }

      value += current;
      cursor += 1;
    }

    if (value === "") {
      // 防止异常字符组合造成死循环；正常路径不会进入此分支。
      cursor += 1;
      continue;
    }

    tokens.push({ value, line: startLine, start, end: cursor, quoted: false });
  }

  return tokens;
}

function isLikelyModifier(value: string): boolean {
  return /^[=~^!@]/.test(value);
}

function compileRegex(
  pattern: string,
  ignoreCase: boolean,
  lineNumber: number,
): RegExp {
  try {
    return new RegExp(pattern, ignoreCase ? "i" : "");
  } catch (caught) {
    const detail =
      caught instanceof Error ? caught.message : "正则表达式无法编译";
    throw new NginxLocationError(`正则表达式无效：${detail}`, lineNumber);
  }
}

/**
 * 解析 location 块集合。server / http 等外层包装、其他顶层指令和 @named
 * 会明确报错；location 块内部内容仅做括号配平并跳过，不解析其中指令。
 */
export function parseLocations(config: string): LocationRule[] {
  const tokens = tokenizeConfig(config);
  const rules: LocationRule[] = [];
  let cursor = 0;

  while (cursor < tokens.length) {
    const locationToken = tokens[cursor];
    if (!locationToken) {
      break;
    }

    if (locationToken.value === "}") {
      throw new NginxLocationError("存在多余的右括号 }。", locationToken.line);
    }

    if (locationToken.value !== "location") {
      const label = locationToken.value.slice(0, 40);
      throw new NginxLocationError(
        `仅支持同一 server 内的 location 块集合；发现不支持的顶层内容“${label}”。请不要粘贴 server { } 外壳或其他指令。`,
        locationToken.line,
      );
    }

    cursor += 1;
    const args: ConfigToken[] = [];
    while (
      cursor < tokens.length &&
      tokens[cursor]?.value !== "{" &&
      tokens[cursor]?.value !== "}" &&
      tokens[cursor]?.value !== ";"
    ) {
      const token = tokens[cursor];
      if (token) {
        args.push(token);
      }
      cursor += 1;
    }

    const openBrace = tokens[cursor];
    if (!openBrace || openBrace.value !== "{") {
      throw new NginxLocationError(
        "location 缺少开括号 {，或 location 头中存在多余的分号。",
        locationToken.line,
      );
    }

    const firstArg = args[0];
    if (!firstArg) {
      throw new NginxLocationError(
        "location 缺少匹配模式。",
        locationToken.line,
      );
    }

    let modifier: LocationModifier = "";
    let patternToken: ConfigToken | undefined;
    let extraArgs: ConfigToken[] = [];

    if (firstArg.value === "@") {
      throw new NginxLocationError(
        "不支持 @named location；请粘贴 =、普通前缀、^~ 或正则 location。",
        firstArg.line,
      );
    }

    if (firstArg.value.startsWith("@") && args.length === 1) {
      throw new NginxLocationError(
        `不支持命名 location“${firstArg.value}”；本工具只处理请求 URI 的前缀与正则匹配。`,
        firstArg.line,
      );
    }

    if (SUPPORTED_MODIFIERS.has(firstArg.value)) {
      modifier = firstArg.value as LocationModifier;
      patternToken = args[1];
      extraArgs = args.slice(2);
      if (!patternToken) {
        throw new NginxLocationError(
          `修饰符 ${firstArg.value} 后缺少匹配模式。`,
          firstArg.line,
        );
      }
    } else {
      if (args.length > 1 && isLikelyModifier(firstArg.value)) {
        throw new NginxLocationError(
          `无效或不支持的 location 修饰符“${firstArg.value}”；仅支持 =、^~、~ 和 ~*。`,
          firstArg.line,
        );
      }
      patternToken = firstArg;
      extraArgs = args.slice(1);
    }

    if (extraArgs.length > 0) {
      throw new NginxLocationError(
        `location 匹配参数过多：请只提供一个${modifier ? "修饰符和一个" : ""}匹配模式；含空格的模式请使用引号。`,
        extraArgs[0]?.line ?? patternToken.line,
      );
    }

    const pattern = patternToken.value;
    if (pattern === "") {
      throw new NginxLocationError(
        "location 匹配模式不能为空。",
        patternToken.line,
      );
    }

    const isRegex = modifier === "~" || modifier === "~*";
    const rule: LocationRule = {
      index: rules.length + 1,
      lineNumber: locationToken.line,
      raw: config.slice(locationToken.start, patternToken.end).trim(),
      modifier,
      pattern,
      length: pattern.length,
      isRegex,
    };

    if (isRegex) {
      rule.regex = compileRegex(pattern, modifier === "~*", patternToken.line);
    }

    rules.push(rule);
    cursor += 1;

    let depth = 1;
    while (cursor < tokens.length && depth > 0) {
      const bodyToken = tokens[cursor];
      cursor += 1;
      if (bodyToken?.value === "{") {
        depth += 1;
      } else if (bodyToken?.value === "}") {
        depth -= 1;
      }
    }

    if (depth > 0) {
      throw new NginxLocationError(
        `location ${modifier ? `${modifier} ` : ""}${pattern} 缺少右括号 }。`,
        locationToken.line,
      );
    }
  }

  return rules;
}

/** 仅去除查询串、空路径补 /；不解码、不折叠斜杠、不解析完整 URL。 */
export function normalizeRequestPath(input: string): string {
  const trimmed = input.trim();
  if (trimmed === "") {
    return "/";
  }

  if (/[\u0000-\u0020\u007f]/.test(trimmed)) {
    throw new NginxLocationError(
      "请求路径不能包含空白或控制字符；请直接输入原始 URI 路径。",
    );
  }

  const queryIndex = trimmed.indexOf("?");
  const pathWithoutQuery =
    queryIndex === -1 ? trimmed : trimmed.slice(0, queryIndex);

  if (pathWithoutQuery === "") {
    return "/";
  }

  if (!pathWithoutQuery.startsWith("/")) {
    throw new NginxLocationError(
      "请求路径必须以 / 开头，例如 /api/users?page=1；不支持完整 URL。",
    );
  }

  return pathWithoutQuery;
}

function ruleLabel(rule: LocationRule): string {
  return `${rule.modifier ? `${rule.modifier} ` : ""}${rule.pattern}`;
}

/** 按 Nginx 的 location 选择顺序推演，并生成候选表与逐步说明。 */
export function matchLocations(
  config: string,
  requestPathInput: string,
): LocationMatchResult {
  const originalPath = requestPathInput;
  const requestPath = normalizeRequestPath(requestPathInput);
  const queryRemoved = requestPathInput.includes("?");
  const rules = parseLocations(config);
  const chain: MatchChainItem[] = [
    {
      stage: "path",
      status: "info",
      message: `匹配对象：${requestPath}`,
      detail:
        (queryRemoved ? "已去掉第一个 ? 及其后的查询串；" : "") +
        (requestPathInput.trim() === "" ? "输入为空，已自动补 /；" : "") +
        "不做 URI 解码、斜杠或 . / .. 路径规范化。",
    },
  ];

  const exactRules = rules.filter((rule) => rule.modifier === "=");
  const prefixRules = rules.filter(
    (rule) => rule.modifier === "" || rule.modifier === "^~",
  );
  const regexRules = rules.filter((rule) => rule.isRegex);

  let selectedRule: LocationRule | null = null;
  let selectionKind: SelectionKind = "none";

  for (const rule of exactRules) {
    if (selectedRule) {
      chain.push({
        stage: "exact",
        status: "skip",
        message: `跳过精确规则 ${ruleLabel(rule)}`,
        detail: `第 ${selectedRule.lineNumber} 行的精确匹配已经命中并终止选择。`,
        lineNumber: rule.lineNumber,
        ruleIndex: rule.index,
      });
      continue;
    }

    const matched = rule.pattern === requestPath;
    if (matched) {
      selectedRule = rule;
      selectionKind = "exact";
      chain.push({
        stage: "exact",
        status: "selected",
        message: `精确匹配命中：${ruleLabel(rule)}`,
        detail: `第 ${rule.lineNumber} 行，路径与 pattern 完全相等；命中后立即停止，不再进行前缀竞选和正则检查。`,
        lineNumber: rule.lineNumber,
        ruleIndex: rule.index,
      });
    } else {
      chain.push({
        stage: "exact",
        status: "miss",
        message: `精确规则未命中：${ruleLabel(rule)}`,
        detail: "请求路径与精确 pattern 不完全相等；继续检查其他精确规则。",
        lineNumber: rule.lineNumber,
        ruleIndex: rule.index,
      });
    }
  }

  if (exactRules.length === 0) {
    chain.push({
      stage: "exact",
      status: "info",
      message: "没有精确匹配规则 =",
      detail: "进入普通前缀与 ^~ 前缀查找。",
    });
  } else if (!selectedRule) {
    chain.push({
      stage: "exact",
      status: "info",
      message: "所有精确规则均未命中",
      detail: "进入最长普通前缀查找；精确规则不参与最长前缀候选。",
    });
  }

  let longestPrefix: LocationRule | null = null;
  const prefixMatched = new Map<number, boolean>();

  if (!selectedRule) {
    for (const rule of prefixRules) {
      const matched = requestPath.startsWith(rule.pattern);
      prefixMatched.set(rule.index, matched);
      if (
        matched &&
        (longestPrefix === null ||
          rule.pattern.length > longestPrefix.pattern.length)
      ) {
        longestPrefix = rule;
      }
    }
  } else {
    for (const rule of prefixRules) {
      prefixMatched.set(rule.index, requestPath.startsWith(rule.pattern));
    }
  }

  const prefixCandidates: PrefixCandidate[] = prefixRules.map((rule) => {
    const matched = prefixMatched.get(rule.index) ?? false;
    const isLongest = !selectedRule && longestPrefix?.index === rule.index;
    const isSelected = selectedRule?.index === rule.index;
    let reason: string;

    if (selectionKind === "exact") {
      reason = matched
        ? "前缀本身匹配，但精确规则已先行命中；仅展示，不参与最长前缀竞选。"
        : "前缀不匹配，且精确阶段已经结束选择。";
    } else if (!matched) {
      reason = "未命中：请求路径不是该前缀的逐字符前缀。";
    } else if (isLongest) {
      reason =
        rule.modifier === "^~"
          ? `命中且长度 ${rule.length} 为最长；^~ 将阻止后续正则检查。`
          : `命中且长度 ${rule.length} 为最长；先保留为候选，继续按顺序检查正则。`;
    } else if (longestPrefix) {
      reason = `命中，但长度 ${rule.length} 小于最长前缀 ${ruleLabel(longestPrefix)} 的 ${longestPrefix.length}，被淘汰。`;
    } else {
      reason = "未成为最长前缀。";
    }

    return { rule, matched, longest: isLongest, selected: isSelected, reason };
  });

  if (selectionKind !== "exact") {
    for (const candidate of prefixCandidates) {
      chain.push({
        stage: "prefix",
        status: candidate.selected
          ? "selected"
          : candidate.matched
            ? "hit"
            : "miss",
        message: `${candidate.matched ? "前缀命中" : "前缀未命中"}：${ruleLabel(candidate.rule)}`,
        detail: candidate.reason,
        lineNumber: candidate.rule.lineNumber,
        ruleIndex: candidate.rule.index,
      });
    }

    if (longestPrefix) {
      chain.push({
        stage: "prefix",
        status: "info",
        message: `最长前缀：${ruleLabel(longestPrefix)}（${longestPrefix.length} 字符）`,
        detail:
          longestPrefix.modifier === "^~"
            ? "该最长前缀带 ^~，因此不再检查任何正则。"
            : "记录该前缀作为无正则命中时的回退，然后按配置顺序检查正则。",
        lineNumber: longestPrefix.lineNumber,
        ruleIndex: longestPrefix.index,
      });
    } else {
      chain.push({
        stage: "prefix",
        status: "info",
        message: "没有命中的普通前缀",
        detail:
          "仍会继续检查正则；若正则也未命中且不存在隐式 / location，则没有可用 location。",
      });
    }
  }

  const regexCandidates: RegexCandidate[] = regexRules.map((rule, index) => ({
    rule,
    order: index + 1,
    status: "skipped",
    reason: "尚未检查。",
  }));

  const skipAllRegex =
    selectionKind === "exact" || longestPrefix?.modifier === "^~";

  if (selectionKind === "exact") {
    for (const candidate of regexCandidates) {
      candidate.reason = `精确规则第 ${selectedRule?.lineNumber ?? ""} 行已命中，正则阶段未执行。`;
    }
  } else if (longestPrefix?.modifier === "^~") {
    for (const candidate of regexCandidates) {
      candidate.reason = `最长前缀第 ${longestPrefix.lineNumber} 行为 ^~，正则检查被跳过。`;
    }
    chain.push({
      stage: "regex",
      status: "skip",
      message: "跳过全部正则",
      detail: `最长前缀 ${ruleLabel(longestPrefix)} 带 ^~；直接采用该前缀。`,
      lineNumber: longestPrefix.lineNumber,
      ruleIndex: longestPrefix.index,
    });
    selectedRule = longestPrefix;
    selectionKind = "prefix";
    const selectedPrefix = prefixCandidates.find(
      (candidate) => candidate.rule.index === longestPrefix?.index,
    );
    if (selectedPrefix) {
      selectedPrefix.selected = true;
    }
  } else {
    let regexStopped = false;
    let firstRegexHit: LocationRule | null = null;

    for (const candidate of regexCandidates) {
      if (regexStopped) {
        candidate.status = "skipped";
        candidate.reason = `第 ${firstRegexHit?.lineNumber ?? ""} 行正则已命中并停止，后续正则不再检查。`;
        continue;
      }

      const match = candidate.rule.regex?.exec(requestPath);
      if (match) {
        candidate.status = "matched";
        candidate.matchedText = match[0];
        candidate.reason = `第 ${candidate.order} 个检查的正则命中${match[0] ? `，匹配片段为“${match[0]}”` : "（空匹配）"}；首个命中生效，停止后续正则。`;
        regexStopped = true;
        firstRegexHit = candidate.rule;
        selectedRule = candidate.rule;
        selectionKind = "regex";
      } else {
        candidate.status = "not-matched";
        candidate.reason = "正则未命中，继续检查配置中的下一条正则。";
      }

      chain.push({
        stage: "regex",
        status: candidate.status === "matched" ? "selected" : "miss",
        message: `正则顺序 ${candidate.order}：${ruleLabel(candidate.rule)} · ${candidate.status === "matched" ? "命中" : "未命中"}`,
        detail: candidate.reason,
        lineNumber: candidate.rule.lineNumber,
        ruleIndex: candidate.rule.index,
      });
    }

    if (firstRegexHit) {
      if (longestPrefix) {
        const longestCandidate = prefixCandidates.find(
          (candidate) => candidate.rule.index === longestPrefix.index,
        );
        if (longestCandidate) {
          longestCandidate.reason += ` 正则第 ${firstRegexHit.lineNumber} 行先命中，该前缀被覆盖，仅保留为未命中正则时的回退。`;
        }
      }
      chain.push({
        stage: "regex",
        status: "info",
        message: `首个命中的正则生效：${ruleLabel(firstRegexHit)}`,
        detail: `采用第 ${firstRegexHit.lineNumber} 行规则，不再比较其他正则的“更长匹配”；最长前缀仅作回退。`,
        lineNumber: firstRegexHit.lineNumber,
        ruleIndex: firstRegexHit.index,
      });
    } else if (regexRules.length > 0) {
      chain.push({
        stage: "regex",
        status: "info",
        message: "所有正则均未命中",
        detail: longestPrefix
          ? `回退到最长前缀 ${ruleLabel(longestPrefix)}。`
          : "没有可回退的命中前缀，因此没有选中的 location。",
      });
    }
  }

  // 被提前停止而未逐项加入时间线的正则，也在链中说明跳过原因。
  if (selectionKind === "regex") {
    for (const candidate of regexCandidates.filter(
      (item) => item.status === "skipped",
    )) {
      chain.push({
        stage: "regex",
        status: "skip",
        message: `跳过正则顺序 ${candidate.order}：${ruleLabel(candidate.rule)}`,
        detail: candidate.reason,
        lineNumber: candidate.rule.lineNumber,
        ruleIndex: candidate.rule.index,
      });
    }
  }

  if (
    selectionKind !== "exact" &&
    selectionKind !== "regex" &&
    longestPrefix &&
    !skipAllRegex
  ) {
    selectedRule = longestPrefix;
    selectionKind = "prefix";
    const selectedPrefix = prefixCandidates.find(
      (candidate) => candidate.rule.index === longestPrefix?.index,
    );
    if (selectedPrefix) {
      selectedPrefix.selected = true;
      selectedPrefix.reason += " 所有正则未命中，最终回退并采用该最长前缀。";
    }
  }

  if (selectedRule) {
    const kindLabel =
      selectionKind === "exact"
        ? "精确匹配"
        : selectionKind === "regex"
          ? "正则匹配"
          : "最长前缀";
    chain.push({
      stage: "decision",
      status: "selected",
      message: `最终 location：${ruleLabel(selectedRule)}`,
      detail: `第 ${selectedRule.lineNumber} 行 · ${kindLabel} · 修饰符 ${selectedRule.modifier || "（普通前缀）"} · pattern ${selectedRule.pattern}`,
      lineNumber: selectedRule.lineNumber,
      ruleIndex: selectedRule.index,
    });
  } else {
    chain.push({
      stage: "decision",
      status: "miss",
      message: "最终：没有选中的 location",
      detail:
        "没有精确匹配、命中的前缀或正则。若真实 server 也没有其他级别或默认 location，Nginx 可能返回 404；本工具不虚构额外的隐式 location。",
    });
  }

  return {
    originalPath: requestPathInput,
    requestPath,
    queryRemoved,
    rules,
    selectedRule,
    selectionKind,
    longestPrefix,
    prefixCandidates,
    regexCandidates,
    chain,
  };
}
