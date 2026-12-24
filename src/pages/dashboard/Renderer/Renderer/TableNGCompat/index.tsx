import React, { useMemo, useRef, useState } from 'react';
import _ from 'lodash';
import { Button, Input, Space, Table } from 'antd';
import { FilterOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnType } from 'antd/es/table';
import { useSize } from 'ahooks';
import { IPanel } from '../../../types';
import {
  getMappedTextObj,
  getSerieTextObj,
} from '../../utils/getCalculatedValuesBySeries';
import localeCompare from '../../utils/localeCompare';

export interface TableNGCellFormatted {
  raw: any;
  text: string;
  numVal: number | null;
  color?: string;
  cellType: 'none' | 'color-text' | 'color-background' | 'gauge';
  min: number;
  max: number;
}

export interface TableNGColumnModel {
  rawName: string;
  displayName: string;
}

export interface TableNGModel {
  columns: TableNGColumnModel[];
  rows: Array<{ __rowKey: string; cells: Record<string, TableNGCellFormatted> }>;
}

interface DataFrame {
  refId: string;
  columns: string[];
  rows: Array<Record<string, any>>;
}

function parseMaybeNumber(val: any): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function extractLastNonNullPoint(dataPoints?: any[]): [any, any] {
  if (!Array.isArray(dataPoints) || dataPoints.length === 0) {
    return [null, null];
  }
  for (let i = dataPoints.length - 1; i >= 0; i -= 1) {
    const pt = dataPoints[i];
    if (Array.isArray(pt) && pt[1] !== null && pt[1] !== undefined) {
      const n = Number(pt[1]);
      return [pt[0], Number.isFinite(n) ? n : pt[1]];
    }
  }
  const last = dataPoints[dataPoints.length - 1];
  return Array.isArray(last) ? [last[0], last[1]] : [null, null];
}

function buildInitialFrames(series: any[], collapseSeriesToLatest: boolean): DataFrame[] {
  if (!Array.isArray(series) || series.length === 0) return [];

  const allRaw = series.every((s) => s?.mode === 'raw');
  if (allRaw) {
    const rows = series.map((s) => ({ ...(s?.metric || {}) }));
    const columns = _.uniq(_.flatMap(rows, (r) => Object.keys(r)));
    return [{ refId: 'rawData', columns, rows }];
  }

  const grouped = _.groupBy(series, (s) => s?.refId || 'A');
  return Object.entries(grouped).map(([refId, subSeries]) => {
    const subRaw = subSeries.every((s) => s?.mode === 'raw');
    if (subRaw) {
      const rows = subSeries.map((s) => ({ ...(s?.metric || {}) }));
      const columns = _.uniq(_.flatMap(rows, (r) => Object.keys(r)));
      return { refId, columns, rows };
    }

    const valueCol = `__value_#${refId}`;
    const metricKeys = _.uniq(_.flatMap(subSeries, (s) => Object.keys(s?.metric || {})));
    const columns = _.union(['__time'], metricKeys, [valueCol]);
    const rows: Array<Record<string, any>> = [];

    subSeries.forEach((item) => {
      if (collapseSeriesToLatest || !Array.isArray(item?.data) || item.data.length <= 1) {
        const [ts, val] = extractLastNonNullPoint(item?.data);
        const row: Record<string, any> = { __time: ts };
        metricKeys.forEach((k) => {
          row[k] = item?.metric?.[k] ?? null;
        });
        row[valueCol] = parseMaybeNumber(val) ?? val;
        rows.push(row);
      } else {
        item.data.forEach((pt: any) => {
          const row: Record<string, any> = { __time: Array.isArray(pt) ? pt[0] : null };
          metricKeys.forEach((k) => {
            row[k] = item?.metric?.[k] ?? null;
          });
          const rawV = Array.isArray(pt) ? pt[1] : null;
          row[valueCol] = parseMaybeNumber(rawV) ?? rawV;
          rows.push(row);
        });
      }
    });

    return { refId, columns, rows };
  });
}

