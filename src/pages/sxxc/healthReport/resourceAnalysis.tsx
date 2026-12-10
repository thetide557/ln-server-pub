import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Dropdown,
  Input,
  Menu,
  message,
  Modal,
  Select,
  Space,
  Spin,
  Tooltip,
} from 'antd';
import moment from 'moment';
import type { Moment } from 'moment';
import {
  DownloadOutlined,
  ExclamationCircleOutlined,
  FileZipOutlined,
  FundProjectionScreenOutlined,
  HistoryOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { CommonStateContext } from '@/App';
import PageLayout from '@/components/pageLayout';
import {
  ackAnalysisSyncIssues,
  AnalysisApiError,
  formatAnalysisVendorLabel,
  getAnalysisDetail,
  getAnalysisFilters,
  getAnalysisOverview,
  getAnalysisRefreshStatus,
  getAnalysisResourceUsage,
  getAnalysisSyncIssues,
  getAnalysisUnitDetail,
  normalizeAnalysisVendorCode,
  triggerAnalysisRefresh,
} from '@/services/sxxc/healthReport';
import type {
  AnalysisFilterOptions,
  AnalysisRefreshDaySummary,
  AnalysisRefreshStatusData,
  AnalysisSyncIssueItem,
  TriggerAnalysisRefreshPayload,
} from '@/services/sxxc/healthReport';
import ReportBody from './components/ReportBody';
import ReportExportHost from './components/ReportExportHost';
import SyncIssuesDrawer, { formatSyncTimestamp } from './components/SyncIssuesDrawer';
import type { SyncIssuesViewMode } from './components/SyncIssuesDrawer';
import { ALL } from './resourceAnalysisData';
import type { FilterKey, ReportData, ResourceFilters, SelectOption } from './resourceAnalysisData';
import {
  bundlePdfsToZip,
  captureReportPdfBlob,
  downloadPdf,
  downloadZip,
  sanitizeFileName,
  sleep,
} from './reportPdf';
import './resourceAnalysis.less';

const withAllOption = (allLabel: string, list: string[]): SelectOption[] =>
  [{ label: allLabel, value: ALL }].concat(list.map((item) => ({ label: item, value: item })));

// antd 4 的 DatePicker 类型与 React JSX 命名空间存在已知兼容差异，保留 any 别名防 TS2786
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const DatePickerAny = DatePicker as any;

/** 等待浏览器完成两帧绘制（React 提交 + ECharts 初始化后的布局已稳定） */
const waitForPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

/** ECharts 默认动画约 1s，导出前等待动画结束，避免截到半程动画 */
const CHART_SETTLE_MS = 1300;
/** 后台采集进度轮询间隔（ms） */
const REFRESH_POLL_INTERVAL_MS = 1500;
const DEFAULT_BANNER_ACK_NOTE = '源端目标暂时无法采集，管理员确认当日沿用旧快照数据';

const dateStamp = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
};

type ExportingType = '' | 'current' | 'tenants';

const EMPTY_REPORT: ReportData = {
  overviewCards: [],
  resourceUsage: { groups: [], resources: [], usageRate: [] },
  detailItems: [],
  unitDetails: [],
};

