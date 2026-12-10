export interface TrapKvPair {
  key: string;
  value: string;
}

export interface ParsedTrapKvResult {
  hasKvStructure: boolean;
  pairs: TrapKvPair[];
}

export interface ParseTrapKvOptions {
  hasTopLevelDeviceIp?: boolean;
}

const HEAD_KEYS = ['设备名称', '设备IP', 'trap来源IP', '告警流水号'] as const;

const LEGACY_PRE_SPLIT_KEYS = [
  '所属区域',
  '弹性IP名称',
  '弹性IPID',
  '阈值规则名称',
  '门限值',
  '触发当前值',
] as const;

const DYNAMIC_KV_CONTAINER_KEYS = ['附加信息', '扩展定位信息'] as const;

const META_KEYS = [
  '告警类型',
  '源端告警级别',
  '源端确认状态',
  '设备自报时间',
  'Trap接收时间',
  '告警ID(整型)',
  'Trap OID',
  'SNMP引擎ID',
  'SNMP版本',
] as const;

const KNOWN_TRAP_TOP_KEYS = new Set<string>([
  ...HEAD_KEYS,
  ...LEGACY_PRE_SPLIT_KEYS,
  ...DYNAMIC_KV_CONTAINER_KEYS,
  ...META_KEYS,
  '描述',
]);

const CTYUN_HEAD_KEYS = [
  '告警事件ID(converge_id)',
  '设备IP',
  '资源池(IDC)',
  '关联告警项',
  '告警标题',
] as const;

const CTYUN_META_KEYS = [
  '告警类型',
  '源端告警级别',
  '首次触发时间',
  '首次发生时间',
  '首次接收时间',
  'Trap OID',
] as const;

const KNOWN_CTYUN_TOP_KEYS = new Set<string>([
  ...CTYUN_HEAD_KEYS,
  '告警内容',
  ...CTYUN_META_KEYS,
  '描述',
]);

const CTYUN_REDUNDANT_CONTENT_KEYS = new Set<string>([
  '设备ip',
  '告警',
  '资源池(idc)',
  '资源池',
  'idc',
  'ip',
]);

const CTYUN_ASCII_KEY_ALLOWLIST = new Set<string>([
  'trap oid',
  'oid',
  'idc',
  'ip',
]);

const LEADING_IPV4_COLON_RE = /^((?:\d{1,3}\.){3}\d{1,3})\s*[:：]\s*(.+)$/;
const RAW_DATA_DIVIDER_RE = /[-─—=]{3,}\s*原始数据\s*[-─—=]*/;
const STRICT_IP_OR_HOST_TOKEN_RE = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\.{3})?$|^\[[0-9a-fA-F:]+\](?::\d{1,5})?$/;
const IP_LIKE_KEY_RE = /(?:ip|地址|对等体|主机|网关|endpoint)/i;

/** 中文同义键归并映射：同一规范组在详情页仅保留一行 */
const CHINESE_SYNONYM_GROUP: Record<string, string> = {
  所属区域: 'region',
  区域: 'region',
  触发当前值: 'current_val',
  当前值: 'current_val',
  门限值: 'threshold_val',
  阈值规则名称: 'threshold_rule',
  弹性IP名称: 'eip_name',
  弹性IPID: 'eip_id',
};

/** 英文同义键映射：当对应规范组已存在相同值时去重，否则保留原键名 */
const ENGLISH_SYNONYM_GROUP: Record<string, string> = {
  region: 'region',
  SourceRegion: 'region',
  'Current value': 'current_val',
  Threshold: 'threshold_val',
  ThresholdRuleName: 'threshold_rule',
  eip_name: 'eip_name',
  eip_id: 'eip_id',
};

function isEmptyOrDash(val: unknown): boolean {
  const s = String(val ?? '').trim();
  return s === '' || s === '-' || s === '—' || s === '--';
}

function isNaToken(val: string): boolean {
  const upper = val.trim().toUpperCase();
  return upper === 'NA' || upper === 'N/A';
}

function normalizeCtyunText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/≡/g, '=')
    .replace(/\r\n?/g, '\n');
}

function normalizeTrapText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/≡/g, '=');
}

/**
 * 括号与引号深度感知的顶层分隔切分器（追踪 `()`、`[]`、`{}`、`（）` 及 `'` / `"` / `` ` ``）。
 */
function splitByDelimitersAtDepthZero(input: string, delimiters: ReadonlySet<string>): string[] {
  const result: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let fullParenDepth = 0;
  let quoteChar = '';
  let start = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (quoteChar) {
      if (ch === '\\' && i + 1 < input.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        quoteChar = '';
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      // 仅当后续存在匹配的闭合引号时进入引号保护态，防止落单撇号吞掉后续分隔符
      if (input.indexOf(ch, i + 1) !== -1) {
        quoteChar = ch;
        continue;
      }
    }

    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '（') fullParenDepth += 1;
    else if (ch === '）') fullParenDepth = Math.max(0, fullParenDepth - 1);
    else if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      fullParenDepth === 0 &&
      delimiters.has(ch)
    ) {
      result.push(input.slice(start, i));
      start = i + 1;
    }
  }

  result.push(input.slice(start));
  return result;
}

/**
 * 在括号与引号深度为 0 的顶层查找第一个 `=`（排除 `>=`、`<=`、`!=`、`==` 比较运算符）。
 */