function applyJoinByField(frames: DataFrame[], options: any): DataFrame[] {
  if (frames.length <= 1) return frames;
  const byField: string | undefined =
    options?.byField ||
    _.intersection(...frames.map((f) => f.columns)).find((c) => !c.startsWith('__'));
  if (!byField) return frames;

  const mode = options?.mode === 'inner' ? 'inner' : 'outer';
  // 统计出现超过 1 个 frame 的非主键同名列，按上游规则加 _<frameIdx> 后缀
  const colCount: Record<string, number> = {};
  frames.forEach((f) => {
    f.columns.forEach((c) => {
      if (c !== byField) {
        colCount[c] = (colCount[c] || 0) + 1;
      }
    });
  });

  const colNameFor = (col: string, frameIdx: number) => {
    if (col === byField) return byField;
    return colCount[col] > 1 ? `${col}_${frameIdx}` : col;
  };

  const mergedColumns: string[] = [byField];
  frames.forEach((f, fIdx) => {
    f.columns.forEach((c) => {
      if (c !== byField) {
        const mapped = colNameFor(c, fIdx);
        if (!mergedColumns.includes(mapped)) {
          mergedColumns.push(mapped);
        }
      }
    });
  });

  const keyOrder: string[] = [];
  const frameMaps = frames.map((f) => {
    const m = new Map<string, Record<string, any>>();
    f.rows.forEach((r) => {
      const k = r[byField];
      if (k !== undefined && k !== null) {
        const ks = String(k);
        if (!keyOrder.includes(ks)) keyOrder.push(ks);
        m.set(ks, r);
      }
    });
    return m;
  });

  const targetKeys =
    mode === 'inner'
      ? keyOrder.filter((k) => frameMaps.every((m) => m.has(k)))
      : keyOrder;

  const joinedRows = targetKeys.map((k) => {
    const out: Record<string, any> = {};
    mergedColumns.forEach((c) => {
      out[c] = null;
    });
    frames.forEach((f, fIdx) => {
      const srcRow = frameMaps[fIdx].get(k);
      if (srcRow) {
        out[byField] = srcRow[byField];
        f.columns.forEach((c) => {
          if (c !== byField) {
            out[colNameFor(c, fIdx)] = srcRow[c] ?? null;
          }
        });
      }
    });
    return out;
  });

  return [{ refId: 'joined', columns: mergedColumns, rows: joinedRows }];
}

function findOverrideProps(overrides: any[] | undefined, rawName: string, displayName: string): any {
  if (!Array.isArray(overrides)) return undefined;
  const matched = overrides.find((item) => {
    if (item?.matcher?.id === 'byName') {
      return item.matcher.value === rawName || item.matcher.value === displayName;
    }
    return false;
  });
  return matched?.properties;
}

