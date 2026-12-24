import queryString from 'query-string';

export const PASSWORD_PLACEHOLDER_VALUE = 'haveValue';
export const SECRET_CONFIGURED_SENTINEL = '__LN_SECRET_CONFIGURED__';

/** T-NC（及标准静态编译未启用 CGo Tag）：integrations 存在静态模板但 Linux ln-agent 未内置或属全局顶层 [logs] 的 17 类 cate */
export const UNSUPPORTED_AGENT_CATES = new Set<string>([
  'akamai',
  'arp_packet',
  'azure',
  'cdn',
  'cloudflare',
  'dcgm',
  'emqx',
  'iis',
  'logs-agent',
  'meraki',
  'mongodb_cluster',
  'openstack',
  'rabbitmq_exporter',
  'radius',
  'rocketmq',
  'sshd',
  'zabbix',
]);

/** T-NC 中具备成熟内置/Prometheus 替代采集路径的引导映射 */
export const ALTERNATIVE_COLLECT_CATE_MAP: Record<
  string,
  { component: string; cate: string; label: string; reason: string }
> = {
  dcgm: {
    component: 'DCGM',
    cate: 'prometheus',
    label: '改用 Prometheus Exporter 抓取 dcgm-exporter',
    reason: '标准全静态 Linux 探针未启用 CGo dcgm，推荐在 GPU 节点运行 dcgm-exporter (:9400/metrics) 并通过 Prometheus 插件抓取。',
  },
  mongodb_cluster: {
    component: 'MongoDB',
    cate: 'mongodb',
    label: '改用内置 mongodb 插件配置',
    reason: '当前 Linux 探针未内置 mongodb_cluster，已内置标准 mongodb 采集插件。',
  },
  rabbitmq_exporter: {
    component: 'RabbitMQ',
    cate: 'rabbitmq',
    label: '改用内置 rabbitmq 插件配置',
    reason: '当前 Linux 探针未内置 rabbitmq_exporter，已内置标准 rabbitmq 管理端口采集插件。',
  },
  rocketmq: {
    component: 'RocketMQ',
    cate: 'prometheus',
    label: '改用 RocketMq (Prometheus) 配置',
    reason: '当前 Linux 探针未内置 rocketmq OTLP 插件，可通过 RocketMq (Prometheus Exporter) 远程抓取。',
  },
  emqx: {
    component: 'EMQX',
    cate: 'prometheus',
    label: '改用 Prometheus Exporter 配置',
    reason: '当前 Linux 探针未内置 emqx 插件，EMQX 原生暴露 Prometheus /api/v5/prometheus/stats 端点。',
  },
};

export function isUnsupportedAgentCate(cate?: string): boolean {
  if (!cate || typeof cate !== 'string') return false;
  return UNSUPPORTED_AGENT_CATES.has(cate.trim().toLowerCase());
}

export function getUnsupportedCateGuidance(cate?: string): {
  reason: string;
  alternative?: { component: string; cate: string; label: string };
} {
  const key = (cate || '').trim().toLowerCase();
  if (ALTERNATIVE_COLLECT_CATE_MAP[key]) {
    const { reason, component, cate: altCate, label } = ALTERNATIVE_COLLECT_CATE_MAP[key];
    return { reason, alternative: { component, cate: altCate, label } };
  }
  if (key === 'logs-agent') {
    return {
      reason: 'logs-agent 属于探针顶层 [logs] 全局日志传输配置，并非动态下发指标插件，仅供只读参考。',
    };
  }
  if (key === 'arp_packet') {
    return {
      reason: 'arp_packet 依赖宿主机 libpcap CGo (-tags arppacket)，标准全静态 Linux 探针默认未启用，仅供只读参考。',
    };
  }
  if (key === 'iis') {
    return {
      reason: 'iis 属于 Windows PerfCounter 专属插件，当前 Linux 探针未内置，请通过外部 Exporter 接入。',
    };
  }
  return {
    reason: `当前 Linux 探针未内置 ${cate || '该'} 插件，仅供查看参考配置，请通过外部 Exporter 接入。`,
  };
}

