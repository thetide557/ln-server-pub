/**
 * 分析报表模块接口（服务：ln-server-task，前缀 /biz/analysis）
 *
 * 响应统一包装：{ code, msg, data }，业务数据全部在 data 内（拦截器已按 biz/analysis 白名单放行原始数据）。
 * 文档约定：
 *   - overview 的 value/subValue 为字符串；resourceUsage 的 total/allocated/remaining 为数字、allocationRate 为字符串；
 *     detail 的所有值均为字符串（"-" 或数字字符串）；unitDetail 的四个 Count 字段为数字。
 *   - "-"、"--"、"0%"、"约xx.xx TB" 均为约定展示值，前端原样渲染，不转数字、不替换文案。
 *   - 数据断流时接口正常返回默认值（0 / "-" / "--" / []），前端无需异常分支。
 *   - date 不传 = 查 24 小时前；传过去某天 = 该天 23:59:59 快照；传今天 = 当前时刻。
 */
import request from '@/utils/request';
import { RequestMethod } from '@/store/common';

/** 公共筛选参数（全部可选；未选择该维度时不传） */
export interface AnalysisQuery {
  /** 查询日期 yyyy-MM-dd，如 "2026-10-09" */
  date?: string;
  /** 云平台（华为云 / 天翼云） */
  vendor?: string;
  /** 区域（当前监控侧 label 未写入，传参暂不生效） */
  region?: string;
  /** 租户（同 region，暂不生效） */
  tenant?: string;
  /** 业务系统名，取 /filters 返回的 businessSystem[].name */
  busigroup?: string;
  /** 资产类型，取 /filters 返回的 assetType[].name */
  assetType?: string;
}

/* ============================================================================
 * 顶部筛选栏数据接口
 * GET /biz/analysis/filters
 * ========================================================================== */

/** 筛选项条目 */
export interface AnalysisFilterItem {
  name: string;
}

/** 筛选栏数据（后端原始结构，字段可能缺失） */
export interface AnalysisFilterData {
  cloudVendor?: AnalysisFilterItem[];
  region: AnalysisFilterItem[];
  tenant: AnalysisFilterItem[];
  businessSystem: AnalysisFilterItem[];
  assetType: AnalysisFilterItem[];
}

/** 筛选栏选项（前端视图模型：下拉各自的名字列表） */
export interface AnalysisFilterOptions {
  vendor: string[];
  region: string[];
  tenant: string[];
  system: string[];
  type: string[];
}

/** 后端条目 → 名字字符串，容忍 null / 缺 name / 非对象元素 */
const toName = (item: unknown): string => {
  if (item && typeof item === 'object' && typeof (item as AnalysisFilterItem).name === 'string') {
    return (item as AnalysisFilterItem).name;
  }
  return '';
};

const toNameList = (list: unknown): string[] => {
  if (!Array.isArray(list)) return [];
  return list.map(toName).filter((name) => name !== '');
};

/** 获取顶部筛选栏下拉选项（云平台 / 区域 / 租户 / 业务系统 / 资产类型） */
export function getAnalysisFilters(params?: { date?: string; vendor?: string }): Promise<AnalysisFilterOptions> {
  return request(`/sxxcTask/biz/analysis/filters`, {
    method: RequestMethod.Get,
    params,
  }).then((res): AnalysisFilterOptions => {
    const data = res?.data ?? {};
    const vendorList = toNameList(data.cloudVendor);
    return {
      vendor: vendorList.length > 0 ? vendorList : ['华为云', '天翼云'],
      region: toNameList(data.region),
      tenant: toNameList(data.tenant),
      system: toNameList(data.businessSystem),
      type: toNameList(data.assetType),
    };
  });
}

/* ============================================================================
 * 核心指标概览
 * GET /biz/analysis/overview → data: 卡片数组（顺序固定）
 * ========================================================================== */

/** 概览卡片（value/subValue 均为字符串，"--" 表示无数据，原样展示） */
export interface OverviewCardItem {
  key: string;
  name: string;
  unit: string;
  /** 副标题，如「含商用」「分配率」 */
  subLabel: string;
  value: string;
  subValue: string;
}

