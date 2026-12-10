import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Drawer, Empty, Input, message, Modal, Radio, Select, Space, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/lib/table';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  ReloadOutlined,
  SyncOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import moment from 'moment';
import {
  ackAnalysisSyncIssues,
  formatAnalysisVendorLabel,
  getAnalysisSyncIssues,
  normalizeAnalysisVendorCode,
} from '@/services/sxxc/healthReport';
import type {
  AnalysisRefreshStatusData,
  AnalysisSyncIssueItem,
  TriggerAnalysisRefreshPayload,
} from '@/services/sxxc/healthReport';

export type SyncIssuesViewMode = 'active' | 'all';

export interface SyncIssuesDrawerProps {
  visible: boolean;
  onClose: () => void;
  /** 当前所选报表日期 YYYY-MM-DD */
  dateStr: string;
  /** 当前所选日期是否为服务端东八区今日 */
  isToday: boolean;
  /** 当前用户是否具备 Admin 管理员角色 */
  isAdmin: boolean;
  /** 当前所选日期的同步状态与健康摘要 */
  refreshStatus: AnalysisRefreshStatusData | null;
  /** 是否正处于后台同步运行中 */
  isRefreshing: boolean;
  /** 打开抽屉时定位的初始视图 */
  initialViewMode?: SyncIssuesViewMode;
  /** 外部状态变更递增计数器，驱动抽屉自动重拉最新异常列表 */
  refreshSeq: number;
  /** 触发手动刷新（支持单户点名重试、资源池单云刷新、仅失败项重试） */
  onTriggerRefresh: (payload: TriggerAnalysisRefreshPayload, label?: string) => void;
  /** 人工确认成功后的回调，通知主页面刷新横幅与状态 */
  onAckSuccess: () => void;
}

/** 兼容秒级/毫秒级 Unix 时间戳格式化 */
export const formatSyncTimestamp = (ts?: number, fmt = 'YYYY-MM-DD HH:mm:ss'): string => {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '暂无记录';
  const m = ts >= 1e11 ? moment(ts) : moment.unix(ts);
  return m.isValid() ? m.format(fmt) : '暂无记录';
};

interface AckModalTarget {
  ackAllActive: boolean;
  issue?: AnalysisSyncIssueItem;
}

const DEFAULT_ACK_NOTE = '源端目标暂时无法采集，管理员确认当日沿用旧快照数据';