/** T3（及 IPMI）探针宿主机前置环境要求与合规审批提示字典 */
export const PLUGIN_PREREQ_NOTICES: Record<string, string> = {
  exec: '高权限脚本采集插件提示：inputs.exec 将在目标探针宿主机执行指定脚本，按管理规范需向上级组长申请变更审批，并确认目标探针宿主机已预先部署对应脚本且具备可执行权限。',
  smart:
    '宿主机前置环境提示：inputs.smart 仅支持物理服务器运行，目标探针宿主机须预装 smartmontools（smartctl >= 7.0）/ nvme-cli，且探针进程须具备 root 或免密 sudo smartctl 权限。',
  nvidia_smi:
    '宿主机前置环境提示：inputs.nvidia_smi 依赖目标探针宿主机配备 NVIDIA GPU 且已安装显卡驱动与 /usr/bin/nvidia-smi 命令行工具。',
  dcgm: '宿主机与编译前提提示：inputs.dcgm 受 CGo -tags dcgm 门控（标准静态探针默认未启用），推荐在 GPU 节点独立运行 dcgm-exporter (:9400/metrics) 并改用 Prometheus 插件抓取。',
  amd_rocm_smi:
    '宿主机前置环境提示：inputs.amd_rocm_smi 依赖目标宿主机配备 AMD GPU 且已安装 ROCm 驱动与 /opt/rocm/bin/rocm-smi 工具。',
  greenplum:
    '宿主机前置环境提示：inputs.greenplum 必须绑定 Greenplum Master 节点本机探针，且运行环境已配置 GPHOME / MASTER_DATA_DIRECTORY 与 gpstate 执行权限。',
  ipvs: '宿主机前置环境提示：inputs.ipvs 依赖宿主机已加载 ip_vs 内核模块及 CAP_NET_ADMIN / root Netlink 权限。',
  arp_packet:
    '宿主机与编译前提提示：inputs.arp_packet 依赖 libpcap CGo (-tags arppacket) 与 CAP_NET_RAW 网卡抓包权限，标准静态探针默认未启用。',
  ipmi: '宿主机前置环境提示：inputs.ipmi 执行带外远程采集时，执行采集任务的探针宿主机必须预装 ipmitool 命令行工具。',
};

export function getPluginPrereqNotice(plugin?: string): string | undefined {
  if (!plugin || typeof plugin !== 'string') return undefined;
  return PLUGIN_PREREQ_NOTICES[plugin.trim().toLowerCase()];
}

/** 顶层单实例插件集合（天然无 [[instances]] 数组，与后端 SingleInstanceAgentPlugins 严格对齐） */
export const SINGLE_INSTANCE_PLUGINS = new Set<string>([
  'amd_rocm_smi',
  'chrony',
  'conntrack',
  'cpu',
  'disk',
  'diskio',
  'greenplum',
  'host',
  'ipvs',
  'kernel',
  'kernel_vmstat',
  'linux_sysctl_fs',
  'mem',
  'net',
  'netstat',
  'nfsclient',
  'node_exporter',
  'ntp',
  'nvidia_smi',
  'processes',
  'self_metrics',
  'sockstat',
  'system',
  'systemd',
]);

/** 已随服务器默认 host.toml 自动下发的基础单实例插件（禁止重复新建独立资产防双倍上报，与后端 HostManagedSingleInstancePlugins 严格对齐） */
export const HOST_DEFAULT_OVERLAP_PLUGINS = new Set<string>([
  'cpu',
  'disk',
  'diskio',
  'kernel',
  'linux_sysctl_fs',
  'mem',
  'net',
  'netstat',
  'processes',
  'self_metrics',
  'system',
]);

