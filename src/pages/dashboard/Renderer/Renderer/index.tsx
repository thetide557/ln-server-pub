/*
 * Copyright 2022 Nightingale Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */
import React, { useState, useEffect, useRef } from 'react';
import _ from 'lodash';
import classNames from 'classnames';
import { useInViewport } from 'ahooks';
import { useTranslation } from 'react-i18next';
import { Dropdown, Menu, Tooltip, Space, Button, Modal, Select } from 'antd';
import {
  InfoCircleOutlined,
  MoreOutlined,
  LinkOutlined,
  SettingOutlined,
  ShareAltOutlined,
  DeleteOutlined,
  CopyOutlined,
  SyncOutlined,
  DragOutlined,
  WarningOutlined,
  FullscreenOutlined,
} from '@ant-design/icons';
import { IRawTimeRange } from '@/components/TimeRangePicker';
import Timeseries from './Timeseries';
import Stat from './Stat';
import Table from './Table';
import Pie from './Pie';
import Hexbin from './Hexbin';
import BarGauge from './BarGauge';
import Text from './Text';
import Gauge from './Gauge';
import Iframe from './Iframe';
import { IVariable } from '../../VariableConfig/definition';
import Markdown from '../../Editor/Components/Markdown';
import useQuery from '../datasource/useQuery';
import { IPanel } from '../../types';
import replaceFieldWithVariable from '../utils/replaceFieldWithVariable';
import './style.less';
import Column from './Column';
import Line from './Line';
import TimeSeriesN from './TimeSeriesN';
import GaugeN from './GaugeN';
import Topo from './Topo';
import BarChart from './BarChart';
import TableNGCompat from './TableNGCompat';

interface IProps {
  datasourceValue?: number; // 全局数据源，如 values.datasourceValue 未设置则用全局数据源
  themeMode?: 'dark';
  dashboardId: string;
  id?: string;
  time: IRawTimeRange;
  values: IPanel;
  variableConfig?: IVariable[];
  isPreview?: boolean; // 是否是预览，预览中不显示编辑和分享
  isHome?: boolean;
  onCloneClick?: () => void;
  onShareClick?: () => void;
  onFullScreenClick?: () => void;
  onEditClick?: () => void;
  onDeleteClick?: () => void;
  onTopNChange?: (topN: number) => void;
}

