import {
  DEFAULT_DART_STYLE,
  DEFAULT_ROOT_NAME,
  MAX_JSON_DEPTH,
  MAX_JSON_NODES,
  MAX_INPUT_LENGTH,
  type DartStyle,
} from '../constants';

export interface DartGenOptions {
  rootName: string;
  style: DartStyle;
  nullableFields: boolean;
}

export interface DartGenResult {
  code: string;
  warnings: string[];
  error?: string;
  rootClassName?: string;
  fileName?: string;
}

type ScalarKind = 'string' | 'int' | 'double' | 'num' | 'bool';

type TypeNode =
  | { kind: ScalarKind; nullable: boolean }
  | { kind: 'unknown'; nullable: boolean }
  | { kind: 'dynamic' }
  | { kind: 'list'; element: TypeNode; nullable: boolean }
  | { kind: 'object'; classInfo: ClassInfo; nullable: boolean };

interface FieldInfo {
  rawKey: string;
  type: TypeNode;
  /** 同一对象数组的部分样本缺少该键 */
  missing: boolean;
}

interface ClassInfo {
  name: string;
  suggestedName: string;
  path: string;
  fields: Map<string, FieldInfo>;
}

interface NamedField extends FieldInfo {
  dartName: string;
}

interface NamedClass {
  info: ClassInfo;
  fields: NamedField[];
}

interface InferContext {
  classes: ClassInfo[];
  usedClassNames: Set<string>;
  warnings: string[];
  warningKeys: Set<string>;
}

const DART_KEYWORDS = new Set([
  'abstract', 'as', 'assert', 'async', 'await', 'base', 'break', 'case', 'catch',
  'class', 'const', 'continue', 'covariant', 'default', 'deferred', 'do', 'dynamic',
  'else', 'enum', 'export', 'extends', 'extension', 'external', 'factory', 'false',
  'final', 'finally', 'for', 'Function', 'get', 'hide', 'if', 'implements', 'import',
  'in', 'interface', 'is', 'late', 'library', 'mixin', 'new', 'null', 'of', 'on',
  'operator', 'part', 'required', 'rethrow', 'return', 'sealed', 'set', 'show',
  'static', 'super', 'switch', 'sync', 'this', 'throw', 'true', 'try', 'typedef',
  'var', 'void', 'when', 'while', 'with', 'yield',
]);

const RESERVED_CLASS_NAMES = new Set([
  'Object', 'String', 'int', 'double', 'num', 'bool', 'List', 'Map', 'Set',
  'Iterable', 'dynamic', 'Function', 'Future', 'Stream', 'Duration', 'DateTime',
]);

const RESERVED_FIELD_NAMES = new Set([
  ...DART_KEYWORDS,
  'fromJson', 'toJson', 'toString', 'hashCode', 'runtimeType', 'noSuchMethod',
  'copyWith', 'hashCode', '_',
]);

function warn(ctx: InferContext, message: string): void {
  if (ctx.warningKeys.has(message)) return;
  ctx.warningKeys.add(message);
  if (ctx.warnings.length < 100) ctx.warnings.push(message);
}