/** 检测 TOML 文本中是否包含至少一个未注释的 `[[instances]]` 表头 */
export function hasActiveTomlInstancesBlock(tomlText?: string): boolean {
  if (!tomlText || typeof tomlText !== 'string') return false;
  const lines = tomlText.split(/\r?\n/);
  return lines.some((line) => /^\s*\[\[\s*instances\s*\]\]\s*(?:#.*)?$/.test(line));
}

/** 提交前高级 TOML 安全与防呆预检 */
export function validateCollectTomlPreSubmit(
  plugin: string | undefined,
  tomlText: string | undefined,
): { valid: boolean; error?: string } {
  const raw = typeof tomlText === 'string' ? tomlText.trim() : '';
  if (!raw) {
    return { valid: false, error: '高级 TOML 配置内容不能为空' };
  }
  if (raw.includes('{{cipher}}') || raw.includes('{{enc:v2:')) {
    return {
      valid: false,
      error: '安全拦截：禁止在 TOML 中直接粘贴底层密文字串，请填写新凭据或保留合法占位符',
    };
  }
  const normPlugin = (plugin || '').trim().toLowerCase();
  if (normPlugin && HOST_DEFAULT_OVERLAP_PLUGINS.has(normPlugin)) {
    return {
      valid: false,
      error: `插件 ${normPlugin} 已包含在服务器默认主机采集中，重复创建独立资产会导致指标双倍上报，请直接编辑对应服务器资产配置`,
    };
  }
  if (
    normPlugin &&
    normPlugin !== 'custom_plugin' &&
    !SINGLE_INSTANCE_PLUGINS.has(normPlugin) &&
    !hasActiveTomlInstancesBlock(raw)
  ) {
    return {
      valid: false,
      error: `插件 ${normPlugin} 为多实例采集插件，请至少保留一个未注释的 [[instances]] 配置块（取消行首 # 注释并填写目标地址）`,
    };
  }
  return { valid: true };
}

/** 扫描 TOML 与 params 中的已配置加密凭据占位符（__LN_SECRET_CONFIGURED__ 与 {{secret:<slot>}}） */
export function detectSecretPlaceholders(
  tomlText?: string,
  params?: Record<string, any>,
): { hasConfiguredSentinel: boolean; secretSlots: string[] } {
  const slots = new Set<string>();
  let hasConfiguredSentinel = false;

  if (typeof tomlText === 'string' && tomlText) {
    if (tomlText.includes(SECRET_CONFIGURED_SENTINEL)) {
      hasConfiguredSentinel = true;
    }
    const re = /\{\{secret:([a-zA-Z0-9_]+)\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(tomlText)) !== null) {
      hasConfiguredSentinel = true;
      slots.add(m[1]);
    }
  }

  if (params && typeof params === 'object') {
    if (Array.isArray(params.configured_secrets)) {
      params.configured_secrets.forEach((s: any) => {
        if (typeof s === 'string' && s) {
          hasConfiguredSentinel = true;
          slots.add(s);
        }
      });
    }
    if (Array.isArray(params.secret_slots)) {
      params.secret_slots.forEach((item: any) => {
        const slotName = typeof item === 'string' ? item : item?.slot;
        if (slotName) {
          if (item?.configured !== false) {
            hasConfiguredSentinel = true;
          }
          slots.add(slotName);
        }
      });
    }
    Object.entries(params).forEach(([k, v]) => {
      if (v === SECRET_CONFIGURED_SENTINEL) {
        hasConfiguredSentinel = true;
        slots.add(k);
      }
    });
  }

  return {
    hasConfiguredSentinel,
    secretSlots: Array.from(slots),
  };
}

/** 通用声明式 depends_on 条件求值（数组项之间为 OR，单项对象内多键为 AND） */
export function evaluateDependsOn(
  dependsOn: Array<Record<string, any>> | undefined,
  currentParams: Record<string, any> | undefined,
): boolean {
  if (!Array.isArray(dependsOn) || dependsOn.length === 0) {
    return true;
  }
  const params = currentParams || {};
  return dependsOn.some((condObj) => {
    if (!condObj || typeof condObj !== 'object') return true;
    return Object.entries(condObj).every(([fieldKey, expectedVal]) => {
      const actualVal = params[fieldKey];
      if (typeof expectedVal === 'boolean') {
        const actualBool =
          actualVal === true || actualVal === 'true'
            ? true
            : actualVal === false || actualVal === 'false' || actualVal === undefined || actualVal === null || actualVal === ''
            ? false
            : Boolean(actualVal);
        return actualBool === expectedVal;
      }
      return String(actualVal ?? '') === String(expectedVal);
    });
  });
}

/** 显式组件名 -> 羚牛现役资产类型语义别名映射表 */
export const COMPONENT_TO_ASSET_TYPE: Record<string, string> = {
  DAMENG: '达梦',
  HTTP_RESPONSE: 'HTTP服务',
  NET_RESPONSE: '应用服务',
  PING: '网络端点',
  IPMI: '物理服务器带外',
  SWITCH_LEGACY: '交换机',
  DNS_QUERY: 'DNS查询',
  MTAIL: 'log统计',
  N9E: 'ln-server',
  ROCKETMQ: 'RocketMq',
  X509_CERT: 'X509证书',
  MONGODB: 'Mongodb',
  RABBITMQ: 'Rabbitmq',
  ZOOKEEPER: 'Zookeeper',
  KINGBASE: 'KingBase',
  VSPHERE: 'vSphere',
};

export interface ComponentsDeepLink {
  fromComponents: boolean;
  component?: string;
  componentId?: number;
  cate?: string;
  payloadUuid?: number;
}

export function buildAssetCollectDeepLink(params: {
  component: string;
  component_id?: number;
  cate?: string;
  payload_uuid?: number;
}): string {
  const query: Record<string, string | number> = {
    mode: 'edit',
    from: 'components',
    component: params.component,
  };
  if (params.component_id !== undefined && params.component_id !== null) {
    query.component_id = params.component_id;
  }
  if (params.cate) {
    query.cate = params.cate;
  }
  if (params.payload_uuid !== undefined && params.payload_uuid !== null) {
    query.payload_uuid = params.payload_uuid;
  }
  return `/xh/assetmgt/add?${queryString.stringify(query)}`;
}

export function parseComponentsDeepLink(search: string): ComponentsDeepLink {
  const parsed = queryString.parse(search || '');
  const fromComponents = parsed.from === 'components';
  const component = typeof parsed.component === 'string' && parsed.component.trim() ? parsed.component.trim() : undefined;
  const cate = typeof parsed.cate === 'string' && parsed.cate.trim() ? parsed.cate.trim() : undefined;
  const componentId =
    typeof parsed.component_id === 'string' && /^\d+$/.test(parsed.component_id)
      ? Number(parsed.component_id)
      : undefined;
  const payloadUuid =
    typeof parsed.payload_uuid === 'string' && /^\d+$/.test(parsed.payload_uuid)
      ? Number(parsed.payload_uuid)
      : undefined;
  return {
    fromComponents,
    component,
    componentId,
    cate,
    payloadUuid,
  };
}

export interface AssetTypeMeta {
  name: string;
  plugin?: string;
  form?: any[];
  [key: string]: any;
}

export interface MatchedAssetTypeResult {
  assetType?: AssetTypeMeta;
  recommendedMode: 'form' | 'custom_toml';
  /** Dameng (cate=dmdb) 等上游插件名与 ln-agent 原生插件名冲突时，跳过载入上游静态模板，改用羚牛原生模板 */
  skipUpstreamPayloadDraft: boolean;
  effectivePlugin?: string;
}

/**
 * 四级智能资产类型匹配（Spec §4.3）：
 * 1) 显式语义别名映射（含 Dameng / dmdb -> 达梦(dameng) 排雷，及 prometheus 通用抓取映射）
 * 2) 资产类型名大小写无关精确匹配
 * 3) 底层 plugin === cate 精确匹配
 * 4) 长尾插件回退通用高级 TOML 类型（custom_plugin）并锁定 custom_toml 模式
 */
export function matchAssetTypeForComponent(
  assetTypes: AssetTypeMeta[],
  deepLink: { component?: string; cate?: string },
): MatchedAssetTypeResult {
  const list = Array.isArray(assetTypes) ? assetTypes : [];
  const compRaw = (deepLink.component || '').trim();
  const compUpper = compRaw.toUpperCase();
  const cateLower = (deepLink.cate || '').trim().toLowerCase();

  // 特例排雷：Dameng / cate=dmdb 强制导向羚牛原生 达梦 (plugin: dameng)，严禁下发 dmdb
  if (compUpper === 'DAMENG' || cateLower === 'dmdb') {
    const damengType = list.find((t) => t.name === '达梦' || (t.plugin || '').toLowerCase() === 'dameng');
    return {
      assetType: damengType,
      recommendedMode: damengType && Array.isArray(damengType.form) && damengType.form.length > 0 ? 'form' : 'custom_toml',
      skipUpstreamPayloadDraft: true,
      effectivePlugin: 'dameng',
    };
  }

  const hasForm = (t?: AssetTypeMeta) => Boolean(t && Array.isArray(t.form) && t.form.length > 0);
  const pluginMatchesCate = (t: AssetTypeMeta) =>
    !cateLower || !t.plugin || t.plugin.toLowerCase() === cateLower;

  // 优先级 ①：显式语义别名表
  const aliasName = compUpper ? COMPONENT_TO_ASSET_TYPE[compUpper] : undefined;
  if (aliasName) {
    const aliasMatched = list.find((t) => t.name.toLowerCase() === aliasName.toLowerCase());
    if (aliasMatched && pluginMatchesCate(aliasMatched)) {
      return {
        assetType: aliasMatched,
        recommendedMode: hasForm(aliasMatched) ? 'form' : 'custom_toml',
        skipUpstreamPayloadDraft: false,
        effectivePlugin: aliasMatched.plugin || cateLower,
      };
    }
  }

  // Prometheus 通用抓取组件（如 AutoMQ/Doris/HUATUO/Canal/Ceph/SpringBoot/TDEngine/Java/TiDB/Gitlab/EMQX）
  if (cateLower === 'prometheus') {
    const exactComp = compRaw ? list.find((t) => t.name.toLowerCase() === compRaw.toLowerCase()) : undefined;
    if (exactComp) {
      return {
        assetType: exactComp,
        recommendedMode: hasForm(exactComp) ? 'form' : 'custom_toml',
        skipUpstreamPayloadDraft: false,
        effectivePlugin: exactComp.plugin || 'prometheus',
      };
    }
    const genericProm =
      list.find((t) => t.name === 'Prometheus Exporter 抓取') ||
      list.find((t) => (t.plugin || '').toLowerCase() === 'prometheus');
    if (genericProm) {
      // 若携带具体 payload_uuid（例如 Doris 多实例 prometheus 示例），允许由调用方决定填入 TOML
      return {
        assetType: genericProm,
        recommendedMode: hasForm(genericProm) ? 'form' : 'custom_toml',
        skipUpstreamPayloadDraft: false,
        effectivePlugin: 'prometheus',
      };
    }
  }

  // 优先级 ②：资产类型名大小写无关精确匹配
  if (compRaw) {
    const byName = list.find((t) => t.name.toLowerCase() === compRaw.toLowerCase());
    if (byName && pluginMatchesCate(byName)) {
      return {
        assetType: byName,
        recommendedMode: hasForm(byName) ? 'form' : 'custom_toml',
        skipUpstreamPayloadDraft: false,
        effectivePlugin: byName.plugin || cateLower,
      };
    }
  }

  // 优先级 ③：底层 plugin === cate 精确匹配
  if (cateLower) {
    const byPlugin = list.find((t) => (t.plugin || '').toLowerCase() === cateLower);
    if (byPlugin) {
      return {
        assetType: byPlugin,
        recommendedMode: hasForm(byPlugin) ? 'form' : 'custom_toml',
        skipUpstreamPayloadDraft: false,
        effectivePlugin: byPlugin.plugin || cateLower,
      };
    }
  }

  // 优先级 ④：长尾插件兜底匹配通用高级 TOML 类型
  const fallbackCustom =
    list.find((t) => (t.plugin || '').toLowerCase() === 'custom_plugin') ||
    list.find((t) => t.name.includes('通用采集插件'));
  return {
    assetType: fallbackCustom,
    recommendedMode: 'custom_toml',
    skipUpstreamPayloadDraft: false,
    effectivePlugin: cateLower || fallbackCustom?.plugin,
  };
}
