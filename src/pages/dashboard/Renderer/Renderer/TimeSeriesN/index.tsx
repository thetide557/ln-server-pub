import { IRawTimeRange } from '@/components/TimeRangePicker/types';
import { useGlobalState } from '@/pages/dashboard/globalState';
import { IPanel } from '@/pages/dashboard/types';
import { Area } from '@ant-design/plots';
import _, { flowRight } from 'lodash';
import moment from 'moment';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { getDetailUrl } from '../../utils/replaceExpressionDetail';
import { convertTimeseriesToG2Data } from '../../utils/seriesConvert';
import valueFormatter from '../../utils/valueFormatter';
import './style.less';

interface IProps {
  values: IPanel;
  series: any[];
  themeMode?: 'dark';
  time: IRawTimeRange;
}

/** 转义 HTML，避免序列名中的特殊字符破坏 tooltip 结构 */
const escapeHtml = (text: string) => {
  const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, (ch) => map[ch]);
};

const TimeSeriesN = function (props: IProps) {
  const [dashboardMeta] = useGlobalState('dashboardMeta');
  const { values, series, themeMode, time } = props;
  const { custom, options, datasourceCate } = values;
  const [seriesData, setseriesData] = useState<any[]>([]);

  useEffect(() => {
    if (datasourceCate === 'prometheus') {
      setseriesData(convertTimeseriesToG2Data(series));
    } else {
      setseriesData(series);
    }
  }, [series]);

  let curMaxValue;
  if (options.standardOptions?.max) {
    curMaxValue = options.standardOptions?.max;
  } else {
    curMaxValue = _.maxBy(seriesData, 'value')?.value || 0;
    curMaxValue = curMaxValue * 1.2;
  }

  let timeMask = "HH:MM:ss"
  if (seriesData.length > 0) {
    const left = moment(seriesData[0].time)
    const right = moment(seriesData[seriesData.length - 1].time)
    if (left.format("YYYYMMDD") != right.format("YYYYMMDD")) {
      timeMask = "MM-DD HH:mm"
    }
  }
  const customOptions = {
    ...custom,
    xField: 'time',
    yField: 'value',
    seriesField: 'name',
    animation: false,
    smooth: custom.lineInterpolation === 'smooth',
    isStack: custom.stack === 'noraml',
    isPercent: false,
    areaStyle: {
      fillOpacity: custom.fillOpacity || 0.5,
    },
    line: {
      size: custom.lineWidth || 1,
    },
    legend:
      options?.legend?.displayMode === 'list'
        ? {
          layout: options?.legend?.placement === 'bottom' ? 'horizontal' : 'vertical',
          position: options?.legend?.placement === 'bottom' ? 'bottom' : 'right',
          flipPage: false,
          itemSpacing: 0,
        }
        : false,
    yAxis: {
      tickCount: 4,
      max: custom.stack === 'noraml' ? undefined : curMaxValue,
      label: {
        formatter: (val) => {
          return valueFormatter(
            {
              unit: options?.standardOptions?.util,
              decimals: options?.standardOptions?.decimals,
              dateFormat: options?.standardOptions?.dateFormat,
              customized: options?.standardOptions?.customized,
              customizedUnit: options?.standardOptions?.customizedUnit,
            },
            val,
          ).text;
        },
      },
    },
    tooltip: {
      shared: options?.tooltip?.mode === 'all',
      reversed: options.tooltip?.sort === 'desc',
      // 序列过多时图例改为多列展示，避免单列过长超出图表区域
      customContent: (title: string, items: any[]) => {
        if (!items || items.length === 0) return '';
        const columnCount = Math.min(3, Math.max(1, Math.ceil(items.length / 15)));
        const rows = items
          .map((item: any) => {
            const valueText = valueFormatter(
              {
                unit: options?.standardOptions?.util,
                decimals: options?.standardOptions?.decimals,
                dateFormat: options?.standardOptions?.dateFormat,
                customized: options?.standardOptions?.customized,
                customizedUnit: options?.standardOptions?.customizedUnit,
              },
              item.value,
            ).text;
            return `<div style="display:flex;align-items:center;line-height:20px;white-space:nowrap;"><span style="color:${
              item.color
            };margin-right:4px;">●</span><span>${escapeHtml(_.toString(item.name))}:&nbsp;</span><span>${escapeHtml(
              valueText,
            )}</span></div>`;
          })
          .join('');
        return `<div style="max-width:${Math.floor(
          window.innerWidth / 1.5,
        )}px;"><div style="color:#666;margin-bottom:4px;">${escapeHtml(_.toString(title || ''))}</div><div style="display:grid;grid-template-columns:repeat(${columnCount},max-content);column-gap:24px;">${rows}</div></div>`;
      },
    },
    annotations: options.thresholds?.steps.map((v) => {
      return {
        type: 'line',
        start: ['min', v.value],
        end: ['max', v.value],
        style: {
          stroke: v.color,
          lineDash: [2, 2],
        },
      };
    }),
    // meta: {
    //   time: {
    //     type: 'timeCat',
    //     mask: timeMask
    //   }
    // }
    
  };

  return (
    <div className='renderer-timeseries-n-container'>
      <Area {...customOptions} data={seriesData.map(data => (
        {
          ...data,
          time: moment(new Date(Number(data.time))).format('HH:mm:ss')
        }
      ))} renderer="canvas"></Area>
    </div>
  );
};

export default TimeSeriesN;