const SyncIssuesDrawer: React.FC<SyncIssuesDrawerProps> = ({
  visible,
  onClose,
  dateStr,
  isToday,
  isAdmin,
  refreshStatus,
  isRefreshing,
  initialViewMode = 'active',
  refreshSeq,
  onTriggerRefresh,
  onAckSuccess,
}) => {
  const [viewMode, setViewMode] = useState<SyncIssuesViewMode>(initialViewMode);
  const [vendorFilter, setVendorFilter] = useState<string>('');
  const [issues, setIssues] = useState<AnalysisSyncIssueItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const [ackTarget, setAckTarget] = useState<AckModalTarget | null>(null);
  const [ackNote, setAckNote] = useState<string>(DEFAULT_ACK_NOTE);
  const [acking, setAcking] = useState<boolean>(false);

  // 每次打开抽屉时按外部指定的初始视图定位
  useEffect(() => {
    if (visible) {
      setViewMode(initialViewMode);
    }
  }, [visible, initialViewMode]);

  const loadIssues = useCallback(() => {
    if (!visible || !dateStr) return;
    setLoading(true);
    getAnalysisSyncIssues({
      date: dateStr,
      status: viewMode,
      vendor: vendorFilter || undefined,
    })
      .then((list) => {
        setIssues(list);
      })
      .catch((err: any) => {
        message.error(err?.message || '获取同步异常记录失败');
        setIssues([]);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [visible, dateStr, viewMode, vendorFilter]);

  useEffect(() => {
    loadIssues();
  }, [loadIssues, refreshSeq]);

  const daySummary = refreshStatus?.daySummary;
  const activeCount = daySummary?.activeIssueCount ?? 0;
  const ackedCount = daySummary?.ackedIssueCount ?? 0;
  const resolvedCount = daySummary?.resolvedIssueCount ?? 0;
  const totalSummaryCount = activeCount + ackedCount + resolvedCount;
  const allTabCount = viewMode === 'all' && !vendorFilter ? Math.max(totalSummaryCount, issues.length) : totalSummaryCount;

  const hwJob = refreshStatus?.currentJob?.huawei;
  const ctJob = refreshStatus?.currentJob?.ctyun;

  const openAckDialog = (target: AckModalTarget) => {
    setAckTarget(target);
    setAckNote(DEFAULT_ACK_NOTE);
  };

  const handleConfirmAck = async () => {
    if (!ackTarget) return;
    setAcking(true);
    try {
      const note = ackNote.trim() || DEFAULT_ACK_NOTE;
      if (ackTarget.ackAllActive) {
        await ackAnalysisSyncIssues({
          date: dateStr,
          ackAllActive: true,
          note,
        });
        message.success('已人工确认当日全部未修复异常项（暂沿用旧快照数据）');
      } else if (ackTarget.issue) {
        await ackAnalysisSyncIssues({
          date: dateStr,
          ids: [ackTarget.issue.id],
          ackAllActive: false,
          note,
        });
        message.success(`已确认「${ackTarget.issue.targetName || ackTarget.issue.targetId}」暂沿用旧快照数据`);
      }
      setAckTarget(null);
      loadIssues();
      onAckSuccess();
    } catch (err: any) {
      message.error(err?.message || '人工确认操作失败');
    } finally {
      setAcking(false);
    }
  };

  const columns = useMemo<ColumnsType<AnalysisSyncIssueItem>>(() => {
    const baseCols: ColumnsType<AnalysisSyncIssueItem> = [
      {
        title: '云平台',
        dataIndex: 'cloudVendor',
        key: 'cloudVendor',
        width: 88,
        render: (vendor: string) => {
          const code = normalizeAnalysisVendorCode(vendor);
          if (code === 'huawei') return <Tag color="blue">华为云</Tag>;
          if (code === 'ctyun') return <Tag color="cyan">天翼云</Tag>;
          return <Tag>{formatAnalysisVendorLabel(vendor)}</Tag>;
        },
      },
      {
        title: '同步对象',
        dataIndex: 'targetName',
        key: 'targetName',
        width: 175,
        render: (_: string, row: AnalysisSyncIssueItem) => {
          const primaryName = row.targetName || row.targetId || '--';
          const subLabel = row.targetType === 'pool' ? '资源池分母' : row.targetId || '租户分子';
          return (
            <div className="sync-target-cell">
              <div className="sync-target-name" title={primaryName}>
                {primaryName}
              </div>
              <div className="sync-target-sub" title={subLabel}>
                {subLabel}
              </div>
            </div>
          );
        },
      },
      {
        title: '当前状态',
        dataIndex: 'status',
        key: 'status',
        width: 132,
        render: (status: string) => {
          if (status === 'resolved') {
            return <Tag color="success">已修复</Tag>;
          }
          if (status === 'acked') {
            return <Tag color="default">已确认(沿用旧数据)</Tag>;
          }
          return <Tag color="warning">未修复</Tag>;
        },
      },
      {
        title: '数据兜底口径',
        dataIndex: 'fallbackDate',
        key: 'fallbackDate',
        width: 138,
        render: (_: string, row: AnalysisSyncIssueItem) => {
          if (row.status === 'resolved') {
            return <span className="sync-fallback-badge sync-fallback-badge--resolved">已更新当日新数据</span>;
          }
          return (
            <span className="sync-fallback-badge sync-fallback-badge--old">
              {`沿用 ${row.fallbackDate || '历史'} 旧快照`}
            </span>
          );
        },
      },
      {
        title: '失败与恢复时间线',
        key: 'timeline',
        width: 196,
        render: (_: unknown, row: AnalysisSyncIssueItem) => (
          <div className="sync-timeline-cell">
            <div className="sync-timeline-row">
              <span>首次：{formatSyncTimestamp(row.firstFailedAt, 'HH:mm:ss')}</span>
            </div>
            <div className="sync-timeline-row">
              <span>最近：{formatSyncTimestamp(row.lastFailedAt, 'HH:mm:ss')}</span>
              <span className="sync-retry-pill">{`重试 ${row.retryCount || 1} 次`}</span>
            </div>
            {row.status === 'resolved' && (
              <div className="sync-timeline-row sync-timeline-row--resolved">
                {`恢复于 ${formatSyncTimestamp(row.resolvedAt, 'HH:mm:ss')}`}
                {row.resolvedBy ? ` (${row.resolvedBy})` : ''}
              </div>
            )}
            {row.status === 'acked' && (
              <div className="sync-timeline-row sync-timeline-row--acked">
                <div>{`由 ${row.ackedBy || '管理员'} 确认`}</div>
                {row.ackNote && (
                  <Tooltip title={row.ackNote}>
                    <div className="sync-ack-note">{`备注：${row.ackNote}`}</div>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
        ),
      },
      {
        title: '失败原因摘要',
        dataIndex: 'errorMessage',
        key: 'errorMessage',
        render: (_: string, row: AnalysisSyncIssueItem) => {
          const summary = row.errorMessage || '采集请求异常（详情已脱敏）';
          const fullText = row.errorCode ? `[${row.errorCode}] ${summary}` : summary;
          return (
            <Tooltip title={fullText}>
              <div className="sync-error-summary">
                {row.errorCode && <span className="sync-error-code">[{row.errorCode}]</span>}
                <span>{summary}</span>
              </div>
            </Tooltip>
          );
        },
      },
    ];

    if (isAdmin && isToday) {
      baseCols.push({
        title: '操作',
        key: 'actions',
        width: 118,
        render: (_: unknown, row: AnalysisSyncIssueItem) => {
          if (row.status !== 'active' && row.status !== 'acked') {
            return <span className="sync-action-muted">--</span>;
          }
          const vendorCode = normalizeAnalysisVendorCode(row.cloudVendor);
          const isPool = row.targetType === 'pool';

          return (
            <div className="sync-row-actions">
              {!isPool && (
                <Button
                  type="link"
                  size="small"
                  disabled={isRefreshing || !row.targetId}
                  onClick={() =>
                    onTriggerRefresh(
                      {
                        scope: 'tenants',
                        vendor: vendorCode === 'all' ? row.cloudVendor : vendorCode,
                        tenantIds: [row.targetId],
                        includePools: false,
                      },
                      `重试租户「${row.targetName || row.targetId}」`,
                    )
                  }
                >
                  重试此户
                </Button>
              )}
              {isPool && (
                <Button
                  type="link"
                  size="small"
                  disabled={isRefreshing}
                  onClick={() =>
                    onTriggerRefresh(
                      {
                        scope: 'all',
                        vendor: vendorCode === 'all' ? row.cloudVendor : vendorCode,
                        includePools: true,
                      },
                      `重试${formatAnalysisVendorLabel(row.cloudVendor)}资源池`,
                    )
                  }
                >
                  重试资源池
                </Button>
              )}
              {row.status === 'active' && (
                <Button
                  type="link"
                  size="small"
                  disabled={isRefreshing}
                  onClick={() => openAckDialog({ ackAllActive: false, issue: row })}
                >
                  确认知情
                </Button>
              )}
            </div>
          );
        },
      });
    }

    return baseCols;
  }, [isAdmin, isToday, isRefreshing, onTriggerRefresh]);

  return (
    <>
      <Drawer
        title={
          <div className="sync-drawer-title">
            <span>多云资源同步状态与异常记录</span>
            <Tag color={isToday ? 'blue' : 'default'}>{`${dateStr}${isToday ? '（今日）' : '（历史快照）'}`}</Tag>
          </div>
        }
        placement="right"
        width={880}
        visible={visible}
        onClose={onClose}
        destroyOnClose={false}
      >
        <div className="sync-drawer-summary">
          <div className="sync-vendor-stat">
            <div className="sync-vendor-stat-head">
              <span className="sync-vendor-dot sync-vendor-dot--huawei" />
              <span className="sync-vendor-name">华为云最后成功同步</span>
              {isRefreshing && hwJob && hwJob.total > 0 && (
                <Tag color="processing">{`${hwJob.done}/${hwJob.total}`}</Tag>
              )}
            </div>
            <div className="sync-vendor-time">{formatSyncTimestamp(daySummary?.huaweiLastUpdatedAt)}</div>
          </div>

          <div className="sync-vendor-stat">
            <div className="sync-vendor-stat-head">
              <span className="sync-vendor-dot sync-vendor-dot--ctyun" />
              <span className="sync-vendor-name">天翼云最后成功同步</span>
              {isRefreshing && ctJob && ctJob.total > 0 && (
                <Tag color="processing">{`${ctJob.done}/${ctJob.total}`}</Tag>
              )}
            </div>
            <div className="sync-vendor-time">{formatSyncTimestamp(daySummary?.ctyunLastUpdatedAt)}</div>
          </div>

          <div className="sync-vendor-stat">
            <div className="sync-vendor-stat-head">
              <span className="sync-vendor-name">当前运行 / 冷却状态</span>
            </div>
            <div className="sync-status-badges">
              {isRefreshing ? (
                <Tag icon={<SyncOutlined spin />} color="processing">
                  后台正在同步最新资源…
                </Tag>
              ) : (daySummary?.cooldownRemainingSec ?? 0) > 0 && activeCount === 0 ? (
                <Tag icon={<ClockCircleOutlined />} color="default">
                  {`全绿冷却保护中（剩余 ${daySummary?.cooldownRemainingSec}s）`}
                </Tag>
              ) : activeCount > 0 ? (
                <Tag icon={<WarningOutlined />} color="warning">
                  {`未修复 ${activeCount} 项（免冷却可随时重试）`}
                </Tag>
              ) : (
                <Tag icon={<CheckCircleOutlined />} color="success">
                  当日无活跃同步异常
                </Tag>
              )}
            </div>
          </div>
        </div>

        <div className="sync-drawer-toolbar">
          <Radio.Group
            value={viewMode}
            buttonStyle="solid"
            onChange={(e) => setViewMode(e.target.value as SyncIssuesViewMode)}
          >
            <Radio.Button value="active">{`未修复活跃项 (${activeCount})`}</Radio.Button>
            <Radio.Button value="all">{`全部记录（含已确认 / 已修复）(${allTabCount})`}</Radio.Button>
          </Radio.Group>

          <Space size={8} wrap>
            <Select
              style={{ width: 132 }}
              value={vendorFilter}
              onChange={(val: string) => setVendorFilter(val)}
              options={[
                { label: '全部云平台', value: '' },
                { label: '华为云', value: 'huawei' },
                { label: '天翼云', value: 'ctyun' },
              ]}
            />
            <Tooltip title="刷新记录列表">
              <Button icon={<ReloadOutlined />} onClick={loadIssues} loading={loading} />
            </Tooltip>
            {isAdmin && isToday && activeCount > 0 && (
              <>
                <Button
                  type="primary"
                  ghost
                  icon={<SyncOutlined />}
                  loading={isRefreshing}
                  onClick={() => onTriggerRefresh({ scope: 'failed_only', vendor: 'all' }, '仅重试未修复失败项')}
                >
                  一键重试失败项
                </Button>
                <Button disabled={isRefreshing} onClick={() => openAckDialog({ ackAllActive: true })}>
                  全部确认知情
                </Button>
              </>
            )}
          </Space>
        </div>

        <Table<AnalysisSyncIssueItem>
          rowKey={(row) => `${row.id || ''}-${row.cloudVendor}-${row.targetType}-${row.targetId}`}
          columns={columns}
          dataSource={issues}
          loading={loading}
          size="small"
          pagination={{
            pageSize: 10,
            hideOnSinglePage: true,
            showTotal: (total) => `共 ${total} 条同步记录`,
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  viewMode === 'active'
                    ? `${dateStr} 暂无未修复的同步异常`
                    : `${dateStr} 全天无任何同步异常记录`
                }
              />
            ),
          }}
        />
      </Drawer>

      <Modal
        title={
          ackTarget?.ackAllActive
            ? '人工确认暂用旧快照数据（当日全部未修复项）'
            : `人工确认知情：${ackTarget?.issue?.targetName || ackTarget?.issue?.targetId || ''}`
        }
        visible={Boolean(ackTarget)}
        onCancel={() => !acking && setAckTarget(null)}
        onOk={handleConfirmAck}
        confirmLoading={acking}
        okText="确认暂用旧数据"
        cancelText="取消"
        destroyOnClose
      >
        <p style={{ marginBottom: 8, color: '#4e5d73' }}>
          确认后该异常将转为「已确认(沿用旧数据)」状态，顶部橙色告警将降级为已确认提示；后续若源端恢复，管理员仍可随时点击重试获取最新数据。
        </p>
        <Input.TextArea
          rows={3}
          maxLength={200}
          value={ackNote}
          onChange={(e) => setAckNote(e.target.value)}
          placeholder="请输入人工确认说明备注（如：源端租户维护停机，确认今日沿用旧快照）"
        />
      </Modal>
    </>
  );
};

export default SyncIssuesDrawer;