function splitWords(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function toPascalCase(value: string): string {
  const words = splitWords(value);
  let result = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  if (!result) result = 'Generated';
  if (/^[0-9]/.test(result)) result = `N${result}`;
  return result;
}

export function toCamelCase(value: string): string {
  const pascal = toPascalCase(value);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toSnakeCase(value: string): string {
  const words = splitWords(value);
  let result = words.map((word) => word.toLowerCase()).join('_') || 'root';
  if (/^[0-9]/.test(result)) result = `n_${result}`;
  return result;
}

function singularize(value: string): string {
  if (/ies$/i.test(value)) return value.slice(0, -3) + 'y';
  if (/(?:ses|xes|zes|ches|shes)$/i.test(value)) return value.slice(0, -2);
  if (/s$/i.test(value) && !/ss$/i.test(value)) return value.slice(0, -1);
  return value;
}

function jsonString(value: string): string {
  // JSON 字符串转义可直接用于 Dart；额外转义 $，避免被当作字符串插值。
  return JSON.stringify(value).replace(/\$/g, '\\$');
}

function allocateClassName(ctx: InferContext, suggested: string, path: string): string {
  const base = toPascalCase(suggested || 'Model');
  let candidate = RESERVED_CLASS_NAMES.has(base) || DART_KEYWORDS.has(base.toLowerCase())
    ? `${base}Model`
    : base;
  if (candidate !== base) {
    warn(ctx, `类名 ${base} 与 Dart 内置类型或关键字冲突，已改为 ${candidate}（${path}）。`);
  }
  let suffix = 2;
  const first = candidate;
  while (ctx.usedClassNames.has(candidate)) {
    candidate = `${first}${suffix}`;
    suffix += 1;
  }
  if (candidate !== first) {
    warn(ctx, `类名 ${first} 重复，已使用 ${candidate}（${path}）。`);
  }
  ctx.usedClassNames.add(candidate);
  return candidate;
}

function createClass(ctx: InferContext, suggested: string, path: string): ClassInfo {
  const info: ClassInfo = {
    name: toPascalCase(suggested || 'Model'),
    suggestedName: suggested,
    path,
    fields: new Map(),
  };
  ctx.classes.push(info);
  return info;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inferValue(value: unknown, suggestedName: string, path: string, ctx: InferContext): TypeNode {
  if (value === null) return { kind: 'unknown', nullable: true };
  if (typeof value === 'string') return { kind: 'string', nullable: false };
  if (typeof value === 'boolean') return { kind: 'bool', nullable: false };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { kind: 'num', nullable: false };
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return { kind: 'int', nullable: false };
    }
    if (Number.isInteger(value)) {
      warn(ctx, `${path} 的整数超出 JavaScript 安全范围，已保守映射为 num；请核对原始精度。`);
      return { kind: 'num', nullable: false };
    }
    return { kind: 'double', nullable: false };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      warn(ctx, `${path} 是空数组，元素类型降级为 dynamic（List<dynamic>）。`);
      return {
        kind: 'list',
        nullable: false,
        element: { kind: 'dynamic' },
      };
    }
    let element: TypeNode | undefined;
    const itemName = singularize(suggestedName);
    value.forEach((item, index) => {
      const inferred = inferValue(item, itemName, `${path}[${index}]`, ctx);
      element = element ? mergeTypes(element, inferred, `${path}[]`, ctx) : inferred;
    });
    return { kind: 'list', nullable: false, element: element ?? { kind: 'dynamic' } };
  }
  if (isObject(value)) {
    const classInfo = createClass(ctx, suggestedName, path);
    for (const [key, child] of Object.entries(value)) {
      classInfo.fields.set(key, {
        rawKey: key,
        type: inferValue(child, key, `${path}.${key}`, ctx),
        missing: false,
      });
    }
    return { kind: 'object', classInfo, nullable: false };
  }
  return { kind: 'dynamic' };
}

function markNullable(type: TypeNode): TypeNode {
  if (type.kind === 'dynamic') return type;
  return { ...type, nullable: true };
}

function mergeObjects(
  left: ClassInfo,
  right: ClassInfo,
  path: string,
  ctx: InferContext,
): ClassInfo {
  for (const [key, leftField] of left.fields) {
    if (!right.fields.has(key)) leftField.missing = true;
  }
  for (const [key, rightField] of right.fields) {
    const leftField = left.fields.get(key);
    if (!leftField) {
      left.fields.set(key, {
        rawKey: key,
        type: rightField.type,
        missing: true,
      });
      continue;
    }
    leftField.type = mergeTypes(leftField.type, rightField.type, `${path}.${key}`, ctx);
    leftField.missing = leftField.missing || rightField.missing;
  }
  return left;
}