export function buildTableNGModel(series: any[], values: IPanel): TableNGModel {
  const transformations: any[] = Array.isArray((values as any)?.transformationsNG)
    ? (values as any).transformationsNG.filter((t: any) => t && t.disabled !== true)
    : [];
  const hasJoin = transformations.some((t) => t.id === 'joinByField');
  let frames = buildInitialFrames(series, hasJoin || transformations.length > 0);

  let organizeOpts: any = undefined;
  transformations.forEach((tr) => {
    if (tr.id === 'joinByField') {
      frames = applyJoinByField(frames, tr.options);
    } else if (tr.id === 'organize') {
      organizeOpts = tr.options || {};
    }
  });

  const activeFrame = frames[0];
  if (!activeFrame) {
    return { columns: [], rows: [] };
  }

  let orderedRawCols = activeFrame.columns.slice();
  if (organizeOpts) {
    if (organizeOpts.indexByName && typeof organizeOpts.indexByName === 'object') {
      orderedRawCols.sort((a, b) => {
        const ia = organizeOpts.indexByName[a] ?? Number.MAX_SAFE_INTEGER;
        const ib = organizeOpts.indexByName[b] ?? Number.MAX_SAFE_INTEGER;
        return ia - ib;
      });
    } else if (Array.isArray(organizeOpts.fields) && organizeOpts.fields.length > 0) {
      const rest = orderedRawCols.filter((c) => !organizeOpts.fields.includes(c));
      orderedRawCols = [
        ...organizeOpts.fields.filter((c: string) => orderedRawCols.includes(c)),
        ...rest,
      ];
    }
    if (organizeOpts.excludeByName && typeof organizeOpts.excludeByName === 'object') {
      orderedRawCols = orderedRawCols.filter((c) => !organizeOpts.excludeByName[c]);
    }
  }

  const renameMap: Record<string, string> =
    (organizeOpts?.renameByName && typeof organizeOpts.renameByName === 'object'
      ? organizeOpts.renameByName
      : {}) || {};

  const columns: TableNGColumnModel[] = orderedRawCols.map((rawName) => ({
    rawName,
    displayName: renameMap[rawName] || rawName,
  }));

  const baseOptions = values?.options || ({} as any);
  const baseCellType = ((values?.custom as any)?.cellOptions?.type || 'none') as TableNGCellFormatted['cellType'];
  const overrides = (values as any)?.overrides as any[] | undefined;

  // 预计算每列最小/最大值供 gauge 进度条归一化
  const colMinMax: Record<string, [number, number]> = {};
  columns.forEach(({ rawName, displayName }) => {
    const ov = findOverrideProps(overrides, rawName, displayName);
    const std = ov?.standardOptions || baseOptions?.standardOptions;
    if (typeof std?.min === 'number' && typeof std?.max === 'number') {
      colMinMax[displayName] = [std.min, std.max];
      return;
    }
    const nums = activeFrame.rows
      .map((r) => parseMaybeNumber(r[rawName]))
      .filter((n): n is number => n !== null);
    if (nums.length > 0) {
      const min = Math.min(0, ...nums);
      const max = Math.max(100, ...nums);
      colMinMax[displayName] = [min, max > min ? max : min + 100];
    } else {
      colMinMax[displayName] = [0, 100];
    }
  });

  const rows = activeFrame.rows.map((srcRow, rowIdx) => {
    const cells: Record<string, TableNGCellFormatted> = {};
    columns.forEach(({ rawName, displayName }) => {
      const rawVal = srcRow[rawName];
      const ov = findOverrideProps(overrides, rawName, displayName);
      const stdOpts = ov?.standardOptions || baseOptions?.standardOptions;
      const valMappings = ov?.valueMappings || baseOptions?.valueMappings;
      const thresholds = ov?.thresholds || baseOptions?.thresholds;
      const cellType = (ov?.cellOptions?.type || baseCellType || 'none') as TableNGCellFormatted['cellType'];
      const [min, max] = colMinMax[displayName] || [0, 100];

      const numVal = parseMaybeNumber(rawVal);
      if (numVal !== null) {
        const formatted = getSerieTextObj(numVal, stdOpts, valMappings, thresholds);
        cells[displayName] = {
          raw: rawVal,
          text: formatted?.text ?? String(rawVal),
          numVal,
          color: formatted?.color,
          cellType,
          min,
          max,
        };
      } else {
        const strVal = rawVal === null || rawVal === undefined ? '-' : String(rawVal);
        const mapped = getMappedTextObj(strVal, valMappings);
        let fallbackColor = mapped.color;
        if (!fallbackColor && thresholds?.steps) {
          const baseStep = _.find(thresholds.steps, { type: 'base' });
          fallbackColor = baseStep?.color;
        }
        cells[displayName] = {
          raw: rawVal,
          text: mapped.text,
          numVal: null,
          color: fallbackColor,
          cellType,
          min,
          max,
        };
      }
    });
    return {
      __rowKey: `tng_${rowIdx}`,
      cells,
    };
  });

  return { columns, rows };
}

interface TableNGCompatProps {
  values: IPanel;
  series: any[];
  themeMode?: 'dark';
}