function findTopLevelKvEqualsIndex(segment: string): number {
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let fullParenDepth = 0;
  let quoteChar = '';

  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i];

    if (quoteChar) {
      if (ch === '\\' && i + 1 < segment.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        quoteChar = '';
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      if (segment.indexOf(ch, i + 1) !== -1) {
        quoteChar = ch;
        continue;
      }
    }

    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '（') fullParenDepth += 1;
    else if (ch === '）') fullParenDepth = Math.max(0, fullParenDepth - 1);
    else if (
      ch === '=' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      fullParenDepth === 0
    ) {
      const prev = i > 0 ? segment[i - 1] : '';
      const next = i + 1 < segment.length ? segment[i + 1] : '';
      if (prev === '>' || prev === '<' || prev === '!' || prev === '=' || next === '=') {
        continue;
      }
      const candidateKey = segment.slice(0, i).trim();
      if (candidateKey.length > 0) {
        return i;
      }
    }
  }

  return -1;
}

/**
 * 美化形如 `[指标A:0;指标B:4005.01;指标C:0.33]` 的紧凑方括号分号指标串，在顶层 `;` 后补空格以便优雅折行。
 */
function beautifyBracketSemicolonMetrics(val: string): string {
  if (!val.includes('[') || !val.includes(';')) return val;
  return val.replace(/\[([^\[\]]*;[^\[\]]*)\]/g, (_full, inner: string) => {
    if (!inner.includes(':')) return `[${inner}]`;
    const parts = splitByDelimitersAtDepthZero(inner, new Set([';']))
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length <= 1) return `[${inner}]`;
    return `[${parts.join('; ')}]`;
  });
}

interface ParsedOuterParenStructure {
  outerPrefix: string;
  innerContent: string;
  trailingSuffix: string;
}

/**
 * 提取形如 `<外层前缀>(<括号内内容>)<可选尾部>` 的顶层首对圆括号结构（支持半角 `()` 与全角 `（）`）。
 */
