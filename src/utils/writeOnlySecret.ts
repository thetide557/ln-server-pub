import _ from 'lodash';

export const WRITE_ONLY_PLACEHOLDER = '已加密配置，留空保持不变';
export const WRITE_ONLY_CLEARED_PLACEHOLDER = '保存后将清空已存凭据，也可直接输入新值';
export const SECRET_CONFIGURED_SENTINEL = '__LN_SECRET_CONFIGURED__';
export const ENDPOINT_CHANGED_REENTER_HINT = '连接地址已变更，请重新输入认证凭据以通过安全校验';
export const LLM_ENDPOINT_CHANGED_REENTER_HINT = '连接地址或代理已变更，请重新输入 API Key 以通过安全校验';

/**
 * 归一化后端 configured_secrets 的路径表达：
 * 例如 `settings.mysql.shards[0].mysql.password` -> `settings.mysql.shards.0.mysql.password`
 *      `settings.mysql.shards[*].mysql.password` -> `settings.mysql.shards.*.mysql.password`
 */
export function normalizeSecretDotPath(rawPath: string): string {
  return String(rawPath || '')
    .trim()
    .replace(/\[\*\]/g, '.*')
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
}

/**
 * 分段匹配秘密路径（支持后端返回精确下标 `.0.` 或通配符 `.*.`）。
 */
export function matchSecretDotPath(storedPath: string, candidatePath: string): boolean {
  const normStored = normalizeSecretDotPath(storedPath);
  const normCand = normalizeSecretDotPath(candidatePath);
  if (!normStored || !normCand) {
    return false;
  }
  if (normStored === normCand) {
    return true;
  }
  const sSegs = normStored.split('.');
  const cSegs = normCand.split('.');
  if (sSegs.length !== cSegs.length) {
    return false;
  }
  for (let i = 0; i < sSegs.length; i += 1) {
    if (sSegs[i] !== cSegs[i] && sSegs[i] !== '*' && cSegs[i] !== '*') {
      return false;
    }
  }
  return true;
}

/**
 * 在嵌套表单提交对象中按秘密点分路径读取当前输入值（兼容 settings['ck.password'] 等含点键名）。
 */
export function getValueBySecretDotPath(source: any, dotPath: string): any {
  const norm = normalizeSecretDotPath(dotPath);
  if (!source || typeof source !== 'object' || !norm) {
    return undefined;
  }

  const segs = norm.split('.');

  function lookup(curr: any, idx: number): any {
    if (curr === null || curr === undefined) {
      return undefined;
    }
    if (idx >= segs.length) {
      return curr;
    }
    if (Array.isArray(curr)) {
      const seg = segs[idx];
      if (/^\d+$/.test(seg)) {
        return lookup(curr[Number(seg)], idx + 1);
      }
      return undefined;
    }
    if (typeof curr !== 'object') {
      return undefined;
    }
    // 优先尝试含点复合键（如 settings['os.basic']['os.password'] 或 settings['ck.password']）
    for (let end = segs.length; end > idx; end -= 1) {
      const candidateKey = segs.slice(idx, end).join('.');
      if (Object.prototype.hasOwnProperty.call(curr, candidateKey)) {
        const hit = lookup(curr[candidateKey], end);
        if (hit !== undefined) {
          return hit;
        }
      }
    }
    return undefined;
  }

  return lookup(source, 0);
}

/**
 * 统一判定某个涉密字段在服务端是否已存在加密落库凭据。
 * 兼容：
 * - `configured_secrets: string[]`（点分路径/数组下标/通配符）
 * - `has_api_key: boolean`（AI LLM 配置）
 * - `has_secret: boolean`（SMTP / Webhook 等通知配置）
 * - `has_ext_password: boolean`（资产扩展属性口令）
 * - `configured_contacts: string[]`（用户个人机器人 Token）
 * - `"__LN_SECRET_CONFIGURED__"` 占位哨兵
 */