/** 获取核心指标概览 5 张卡片 */
export function getAnalysisOverview(params?: AnalysisQuery): Promise<OverviewCardItem[]> {
  return request(`/sxxcTask/biz/analysis/overview`, {
    method: RequestMethod.Get,
    params,
  }).then((res): OverviewCardItem[] => {
    const list = res?.data;
    return Array.isArray(list) ? list : [];
  });
}

/* ============================================================================
 * 资源使用情况（图表数据）
 * GET /biz/analysis/resourceUsage
 * ========================================================================== */

/** 图表分组维度（专网C86 / 专网ARM / 互网C86 / 互网ARM） */
export interface UsageGroup {
  key: string;
  name: string;
}

/** 资源项分组明细（数字类型，与 resourceUsage 顶层 total/allocated 同口径） */
export interface ResourceUsageGroup {
  key: string;
  name: string;
  total: number;
  allocated: number;
  remaining: number;
  allocationRate: string;
}

/** 资源项：总量/已分配/剩余为数字（断流为 0），分配率为 "xx.xx%" 字符串 */
export interface ResourceUsageItem {
  key: string;
  name: string;
  unit: string;
  total: number;
  allocated: number;
  remaining: number;
  allocationRate: string;
  /** 存储分配进度展示名称 */
  progressName: string;
  /** 分组明细（vCPU 项有此字段，其余资源可能为空数组） */
  groups: ResourceUsageGroup[];
}

/** 资源使用率指标定义（PromQL 模板，供单机使用率查询与阈值着色，页面暂不展示） */
export interface UsageRateDef {
  name: string;
  unit: string;
  /** PromQL 模板，含 $ip、$busigroup 占位符 */
  metrics: string;
  maxThreshold: string;
  minThreshold: string;
}

export interface ResourceUsageData {
  groups: UsageGroup[];
  resources: ResourceUsageItem[];
  usageRate: UsageRateDef[];
}

const toNum = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};
const toStr = (value: unknown): string => (typeof value === 'string' ? value : '');
const toBool = (value: unknown): boolean => Boolean(value);

/** 获取资源使用情况图表数据 */
export function getAnalysisResourceUsage(params?: AnalysisQuery): Promise<ResourceUsageData> {
  return request(`/sxxcTask/biz/analysis/resourceUsage`, {
    method: RequestMethod.Get,
    params,
  }).then((res): ResourceUsageData => {
    const data = res?.data ?? {};
    return {
      groups: Array.isArray(data.groups)
        ? data.groups.map((item: any) => ({ key: toStr(item?.key), name: toStr(item?.name) }))
        : [],
      resources: Array.isArray(data.resources)
        ? data.resources.map((item: any) => ({
            key: toStr(item?.key),
            name: toStr(item?.name),
            unit: toStr(item?.unit),
            total: toNum(item?.total),
            allocated: toNum(item?.allocated),
            remaining: toNum(item?.remaining),
            allocationRate: toStr(item?.allocationRate),
            progressName: toStr(item?.progressName),
            groups: Array.isArray(item?.groups)
              ? item.groups.map((group: any) => ({
                  key: toStr(group?.key),
                  name: toStr(group?.name),
                  total: toNum(group?.total),
                  allocated: toNum(group?.allocated),
                  remaining: toNum(group?.remaining),
                  allocationRate: toStr(group?.allocationRate),
                }))
              : [],
          }))
        : [],
      usageRate: Array.isArray(data.usageRate)
        ? data.usageRate.map((item: any) => ({
            name: toStr(item?.name),
            unit: toStr(item?.unit),
            metrics: toStr(item?.metrics),
            maxThreshold: toStr(item?.maxThreshold),
            minThreshold: toStr(item?.minThreshold),
          }))
        : [],
    };
  });
}

/* ============================================================================
 * 资源使用明细表
 * GET /biz/analysis/detail → data: 资源行数组（固定 5 行）
 * 所有值均为字符串：无数据为 "-"，有数据为数字字符串或 "xx.xx%"，原样渲染
 * ========================================================================== */