function extractTopLevelParenStructure(text: string): ParsedOuterParenStructure | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let openIdx = -1;
  let openChar = '';
  let closeChar = '';
  let bracketDepth = 0;
  let braceDepth = 0;
  let quoteChar = '';

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quoteChar) {
      if (ch === '\\' && i + 1 < trimmed.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) quoteChar = '';
      continue;
    }
    if ((ch === '"' || ch === "'" || ch === '`') && trimmed.indexOf(ch, i + 1) !== -1) {
      quoteChar = ch;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (bracketDepth === 0 && braceDepth === 0 && (ch === '(' || ch === '（')) {
      openIdx = i;
      openChar = ch;
      closeChar = ch === '(' ? ')' : '）';
      break;
    }
  }

  if (openIdx <= 0) return null;

  let depth = 0;
  bracketDepth = 0;
  braceDepth = 0;
  quoteChar = '';
  let closeIdx = -1;

  for (let i = openIdx; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (quoteChar) {
      if (ch === '\\' && i + 1 < trimmed.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) quoteChar = '';
      continue;
    }
    if ((ch === '"' || ch === "'" || ch === '`') && trimmed.indexOf(ch, i + 1) !== -1) {
      quoteChar = ch;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (bracketDepth === 0 && braceDepth === 0) {
      if (ch === openChar) depth += 1;
      else if (ch === closeChar) {
        depth -= 1;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
  }

  if (closeIdx < 0) return null;

  return {
    outerPrefix: trimmed.slice(0, openIdx).trim(),
    innerContent: trimmed.slice(openIdx + 1, closeIdx).trim(),
    trailingSuffix: trimmed.slice(closeIdx + 1).trim(),
  };
}

/**
 * 识别枚举字典注释键（如 `类型(0:其他类型; 1:hint类型; 2:pt hint类型; 3:链路亚健康类型)`）。
 * 命中时返回提纯后的基础键名与枚举映射字典；不命中返回 null。
 */
function tryParseEnumAnnotatedKey(
  rawKey: string,
): { cleanKey: string; enumMap: Map<string, string> } | null {
  const structure = extractTopLevelParenStructure(rawKey);
  if (!structure || structure.trailingSuffix !== '' || !structure.outerPrefix || !structure.innerContent) {
    return null;
  }
  // 外层键名本身若包含顶层 `:`（位置元组特征），绝非单一枚举字段
  if (splitByDelimitersAtDepthZero(structure.outerPrefix, new Set([':', '：'])).length > 1) {
    return null;
  }

  const rawItems = splitByDelimitersAtDepthZero(
    structure.innerContent,
    new Set([';', '；', ',', '，']),
  )
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawItems.length < 2) return null;

  const enumMap = new Map<string, string>();
  for (const item of rawItems) {
    const m = /^(-?\d+)\s*[:：=]\s*(.+)$/.exec(item);
    if (!m) return null;
    enumMap.set(m[1].trim(), m[2].trim());
  }

  return { cleanKey: structure.outerPrefix, enumMap };
}

interface TupleKeySchema {
  outerKeys: string[];
  innerKeys: string[];
}

/**
 * 识别位置元组表头键（如 `IP:网卡名(网卡降速:端口错包:...)` 或 `上报OSD节点ID:存储IP(异常存储池ID:存储IP,异常类型)`）。
 */
function tryParsePositionalTupleKeySchema(rawKey: string): TupleKeySchema | null {
  const structure = extractTopLevelParenStructure(rawKey);
  if (!structure || structure.trailingSuffix !== '' || !structure.outerPrefix || !structure.innerContent) {
    return null;
  }
  // 排除枚举注释键
  if (tryParseEnumAnnotatedKey(rawKey)) return null;

  const outerKeys = splitByDelimitersAtDepthZero(
    structure.outerPrefix,
    new Set([':', '：', ',', '，']),
  )
    .map((s) => s.trim())
    .filter(Boolean);

  const innerKeys = splitByDelimitersAtDepthZero(
    structure.innerContent,
    new Set([':', '：', ',', '，']),
  )
    .map((s) => s.trim())
    .filter(Boolean);

  // 至少外层有多个位置键，或内层有 >= 2 个子指标键（规避普通单括号备注如 `告警ID(整型)`、`资源池(IDC)`）
  if (outerKeys.length === 0 || innerKeys.length === 0) return null;
  if (outerKeys.length < 2 && innerKeys.length < 2) return null;

  return { outerKeys, innerKeys };
}

function formatOuterSubKeyName(subKey: string, hasTopLevelDeviceIp: boolean): string {
  const trimmed = subKey.trim();
  if (trimmed.toUpperCase() === 'IP' && hasTopLevelDeviceIp) {
    return '节点标识(IP)';
  }
  return trimmed;
}

/**
 * 将位置元组键值对（单实例或多实例列表）智能解包为高可读属性行（100% 零丢字）。
 */
function expandPositionalTuplePair(
  schema: TupleKeySchema,
  rawValue: string,
  hasTopLevelDeviceIp: boolean,
): TrapKvPair[] | null {
  const trimmedVal = rawValue.trim();
  if (isEmptyOrDash(trimmedVal)) return [];

  // 检查是否为多实例逗号分隔列表（如样本 27550：`65571:171.18.22.165(0:171.18.22.164),65569:...`）
  const topCommaItems = splitByDelimitersAtDepthZero(trimmedVal, new Set([',', '，']))
    .map((s) => s.trim())
    .filter(Boolean);

  if (topCommaItems.length === 1) {
    const singleStruct = extractTopLevelParenStructure(topCommaItems[0]);
    if (!singleStruct) return null;

    // 处理可能附在右括号外的省略号标记（如 `...`）
    const suffixNote = singleStruct.trailingSuffix;
    const outerVals = splitByDelimitersAtDepthZero(
      singleStruct.outerPrefix,
      new Set([':', '：', ',', '，']),
    ).map((s) => s.trim());

    const innerVals = splitByDelimitersAtDepthZero(
      singleStruct.innerContent,
      new Set([':', '：', ',', '，']),
    ).map((s) => s.trim());

    if (outerVals.length !== schema.outerKeys.length) {
      return null;
    }

    const expanded: TrapKvPair[] = [];

    for (let i = 0; i < schema.outerKeys.length; i += 1) {
      const subKey = formatOuterSubKeyName(schema.outerKeys[i], hasTopLevelDeviceIp);
      const subVal = outerVals[i];
      if (!isEmptyOrDash(subVal)) {
        expanded.push({ key: subKey, value: subVal });
      }
    }

    if (innerVals.length === schema.innerKeys.length) {
      const activeItems: TrapKvPair[] = [];
      const naMetricNames: string[] = [];

      for (let i = 0; i < schema.innerKeys.length; i += 1) {
        const mKey = schema.innerKeys[i];
        const mVal = innerVals[i];
        if (isNaToken(mVal)) {
          naMetricNames.push(mKey);
        } else if (!isEmptyOrDash(mVal)) {
          activeItems.push({ key: mKey, value: beautifyBracketSemicolonMetrics(mVal) });
        }
      }

      expanded.push(...activeItems);

      if (naMetricNames.length === schema.innerKeys.length && activeItems.length === 0) {
        expanded.push({
          key: '检测子项状态',
          value: `全部无异常 (均为 NA：${naMetricNames.join('、')})`,
        });
      } else if (naMetricNames.length > 0) {
        expanded.push({
          key: '未触发检测项(NA)',
          value: naMetricNames.join('、'),
        });
      }
    } else if (!isEmptyOrDash(singleStruct.innerContent)) {
      // 子项个数不一致时（如源端省略部分缺省列），按可用位置配对，绝不丢字
      const pairedParts: string[] = [];
      const maxLen = Math.max(schema.innerKeys.length, innerVals.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (i < innerVals.length && i < schema.innerKeys.length) {
          pairedParts.push(`${schema.innerKeys[i]}=${innerVals[i]}`);
        } else if (i < innerVals.length) {
          pairedParts.push(innerVals[i]);
        } else if (i < schema.innerKeys.length) {
          pairedParts.push(`${schema.innerKeys[i]}=(未上报)`);
        }
      }
      expanded.push({
        key: `${schema.outerKeys.join('/')} 关联明细`,
        value: pairedParts.join('，') + (suffixNote ? ` ${suffixNote}` : ''),
      });
    }

    if (suffixNote && innerVals.length === schema.innerKeys.length && expanded.length > 0) {
      expanded[expanded.length - 1].value += ` ${suffixNote}`;
    }

    return expanded;
  }

  // 多实例列表（如 27550）
  const parsedLines: string[] = [];
  let structuredInstanceCount = 0;

  for (let idx = 0; idx < topCommaItems.length; idx += 1) {
    const rawItem = topCommaItems[idx];
    let trailingEllipsis = '';
    let cleanItem = rawItem;
    if (cleanItem.endsWith('...') && !cleanItem.endsWith(')...')) {
      // keep as is
    } else if (cleanItem.endsWith(')...')) {
      cleanItem = cleanItem.slice(0, -3);
      trailingEllipsis = ' ...';
    }

    const itemStruct = extractTopLevelParenStructure(cleanItem);
    if (!itemStruct) {
      parsedLines.push(rawItem);
      continue;
    }

    structuredInstanceCount += 1;
    const outerVals = splitByDelimitersAtDepthZero(
      itemStruct.outerPrefix,
      new Set([':', '：']),
    ).map((s) => s.trim());
    const innerVals = splitByDelimitersAtDepthZero(
      itemStruct.innerContent,
      new Set([':', '：', ',', '，']),
    ).map((s) => s.trim());

    const outerDescParts: string[] = [];
    for (let i = 0; i < Math.max(schema.outerKeys.length, outerVals.length); i += 1) {
      if (i < outerVals.length && i < schema.outerKeys.length) {
        outerDescParts.push(`${schema.outerKeys[i]}=${outerVals[i]}`);
      } else if (i < outerVals.length) {
        outerDescParts.push(outerVals[i]);
      }
    }

    const innerDescParts: string[] = [];
    const activeInner: string[] = [];
    let naCount = 0;
    for (let i = 0; i < innerVals.length; i += 1) {
      const v = innerVals[i];
      const k = i < schema.innerKeys.length ? schema.innerKeys[i] : `子项${i + 1}`;
      if (isNaToken(v)) {
        naCount += 1;
      } else if (!isEmptyOrDash(v)) {
        activeInner.push(`${k}=${v}`);
      }
    }

    if (activeInner.length > 0) {
      innerDescParts.push(...activeInner);
    } else if (naCount > 0 && naCount === innerVals.length) {
      innerDescParts.push('全部无异常(NA)');
    } else if (!isEmptyOrDash(itemStruct.innerContent)) {
      innerDescParts.push(itemStruct.innerContent);
    }

    // 若 schema.innerKeys 比实际 innerVals 多（如 27550 键有 `异常类型` 但源端值未填），保留未填字段提示或紧凑展示已填项
    const suffix = itemStruct.trailingSuffix || trailingEllipsis;
    const lineText =
      innerDescParts.length > 0
        ? `[${idx + 1}] ${outerDescParts.join('，')}（${innerDescParts.join('，')}）${suffix}`
        : `[${idx + 1}] ${outerDescParts.join('，')}${suffix}`;
    parsedLines.push(lineText);
  }

  if (structuredInstanceCount === 0) {
    return null;
  }

  const conciseTitle = `${schema.outerKeys.join(' / ')} 明细`;
  return [{ key: conciseTitle, value: parsedLines.join('\n') }];
}

/**
 * 对单条 `key` / `value` 执行语义提纯与元组解包（供华为 Trap 与天翼云 Kafka 共享）。
 */
function normalizeAndExpandSingleKvPair(
  rawKey: string,
  rawVal: string,
  hasTopLevelDeviceIp: boolean,
): TrapKvPair[] {
  const key = rawKey.trim();
  const val = rawVal.trim();
  if (!key || isEmptyOrDash(val)) return [];

  // 1. 枚举字典注释键翻译（如 `类型(0:其他类型; 1:hint类型; ...)` = `1` -> `类型`: `1 (hint类型)`）
  const enumInfo = tryParseEnumAnnotatedKey(key);
  if (enumInfo) {
    const mappedMeaning = enumInfo.enumMap.get(val);
    return [
      {
        key: enumInfo.cleanKey,
        value: mappedMeaning ? `${val} (${mappedMeaning})` : val,
      },
    ];
  }

  // 2. 位置元组表头智能解包（如 `IP:网卡名(...)` 或 `上报OSD节点ID:存储IP(...)`）
  const tupleSchema = tryParsePositionalTupleKeySchema(key);
  if (tupleSchema) {
    const expanded = expandPositionalTuplePair(tupleSchema, val, hasTopLevelDeviceIp);
    if (expanded && expanded.length > 0) {
      return expanded;
    }
  }

  // 3. 常规键值美化（`[a:1;b:2]` 分号后补空格）
  return [{ key, value: beautifyBracketSemicolonMetrics(val) }];
}

/**
 * 精准识别天翼云智维 Kafka 告警注解（以 `告警事件ID(converge_id)` 为唯一锚点，与华为 Trap 严格互斥）。
 */
export function isCtyunKafkaAnnotations(annotations?: Record<string, any> | null): boolean {
  if (!annotations || typeof annotations !== 'object') return false;
  return Object.prototype.hasOwnProperty.call(annotations, '告警事件ID(converge_id)');
}

export function isHuaweiTrapAnnotations(annotations?: Record<string, any> | null): boolean {
  if (!annotations || typeof annotations !== 'object') return false;
  if (isCtyunKafkaAnnotations(annotations)) return false;
  return (
    Object.prototype.hasOwnProperty.call(annotations, '告警流水号') ||
    Object.prototype.hasOwnProperty.call(annotations, 'Trap OID')
  );
}

/**
 * 解析华为 ManageOne Trap 的 `附加信息` / `扩展定位信息` 键值串。
 * - 使用括号与引号深度状态机切分顶层 `,` / `;` 片段，防止误切括号内的 `;`、`,` 或值内字典/数组；
 * - 值内普通逗号无 `=` 片段自动合并回前值，而紧跟在 `IP`/`地址` 键值后的无 `=` 自由报错长句独立拆为 `异常详情`（100% 零丢字）；
 * - 统一过滤 `"" / "-" / "--" / "—"` 占位符，并支持枚举注释键翻译与位置元组表头解包。
 */
export function parseTrapKvPairs(
  raw: string,
  options?: ParseTrapKvOptions,
): ParsedTrapKvResult {
  const normalized = normalizeTrapText(raw).trim();
  if (isEmptyOrDash(normalized)) {
    return { hasKvStructure: false, pairs: [] };
  }

  // 清理华为北向 Trap 常见的末尾悬空分号或逗号
  const cleaned = normalized.replace(/[,;\s]+$/, '');
  if (isEmptyOrDash(cleaned)) {
    return { hasKvStructure: false, pairs: [] };
  }

  const hasTopLevelDeviceIp = Boolean(options?.hasTopLevelDeviceIp);

  // 按括号深度为 0 的顶层 `,` / `;` 扫描切分，记录每个片段前导分隔符以便无损拼回值内部普通逗号
  const rawTokens: Array<{ sep: string; text: string }> = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let fullParenDepth = 0;
  let quoteChar = '';
  let segStart = 0;
  let prevSep = '';

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (quoteChar) {
      if (ch === '\\' && i + 1 < cleaned.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) quoteChar = '';
      continue;
    }
    if ((ch === '"' || ch === "'" || ch === '`') && cleaned.indexOf(ch, i + 1) !== -1) {
      quoteChar = ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '（') fullParenDepth += 1;
    else if (ch === '）') fullParenDepth = Math.max(0, fullParenDepth - 1);
    else if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      fullParenDepth === 0 &&
      (ch === ',' || ch === ';')
    ) {
      let endIdx = i;
      rawTokens.push({ sep: prevSep, text: cleaned.slice(segStart, endIdx) });
      // 连同分隔符及紧随空白一并记入下一段的还原前缀，保证拼回值内逗号时空白 100% 原样保留
      let nextStart = i + 1;
      while (nextStart < cleaned.length && cleaned[nextStart] === ' ') {
        nextStart += 1;
      }
      prevSep = cleaned.slice(i, nextStart);
      segStart = nextStart;
      i = nextStart - 1;
    }
  }
  rawTokens.push({ sep: prevSep, text: cleaned.slice(segStart) });

  if (rawTokens.length === 0) {
    return { hasKvStructure: false, pairs: [] };
  }

  const firstEq = findTopLevelKvEqualsIndex(rawTokens[0].text);
  if (firstEq <= 0) {
    return { hasKvStructure: false, pairs: [] };
  }

  const rawEntries: Array<{ key: string; value: string; isFreeError?: boolean }> = [];
  let matchedCount = 0;

  for (let idx = 0; idx < rawTokens.length; idx += 1) {
    const token = rawTokens[idx];
    const eqIdx = findTopLevelKvEqualsIndex(token.text);

    if (eqIdx > 0) {
      const key = token.text.slice(0, eqIdx).trim();
      const value = token.text.slice(eqIdx + 1).trim();
      matchedCount += 1;
      rawEntries.push({ key, value });
      continue;
    }

    const freeFragment = token.text.trim();
    if (!freeFragment || rawEntries.length === 0) continue;

    const lastEntry = rawEntries[rawEntries.length - 1];

    if (lastEntry.isFreeError) {
      lastEntry.value = `${lastEntry.value}${token.sep}${token.text.trim()}`;
      continue;
    }

    // 当上一项是纯 IP/地址类键值（如 `告警源IP=20.25.224.28`），紧随其后的无 `=` 片段若是自由报错文本（而非多实例元组项），独立拆为 `异常详情`
    const isPrevStrictIpField =
      IP_LIKE_KEY_RE.test(lastEntry.key) &&
      STRICT_IP_OR_HOST_TOKEN_RE.test(lastEntry.value.trim());

    if (isPrevStrictIpField) {
      rawEntries.push({
        key: '异常详情',
        value: freeFragment,
        isFreeError: true,
      });
    } else {
      // 常规情况（如 `阈值规则名称=[预置]FusionSphere, OpenStack带宽规则` 或 27550 多实例元组项）：无损拼回上一键值
      lastEntry.value = lastEntry.value
        ? `${lastEntry.value}${token.sep}${token.text.trim()}`
        : freeFragment;
    }
  }

  if (matchedCount === 0) {
    return { hasKvStructure: false, pairs: [] };
  }

  const finalPairs: TrapKvPair[] = [];
  for (const entry of rawEntries) {
    if (isEmptyOrDash(entry.value)) continue;
    if (entry.isFreeError) {
      finalPairs.push({
        key: entry.key,
        value: beautifyBracketSemicolonMetrics(entry.value.trim()),
      });
      continue;
    }
    const expanded = normalizeAndExpandSingleKvPair(
      entry.key,
      entry.value,
      hasTopLevelDeviceIp,
    );
    finalPairs.push(...expanded);
  }

  return { hasKvStructure: true, pairs: finalPairs };
}