export default function TableNGCompat(props: TableNGCompatProps) {
  const { values, series, themeMode } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const size = useSize(containerRef);
  const custom: any = values?.custom || {};
  const showHeader = custom.showHeader !== false;
  const filterable = Boolean(custom.filterable);

  const [sortState, setSortState] = useState<{ columnKey?: string; order?: 'ascend' | 'descend' }>(() => ({
    columnKey: custom.sortColumn,
    order:
      custom.sortOrder === 'ascend' || custom.sortOrder === 'asc'
        ? 'ascend'
        : custom.sortOrder === 'descend' || custom.sortOrder === 'desc'
        ? 'descend'
        : undefined,
  }));

  const model = useMemo(() => buildTableNGModel(series, values), [series, values]);

  const getColumnSearchProps = (colName: string): ColumnType<any> => {
    if (!filterable) return {};
    return {
      filterDropdown: ({ setSelectedKeys, selectedKeys, confirm, clearFilters }) => (
        <div style={{ padding: 8 }}>
          <Input
            value={selectedKeys[0]}
            onChange={(e) => setSelectedKeys(e.target.value ? [e.target.value] : [])}
            onPressEnter={() => confirm()}
            style={{ marginBottom: 8, display: 'block' }}
          />
          <Space>
            <Button
              type='primary'
              onClick={() => confirm()}
              icon={<SearchOutlined />}
              size='small'
              style={{ width: 80 }}
            >
              搜索
            </Button>
            <Button
              onClick={() => {
                clearFilters?.();
                confirm();
              }}
              size='small'
              style={{ width: 80 }}
            >
              重置
            </Button>
          </Space>
        </div>
      ),
      filterIcon: (filtered: boolean) => (
        <FilterOutlined style={{ color: filtered ? '#1890ff' : undefined }} />
      ),
      onFilter: (val, record) => {
        const cellText = record?.cells?.[colName]?.text ?? '';
        return String(cellText).toLowerCase().includes(String(val).toLowerCase());
      },
    };
  };

  const antdColumns = useMemo(() => {
    return model.columns.map(({ displayName }) => ({
      title: displayName,
      key: displayName,
      dataIndex: ['cells', displayName, 'text'],
      sorter: (a: any, b: any) => {
        const ca: TableNGCellFormatted | undefined = a?.cells?.[displayName];
        const cb: TableNGCellFormatted | undefined = b?.cells?.[displayName];
        if (ca?.numVal !== null && ca?.numVal !== undefined && cb?.numVal !== null && cb?.numVal !== undefined) {
          return ca.numVal - cb.numVal;
        }
        return localeCompare(ca?.text || '', cb?.text || '');
      },
      sortOrder: sortState.columnKey === displayName ? sortState.order : undefined,
      ...getColumnSearchProps(displayName),
      render: (_val: any, record: { cells: Record<string, TableNGCellFormatted> }) => {
        const cell = record?.cells?.[displayName];
        if (!cell) return '-';

        if (cell.cellType === 'gauge' && cell.numVal !== null) {
          const span = Math.max(cell.max - cell.min, 1);
          const pct = Math.max(0, Math.min(100, ((cell.numVal - cell.min) / span) * 100));
          const barColor = cell.color || '#1890ff';
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  flex: 1,
                  minWidth: 48,
                  height: 10,
                  background: themeMode === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
                  borderRadius: 2,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: barColor,
                    transition: 'width 0.2s',
                  }}
                />
              </div>
              <span style={{ color: barColor, fontVariantNumeric: 'tabular-nums' }}>{cell.text}</span>
            </div>
          );
        }

        if (cell.cellType === 'color-background' && cell.color) {
          return (
            <div
              style={{
                backgroundColor: cell.color,
                color: '#fff',
                padding: '2px 8px',
                borderRadius: 2,
                display: 'inline-block',
                minWidth: '100%',
              }}
            >
              {cell.text}
            </div>
          );
        }

        if (cell.cellType === 'color-text' && cell.color) {
          return <span style={{ color: cell.color }}>{cell.text}</span>;
        }

        return <span title={cell.text}>{cell.text}</span>;
      },
    }));
  }, [model.columns, sortState, filterable, themeMode]);

  const scrollY = useMemo(() => {
    const h = (size?.height || 0) - (showHeader ? 40 : 0);
    return h > 40 ? h : undefined;
  }, [size?.height, showHeader]);

  return (
    <div className='renderer-table-container' style={{ height: '100%' }} ref={containerRef}>
      <div className='renderer-table-container-box' style={{ height: '100%' }}>
        <Table
          rowKey='__rowKey'
          size='small'
          showSorterTooltip={false}
          showHeader={showHeader}
          columns={antdColumns}
          dataSource={model.rows}
          pagination={false}
          scroll={{ y: scrollY, x: 'max-content' }}
          onChange={(_pagination, _filters, sorter: any) => {
            setSortState({
              columnKey: sorter?.columnKey,
              order: sorter?.order,
            });
          }}
        />
      </div>
    </div>
  );
}