/** 明细表数值单元格（字符串，"-" 表示无数据） */
export interface DetailCellItem {
  total: string;
  allocated: string;
  remaining: string;
  allocationRate: string;
}

/** 明细表资源行：总体合计 + 各分组明细 */
export interface DetailResourceItem {
  key: string;
  name: string;
  unit: string;
  total: string;
  allocated: string;
  remaining: string;
  allocationRate: string;
  groups: DetailGroupItem[];
}

/** 分组明细单元格带分组标识 */
export interface DetailGroupItem extends DetailCellItem {
  key: string;
  name: string;
}

/** 获取资源使用明细表数据 */
export function getAnalysisDetail(params?: AnalysisQuery): Promise<DetailResourceItem[]> {
  return request(`/sxxcTask/biz/analysis/detail`, {
    method: RequestMethod.Get,
    params,
  }).then((res): DetailResourceItem[] => {
    const list = res?.data;
    if (!Array.isArray(list)) return [];
    return list.map((row: any) => ({
      key: toStr(row?.key),
      name: toStr(row?.name),
      unit: toStr(row?.unit),
      total: toStr(row?.total),
      allocated: toStr(row?.allocated),
      remaining: toStr(row?.remaining),
      allocationRate: toStr(row?.allocationRate),
      groups: Array.isArray(row?.groups)
        ? row.groups.map((group: any) => ({
            key: toStr(group?.key),
            name: toStr(group?.name),
            total: toStr(group?.total),
            allocated: toStr(group?.allocated),
            remaining: toStr(group?.remaining),
            allocationRate: toStr(group?.allocationRate),
          }))
        : [],
    }));
  });
}

/* ============================================================================
 * 上云单位资源明细（同时供三个租户排名图使用，前端复用同一次请求）
 * GET /biz/analysis/unitDetail
 * ========================================================================== */

/** 上云单位明细条目（hostCount 只统计在线资产 asset_up==1） */
export interface UnitDetailItem {
  name: string;
  /** 服务类型（商用/试用），label 待接入，当前固定 "--" */
  serviceType: string;
  /** 在线主机数（台） */
  hostCount: number;
  /** CPU 核数（核） */
  cpuCount: number;
  /** 内存总量（GB） */
  memCount: number;
  /** 存储总量（GB） */
  storageCount: number;
  /** 承载云平台列表（如 ["华为云", "天翼云"]） */
  cloudVendors?: string[];
}

/** 获取上云单位资源明细（与三个租户排名图数据同源） */
export function getAnalysisUnitDetail(params?: AnalysisQuery): Promise<UnitDetailItem[]> {
  return request(`/sxxcTask/biz/analysis/unitDetail`, {
    method: RequestMethod.Get,
    params,
  }).then((res): UnitDetailItem[] => {
    const list = res?.data;
    if (!Array.isArray(list)) return [];
    return list.map((item: any) => ({
      name: toStr(item?.name),
      serviceType: toStr(item?.serviceType),
      hostCount: toNum(item?.hostCount),
      cpuCount: toNum(item?.cpuCount),
      memCount: toNum(item?.memCount),
      storageCount: toNum(item?.storageCount),
      cloudVendors: Array.isArray(item?.cloudVendors) ? item.cloudVendors.map(toStr).filter(Boolean) : undefined,
    }));
  });
}

/* ============================================================================
 * 手动实时刷新、同步进度与租户级容错状态机接口（29-SPEC.md §3.2）
 *
 * 1) POST /sxxcTask/biz/analysis/refresh         （仅 Admin）
 * 2) GET  /sxxcTask/biz/analysis/refresh/status  （登录可读）
 * 3) GET  /sxxcTask/biz/analysis/issues          （登录可读）
 * 4) POST /sxxcTask/biz/analysis/issues/ack      （仅 Admin）
 * ========================================================================== */

