export interface TrapKvPair {
  key: string;
  value: string;
}

export interface ParsedTrapKvResult {
  hasKvStructure: boolean;
  pairs: TrapKvPair[];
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

function normalizeCtyunText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/≡/g, '=')
    .replace(/\r\n?/g, '\n');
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
 * 同时支持英文逗号 `,` 与分号 `;` 分隔，正向预查 `(?=[^,;=]+=)` 防止误切值内部的普通逗号。
 */
export function parseTrapKvPairs(raw: string): ParsedTrapKvResult {
  const rawTrimmed = String(raw ?? '').trim();
  if (!rawTrimmed || rawTrimmed === '-') {
    return { hasKvStructure: false, pairs: [] };
  }

  // 清理华为北向 Trap 常见的末尾悬空分号或逗号
  const cleaned = rawTrimmed.replace(/[,;\s]+$/, '');
  if (!cleaned || cleaned === '-') {
    return { hasKvStructure: false, pairs: [] };
  }

  const segments = cleaned.split(/[,;]\s*(?=[^,;=]+=)/);
  const firstEq = segments[0] ? segments[0].indexOf('=') : -1;
  if (firstEq <= 0) {
    return { hasKvStructure: false, pairs: [] };
  }

  let matchedCount = 0;
  const pairs: TrapKvPair[] = [];

  for (const seg of segments) {
    const eqIdx = seg.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = seg.slice(0, eqIdx).trim();
    const value = seg.slice(eqIdx + 1).trim();
    if (!key) continue;
    matchedCount += 1;
    if (value !== '' && value !== '-') {
      pairs.push({ key, value });
    }
  }

  if (matchedCount === 0) {
    return { hasKvStructure: false, pairs: [] };
  }

  return { hasKvStructure: true, pairs };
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

function splitTopLevelCtyunColonKv(line: string): { key: string; value: string } | null {
  const fullIdx = line.indexOf('：');
  const halfIdx = line.indexOf(':');

  let sepIdx = -1;
  let isFullWidth = false;

  if (fullIdx > 0 && (halfIdx <= 0 || fullIdx < halfIdx)) {
    sepIdx = fullIdx;
    isFullWidth = true;
  } else if (halfIdx > 0) {
    sepIdx = halfIdx;
    isFullWidth = false;
  }

  if (sepIdx <= 0) return null;

  const rawKey = line.slice(0, sepIdx).trim();
  const rawVal = line.slice(sepIdx + 1).trim();
  if (!rawKey || rawKey.length > 32) return null;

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
 * 解析天翼云智维 Kafka 的 `告警内容`（兼容后端提纯态、未提纯原始多行 `原始数据` JSON 态、单行 `<指标>=<值>` 态及纯文本无损兜底）。
 */
export function parseCtyunContentRows(
  rawContent: string,
  topAnnotations?: Record<string, any> | null,
): TrapKvPair[] {
  const normalized = normalizeCtyunText(rawContent).trim();
  if (isEmptyOrDash(normalized)) return [];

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
      if (isRedundantCtyunSubKey(item.key, topAnnotations)) continue;
      if (item.key === '告警对象') {
        alarmObjectText = val;
      }
      const dedupeToken = `${item.key}=${val}`;
      if (seenKeys.has(dedupeToken)) continue;
      seenKeys.add(dedupeToken);
      result.push({ key: item.key, value: val });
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

  // 形态 B：单行指标阈值型 `<可选IP:>监控指标=当前触发值`（排除多行、排除多段逗号键值与 URL 查询参数）
  if (!normalized.includes('\n') && !normalized.includes(' | ') && !/https?:\/\//i.test(normalized)) {
    let candidate = normalized;
    const ipMatch = LEADING_IPV4_COLON_RE.exec(candidate);
    if (ipMatch) {
      candidate = ipMatch[2].trim();
    }

    const eqMatches = candidate.match(/=/g);
    if (eqMatches && eqMatches.length === 1 && !candidate.includes(',') && !candidate.includes(';')) {
      const eqIdx = candidate.indexOf('=');
      const metricName = candidate.slice(0, eqIdx).trim();
      const triggerVal = candidate.slice(eqIdx + 1).trim();
      if (metricName && !isEmptyOrDash(triggerVal) && metricName.length <= 96) {
        return [
          { key: '监控指标', value: metricName },
          { key: '当前触发值', value: triggerVal },
        ];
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
 * - 天翼云智维 Kafka 告警：按固定顺序渲染头部信息、智能拆解 `告警内容` 子属性、过滤空/`-` 占位与隐藏拼凑复读版 `描述`；
 * - 华为 Trap 告警：执行 `设备名称===设备IP` 合并、空值/`-` 过滤、`附加信息`/`扩展定位信息` 动态拆行、同义键去重与复读版 `描述` 隐藏；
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
    const v = String(rawVal ?? '').trim();
    if (!k || v === '' || v === '-') return;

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
  const skipDevName = devName !== '' && devName !== '-' && devName === devIp;

  for (const key of HEAD_KEYS) {
    if (key === '设备名称' && skipDevName) continue;
    if (Object.prototype.hasOwnProperty.call(annotations, key)) {
      pushUniqueRow(key, annotations[key], false);
    }
  }

  // 2. 存量预拆属性（跳过空值与 '-'）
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

    const parsed = parseTrapKvPairs(rawText);
    if (parsed.hasKvStructure) {
      for (const pair of parsed.pairs) {
        pushUniqueRow(pair.key, pair.value, true);
      }
    } else {
      // 不含任何 key=value 结构且非空非 '-' 时，兜底保留显示原文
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