/**
 * 判断华为 Trap 告警的 `描述` 是否为人工拼凑复读长句（仅用于通知模板，详情页不重复展示）。
 */
export function isRedundantTrapDescription(desc: string): boolean {
  const trimmed = String(desc ?? '').trim();
  if (!trimmed) return false;
  return trimmed.startsWith('设备 ') && (trimmed.includes('上报') || trimmed.includes('告警流水号'));
}

/**
 * 判断天翼云智维 Kafka 告警的 `描述` 是否为规则模板拼凑复读长句（仅用于通知媒介，详情页隐藏）。
 */
export function isRedundantCtyunDescription(desc: string): boolean {
  const trimmed = normalizeCtyunText(desc).trim();
  if (!trimmed) return false;
  return trimmed.startsWith('资源池 ') && (trimmed.includes(' 设备 ') || trimmed.includes('上报 ['));
}

function findTopLevelCtyunKeyValueSeparator(
  line: string,
): { sepIdx: number; isFullWidth: boolean } | null {
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let fullParenDepth = 0;
  let quoteChar = '';
  let firstHalfColonAtZero = -1;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoteChar) {
      if (ch === '\\' && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (ch === quoteChar) quoteChar = '';
      continue;
    }
    if ((ch === '"' || ch === "'" || ch === '`') && line.indexOf(ch, i + 1) !== -1) {
      quoteChar = ch;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '（') fullParenDepth += 1;
    else if (ch === '）') fullParenDepth = Math.max(0, fullParenDepth - 1);
    else if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      fullParenDepth === 0
    ) {
      if (ch === '：' && i > 0) {
        // 若此前没有顶层半角冒号，或前半段本身构成合法的元组表头 `IP:网卡名(...)：value`，优先以顶层全角 `：` 切分
        if (firstHalfColonAtZero <= 0) {
          return { sepIdx: i, isFullWidth: true };
        }
        const candidateTupleKey = line.slice(0, i).trim();
        if (
          tryParsePositionalTupleKeySchema(candidateTupleKey) ||
          tryParseEnumAnnotatedKey(candidateTupleKey)
        ) {
          return { sepIdx: i, isFullWidth: true };
        }
        break;
      }
      if (ch === ':' && i > 0 && firstHalfColonAtZero < 0) {
        firstHalfColonAtZero = i;
      }
    }
  }

  if (firstHalfColonAtZero > 0) {
    return { sepIdx: firstHalfColonAtZero, isFullWidth: false };
  }
  return null;
}