export type AnalysisRefreshScope = 'all' | 'failed_only' | 'tenants';
export type AnalysisSyncIssueStatus = 'active' | 'acked' | 'resolved';
export type AnalysisSyncTargetType = 'tenant' | 'pool';

export interface TriggerAnalysisRefreshPayload {
  scope: AnalysisRefreshScope;
  vendor?: string;
  tenantIds?: string[];
  includePools?: boolean;
  includeAcked?: boolean;
}

export interface AnalysisVendorJobProgress {
  state: string;
  done: number;
  total: number;
  durationMs: number;
  failedCount: number;
}

export interface AnalysisRefreshCurrentJob {
  jobId: string;
  scope: string;
  vendor: string;
  triggeredBy: string;
  startedAt: number;
  finishedAt?: number;
  huawei?: AnalysisVendorJobProgress;
  ctyun?: AnalysisVendorJobProgress;
}

export interface AnalysisRefreshDaySummary {
  overallStatus: 'healthy' | 'active_issues' | 'acked_issues' | 'no_data' | string;
  activeIssueCount: number;
  ackedIssueCount: number;
  resolvedIssueCount: number;
  huaweiLastUpdatedAt: number;
  ctyunLastUpdatedAt: number;
  cooldownRemainingSec: number;
}

export interface AnalysisSyncIssueItem {
  id: number;
  reportDate: string;
  cloudVendor: string;
  targetType: AnalysisSyncTargetType | string;
  targetId: string;
  targetName: string;
  status: AnalysisSyncIssueStatus | string;
  fallbackDate: string;
  errorCode: string;
  errorMessage: string;
  retryCount: number;
  triggerSource: string;
  firstFailedAt: number;
  lastFailedAt: number;
  ackedAt: number;
  ackedBy: string;
  ackNote: string;
  resolvedAt: number;
  resolvedBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface AnalysisRefreshStatusData {
  today: string;
  queryDate: string;
  isToday: boolean;
  running: boolean;
  alreadyRunning?: boolean;
  overallStatus?: string;
  cooldownRemainingSec?: number;
  currentJob: AnalysisRefreshCurrentJob | null;
  daySummary: AnalysisRefreshDaySummary;
  activeIssues?: AnalysisSyncIssueItem[];
}

export interface TriggerAnalysisRefreshResult extends AnalysisRefreshStatusData {
  msg: string;
}

export interface AckAnalysisSyncIssuesPayload {
  date?: string;
  ids?: number[];
  ackAllActive?: boolean;
  note?: string;
}

export interface AckAnalysisSyncIssuesResult {
  ackedCount: number;
  msg: string;
}

/** 结构化业务/冷却异常：透传清晰可读提示文案，避免 HTTP 429 弹原始 JSON 红错 */
export class AnalysisApiError extends Error {
  code: number;
  isCooldown: boolean;
  cooldownRemainingSec: number;
  payload: any;

  constructor(opts: { message: string; code?: number; isCooldown?: boolean; cooldownRemainingSec?: number; payload?: any }) {
    super(opts.message);
    this.name = 'AnalysisApiError';
    Object.setPrototypeOf(this, AnalysisApiError.prototype);
    this.code = opts.code ?? 0;
    this.isCooldown = Boolean(opts.isCooldown);
    this.cooldownRemainingSec = opts.cooldownRemainingSec ?? 0;
    this.payload = opts.payload;
  }
}

/** 将云平台中文名或编码统一转为后端标准 vendor 编码 */
export function normalizeAnalysisVendorCode(vendor?: string): 'all' | 'huawei' | 'ctyun' {
  const v = (vendor || '').trim().toLowerCase();
  if (v === 'huawei' || vendor === '华为云') return 'huawei';
  if (v === 'ctyun' || vendor === '天翼云') return 'ctyun';
  return 'all';
}

/** 将云平台编码转为标准中文名 */
export function formatAnalysisVendorLabel(vendor?: string): string {
  const code = normalizeAnalysisVendorCode(vendor);
  if (code === 'huawei') return '华为云';
  if (code === 'ctyun') return '天翼云';
  return vendor && vendor.trim() ? vendor : '全部云平台';
}

const extractReadableMessage = (raw: any, fallback = '请求失败，请稍后重试'): string => {
  if (!raw) return fallback;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        return extractReadableMessage(parsed, fallback);
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  const candidates = [raw.msg, raw.message, raw.err, raw.error, raw?.data?.msg, raw?.data?.message];
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim() !== '') {
      const text = item.trim();
      if (!(text.startsWith('{') && text.endsWith('}'))) {
        return text;
      }
    }
  }
  return fallback;
};