function mergeTypes(left: TypeNode, right: TypeNode, path: string, ctx: InferContext): TypeNode {
  if (left.kind === 'dynamic' || right.kind === 'dynamic') return { kind: 'dynamic' };
  if (left.kind === 'unknown') {
    return right.kind === 'unknown'
      ? { kind: 'unknown', nullable: left.nullable || right.nullable }
      : { ...right, nullable: right.nullable || left.nullable };
  }
  if (right.kind === 'unknown') {
    return { ...left, nullable: left.nullable || right.nullable };
  }

  const nullable = left.nullable || right.nullable;
  if (left.kind === 'list' && right.kind === 'list') {
    return {
      kind: 'list',
      nullable,
      element: mergeTypes(left.element, right.element, `${path}[]`, ctx),
    };
  }
  if (left.kind === 'object' && right.kind === 'object') {
    return {
      kind: 'object',
      nullable,
      classInfo: mergeObjects(left.classInfo, right.classInfo, path, ctx),
    };
  }
  if (left.kind === right.kind) {
    return { ...left, nullable } as TypeNode;
  }
  const numeric = new Set(['int', 'double', 'num']);
  if (numeric.has(left.kind) && numeric.has(right.kind)) {
    const kind = left.kind === 'num' || right.kind === 'num'
      ? 'num'
      : left.kind === 'double' || right.kind === 'double'
        ? 'double'
        : 'int';
    return { kind, nullable } as TypeNode;
  }
  warn(ctx, `${path} 出现无法统一的类型（${left.kind} / ${right.kind}），已降级为 dynamic。`);
  return { kind: 'dynamic' };
}

function validateJsonText(input: string): { value?: unknown; error?: string } {
  if (input.length > MAX_INPUT_LENGTH) {
    return { error: `输入过大：最多支持 ${MAX_INPUT_LENGTH.toLocaleString()} 个字符，请精简样本后重试。` };
  }
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: `JSON 解析失败：${message}` };
  }

  let nodes = 0;
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 1 }];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    nodes += 1;
    if (nodes > MAX_JSON_NODES) {
      return { error: `JSON 节点过多：最多支持 ${MAX_JSON_NODES.toLocaleString()} 个节点，请减少样本字段或数组元素。` };
    }
    if (current.depth > MAX_JSON_DEPTH) {
      return { error: `JSON 嵌套过深：最多支持 ${MAX_JSON_DEPTH} 层，请精简样本后重试。` };
    }
    if (Array.isArray(current.value)) {
      for (const item of current.value) stack.push({ value: item, depth: current.depth + 1 });
    } else if (isObject(current.value)) {
      for (const item of Object.values(current.value)) {
        stack.push({ value: item, depth: current.depth + 1 });
      }
    }
  }
  if (!isObject(value)) {
    const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
    return { error: `顶层 JSON 必须是 object，当前为 ${actual}。请粘贴形如 {"id": 1} 的对象。` };
  }
  return { value };
}

/** 格式化合法的顶层 JSON object；错误信息保留 JSON.parse 原生描述。 */
export function formatJsonObject(input: string): { code: string; error?: string } {
  const parsed = validateJsonText(input);
  if (parsed.error || parsed.value === undefined) return { code: '', error: parsed.error };
  return { code: JSON.stringify(parsed.value, null, 2) };
}

function renderType(type: TypeNode, nullable: boolean): string {
  switch (type.kind) {
    case 'string':
      return `String${nullable ? '?' : ''}`;
    case 'int':
    case 'double':
    case 'num':
    case 'bool':
      return `${type.kind}${nullable ? '?' : ''}`;
    case 'unknown':
      return 'Object?';
    case 'dynamic':
      return 'dynamic';
    case 'object':
      return `${type.classInfo.name}${nullable ? '?' : ''}`;
    case 'list':
      return `List<${renderType(type.element, type.element.kind !== 'dynamic' && type.element.nullable)}>${nullable ? '?' : ''}`;
  }
}

function canUseDefault(field: FieldInfo, nullableFields: boolean): boolean {
  if (nullableFields) return false;
  return ['string', 'int', 'double', 'num', 'bool', 'list'].includes(field.type.kind);
}

function observedNullable(type: TypeNode): boolean {
  return type.kind !== 'dynamic' && type.nullable;
}