function splitTopLevelCtyunColonKv(line: string): { key: string; value: string } | null {
  const sepInfo = findTopLevelCtyunKeyValueSeparator(line);
  if (!sepInfo) return null;

  const { sepIdx, isFullWidth } = sepInfo;
  const rawKey = line.slice(0, sepIdx).trim();
  const rawVal = line.slice(sepIdx + 1).trim();
  if (!rawKey) return null;

  const isComplexStructuredKey =
    Boolean(tryParsePositionalTupleKeySchema(rawKey)) ||
    Boolean(tryParseEnumAnnotatedKey(rawKey));

  if (!isComplexStructuredKey && rawKey.length > 32) return null;

  // 排除 OID 数字前缀（如 1.3.6.1.2.1.1.6.0）或纯 IP 前缀（如 21.40.143.40）被误判为顶层属性键
  if (/^[\d.\s]+$/.test(rawKey)) return null;
  if (/^https?$/i.test(rawKey)) return null;

  const hasChinese = /[\u4e00-\u9fa5]/.test(rawKey);
  if (!isFullWidth && !hasChinese && !CTYUN_ASCII_KEY_ALLOWLIST.has(rawKey.toLowerCase())) {
    return null;
  }

  return { key: rawKey, value: rawVal };
}

function isRedundantCtyunSubKey(key: string, topAnnotations?: Record<string, any> | null): boolean {
  const lower = key.trim().toLowerCase();
  if (!CTYUN_REDUNDANT_CONTENT_KEYS.has(lower)) return false;
  if (!topAnnotations || typeof topAnnotations !== 'object') return true;

  if (lower === '设备ip' || lower === 'ip') {
    return !isEmptyOrDash(topAnnotations['设备IP']);
  }
  if (lower === '资源池(idc)' || lower === '资源池' || lower === 'idc') {
    return !isEmptyOrDash(topAnnotations['资源池(IDC)']);
  }
  if (lower === '告警') {
    return !isEmptyOrDash(topAnnotations['关联告警项']) || !isEmptyOrDash(topAnnotations['告警标题']);
  }
  return true;
}