const normalizeAnalysisApiError = (err: any, fallbackMsg = '操作失败，请稍后重试'): AnalysisApiError => {
  if (err instanceof AnalysisApiError) {
    return err;
  }
  const rawBody = err?.data && typeof err.data === 'object' ? err.data : err;
  const nestedData = rawBody?.data && typeof rawBody.data === 'object' ? rawBody.data : rawBody;
  const code = toNum(rawBody?.code ?? err?.status ?? err?.response?.status);
  const cooldownSec = toNum(
    nestedData?.cooldownRemainingSec ??
      nestedData?.cooldown_remaining_sec ??
      nestedData?.daySummary?.cooldownRemainingSec ??
      rawBody?.cooldownRemainingSec,
  );
  const msg = extractReadableMessage(rawBody, extractReadableMessage(err?.message, fallbackMsg));
  const isCooldown =
    code === 429 ||
    cooldownSec > 0 ||
    /冷却|秒后再试|刚完成同步|too many requests|rate limit/i.test(msg);

  return new AnalysisApiError({
    message: isCooldown && !msg ? `数据刚完成同步，请 ${cooldownSec || 60} 秒后再试` : msg,
    code: isCooldown && code === 0 ? 429 : code,
    isCooldown,
    cooldownRemainingSec: cooldownSec,
    payload: nestedData,
  });
};

const unwrapAnalysisEnvelope = (res: any, fallbackErrorMsg: string): { msg: string; data: any } => {
  if (!res || typeof res !== 'object') {
    return { msg: '', data: res };
  }
  const hasCode = typeof res.code === 'number';
  if (hasCode && res.code !== 200 && res.code !== 0) {
    throw normalizeAnalysisApiError(res, fallbackErrorMsg);
  }
  return {
    msg: toStr(res.msg || res.message),
    data: res.data !== undefined ? res.data : res,
  };
};

const normalizeVendorProgress = (raw: any): AnalysisVendorJobProgress | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  return {
    state: toStr(raw.state || raw.status || 'idle'),
    done: toNum(raw.done),
    total: toNum(raw.total),
    durationMs: toNum(raw.durationMs ?? raw.duration_ms),
    failedCount: toNum(raw.failedCount ?? raw.failed_count),
  };
};

const normalizeCurrentJob = (raw: any): AnalysisRefreshCurrentJob | null => {
  if (!raw || typeof raw !== 'object') return null;
  const huawei = normalizeVendorProgress(raw.huawei);
  const ctyun = normalizeVendorProgress(raw.ctyun);
  const jobId = toStr(raw.jobId ?? raw.job_id);
  if (!jobId && !huawei && !ctyun && !raw.startedAt && !raw.started_at) {
    return null;
  }
  return {
    jobId,
    scope: toStr(raw.scope || 'all'),
    vendor: toStr(raw.vendor || 'all'),
    triggeredBy: toStr(raw.triggeredBy ?? raw.triggered_by),
    startedAt: toNum(raw.startedAt ?? raw.started_at),
    finishedAt: raw.finishedAt || raw.finished_at ? toNum(raw.finishedAt ?? raw.finished_at) : undefined,
    huawei,
    ctyun,
  };
};