function effectiveNullable(field: FieldInfo, nullableFields: boolean): boolean {
  if (field.type.kind === 'dynamic') return false;
  if (!nullableFields && (field.type.kind === 'object' || field.type.kind === 'unknown')) return true;
  return nullableFields && (observedNullable(field.type) || field.missing);
}

function allowsJsonNull(field: FieldInfo, nullableFields: boolean): boolean {
  return field.type.kind !== 'dynamic' &&
    (observedNullable(field.type) || field.missing || effectiveNullable(field, nullableFields));
}

function usesDefault(field: FieldInfo, nullableFields: boolean): boolean {
  return canUseDefault(field, nullableFields) && (field.missing || observedNullable(field.type));
}

function defaultValue(type: TypeNode): string {
  switch (type.kind) {
    case 'string': return "''";
    case 'int':
    case 'num': return '0';
    case 'double': return '0.0';
    case 'bool': return 'false';
    case 'list': return 'const []';
    default: return 'null';
  }
}

function decodeValue(access: string, type: TypeNode, allowsNull: boolean, fallback?: string): string {
  const withFallback = (expression: string): string => fallback ? `${expression} ?? ${fallback}` : expression;
  switch (type.kind) {
    case 'dynamic':
      return access;
    case 'unknown':
      return access;
    case 'string':
    case 'bool':
    case 'num': {
      const base = type.kind === 'string' ? 'String' : type.kind === 'bool' ? 'bool' : 'num';
      return withFallback(`${access} as ${base}${allowsNull ? '?' : ''}`);
    }
    case 'int':
      return withFallback(`${access} as int${allowsNull ? '?' : ''}`);
    case 'double':
      return withFallback(`(${access} as num${allowsNull ? '?' : ''})${allowsNull ? '?.' : '.'}toDouble()`);
    case 'object':
      if (allowsNull) {
        return `${access} == null ? null : ${type.classInfo.name}.fromJson(${access} as Map<String, dynamic>)`;
      }
      return `${type.classInfo.name}.fromJson(${access} as Map<String, dynamic>)`;
    case 'list': {
      const elementAllowsNull = type.element.kind !== 'dynamic' && type.element.nullable;
      const item = decodeValue('e', type.element, elementAllowsNull);
      const nullableList = allowsNull;
      const map = `(${access} as List<dynamic>${nullableList ? '?' : ''})${nullableList ? '?' : ''}.map((e) => ${item}).toList()`;
      return withFallback(map);
    }
  }
}

function needsTransform(type: TypeNode): boolean {
  if (type.kind === 'object') return true;
  return type.kind === 'list' && needsTransform(type.element);
}

function encodeValue(access: string, type: TypeNode, allowsNull: boolean): string {
  if (type.kind === 'object') {
    return `${access}${allowsNull ? '?' : ''}.toJson()`;
  }
  if (type.kind === 'list' && needsTransform(type.element)) {
    const elementAllowsNull = type.element.kind !== 'dynamic' && type.element.nullable;
    return `${access}${allowsNull ? '?' : ''}.map((e) => ${encodeValue('e', type.element, elementAllowsNull)}).toList()`;
  }
  return access;
}

function nameFields(named: NamedClass[], ctx: InferContext, nullableFields: boolean): void {
  for (const item of named) {
    item.info.name = allocateClassName(ctx, item.info.suggestedName, item.info.path);
    const used = new Set<string>();
    item.fields = [];
    for (const field of item.info.fields.values()) {
      const base = toCamelCase(field.rawKey);
      let dartName = DART_KEYWORDS.has(base) || RESERVED_FIELD_NAMES.has(base) ? `${base}Field` : base;
      let suffix = 2;
      const first = dartName;
      while (used.has(dartName)) {
        dartName = `${first}${suffix}`;
        suffix += 1;
      }
      if (dartName !== base) {
        warn(ctx, `字段 ${field.rawKey} 与 Dart 关键字、保留成员或其他字段冲突，已命名为 ${dartName}（${item.info.name}）。`);
      } else if (dartName !== field.rawKey) {
        warn(ctx, `JSON 键 ${field.rawKey} 已映射为 camelCase 字段 ${dartName}（${item.info.name}）。`);
      }
      used.add(dartName);
      item.fields.push({ ...field, dartName });
      if (!nullableFields && field.type.kind === 'object') {
        warn(ctx, `已关闭可空字段：${item.info.name}.${dartName} 是嵌套 object，仍保留可空类型，缺少或为 null 时请先判空。`);
      }
    }
  }
}