/**
 * 解析天翼云智维 Kafka 的 `告警内容`（兼容后端提纯态、未提纯原始多行 `原始数据` JSON 态、位置元组表头态、单行 `<指标>=<值>` 态及纯文本无损兜底）。
 */
export function parseCtyunContentRows(
  rawContent: string,
  topAnnotations?: Record<string, any> | null,
): TrapKvPair[] {
  const normalized = normalizeCtyunText(rawContent).trim();
  if (isEmptyOrDash(normalized)) return [];

  const hasTopLevelDeviceIp = Boolean(
    topAnnotations &&
      typeof topAnnotations === 'object' &&
      !isEmptyOrDash(topAnnotations['设备IP']),
  );

  let bodyPart = normalized;
  let embeddedJsonObj: Record<string, any> | null = null;

  const dividerMatch = RAW_DATA_DIVIDER_RE.exec(normalized);
  if (dividerMatch && dividerMatch.index >= 0) {
    bodyPart = normalized.slice(0, dividerMatch.index).trim();
    const afterDivider = normalized
      .slice(dividerMatch.index + dividerMatch[0].length)
      .replace(/\s*\|\s*/g, '\n')
      .trim();
    const jsonStart = afterDivider.indexOf('{');
    const jsonEnd = afterDivider.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        const parsed = JSON.parse(afterDivider.slice(jsonStart, jsonEnd + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          embeddedJsonObj = parsed;
        }
      } catch {
        // 内嵌 JSON 非法或被截断时静默降级，不影响上方文本解析
      }
    }
  }

  // 同时支持 `\n` 与 SQL 转换后的 ` | ` 分段
  const rawSegments = bodyPart.replace(/\s+\|\s+/g, '\n').split('\n');
  const parsedEntries: TrapKvPair[] = [];
  let structuredHitCount = 0;
  let currentEntry: TrapKvPair | null = null;

  for (const rawLine of rawSegments) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) continue;
    const isIndented = /^[ \t]{2,}/.test(rawLine);

    if (isIndented && currentEntry) {
      const normalizedContinuation = trimmedLine.replace(/：/g, ': ');
      currentEntry.value = currentEntry.value
        ? `${currentEntry.value}; ${normalizedContinuation}`
        : normalizedContinuation;
      continue;
    }

    const kv = splitTopLevelCtyunColonKv(trimmedLine);
    if (kv) {
      structuredHitCount += 1;
      currentEntry = {
        key: kv.key.toLowerCase() === 'oid' || kv.key.toLowerCase() === 'trap oid' ? 'Trap OID' : kv.key,
        value: kv.value,
      };
      parsedEntries.push(currentEntry);
    } else if (currentEntry && currentEntry.value === '') {
      // 兼容 SQL 将 `\n  1.3.6...` 压成 ` | 1.3.6...` 后上一键值为空的续行合并场景
      currentEntry.value = trimmedLine.replace(/：/g, ': ');
    } else {
      currentEntry = null;
    }
  }

  if (structuredHitCount > 0 || embeddedJsonObj) {
    const result: TrapKvPair[] = [];
    const seenKeys = new Set<string>();
    let alarmObjectText = '';

    for (const item of parsedEntries) {
      const val = item.value.trim();
      if (isEmptyOrDash(val)) continue;
      if (item.key === '告警对象') {
        alarmObjectText = val;
      }

      const expandedItems = normalizeAndExpandSingleKvPair(
        item.key,
        val,
        hasTopLevelDeviceIp,
      );

      for (const exp of expandedItems) {
        if (isEmptyOrDash(exp.value)) continue;
        if (isRedundantCtyunSubKey(exp.key, topAnnotations)) continue;
        const dedupeToken = `${exp.key}=${exp.value}`;
        if (seenKeys.has(dedupeToken)) continue;
        seenKeys.add(dedupeToken);
        result.push({ key: exp.key, value: exp.value });
      }
    }

    if (embeddedJsonObj) {
      const rawOid = String(embeddedJsonObj.oid ?? '').trim();
      if (!isEmptyOrDash(rawOid)) {
        const oidToken = `Trap OID=${rawOid}`;
        if (!seenKeys.has(oidToken) && !result.some((r) => r.key === 'Trap OID')) {
          seenKeys.add(oidToken);
          result.push({ key: 'Trap OID', value: rawOid });
        }
      }

      for (const k of Object.keys(embeddedJsonObj)) {
        const kTrim = k.trim();
        const kLower = kTrim.toLowerCase();
        if (
          !kTrim ||
          kLower === 'ip' ||
          kLower === 'idc' ||
          kLower === 'oid' ||
          kTrim === '1.3.6.1.6.3.1.1.4.1.0'
        ) {
          continue;
        }
        const vStr =
          typeof embeddedJsonObj[k] === 'object'
            ? JSON.stringify(embeddedJsonObj[k])
            : normalizeCtyunText(embeddedJsonObj[k]).trim();
        if (isEmptyOrDash(vStr)) continue;
        if (alarmObjectText && (alarmObjectText.includes(kTrim) || alarmObjectText.includes(vStr))) {
          continue;
        }
        const token = `${kTrim}=${vStr}`;
        if (seenKeys.has(token)) continue;
        seenKeys.add(token);
        result.push({ key: kTrim, value: vStr });
      }
    }

    if (result.length > 0) {
      return result;
    }
  }

  // 形态 B：单行键值或单指标阈值型
  if (!normalized.includes('\n') && !normalized.includes(' | ') && !/https?:\/\//i.test(normalized)) {
    let candidate = normalized;
    const ipMatch = LEADING_IPV4_COLON_RE.exec(candidate);
    const hasLeadingIpPrefix = Boolean(ipMatch);
    if (ipMatch) {
      candidate = ipMatch[2].trim();
    }

    const topEqIdx = findTopLevelKvEqualsIndex(candidate);
    if (topEqIdx > 0) {
      const rawKey = candidate.slice(0, topEqIdx).trim();
      const rawVal = candidate.slice(topEqIdx + 1).trim();

      // 若是单条 `位置元组键=元组值` 或 `枚举注释键=枚举码`，直接智能解包
      if (
        !hasLeadingIpPrefix &&
        (tryParsePositionalTupleKeySchema(rawKey) || tryParseEnumAnnotatedKey(rawKey))
      ) {
        const expanded = normalizeAndExpandSingleKvPair(rawKey, rawVal, hasTopLevelDeviceIp);
        if (expanded.length > 0) return expanded;
      }

      const eqMatches = candidate.match(/=/g);
      if (eqMatches && eqMatches.length === 1 && !candidate.includes(',') && !candidate.includes(';')) {
        if (rawKey && !isEmptyOrDash(rawVal) && rawKey.length <= 96) {
          return [
            { key: '监控指标', value: rawKey },
            { key: '当前触发值', value: rawVal },
          ];
        }
      }
    }
  }

  // 形态 C：纯自由文本或复合句无损兜底，保留一行 `告警内容`，绝不吞字
  const singleLineCleaned = normalized.replace(/\s*\n\s*/g, ' ').trim();
  return [{ key: '告警内容', value: singleLineCleaned || normalized }];
}