const normalizeDaySummary = (raw: any, topLevel?: any): AnalysisRefreshDaySummary => {
  const src = raw && typeof raw === 'object' ? raw : {};
  const top = topLevel && typeof topLevel === 'object' ? topLevel : {};
  const activeIssueCount = toNum(
    src.activeIssueCount ?? src.active_issue_count ?? top.activeIssueCount ?? top.active_issue_count,
  );
  const ackedIssueCount = toNum(
    src.ackedIssueCount ?? src.acked_issue_count ?? top.ackedIssueCount ?? top.acked_issue_count,
  );
  const resolvedIssueCount = toNum(
    src.resolvedIssueCount ?? src.resolved_issue_count ?? top.resolvedIssueCount ?? top.resolved_issue_count,
  );
  const defaultOverall =
    activeIssueCount > 0 ? 'active_issues' : ackedIssueCount > 0 ? 'acked_issues' : 'healthy';

  return {
    overallStatus: toStr(src.overallStatus ?? src.overall_status ?? top.overallStatus ?? defaultOverall),
    activeIssueCount,
    ackedIssueCount,
    resolvedIssueCount,
    huaweiLastUpdatedAt: toNum(
      src.huaweiLastUpdatedAt ?? src.huawei_last_updated_at ?? top.huaweiLastUpdatedAt,
    ),
    ctyunLastUpdatedAt: toNum(
      src.ctyunLastUpdatedAt ?? src.ctyun_last_updated_at ?? top.ctyunLastUpdatedAt,
    ),
    cooldownRemainingSec: toNum(
      src.cooldownRemainingSec ?? src.cooldown_remaining_sec ?? top.cooldownRemainingSec,
    ),
  };
};

const normalizeSyncIssueItem = (raw: any): AnalysisSyncIssueItem => ({
  id: toNum(raw?.id),
  reportDate: toStr(raw?.reportDate ?? raw?.report_date),
  cloudVendor: toStr(raw?.cloudVendor ?? raw?.cloud_vendor),
  targetType: toStr(raw?.targetType ?? raw?.target_type) || 'tenant',
  targetId: toStr(raw?.targetId ?? raw?.target_id),
  targetName: toStr(raw?.targetName ?? raw?.target_name),
  status: toStr(raw?.status) || 'active',
  fallbackDate: toStr(raw?.fallbackDate ?? raw?.fallback_date),
  errorCode: toStr(raw?.errorCode ?? raw?.error_code),
  errorMessage: toStr(raw?.errorMessage ?? raw?.error_message),
  retryCount: toNum(raw?.retryCount ?? raw?.retry_count) || 1,
  triggerSource: toStr(raw?.triggerSource ?? raw?.trigger_source),
  firstFailedAt: toNum(raw?.firstFailedAt ?? raw?.first_failed_at),
  lastFailedAt: toNum(raw?.lastFailedAt ?? raw?.last_failed_at),
  ackedAt: toNum(raw?.ackedAt ?? raw?.acked_at),
  ackedBy: toStr(raw?.ackedBy ?? raw?.acked_by),
  ackNote: toStr(raw?.ackNote ?? raw?.ack_note),
  resolvedAt: toNum(raw?.resolvedAt ?? raw?.resolved_at),
  resolvedBy: toStr(raw?.resolvedBy ?? raw?.resolved_by),
  createdAt: toNum(raw?.createdAt ?? raw?.created_at),
  updatedAt: toNum(raw?.updatedAt ?? raw?.updated_at),
});

const normalizeRefreshStatusPayload = (data: any): AnalysisRefreshStatusData => {
  const src = data && typeof data === 'object' ? data : {};
  const today = toStr(src.today ?? src.reportDate ?? src.report_date);
  const queryDate = toStr(src.queryDate ?? src.query_date ?? src.date ?? today);
  const isToday =
    typeof src.isToday === 'boolean'
      ? src.isToday
      : typeof src.is_today === 'boolean'
      ? src.is_today
      : Boolean(today && queryDate && today === queryDate);
  const currentJob = normalizeCurrentJob(src.currentJob ?? src.current_job ?? src.job ?? src);
  const daySummary = normalizeDaySummary(src.daySummary ?? src.day_summary, src);
  const rawActiveIssues = src.activeIssues ?? src.active_issues;

  return {
    today,
    queryDate,
    isToday,
    running: toBool(src.running),
    alreadyRunning: src.alreadyRunning !== undefined ? toBool(src.alreadyRunning) : undefined,
    overallStatus: toStr(src.overallStatus ?? src.overall_status ?? daySummary.overallStatus),
    cooldownRemainingSec: toNum(src.cooldownRemainingSec ?? daySummary.cooldownRemainingSec),
    currentJob,
    daySummary,
    activeIssues: Array.isArray(rawActiveIssues) ? rawActiveIssues.map(normalizeSyncIssueItem) : undefined,
  };
};