export function isSecretConfigured(record: any, candidatePaths: string | string[]): boolean {
  if (!record || typeof record !== 'object') {
    return false;
  }
  const candidates = (Array.isArray(candidatePaths) ? candidatePaths : [candidatePaths])
    .map((p) => normalizeSecretDotPath(p))
    .filter(Boolean);

  if (candidates.length === 0) {
    return false;
  }

  const configuredList: string[] = Array.isArray(record.configured_secrets) ? record.configured_secrets : [];
  const configuredContacts: string[] = Array.isArray(record.configured_contacts) ? record.configured_contacts : [];

  for (const cand of candidates) {
    if (configuredList.some((stored) => matchSecretDotPath(stored, cand))) {
      return true;
    }

    if (record.has_api_key === true && (cand === 'api_key' || cand.endsWith('.api_key'))) {
      return true;
    }

    if (record.has_ext_password === true && (cand === 'ext_password' || cand.endsWith('.ext_password'))) {
      return true;
    }

    if (
      record.has_secret === true &&
      (cand === 'basic_auth_pass' ||
        cand === 'basic_auth_password' ||
        cand === 'password' ||
        cand === 'secret' ||
        cand === 'cval' ||
        cand === 'content' ||
        cand.endsWith('.basic_auth_pass') ||
        cand.endsWith('.basic_auth_password') ||
        cand.endsWith('.password'))
    ) {
      return true;
    }

    if (configuredContacts.length > 0) {
      const contactKey = cand.startsWith('contacts.') ? cand.slice('contacts.'.length) : cand;
      if (configuredContacts.includes(contactKey)) {
        return true;
      }
    }

    const leafVal = getValueBySecretDotPath(record, cand);
    if (typeof leafVal === 'string' && leafVal === SECRET_CONFIGURED_SENTINEL) {
      return true;
    }
  }

  return false;
}

export function containsSecretSentinel(content?: string | null): boolean {
  return typeof content === 'string' && content.includes(SECRET_CONFIGURED_SENTINEL);
}

export function getWriteOnlyPlaceholder(options: {
  isConfigured: boolean;
  isCleared?: boolean;
  defaultPlaceholder?: string;
}): string | undefined {
  const { isConfigured, isCleared, defaultPlaceholder } = options;
  if (!isConfigured) {
    return defaultPlaceholder;
  }
  if (isCleared) {
    return WRITE_ONLY_CLEARED_PLACEHOLDER;
  }
  return WRITE_ONLY_PLACEHOLDER;
}

export function buildWriteOnlyPasswordRules(options: {
  required?: boolean;
  isConfigured: boolean;
  isCleared?: boolean;
  requiredMessage?: string;
  extraRules?: any[];
}): any[] {
  const { required = false, isConfigured, isCleared = false, requiredMessage, extraRules = [] } = options;
  const mustRequire = Boolean(required) && (!isConfigured || Boolean(isCleared));
  const baseRule: Record<string, any> = { required: mustRequire };
  if (requiredMessage !== undefined) {
    baseRule.message = requiredMessage;
  }
  return [baseRule, ...extraRules];
}

/**
 * 构建提交载荷的 `clear_secrets` 数组：
 * 若用户先点了“清空已存凭据”，但随后又在密码框内输入了非空新凭据（且非哨兵串），
 * 则以新输入的凭据覆盖为准，自动将该路径移出 `clear_secrets` 以免误抹。
 */
export function buildClearSecrets(
  clearState: Record<string, boolean> | string[] | Set<string> | null | undefined,
  submittedValues?: any,
): string[] {
  if (!clearState) {
    return [];
  }
  let rawPaths: string[] = [];
  if (Array.isArray(clearState)) {
    rawPaths = clearState;
  } else if (clearState instanceof Set) {
    rawPaths = Array.from(clearState);
  } else if (typeof clearState === 'object') {
    rawPaths = Object.keys(clearState).filter((k) => Boolean(clearState[k]));
  }

  const dedup = new Set<string>();
  for (const p of rawPaths) {
    const trimmed = String(p || '').trim();
    if (!trimmed) continue;
    if (submittedValues && typeof submittedValues === 'object') {
      const submittedVal = getValueBySecretDotPath(submittedValues, trimmed);
      if (
        typeof submittedVal === 'string' &&
        submittedVal.trim() !== '' &&
        submittedVal.trim() !== SECRET_CONFIGURED_SENTINEL
      ) {
        continue;
      }
    }
    dedup.add(trimmed);
  }
  return Array.from(dedup);
}

function normalizeEndpointTree(val: any): any {
  if (val === null || val === undefined) {
    return '';
  }
  if (typeof val === 'string') {
    return val.trim();
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => normalizeEndpointTree(item)).filter((item) => item !== '');
  }
  if (typeof val === 'object') {
    const sortedKeys = Object.keys(val).sort();
    const out: Record<string, any> = {};
    for (const k of sortedKeys) {
      const normChild = normalizeEndpointTree(val[k]);
      if (normChild !== '' && !(_.isPlainObject(normChild) && _.isEmpty(normChild))) {
        out[k] = normChild;
      }
    }
    return out;
  }
  return String(val);
}

/**
 * 检测编辑态连接端点（如 URL / Nodes / Shards Addr / Proxy）是否发生实质变更，
 * 用于配合后端 EndpointBindingGuard 给出“请重新输入认证凭据以通过安全校验”提示。
 */
export function hasEndpointChanged(initialSnapshot: any, currentSnapshot: any): boolean {
  const normInit = normalizeEndpointTree(initialSnapshot);
  const normCurr = normalizeEndpointTree(currentSnapshot);
  return !_.isEqual(normInit, normCurr);
}