function buildCtyunAnnotationRows(annotations: Record<string, any>): TrapKvPair[] {
  const rows: TrapKvPair[] = [];
  const seenExact = new Set<string>();

  const pushRow = (key: string, rawVal: unknown) => {
    const k = String(key ?? '').trim();
    const v = normalizeCtyunText(rawVal).trim();
    if (!k || isEmptyOrDash(v)) return;
    const token = `${k}\u0000${v}`;
    if (seenExact.has(token)) return;
    seenExact.add(token);
    rows.push({ key: k, value: v });
  };

  // 1. 头部定位信息
  for (const key of CTYUN_HEAD_KEYS) {
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushRow(key, annotations[key]);
    }
  }

  // 2. 动态展开 `告警内容`（拆出的 `Trap OID` 暂存归入元信息区尾部展示，其余子行紧随 `告警标题`）
  let extractedTrapOid = '';
  if (Object.prototype.hasOwnProperty.call(annotations, '告警内容')) {
    const rawContent = String(annotations['告警内容'] ?? '');
    if (!isEmptyOrDash(rawContent)) {
      const contentRows = parseCtyunContentRows(rawContent, annotations);
      for (const item of contentRows) {
        if (item.key === 'Trap OID' && !Object.prototype.hasOwnProperty.call(annotations, 'Trap OID')) {
          extractedTrapOid = item.value;
          continue;
        }
        pushRow(item.key, item.value);
      }
    }
  }

  // 3. 元信息区固定顺序（含顶层或从正文中提纯拆出的 `Trap OID`）
  for (const key of CTYUN_META_KEYS) {
    if (key === 'Trap OID') {
      if (Object.prototype.hasOwnProperty.call(annotations, 'Trap OID')) {
        pushRow('Trap OID', annotations['Trap OID']);
      } else if (extractedTrapOid) {
        pushRow('Trap OID', extractedTrapOid);
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushRow(key, annotations[key]);
    }
  }

  // 4. 其他未知自定义顶层扩展属性按原序保留
  for (const key of Object.keys(annotations)) {
    if (KNOWN_CTYUN_TOP_KEYS.has(key)) continue;
    pushRow(key, annotations[key]);
  }

  // 5. 底部 `描述`：自动隐藏规则拼凑复读长句，保留非复读自定义描述
  if (Object.prototype.hasOwnProperty.call(annotations, '描述')) {
    const descVal = normalizeCtyunText(annotations['描述']).trim();
    if (!isEmptyOrDash(descVal) && !isRedundantCtyunDescription(descVal)) {
      pushRow('描述', descVal);
    }
  }

  return rows;
}