function collectReachableClasses(root: ClassInfo): ClassInfo[] {
  const reachable = new Set<ClassInfo>();
  const visitType = (type: TypeNode): void => {
    if (type.kind === 'object') visitClass(type.classInfo);
    if (type.kind === 'list') visitType(type.element);
  };
  const visitClass = (info: ClassInfo): void => {
    if (reachable.has(info)) return;
    reachable.add(info);
    for (const field of info.fields.values()) visitType(field.type);
  };
  visitClass(root);
  return [root, ...[...reachable].filter((info) => info !== root)];
}

function fieldAnnotations(field: NamedField, freezed: boolean): string[] {
  const annotations: string[] = [];
  if (field.dartName !== field.rawKey) annotations.push(`@JsonKey(name: ${jsonString(field.rawKey)})`);
  if (freezed) return annotations;
  return annotations;
}

function renderPlainClass(item: NamedClass, options: DartGenOptions): string[] {
  const lines = [`class ${item.info.name} {`];
  for (const field of item.fields) {
    const nullable = effectiveNullable(field, options.nullableFields);
    lines.push(`  final ${renderType(field.type, nullable)} ${field.dartName};`);
  }
  lines.push('');
  lines.push(`  const ${item.info.name}({`);
  for (const field of item.fields) {
    const nullable = effectiveNullable(field, options.nullableFields);
    const useDefault = usesDefault(field, options.nullableFields);
    const required = !nullable && !useDefault && field.type.kind !== 'dynamic';
    const prefix = required ? 'required this.' : 'this.';
    const suffix = useDefault ? ` = ${defaultValue(field.type)}` : '';
    lines.push(`    ${prefix}${field.dartName}${suffix},`);
  }
  lines.push('  });');
  lines.push('');
  lines.push(`  factory ${item.info.name}.fromJson(Map<String, dynamic> json) {`);
  lines.push(`    return ${item.info.name}(`);
  for (const field of item.fields) {
    const allowsNull = allowsJsonNull(field, options.nullableFields);
    const useDefault = usesDefault(field, options.nullableFields);
    const fallback = useDefault ? defaultValue(field.type) : undefined;
    const decoded = decodeValue(`json[${jsonString(field.rawKey)}]`, field.type, allowsNull, fallback);
    lines.push(`      ${field.dartName}: ${decoded},`);
  }
  lines.push('    );');
  lines.push('  }');
  lines.push('');
  lines.push('  Map<String, dynamic> toJson() {');
  lines.push('    return {');
  for (const field of item.fields) {
    const allowsNull = allowsJsonNull(field, options.nullableFields);
    const encoded = encodeValue(field.dartName, field.type, allowsNull);
    lines.push(`      ${jsonString(field.rawKey)}: ${encoded},`);
  }
  lines.push('    };');
  lines.push('  }');
  lines.push('}');
  return lines;
}

function renderSerializableClass(item: NamedClass, options: DartGenOptions): string[] {
  const lines = ['@JsonSerializable()', `class ${item.info.name} {`];
  for (const field of item.fields) {
    lines.push(...fieldAnnotations(field, false).map((line) => `  ${line}`));
    const nullable = effectiveNullable(field, options.nullableFields);
    lines.push(`  final ${renderType(field.type, nullable)} ${field.dartName};`);
  }
  lines.push('');
  lines.push(`  const ${item.info.name}({`);
  for (const field of item.fields) {
    const nullable = effectiveNullable(field, options.nullableFields);
    const useDefault = usesDefault(field, options.nullableFields);
    const required = !nullable && !useDefault && field.type.kind !== 'dynamic';
    const suffix = useDefault ? ` = ${defaultValue(field.type)}` : '';
    lines.push(`    ${required ? 'required ' : ''}this.${field.dartName}${suffix},`);
  }
  lines.push('  });');
  lines.push('');
  lines.push(`  factory ${item.info.name}.fromJson(Map<String, dynamic> json) => _$${item.info.name}FromJson(json);`);
  lines.push('');
  lines.push(`  Map<String, dynamic> toJson() => _$${item.info.name}ToJson(this);`);
  lines.push('}');
  return lines;
}