/**
 * 触发手动实时刷新（仅 Admin）
 * POST /sxxcTask/biz/analysis/refresh
 */
export function triggerAnalysisRefresh(
  payload: TriggerAnalysisRefreshPayload,
  params?: { wait?: boolean },
): Promise<TriggerAnalysisRefreshResult> {
  return request(`/sxxcTask/biz/analysis/refresh`, {
    method: RequestMethod.Post,
    data: payload,
    params,
    silence: true,
  } as any)
    .then((res): TriggerAnalysisRefreshResult => {
      const { msg, data } = unwrapAnalysisEnvelope(res, '触发数据同步失败');
      return {
        ...normalizeRefreshStatusPayload(data),
        msg,
      };
    })
    .catch((err) => {
      throw normalizeAnalysisApiError(err, '触发数据同步失败');
    });
}

/**
 * 查询实时刷新进度与指定日期的同步健康摘要（登录可读）
 * GET /sxxcTask/biz/analysis/refresh/status
 */
export function getAnalysisRefreshStatus(params?: { date?: string }): Promise<AnalysisRefreshStatusData> {
  return request(`/sxxcTask/biz/analysis/refresh/status`, {
    method: RequestMethod.Get,
    params,
    silence: true,
  } as any)
    .then((res): AnalysisRefreshStatusData => {
      const { data } = unwrapAnalysisEnvelope(res, '获取同步状态失败');
      return normalizeRefreshStatusPayload(data);
    })
    .catch((err) => {
      throw normalizeAnalysisApiError(err, '获取同步状态失败');
    });
}

/**
 * 查询指定日期的同步异常记录列表（支持 active 未修复活跃项 / all 全量生命周期切换）
 * GET /sxxcTask/biz/analysis/issues
 */
export function getAnalysisSyncIssues(params: {
  date: string;
  status?: 'active' | 'all';
  vendor?: string;
}): Promise<AnalysisSyncIssueItem[]> {
  return request(`/sxxcTask/biz/analysis/issues`, {
    method: RequestMethod.Get,
    params,
    silence: true,
  } as any)
    .then((res): AnalysisSyncIssueItem[] => {
      const { data } = unwrapAnalysisEnvelope(res, '获取同步异常明细失败');
      const rawList = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data?.list)
        ? data.list
        : Array.isArray(data?.issues)
        ? data.issues
        : [];
      return rawList.map(normalizeSyncIssueItem);
    })
    .catch((err) => {
      throw normalizeAnalysisApiError(err, '获取同步异常明细失败');
    });
}

/**
 * 管理员人工确认异常（暂沿用旧快照数据展示）
 * POST /sxxcTask/biz/analysis/issues/ack
 */
export function ackAnalysisSyncIssues(
  payload: AckAnalysisSyncIssuesPayload,
): Promise<AckAnalysisSyncIssuesResult> {
  return request(`/sxxcTask/biz/analysis/issues/ack`, {
    method: RequestMethod.Post,
    data: payload,
    silence: true,
  } as any)
    .then((res): AckAnalysisSyncIssuesResult => {
      const { msg, data } = unwrapAnalysisEnvelope(res, '人工确认同步异常失败');
      return {
        ackedCount: toNum(data?.ackedCount ?? data?.acked_count ?? data?.updated ?? payload.ids?.length ?? 0),
        msg: msg || '已确认暂用旧快照数据',
      };
    })
    .catch((err) => {
      throw normalizeAnalysisApiError(err, '人工确认同步异常失败');
    });
}
