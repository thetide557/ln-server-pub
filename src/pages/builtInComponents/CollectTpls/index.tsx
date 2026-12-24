import React, { useState, useRef, useContext, useEffect } from 'react';
import _ from 'lodash';
import { Space, Button, Input, Modal, Tag, Tooltip, Alert } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useDebounceEffect } from 'ahooks';
import { useHistory } from 'react-router-dom';
import CodeMirror from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/stream-parser';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { EditorView } from '@codemirror/view';
import { CommonStateContext } from '@/App';
import usePagination from '@/components/usePagination';
import EnhancedTable from '@/components/EnhancedTable';
import { updateByColumn } from '@/components/EnhancedTable/columns';
import AuthorizationWrapper, { useIsAuthorized } from '@/components/AuthorizationWrapper';
import { HelpLink } from '@/components/pageLayout';
import {
  buildAssetCollectDeepLink,
  getUnsupportedCateGuidance,
  isUnsupportedAgentCate,
} from '@/pages/xh/assetmgt/components/collectMeta';
import { PROM_COLLECTABLE_COMPONENTS } from '../ComponentSteps';
import { getPayloads, deletePayloads, getCates } from '../services';
import { TypeEnum, Payload } from '../types';
import PayloadFormModal from '../components/PayloadFormModal';

interface Props {
  component: string;
  component_id: number;
}