const ResourceAnalysis: React.FC = () => {
  const { profile } = useContext(CommonStateContext);
  const isAdmin = useMemo(
    () => Boolean(profile?.admin || profile?.roles?.includes('Admin')),
    [profile?.admin, profile?.roles],
  );

  // 受控日期状态：初始展示昨日快照，手动刷新完成后自动切换至今日并无损重拉全量图表
  const [date, setDate] = useState<Moment>(() => moment().subtract(1, 'day'));
  const dateStr = useMemo(() => date.format('YYYY-MM-DD'), [date]);
  const [reloadSeq, setReloadSeq] = useState<number>(0);

  const [filters, setFilters] = useState<ResourceFilters>({
    vendor: ALL,
    region: ALL,
    tenant: ALL,
    system: ALL,
    type: ALL,
  });
  const [report, setReport] = useState<ReportData>(EMPTY_REPORT);
  const [apiFilterOptions, setApiFilterOptions] = useState<Partial<AnalysisFilterOptions>>({});
  const [loading, setLoading] = useState<boolean>(false);

  // PDF 离屏导出相关状态
  const [exporting, setExporting] = useState<ExportingType>('');
  const [exportProgress, setExportProgress] = useState({ done: 0, total: 0 });
  const [exportReport, setExportReport] = useState<ReportData>(EMPTY_REPORT);
  const [exportFilterSummary, setExportFilterSummary] = useState<{ label: string; value: string }[]>([]);
  const exportBodyRef = useRef<HTMLDivElement>(null);

  // 手动实时刷新、进度轮询与异常横幅/抽屉状态
  const [refreshStatus, setRefreshStatus] = useState<AnalysisRefreshStatusData | null>(null);
  const [liveJobStatus, setLiveJobStatus] = useState<AnalysisRefreshStatusData | null>(null);
  const [todayActiveIssueCount, setTodayActiveIssueCount] = useState<number>(0);
  const [todayStatusLoaded, setTodayStatusLoaded] = useState<boolean>(false);
  const [activeIssuesPreview, setActiveIssuesPreview] = useState<AnalysisSyncIssueItem[]>([]);
  const [triggering, setTriggering] = useState<boolean>(false);

  const [drawerVisible, setDrawerVisible] = useState<boolean>(false);
  const [drawerInitialView, setDrawerInitialView] = useState<SyncIssuesViewMode>('active');
  const [drawerRefreshSeq, setDrawerRefreshSeq] = useState<number>(0);

  const [bannerAckVisible, setBannerAckVisible] = useState<boolean>(false);
  const [bannerAckNote, setBannerAckNote] = useState<string>(DEFAULT_BANNER_ACK_NOTE);
  const [bannerAckLoading, setBannerAckLoading] = useState<boolean>(false);

  const mountedRef = useRef<boolean>(true);
  const pollTimerRef = useRef<number | null>(null);
  const pollingActiveRef = useRef<boolean>(false);
  const pollFailCountRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pollingActiveRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const query = useMemo(
    () => ({
      date: dateStr,
      vendor: filters.vendor || undefined,
      region: filters.region || undefined,
      tenant: filters.tenant || undefined,
      busigroup: filters.system || undefined,
      assetType: filters.type || undefined,
    }),
    [dateStr, filters],
  );

  // 拉取四大核心统计接口（支持切换条件及同日刷新后通过 reloadSeq 无损重拉）
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      getAnalysisOverview(query),
      getAnalysisResourceUsage(query),
      getAnalysisDetail(query),
      getAnalysisUnitDetail(query),
    ])
      .then(([overviewCards, resourceUsage, detailItems, unitDetails]) => {
        if (!cancelled) setReport({ overviewCards, resourceUsage, detailItems, unitDetails });
      })
      .catch(() => {
        if (!cancelled) setReport(EMPTY_REPORT);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, reloadSeq]);

  // 顶部筛选栏下拉选项：随日期、云平台与手动刷新完成重拉
  useEffect(() => {
    let cancelled = false;
    getAnalysisFilters({
      date: dateStr,
      vendor: filters.vendor || undefined,
    })
      .then((opts) => {
        if (!cancelled) setApiFilterOptions(opts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dateStr, filters.vendor, reloadSeq]);

  /** 刷新完成统一收尾回调：自动切至今日、重拉全量报表与异常明细，并按结果精准提示 */
  const handleRefreshJobFinished = useCallback(async (latestStatus?: AnalysisRefreshStatusData) => {
    pollingActiveRef.current = false;
    pollFailCountRef.current = 0;
    clearPollTimer();

    const targetToday = latestStatus?.today || moment().format('YYYY-MM-DD');
    let finalTodayStatus = latestStatus;
    try {
      finalTodayStatus = await getAnalysisRefreshStatus({ date: targetToday });
    } catch {
      // 若瞬时失败则使用轮询最后一帧状态兜底
    }
    if (!mountedRef.current) return;

    setLiveJobStatus(null);
    if (finalTodayStatus) {
      setRefreshStatus(finalTodayStatus);
      setTodayActiveIssueCount(finalTodayStatus.daySummary.activeIssueCount);
      setTodayStatusLoaded(true);
    }

    // 强制将受控日期选择器跳转至今日，并递增 reloadSeq 重拉筛选栏、四大图表与抽屉列表
    setDate(moment(targetToday, 'YYYY-MM-DD'));
    setReloadSeq((seq) => seq + 1);
    setDrawerRefreshSeq((seq) => seq + 1);

    const remainingActive = finalTodayStatus?.daySummary?.activeIssueCount ?? 0;
    if (remainingActive > 0) {
      message.warning('同步已完成部分更新，仍有未恢复的异常项（正沿用旧数据），请核查处理');
    } else {
      message.success('最新资源数据同步完成');
    }
  }, [clearPollTimer]);

  /** 链式 1500ms 轮询后台同步任务实时进度 */
  const scheduleStatusPoll = useCallback(() => {
    clearPollTimer();
    if (!mountedRef.current || !pollingActiveRef.current) return;

    pollTimerRef.current = window.setTimeout(async () => {
      if (!mountedRef.current || !pollingActiveRef.current) return;
      try {
        const st = await getAnalysisRefreshStatus();
        if (!mountedRef.current || !pollingActiveRef.current) return;
        pollFailCountRef.current = 0;

        if (st.running) {
          setLiveJobStatus(st);
          setTodayActiveIssueCount(st.daySummary.activeIssueCount);
          setTodayStatusLoaded(true);
          scheduleStatusPoll();
        } else {
          await handleRefreshJobFinished(st);
        }
      } catch {
        if (!mountedRef.current || !pollingActiveRef.current) return;
        pollFailCountRef.current += 1;
        if (pollFailCountRef.current <= 5) {
          scheduleStatusPoll();
        } else {
          pollingActiveRef.current = false;
          setLiveJobStatus(null);
        }
      }
    }, REFRESH_POLL_INTERVAL_MS);
  }, [clearPollTimer, handleRefreshJobFinished]);

  const startPollingIfNeeded = useCallback(
    (initialJobStatus?: AnalysisRefreshStatusData) => {
      if (initialJobStatus) {
        setLiveJobStatus(initialJobStatus);
      }
      if (!pollingActiveRef.current) {
        pollingActiveRef.current = true;
        pollFailCountRef.current = 0;
        scheduleStatusPoll();
      }
    },
    [scheduleStatusPoll],
  );

  // 拉取当前所选日期的同步健康摘要与未修复活跃异常简要列表
  const loadDateSyncSummary = useCallback(
    async (targetDate: string) => {
      try {
        const st = await getAnalysisRefreshStatus({ date: targetDate });
        if (!mountedRef.current) return;
        setRefreshStatus(st);

        const resolvedToday = st.today || moment().format('YYYY-MM-DD');
        const targetIsToday = st.isToday || targetDate === resolvedToday;
        if (targetIsToday) {
          setTodayActiveIssueCount(st.daySummary.activeIssueCount);
          setTodayStatusLoaded(true);
        } else {
          getAnalysisRefreshStatus({ date: resolvedToday })
            .then((todaySt) => {
              if (!mountedRef.current) return;
              setTodayActiveIssueCount(todaySt.daySummary.activeIssueCount);
              setTodayStatusLoaded(true);
            })
            .catch(() => {});
        }

        if (st.running) {
          startPollingIfNeeded(st);
        }

        if (st.daySummary.activeIssueCount > 0) {
          if (Array.isArray(st.activeIssues) && st.activeIssues.length > 0) {
            setActiveIssuesPreview(st.activeIssues);
          } else {
            const list = await getAnalysisSyncIssues({ date: targetDate, status: 'active' });
            if (mountedRef.current) {
              setActiveIssuesPreview(list);
            }
          }
        } else {
          setActiveIssuesPreview([]);
        }
      } catch {
        // 状态接口在未升级后端或离线时静默降级，不影响既有报表浏览
      }
    },
    [startPollingIfNeeded],
  );

  useEffect(() => {
    loadDateSyncSummary(dateStr);
  }, [dateStr, reloadSeq, loadDateSyncSummary]);

  /** 5 分钟智能冷却友好提示（message.info，不弹红错） */
  const showCooldownFriendlyInfo = useCallback(
    (remainSec: number, serverMsg?: string, summary?: AnalysisRefreshDaySummary) => {
      const effectiveSummary = summary || refreshStatus?.daySummary;
      const latestSyncTs = Math.max(
        effectiveSummary?.huaweiLastUpdatedAt || 0,
        effectiveSummary?.ctyunLastUpdatedAt || 0,
      );
      const lastSyncClock = latestSyncTs > 0 ? formatSyncTimestamp(latestSyncTs, 'HH:mm:ss') : '';
      const waitLabel = remainSec > 0 ? `${remainSec} 秒` : '片刻';

      if (lastSyncClock && remainSec > 0) {
        message.info(`数据刚于 ${lastSyncClock} 完成同步，请等待 ${waitLabel}后再试`);
      } else if (serverMsg) {
        message.info(serverMsg);
      } else {
        message.info(`数据刚完成同步，处于 5 分钟冷却保护期，请等待 ${waitLabel}后再试`);
      }
    },
    [refreshStatus?.daySummary],
  );

  const isRefreshing = Boolean(triggering || liveJobStatus?.running || refreshStatus?.running);

  /** 触发手动刷新（支持整云、单云、仅未修复失败项、指定单租户） */
  const handleTriggerRefresh = useCallback(
    async (payload: TriggerAnalysisRefreshPayload, actionLabel = '更新最新数据') => {
      if (triggering || pollingActiveRef.current) {
        message.info('同步任务正在运行中，请稍候…');
        return;
      }
      setTriggering(true);
      try {
        const res = await triggerAnalysisRefresh(payload);
        if (!mountedRef.current) return;

        if (!res.running && !res.alreadyRunning && (res.cooldownRemainingSec || 0) > 0) {
          showCooldownFriendlyInfo(res.cooldownRemainingSec || 0, res.msg, res.daySummary);
          return;
        }

        if (res.running || res.alreadyRunning) {
          if (res.alreadyRunning) {
            message.info('已有同步任务在途，正在实时跟踪同步进度…');
          } else {
            message.info(`已启动${actionLabel}，正在同步最新资源数据…`);
          }
          startPollingIfNeeded(res);
        } else {
          await handleRefreshJobFinished(res);
        }
      } catch (err: any) {
        if (!mountedRef.current) return;
        if (err instanceof AnalysisApiError && err.isCooldown) {
          showCooldownFriendlyInfo(
            err.cooldownRemainingSec,
            err.message,
            err.payload?.daySummary || refreshStatus?.daySummary,
          );
          return;
        }
        message.error(err?.message || '触发数据同步失败，请稍后重试');
      } finally {
        if (mountedRef.current) {
          setTriggering(false);
        }
      }
    },
    [
      triggering,
      showCooldownFriendlyInfo,
      startPollingIfNeeded,
      handleRefreshJobFinished,
      refreshStatus?.daySummary,
    ],
  );

  const openSyncDrawer = useCallback((mode: SyncIssuesViewMode) => {
    setDrawerInitialView(mode);
    setDrawerVisible(true);
  }, []);

  const handleAckSuccess = useCallback(() => {
    loadDateSyncSummary(dateStr);
    setDrawerRefreshSeq((seq) => seq + 1);
  }, [dateStr, loadDateSyncSummary]);

  const handleConfirmBannerAckAll = async () => {
    setBannerAckLoading(true);
    try {
      const note = bannerAckNote.trim() || DEFAULT_BANNER_ACK_NOTE;
      await ackAnalysisSyncIssues({
        date: dateStr,
        ackAllActive: true,
        note,
      });
      message.success('已人工确认当日未修复异常项（暂沿用旧快照数据）');
      setBannerAckVisible(false);
      handleAckSuccess();
    } catch (err: any) {
      message.error(err?.message || '人工确认操作失败');
    } finally {
      setBannerAckLoading(false);
    }
  };

  const options = useMemo(
    () => ({
      vendor: withAllOption(
        '全部云平台',
        apiFilterOptions.vendor && apiFilterOptions.vendor.length > 0 ? apiFilterOptions.vendor : ['华为云', '天翼云'],
      ),
      region: withAllOption('全部区域', apiFilterOptions.region ?? []),
      tenant: withAllOption('全部租户', apiFilterOptions.tenant ?? []),
      system: withAllOption('全部业务系统', apiFilterOptions.system ?? []),
      type: withAllOption('全部资产类型', apiFilterOptions.type ?? []),
    }),
    [apiFilterOptions],
  );

  const filterItems: { key: FilterKey; label: string; options: SelectOption[] }[] = [
    { key: 'vendor', label: '云平台', options: options.vendor },
    { key: 'region', label: '区域', options: options.region },
    { key: 'tenant', label: '租户', options: options.tenant },
    { key: 'system', label: '业务系统', options: options.system },
    { key: 'type', label: '资产类型', options: options.type },
  ];

  const handleFilterChange = (key: FilterKey) => (value: string) => {
    setFilters((prev) => (key === 'vendor' ? { ...prev, vendor: value, tenant: ALL } : { ...prev, [key]: value }));
  };

  const filterSummary = useMemo(
    () => [
      { label: '日期', value: dateStr },
      { label: '云平台', value: filters.vendor || '全部' },
      { label: '区域', value: filters.region || '全部' },
      { label: '租户', value: filters.tenant || '全部' },
      { label: '业务系统', value: filters.system || '全部' },
      { label: '资产类型', value: filters.type || '全部' },
    ],
    [dateStr, filters],
  );

  const hasData =
    report.overviewCards.length > 0 || report.detailItems.length > 0 || report.unitDetails.length > 0;

  const daySummary = refreshStatus?.daySummary;
  const activeIssueCount = daySummary?.activeIssueCount ?? 0;
  const ackedIssueCount = daySummary?.ackedIssueCount ?? 0;
  const resolvedTodayStr = refreshStatus?.today || moment().format('YYYY-MM-DD');
  const isToday = refreshStatus ? Boolean(refreshStatus.isToday || dateStr === resolvedTodayStr) : dateStr === resolvedTodayStr;

  // 实时进度汇总：done = (hw.done||0) + (ct.done||0) / total = (hw.total||0) + (ct.total||0)
  const activeJob = liveJobStatus?.currentJob || refreshStatus?.currentJob;
  const progressDone = (activeJob?.huawei?.done || 0) + (activeJob?.ctyun?.done || 0);
  const progressTotal = (activeJob?.huawei?.total || 0) + (activeJob?.ctyun?.total || 0);
  const refreshButtonLabel = isRefreshing
    ? progressTotal > 0
      ? `同步中 (${progressDone}/${progressTotal})…`
      : '同步中…'
    : '更新最新数据';

  /** 导出当前页 PDF（实际执行体） */
  const executeExportCurrent = async () => {
    setExporting('current');
    const hide = message.loading('正在生成 PDF，请稍候…', 0);
    try {
      setExportReport(report);
      setExportFilterSummary(filterSummary);
      await waitForPaint();
      await sleep(CHART_SETTLE_MS);
      if (!exportBodyRef.current) throw new Error('导出容器未就绪');
      const blob = await captureReportPdfBlob(exportBodyRef.current);
      downloadPdf(blob, `资源分析报告_${dateStamp()}.pdf`);
      message.success('当前页 PDF 已导出');
    } catch (error) {
      console.error(error);
      message.error('PDF 导出失败，请重试');
    } finally {
      hide();
      setExportReport(EMPTY_REPORT);
      setExportFilterSummary([]);
      setExporting('');
    }
  };

  /** 按租户批量导出 PDF 并打包 zip（实际执行体） */
  const executeExportByTenant = async () => {
    const unitNames = Array.from(new Set(report.unitDetails.map((item) => item.name)));
    setExporting('tenants');
    setExportProgress({ done: 0, total: unitNames.length });
    message.loading({ content: `正在导出租户报告（0/${unitNames.length}）…`, key: 'tenant-export', duration: 0 });
    try {
      const files: { name: string; blob: Blob }[] = [];
      for (let i = 0; i < unitNames.length; i += 1) {
        const unitName = unitNames[i];
        const tenantQuery = { ...query, tenant: unitName };
        const [overviewCards, resourceUsage, detailItems, unitDetails] = await Promise.all([
          getAnalysisOverview(tenantQuery),
          getAnalysisResourceUsage(tenantQuery),
          getAnalysisDetail(tenantQuery),
          getAnalysisUnitDetail(tenantQuery),
        ]);
        const tenantReport: ReportData = {
          overviewCards,
          resourceUsage,
          detailItems,
          unitDetails,
        };
        setExportReport(tenantReport);
        setExportFilterSummary(filterSummary.map((item) => (item.label === '租户' ? { ...item, value: unitName } : item)));
        await waitForPaint();
        await sleep(CHART_SETTLE_MS);
        if (!exportBodyRef.current) throw new Error('导出容器未就绪');

        const blob = await captureReportPdfBlob(exportBodyRef.current);
        files.push({ name: sanitizeFileName(`资源分析报告_${unitName}.pdf`), blob });
        setExportProgress({ done: i + 1, total: unitNames.length });
        message.loading({
          content: `正在导出租户报告（${i + 1}/${unitNames.length}）：${unitName}`,
          key: 'tenant-export',
          duration: 0,
        });
      }

      const folderName = `租户资源分析报告_${dateStamp()}`;
      const zipBlob = await bundlePdfsToZip(folderName, files);
      downloadZip(zipBlob, `${folderName}.zip`);
      message.success({ content: `已导出 ${unitNames.length} 个租户的 PDF（打包为 zip）`, key: 'tenant-export' });
    } catch (error) {
      console.error(error);
      message.error({ content: '租户 PDF 批量导出失败，请重试', key: 'tenant-export' });
    } finally {
      setExportReport(EMPTY_REPORT);
      setExportFilterSummary([]);
      setExportProgress({ done: 0, total: 0 });
      setExporting('');
    }
  };

  /** 未确认中间态导出 PDF 二次把关（Human-in-the-Loop） */
  const guardPdfExportWithConfirm = (doExport: () => Promise<void>) => {
    if (activeIssueCount > 0) {
      Modal.confirm({
        title: '存在未恢复的同步异常',
        icon: <ExclamationCircleOutlined />,
        content: `当前报表包含 ${activeIssueCount} 项拉取失败且尚未人工确认的旧快照数据，是否确定继续导出 PDF？`,
        okText: '继续导出',
        cancelText: '先去处理',
        onOk: () => doExport(),
        onCancel: () => openSyncDrawer('active'),
      });
      return;
    }
    doExport();
  };

  const handleExportCurrent = () => {
    if (!hasData) {
      message.warning('当前没有可导出的数据');
      return;
    }
    guardPdfExportWithConfirm(executeExportCurrent);
  };

  const handleExportByTenant = () => {
    if (report.unitDetails.length === 0) {
      message.warning('当前没有可导出的数据');
      return;
    }
    guardPdfExportWithConfirm(executeExportByTenant);
  };

  const exportDisabled = exporting !== '' || loading || !hasData;

  // 管理员顶栏「更新最新数据」下拉菜单
  const refreshMenu = (
    <Menu
      onClick={({ key }) => {
        if (key === 'all') {
          handleTriggerRefresh({ scope: 'all', vendor: 'all' }, '刷新全部云平台（华为云 + 天翼云）');
        } else if (key === 'huawei') {
          handleTriggerRefresh({ scope: 'all', vendor: 'huawei' }, '仅刷新华为云');
        } else if (key === 'ctyun') {
          handleTriggerRefresh({ scope: 'all', vendor: 'ctyun' }, '仅刷新天翼云');
        } else if (key === 'failed_only') {
          handleTriggerRefresh({ scope: 'failed_only', vendor: 'all' }, '仅重试今日未修复失败项');
        }
      }}
    >
      <Menu.Item key="all">刷新全部云平台（华为云 + 天翼云）</Menu.Item>
      <Menu.Item key="huawei">仅刷新华为云</Menu.Item>
      <Menu.Item key="ctyun">仅刷新天翼云</Menu.Item>
      <Menu.Divider />
      <Menu.Item
        key="failed_only"
        disabled={todayStatusLoaded && todayActiveIssueCount === 0}
        className={todayActiveIssueCount > 0 ? 'refresh-menu-item--highlight' : undefined}
      >
        {todayActiveIssueCount > 0
          ? `仅重试今日未修复失败项（${todayActiveIssueCount} 项待恢复）`
          : '仅重试今日未修复失败项'}
      </Menu.Item>
    </Menu>
  );

  const handlePrimaryRefreshClick = () => {
    const selectedVendor = normalizeAnalysisVendorCode(filters.vendor);
    const label =
      selectedVendor === 'all'
        ? '刷新全部云平台（华为云 + 天翼云）'
        : `仅刷新${formatAnalysisVendorLabel(selectedVendor)}`;
    handleTriggerRefresh({ scope: 'all', vendor: selectedVendor }, label);
  };

  // 组装横幅中展示的前 1~3 个失败单位/池名称摘要
  const failedTargetsPreviewText = useMemo(() => {
    if (activeIssuesPreview.length === 0) return '';
    const topItems = activeIssuesPreview.slice(0, 3).map((item) => {
      const vLabel = formatAnalysisVendorLabel(item.cloudVendor);
      const tName = item.targetName || item.targetId || '未知对象';
      return `${vLabel} · ${tName}`;
    });
    const suffix = activeIssuesPreview.length > 3 ? ` 等 ${activeIssuesPreview.length} 项` : '';
    const fallbackDates = Array.from(
      new Set(activeIssuesPreview.map((item) => item.fallbackDate).filter(Boolean)),
    );
    const fallbackNote = fallbackDates.length > 0 ? `（垫底快照：${fallbackDates.slice(0, 2).join('、')}）` : '';
    return `涉及对象：${topItems.join('、')}${suffix}${fallbackNote}`;
  }, [activeIssuesPreview]);

  const syncHistoryTooltip = useMemo(() => {
    if (activeIssueCount > 0) {
      return `当前日期存在 ${activeIssueCount} 项未修复同步异常，点击查看明细`;
    }
    const hwTime = formatSyncTimestamp(daySummary?.huaweiLastUpdatedAt);
    const ctTime = formatSyncTimestamp(daySummary?.ctyunLastUpdatedAt);
    return `华为云最后同步：${hwTime} | 天翼云最后同步：${ctTime}`;
  }, [activeIssueCount, daySummary?.huaweiLastUpdatedAt, daySummary?.ctyunLastUpdatedAt]);

  return (
    <PageLayout icon={<FundProjectionScreenOutlined />} title={'资源分析'}>
      <div className="resource-analysis">
        <Spin spinning={loading}>
          <div className="resource-analysis-body">
            <section className="resource-analysis-filters">
              <div className="filter-item">
                <label htmlFor="resource-analysis-date">日期</label>
                <DatePickerAny
                  id="resource-analysis-date"
                  allowClear={false}
                  value={date}
                  onChange={(value: any) => value && setDate(value as Moment)}
                />
              </div>
              {filterItems.map((item) => (
                <div className="filter-item" key={item.key}>
                  <label htmlFor={`resource-analysis-${item.key}`}>{item.label}</label>
                  <Select
                    id={`resource-analysis-${item.key}`}
                    value={filters[item.key]}
                    options={item.options}
                    onChange={handleFilterChange(item.key)}
                  />
                </div>
              ))}
              <div className="export-actions">
                {isAdmin && (
                  <Dropdown.Button
                    className="manual-refresh-dropdown-btn"
                    overlay={refreshMenu}
                    onClick={handlePrimaryRefreshClick}
                    loading={isRefreshing}
                    disabled={isRefreshing}
                    trigger={['click']}
                  >
                    {!isRefreshing && <SyncOutlined style={{ marginRight: 6 }} />}
                    {refreshButtonLabel}
                  </Dropdown.Button>
                )}

                <Tooltip title={syncHistoryTooltip}>
                  <Badge count={activeIssueCount} offset={[-2, 2]} style={{ backgroundColor: '#fa8c16' }}>
                    <Button
                      icon={<HistoryOutlined />}
                      onClick={() => openSyncDrawer(activeIssueCount === 0 && ackedIssueCount > 0 ? 'all' : 'active')}
                    >
                      同步记录
                    </Button>
                  </Badge>
                </Tooltip>

                <Button
                  icon={<DownloadOutlined />}
                  onClick={handleExportCurrent}
                  loading={exporting === 'current'}
                  disabled={exportDisabled}
                >
                  导出当前页
                </Button>
                <Button
                  type="primary"
                  icon={<FileZipOutlined />}
                  onClick={handleExportByTenant}
                  loading={exporting === 'tenants'}
                  disabled={exportDisabled}
                >
                  {exporting === 'tenants' && exportProgress.total > 0
                    ? `按租户导出（${exportProgress.done}/${exportProgress.total}）`
                    : '按租户导出'}
                </Button>
              </div>
            </section>

            {activeIssueCount > 0 && (
              <Alert
                type="warning"
                showIcon
                className="sync-issue-alert-banner sync-issue-alert-banner--active"
                message={
                  <div className="sync-issue-banner-content">
                    <span className="sync-issue-banner-main">
                      {`当前日期存在 ${activeIssueCount} 项资源同步未恢复，成功项已更新为最新数据，失败项正沿用旧快照数据。`}
                    </span>
                    {failedTargetsPreviewText && (
                      <span className="sync-issue-banner-targets">{failedTargetsPreviewText}</span>
                    )}
                  </div>
                }
                action={
                  <Space size={8} wrap>
                    <Button size="small" onClick={() => openSyncDrawer('active')}>
                      查看异常明细
                    </Button>
                    {isAdmin && isToday && (
                      <>
                        <Button
                          size="small"
                          type="primary"
                          ghost
                          icon={<SyncOutlined />}
                          loading={isRefreshing}
                          onClick={() =>
                            handleTriggerRefresh({ scope: 'failed_only', vendor: 'all' }, '仅重试今日未修复失败项')
                          }
                        >
                          一键重试失败项
                        </Button>
                        <Button
                          size="small"
                          disabled={isRefreshing}
                          onClick={() => {
                            setBannerAckNote(DEFAULT_BANNER_ACK_NOTE);
                            setBannerAckVisible(true);
                          }}
                        >
                          人工确认暂用旧数据
                        </Button>
                      </>
                    )}
                  </Space>
                }
              />
            )}

            {activeIssueCount === 0 && ackedIssueCount > 0 && (
              <Alert
                type="info"
                showIcon
                className="sync-issue-alert-banner sync-issue-alert-banner--acked"
                message={`当日含 ${ackedIssueCount} 项沿用旧快照数据（已由管理员人工确认）`}
                action={
                  <Button size="small" type="link" onClick={() => openSyncDrawer('all')}>
                    查看明细
                  </Button>
                }
              />
            )}

            <ReportBody
              overviewCards={report.overviewCards}
              resourceUsage={report.resourceUsage}
              detailItems={report.detailItems}
              unitDetails={report.unitDetails}
            />
          </div>
        </Spin>
      </div>

      <ReportExportHost report={exportReport} bodyRef={exportBodyRef} filterSummary={exportFilterSummary} />

      <SyncIssuesDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        dateStr={dateStr}
        isToday={isToday}
        isAdmin={isAdmin}
        refreshStatus={
          liveJobStatus?.running
            ? {
                ...(refreshStatus || liveJobStatus),
                running: true,
                currentJob: liveJobStatus.currentJob,
              }
            : refreshStatus
        }
        isRefreshing={isRefreshing}
        initialViewMode={drawerInitialView}
        refreshSeq={drawerRefreshSeq}
        onTriggerRefresh={handleTriggerRefresh}
        onAckSuccess={handleAckSuccess}
      />

      <Modal
        title="人工确认暂用旧数据"
        visible={bannerAckVisible}
        onCancel={() => !bannerAckLoading && setBannerAckVisible(false)}
        onOk={handleConfirmBannerAckAll}
        confirmLoading={bannerAckLoading}
        okText="确认暂用旧数据"
        cancelText="取消"
        destroyOnClose
      >
        <p style={{ marginBottom: 8, color: '#4e5d73' }}>
          {`确认将当日 ${activeIssueCount} 项未恢复的采集异常标记为「已人工确认」？确认后报表将继续以垫底旧快照展示并解除导出提醒；后续若源端恢复，仍可随时在「同步记录」中重新拉取。`}
        </p>
        <Input.TextArea
          rows={3}
          maxLength={200}
          value={bannerAckNote}
          onChange={(e) => setBannerAckNote(e.target.value)}
          placeholder="请输入人工确认说明备注（如：源端租户账号维护停用，确认今日沿用旧快照）"
        />
      </Modal>
    </PageLayout>
  );
};

export default ResourceAnalysis;