/**
 * 构建告警详情页要渲染的扩展属性行列表：
 * - 天翼云智维 Kafka 告警：按固定顺序渲染头部信息、智能拆解 `告警内容` 子属性、过滤空/`-`/`--`/`—` 占位与隐藏拼凑复读版 `描述`；
 * - 华为 Trap 告警：执行 `设备名称===设备IP` 合并、空值/`-`/`--`/`—` 过滤、`附加信息`/`扩展定位信息` 动态拆行（含枚举键翻译、位置元组解包、自由报错分拆）、同义键去重与复读版 `描述` 隐藏；
 * - 其他常规告警：保持原键序与原值不变。
 */
export function buildEventAnnotationRows(annotations?: Record<string, any> | null): TrapKvPair[] {
  if (!annotations || typeof annotations !== 'object') return [];

  if (isCtyunKafkaAnnotations(annotations)) {
    return buildCtyunAnnotationRows(annotations);
  }

  if (!isHuaweiTrapAnnotations(annotations)) {
    return Object.keys(annotations).map((key) => ({
      key,
      value: String(annotations[key] ?? ''),
    }));
  }

  const rows: TrapKvPair[] = [];
  const seenCanonGroups = new Map<string, Set<string>>();
  const seenExactKeyValues = new Map<string, Set<string>>();

  const pushUniqueRow = (key: string, rawVal: unknown, dedupeSynonyms = false) => {
    const k = String(key ?? '').trim();
    const v = normalizeTrapText(rawVal).trim();
    if (!k || isEmptyOrDash(v)) return;

    if (dedupeSynonyms) {
      const zhCanon = CHINESE_SYNONYM_GROUP[k];
      if (zhCanon) {
        if (seenCanonGroups.has(zhCanon)) return;
        seenCanonGroups.set(zhCanon, new Set([v]));
      } else {
        const enCanon = ENGLISH_SYNONYM_GROUP[k];
        if (enCanon) {
          const existingVals = seenCanonGroups.get(enCanon);
          if (existingVals && existingVals.has(v)) return;
          if (existingVals) {
            existingVals.add(v);
          } else {
            seenCanonGroups.set(enCanon, new Set([v]));
          }
        }
      }
    }

    const exactVals = seenExactKeyValues.get(k);
    if (exactVals && exactVals.has(v)) return;
    if (exactVals) {
      exactVals.add(v);
    } else {
      seenExactKeyValues.set(k, new Set([v]));
    }

    rows.push({ key: k, value: v });
  };

  // 1. 头部定位标识（若 设备名称 === 设备IP，仅保留 设备IP 一行）
  const devName = String(annotations['设备名称'] ?? '').trim();
  const devIp = String(annotations['设备IP'] ?? '').trim();
  const hasTopLevelDeviceIp = !isEmptyOrDash(devIp);
  const skipDevName = !isEmptyOrDash(devName) && devName === devIp;

  for (const key of HEAD_KEYS) {
    if (key === '设备名称' && skipDevName) continue;
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushUniqueRow(key, annotations[key], false);
    }
  }

  // 2. 存量预拆属性（跳过空值与 '-'/'--'/'—'）
  for (const key of LEGACY_PRE_SPLIT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushUniqueRow(key, annotations[key], true);
    }
  }

  // 3. 动态拆解 `附加信息` 与 `扩展定位信息`（排在 `告警流水号` 之后、`告警类型` 之前）
  for (const containerKey of DYNAMIC_KV_CONTAINER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(annotations, containerKey)) continue;
    const rawText = String(annotations[containerKey] ?? '');
    if (isEmptyOrDash(rawText)) continue;

    const parsed = parseTrapKvPairs(rawText, { hasTopLevelDeviceIp });
    if (parsed.hasKvStructure) {
      for (const pair of parsed.pairs) {
        pushUniqueRow(pair.key, pair.value, true);
      }
    } else {
      // 不含任何 key=value 结构且非空非占位符时，兜底保留显示原文
      pushUniqueRow(containerKey, rawText, false);
    }
  }

  // 4. 告警元信息固定顺序
  for (const key of META_KEYS) {
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushUniqueRow(key, annotations[key], false);
    }
  }

  // 5. 未知自定义顶层扩展属性（若有）按原序保留
  for (const key of Object.keys(annotations)) {
    if (KNOWN_TRAP_TOP_KEYS.has(key)) continue;
    pushUniqueRow(key, annotations[key], true);
  }

  // 6. 底部非拼凑复读版 `描述`
  if (Object.prototype.hasOwnProperty.call(annotations, '描述')) {
    const descVal = String(annotations['描述'] ?? '').trim();
    if (!isEmptyOrDash(descVal) && !isRedundantTrapDescription(descVal)) {
      pushUniqueRow('描述', descVal, false);
    }
  }

  return rows;
}