function renderFreezedClass(item: NamedClass, options: DartGenOptions): string[] {
  const lines = [
    '@freezed',
    `abstract class ${item.info.name} with _$${item.info.name} {`,
    `  const factory ${item.info.name}({`,
  ];
  for (const field of item.fields) {
    const nullable = effectiveNullable(field, options.nullableFields);
    const useDefault = usesDefault(field, options.nullableFields);
    const required = !nullable && !useDefault && field.type.kind !== 'dynamic';
    for (const annotation of fieldAnnotations(field, true)) lines.push(`    ${annotation}`);
    if (useDefault) lines.push(`    @Default(${defaultValue(field.type).replace(/^const /, '')})`);
    lines.push(`    ${required ? 'required ' : ''}${renderType(field.type, nullable)} ${field.dartName},`);
  }
  lines.push(`  }) = _${item.info.name};`);
  lines.push('');
  lines.push(`  factory ${item.info.name}.fromJson(Map<String, dynamic> json) => _$${item.info.name}FromJson(json);`);
  lines.push('}');
  return lines;
}

/** 将 JSON object 样本转换为 null-safe Dart 模型；不发起网络请求。 */
export function generateDartModels(input: string, options: DartGenOptions): DartGenResult {
  if (!input.trim()) return { code: '', warnings: [] };
  const parsed = validateJsonText(input);
  if (parsed.error || parsed.value === undefined) {
    return { code: '', warnings: [], error: parsed.error };
  }

  const ctx: InferContext = {
    classes: [],
    usedClassNames: new Set(),
    warnings: [],
    warningKeys: new Set(),
  };
  const rootSuggested = options.rootName.trim() || DEFAULT_ROOT_NAME;
  const root = createClass(ctx, rootSuggested, '$');
  const rootValue = parsed.value as Record<string, unknown>;
  for (const [key, value] of Object.entries(rootValue)) {
    root.fields.set(key, {
      rawKey: key,
      type: inferValue(value, key, `$.${key}`, ctx),
      missing: false,
    });
  }

  const classes = collectReachableClasses(root);
  const named: NamedClass[] = classes.map((info) => ({ info, fields: [] }));
  nameFields(named, ctx, options.nullableFields);

  const rootClassName = root.name;
  const fileName = `${toSnakeCase(rootClassName)}.dart`;
  const blocks: string[][] = [];
  if (options.style === 'plain') {
    blocks.push(...named.map((item) => renderPlainClass(item, options)));
  } else if (options.style === 'json_serializable') {
    blocks.push([
      "import 'package:json_annotation/json_annotation.dart';",
      '',
      `part '${toSnakeCase(rootClassName)}.g.dart';`,
    ]);
    blocks.push(...named.map((item) => renderSerializableClass(item, options)));
  } else {
    blocks.push([
      "import 'package:freezed_annotation/freezed_annotation.dart';",
      "import 'package:json_annotation/json_annotation.dart';",
      '',
      `part '${toSnakeCase(rootClassName)}.freezed.dart';`,
      `part '${toSnakeCase(rootClassName)}.g.dart';`,
    ]);
    blocks.push(...named.map((item) => renderFreezedClass(item, options)));
  }

  return {
    code: `${blocks.map((block) => block.join('\n')).join('\n\n')}\n`,
    warnings: ctx.warnings,
    rootClassName,
    fileName,
  };
}

export const DEFAULT_DART_GEN_OPTIONS: DartGenOptions = {
  rootName: DEFAULT_ROOT_NAME,
  style: DEFAULT_DART_STYLE,
  nullableFields: true,
};