export default function index(props: Props) {
  const { component, component_id } = props;
  const history = useHistory();
  const { t } = useTranslation('builtInComponents');
  const { darkMode } = useContext(CommonStateContext);
  const canPut = useIsAuthorized(['/components/put']);
  const canDel = useIsAuthorized(['/components/del']);
  const [filter, setFilter] = useState<{
    query?: string;
  }>({
    query: undefined,
  });
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [data, setData] = useState<Payload[]>();
  const [cateList, setCateList] = useState<string[]>([]);
  const pagination = usePagination({ PAGESIZE_KEY: 'dashboard-builtin-pagesize' });
  const selectedRows = useRef<Payload[]>([]);

  const fetchData = () => {
    setLoading(true);
    getPayloads<Payload[]>({
      component_id,
      type: TypeEnum.collect,
      query: filter.query,
    })
      .then((res) => {
        setData(res);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const fetchCates = () => {
    getCates({
      component_id,
      type: TypeEnum.collect,
    }).then((res) => {
      setCateList(res);
    });
  };

  useDebounceEffect(
    () => {
      fetchData();
    },
    [component_id, filter.query],
    {
      wait: 500,
    },
  );

  useEffect(() => {
    fetchCates();
  }, [component_id]);

  const showReadOnlyTemplate = (record: Payload) => {
    Modal.info({
      width: 780,
      title: `[${record.cate}] ${record.name}`,
      content: (
        <CodeMirror
          theme={darkMode ? 'dark' : 'light'}
          value={record.content || ''}
          height='360px'
          editable={false}
          basicSetup
          extensions={[StreamLanguage.define(toml), EditorView.lineWrapping]}
        />
      ),
    });
  };

  const isPromCollectableOnly =
    !loading &&
    _.isEmpty(data) &&
    !filter.query &&
    PROM_COLLECTABLE_COMPONENTS.has((component || '').toUpperCase());

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <Space>
          <Input
            prefix={<SearchOutlined />}
            value={filter.query}
            onChange={(e) => {
              setFilter({ ...filter, query: e.target.value });
            }}
            placeholder={t('common:search_placeholder')}
            style={{ width: 300 }}
            allowClear
          />
        </Space>
        <Space>
          <HelpLink />
          <AuthorizationWrapper allowedPerms={['/components/add']}>
            <Button
              type='primary'
              onClick={() => {
                PayloadFormModal({
                  darkMode: Boolean(darkMode),
                  action: 'create',
                  showName: true,
                  showCate: true,
                  cateList,
                  cateI18nKey: 'collect_cate',
                  contentMode: 'yaml',
                  initialValues: {
                    type: TypeEnum.collect,
                    component_id,
                  },
                  onOk: () => {
                    fetchData();
                    fetchCates();
                  },
                });
              }}
            >
              {t('common:btn.create')}
            </Button>
          </AuthorizationWrapper>
        </Space>
      </div>

      {isPromCollectableOnly && (
        <Alert
          className='mt-2 mb-2'
          type='info'
          showIcon
          message={t('collect_prom_desc')}
          action={
            <Button
              size='small'
              type='primary'
              onClick={() => {
                history.push(
                  buildAssetCollectDeepLink({
                    component,
                    component_id,
                    cate: 'prometheus',
                  }),
                );
              }}
            >
              {t('collect_prom_btn')}
            </Button>
          }
        />
      )}

      {(component || '').toUpperCase() === 'DAMENG' && (
        <Alert
          className='mt-2 mb-2'
          type='info'
          showIcon
          message='达梦数据库采集适配说明：点击「去配置采集」将自动导向羚牛探针原生内置的达梦（dameng）插件配置体系。'
        />
      )}

      <EnhancedTable
        className='mt-2'
        size='small'
        rowKey='id'
        loading={loading}
        dataSource={data}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys: string[], rows: Payload[]) => {
            setSelectedRowKeys(keys);
            selectedRows.current = rows;
          },
        }}
        columns={[
          {
            title: t('collect_cate'),
            dataIndex: 'cate',
            key: 'cate',
            render: (val: string) => {
              if ((component || '').toUpperCase() === 'DAMENG' && val === 'dmdb') {
                return (
                  <Space size={4}>
                    <span>{val}</span>
                    <Tag color='blue'>自动导向 dameng</Tag>
                  </Space>
                );
              }
              return val;
            },
          },
          {
            title: t('payload_name'),
            dataIndex: 'name',
            key: 'name',
          },
          updateByColumn({
            title: t('common:table.update_by'),
            dataIndex: 'updated_by',
            key: 'updated_by',
            render: (value) => {
              if (!value) return '-';
              if (value === 'system') {
                return <Tag>{t('payload_by_system')}</Tag>;
              }
              return value;
            },
          }),
          {
            title: t('common:table.operations'),
            key: 'operations',
            width: 280,
            render: (_val: any, record: Payload) => {
              const isOracleAuxMetricDict =
                (record.cate || '').toLowerCase() === 'oracle' &&
                (record.name || '').toLowerCase() === 'metric.toml';
              const unsupported = isUnsupportedAgentCate(record.cate) || isOracleAuxMetricDict;
              const guidance = isOracleAuxMetricDict
                ? {
                    reason:
                      'metric.toml 为 Oracle 插件宿主机侧自定义 SQL 指标字典（custom_metrics_file），并非实例连接配置，请选择同列表的 oracle.toml 创建资产采集。',
                  }
                : unsupported
                ? getUnsupportedCateGuidance(record.cate)
                : undefined;

              return (
                <Space size={8} wrap>
                  {unsupported ? (
                    <>
                      <Tooltip title={guidance?.reason}>
                        <Button size='small' type='link' disabled style={{ padding: 0 }}>
                          {t('collect_unsupported_btn')}
                        </Button>
                      </Tooltip>
                      {guidance?.alternative && (
                        <Button
                          size='small'
                          type='link'
                          style={{ padding: 0 }}
                          onClick={() => {
                            history.push(
                              buildAssetCollectDeepLink({
                                component: guidance.alternative!.component,
                                component_id,
                                cate: guidance.alternative!.cate,
                              }),
                            );
                          }}
                        >
                          {guidance.alternative.label}
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      size='small'
                      type='link'
                      style={{ padding: 0 }}
                      onClick={() => {
                        history.push(
                          buildAssetCollectDeepLink({
                            component,
                            component_id,
                            cate: record.cate,
                            payload_uuid: record.uuid || record.id,
                          }),
                        );
                      }}
                    >
                      {t('collect_create')}
                    </Button>
                  )}

                  <Button
                    size='small'
                    type='link'
                    style={{ padding: 0 }}
                    onClick={() => showReadOnlyTemplate(record)}
                  >
                    {t('collect_view_tpl')}
                  </Button>

                  {record.updated_by !== 'system' && canPut && (
                    <Button
                      size='small'
                      type='link'
                      style={{ padding: 0 }}
                      onClick={() => {
                        PayloadFormModal({
                          darkMode: Boolean(darkMode),
                          action: 'edit',
                          showName: true,
                          showCate: true,
                          cateList,
                          cateI18nKey: 'collect_cate',
                          contentMode: 'yaml',
                          initialValues: record,
                          onOk: () => {
                            fetchData();
                            fetchCates();
                          },
                        });
                      }}
                    >
                      {t('common:btn.edit')}
                    </Button>
                  )}

                  {record.updated_by !== 'system' && canDel && (
                    <Button
                      size='small'
                      type='link'
                      danger
                      style={{ padding: 0 }}
                      onClick={() => {
                        Modal.confirm({
                          title: t('common:confirm.delete'),
                          onOk() {
                            deletePayloads([record.id]).then(() => {
                              fetchData();
                              fetchCates();
                            });
                          },
                        });
                      }}
                    >
                      {t('common:btn.delete')}
                    </Button>
                  )}
                </Space>
              );
            },
          },
        ]}
        pagination={pagination}
      />
    </>
  );
}