function index(props: IProps) {
  const { t } = useTranslation('dashboard');
  const { datasourceValue, themeMode, dashboardId, id, variableConfig, isPreview, onCloneClick, onShareClick, onEditClick, onDeleteClick, onFullScreenClick, onTopNChange, isHome } = props;
  const [time, setTime] = useState(props.time);
  const [visible, setVisible] = useState(false);
  // 时序图端口（序列）筛选：值为序列名，空值表示展示全部端口
  const [selectedSerie, setSelectedSerie] = useState<string>();
  const values = _.cloneDeep(props.values);
  const ref = useRef<HTMLDivElement>(null);
  const bodyWrapRef = useRef<HTMLDivElement>(null);
  const [inViewPort] = useInViewport(ref);
  const { series, error, loading } = useQuery({
    id,
    dashboardId,
    time,
    targets: values.targets,
    variableConfig,
    inViewPort: isPreview || inViewPort,
    datasourceCate: values.datasourceCate || 'prometheus',
    datasourceValue: values.datasourceValue || datasourceValue,
    spanNulls: values.custom?.spanNulls,
    scopedVars: values.scopedVars,
  });
  const name = replaceFieldWithVariable(dashboardId, values.name, variableConfig, values.scopedVars);
  const description = replaceFieldWithVariable(dashboardId, values.description, variableConfig, values.scopedVars);
  const tipsVisible = description || !_.isEmpty(values.links);

  useEffect(() => {
    setTime(props.time);
  }, [JSON.stringify(props.time)]);

  if (_.isEmpty(values)) return null;

  // TODO: 如果 hexbin 的 colorRange 为 string 时转成成 array
  if (typeof _.get(values, 'custom.colorRange') === 'string') {
    _.set(values, 'custom.colorRange', _.split(_.get(values, 'custom.colorRange'), ','));
  }
  // 端口筛选项：仅时序图且存在多个序列（端口）时展示
  const serieOptions = _.uniq(_.compact(_.map(series, 'name')));
  const showSerieFilter = ['timeseries', 'timeseriesN'].indexOf(values.type as string) > -1 && serieOptions.length > 1;
  const subProps = {
    values,
    series: selectedSerie ? _.filter(series, (item) => item.name === selectedSerie) : series,
  };
  const RendererCptMap = {
    timeseries: () => <Timeseries {...subProps} themeMode={themeMode} time={time} />,
    timeseriesN: () => <TimeSeriesN {...subProps} themeMode={themeMode} time={time} />,
    stat: () => <Stat {...subProps} bodyWrapRef={bodyWrapRef} themeMode={themeMode} />,
    table: () => <Table {...subProps} themeMode={themeMode} />,
    pie: () => <Pie {...subProps} themeMode={themeMode} time={time} />,
    hexbin: () => <Hexbin {...subProps} themeMode={themeMode} time={time} />,
    barGauge: () => <BarGauge {...subProps} themeMode={themeMode} time={time} />,
    text: () => <Text {...subProps} />,
    gauge: () => <Gauge {...subProps} themeMode={themeMode} />,
    iframe: () => <Iframe {...subProps} time={time} />,
    column: () => <Column {...subProps} themeMode={themeMode} time={time} />,
    line: () => <Line {...subProps} themeMode={themeMode}></Line>,
    gaugeN: () => <GaugeN {...subProps} themeMode={themeMode}></GaugeN>,
    topo: () => <Topo {...subProps} themeMode={themeMode}></Topo>,
    barchart: () => <BarChart {...subProps} themeMode={themeMode} isPreview={isPreview} />,
    barChart: () => <BarChart {...subProps} themeMode={themeMode} isPreview={isPreview} />,
    tableNG: () => <TableNGCompat {...subProps} themeMode={themeMode} />,
  };

  return (
    <div
      className={classNames({
        'renderer-container': true,
        'renderer-container-no-title': !values.name,
      })}
      ref={ref}
    >
      <div className='renderer-body-wrap' ref={bodyWrapRef}>
        <div className='renderer-header graph-header'>
          {error && (
            <Tooltip
              title={error}
              placement='leftTop'
              overlayInnerStyle={{
                maxWidth: 300,
              }}
              getPopupContainer={() => ref.current!}
            >
              <div className='renderer-header-error'>
                <WarningOutlined />
              </div>
            </Tooltip>
          )}
          <div
            className='renderer-header-content'
            style={{
              width: error ? 'calc(100% - 58px)' : 'calc(100% - 32px)',
            }}
          >
            <Tooltip title={name} getPopupContainer={() => ref.current!}>
              <div className='renderer-header-title dashboards-panels-item-drag-handle'>{name}</div>
            </Tooltip>
            {tipsVisible ? (
              <Tooltip
                placement='top'
                overlayInnerStyle={{
                  maxWidth: 300,
                }}
                getPopupContainer={() => ref.current!}
                title={
                  <Space direction='vertical'>
                    {description ? <Markdown content={description} /> : null}
                    {_.map(values.links, (link, i) => {
                      return (
                        <div key={i}>
                          <a href={replaceFieldWithVariable(dashboardId, link.url, variableConfig, values.scopedVars)} target={link.targetBlank ? '_blank' : '_self'}>
                            {replaceFieldWithVariable(dashboardId, link.title, variableConfig, values.scopedVars)}
                          </a>
                        </div>
                      );
                    })}
                  </Space>
                }
              >
                <div className='renderer-header-desc'>{description ? <InfoCircleOutlined /> : <LinkOutlined />}</div>
              </Tooltip>
            ) : null}
            {showSerieFilter && (
              <Select
                size='small'
                allowClear
                showSearch
                placeholder='选择端口'
                value={selectedSerie}
                onChange={(value) => setSelectedSerie(value)}
                style={{ width: 180, marginLeft: 12, flexShrink: 0 }}
                dropdownMatchSelectWidth={false}
                getPopupContainer={() => document.body}
              >
                {_.map(serieOptions, (item) => {
                  return (
                    <Select.Option key={item} value={item}>
                      {item}
                    </Select.Option>
                  );
                })}
              </Select>
            )}
            {values.type === 'barGauge' && values.custom?.showTopN && onTopNChange && (
              <div style={{ marginLeft: 18, display: 'flex', alignItems: 'center' }}>
                <span>Top&nbsp;</span>
                <Select
                  size='small'
                  value={values.custom?.topN ?? 0}
                  onChange={(v) => onTopNChange(Number(v))}
                  style={{ width: 90, marginLeft: 'auto', flexShrink: 0 }}
                  dropdownMatchSelectWidth={false}
                >
                  <Select.Option value={5}>1-5</Select.Option>
                  <Select.Option value={10}>1-10</Select.Option>
                  <Select.Option value={15}>1-15</Select.Option>
                  <Select.Option value={20}>1-20</Select.Option>
                  <Select.Option value={0}>全部</Select.Option>
                </Select>
              </div>

            )}
          </div>
          <div
            className='renderer-header-controllers'
            style={{
              width: name ? 28 : 52,
            }}
          >
            {loading ? (
              <SyncOutlined spin style={{ marginRight: 8 }} />
            ) : !isPreview ? (
              <Space size={2} style={{ display: 'flex', justifyContent: 'flex-end' }}>
                {!name && <DragOutlined className='renderer-header-controller dashboards-panels-item-drag-handle' />}
                <Dropdown
                  trigger={['click']}
                  placement='bottom'
                  getPopupContainer={() => ref.current!}
                  overlayStyle={{
                    minWidth: '100px',
                  }}
                  visible={visible}
                  onVisibleChange={(visible) => {
                    setVisible(visible);
                  }}
                  overlay={
                    <Menu>
                      <Menu.Item
                        onClick={() => {
                          setVisible(true);
                          setTime({
                            ...time,
                            refreshFlag: _.uniqueId('refreshFlag_ '),
                          });
                        }}
                        key='0'
                      >
                        <div>
                          <SyncOutlined style={{ marginRight: 8 }} />
                          {t('refresh_btn')}
                        </div>
                      </Menu.Item>
                      {!values.repeatPanelId && (
                        <Menu.Item
                          onClick={() => {
                            setVisible(false);
                            if (onEditClick) onEditClick();
                          }}
                          key='1'
                        >
                          <SettingOutlined style={{ marginRight: 8 }} />
                          {t('common:btn.edit')}
                        </Menu.Item>
                      )}
                      {!values.repeatPanelId && (
                        <Menu.Item
                          onClick={() => {
                            setVisible(false);
                            if (onCloneClick) onCloneClick();
                          }}
                          key='2'
                        >
                          <CopyOutlined style={{ marginRight: 8 }} />
                          {t('common:btn.clone')}
                        </Menu.Item>
                      )}
                      <Menu.Item
                        onClick={() => {
                          setVisible(false);
                          if (onShareClick) onShareClick();
                        }}
                        key='3'
                      >
                        <ShareAltOutlined style={{ marginRight: 8 }} />
                        {t('share_btn')}
                      </Menu.Item>
                      {!values.repeatPanelId && (
                        <Menu.Item
                          onClick={() => {
                            setVisible(false);
                            if (onDeleteClick) onDeleteClick();
                          }}
                          key='4'
                        >
                          <DeleteOutlined style={{ marginRight: 8 }} />
                          {t('common:btn.delete')}
                        </Menu.Item>
                      )}
                    </Menu>
                  }
                >
                  <MoreOutlined className='renderer-header-controller' />
                </Dropdown>
              </Space>
            ) : isHome ? null : (
              <FullscreenOutlined
                size={8}
                onClick={() => {
                  if (onFullScreenClick) onFullScreenClick();
                }}
              ></FullscreenOutlined>
            )}
          </div>
        </div>
        <div className='renderer-body' style={{ height: values.name ? `calc(100% - 34px)` : '100%' }}>
          {_.isEmpty(series) && values.type !== 'text' && values.type !== 'iframe' && values.type !== 'topo' ? (
            <div className='renderer-body-content-empty'>无数据展示</div>
          ) : (
            <>{RendererCptMap[values.type] ? RendererCptMap[values.type]() : <div className='unknown-type'>{`无效的图表类型 ${values.type}`}</div>}</>
          )}
        </div>
      </div>
    </div>
  );
}

export default React.memo(index);
