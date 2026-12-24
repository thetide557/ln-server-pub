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
import React, { useEffect, useMemo, useState } from 'react';
import _ from 'lodash';
import { useTranslation } from 'react-i18next';
import { Modal, Input, Form, Button, Select, Switch, message, Alert, Row, Col } from 'antd';
import DatasourceValueSelectV2 from '@/pages/alertRules/Form/components/DatasourceValueSelect/V2';
import { getNotifiesList, getTeamInfoList } from '@/services/manage';
import { createRule } from './services';

export interface ImportFormProps {
  /** 模板 JSON 字符串 */
  data: string;
  busiGroups: any;
  groupedDatasourceList: any;
  reloadGroupedDatasourceList?: any;
  datasourceCateOptions: any;
  initialDatasourceQueries?: { match_type: number; op: string; values: number[] }[];
  contextBound?: boolean;
  initialBgid?: number;
  notificationRulesAuthorized?: boolean;
  submitText?: React.ReactNode;
  submitDisabled?: boolean;
  beforeSubmit?: React.ReactNode;
  onSuccess?: () => void;
}

/** 从模板 JSON 里推出数据源类型；混了多种 cate 的一批模板不允许一次导入 */
function parseCate(data: string): { derivedCate?: string; multiCate: boolean } {
  try {
    const parsed = JSON.parse(data);
    const dataList = Array.isArray(parsed) ? parsed : [parsed];
    const cates = _.union(
      _.map(
        _.filter(dataList, (item) => item.cate !== 'host'),
        (item) => item.cate,
      ),
    );
    if (cates.length === 1) return { derivedCate: cates[0], multiCate: false };
    return { derivedCate: undefined, multiCate: cates.length > 1 };
  } catch (e) {
    return { derivedCate: undefined, multiCate: false };
  }
}

export default function ImportForm(props: ImportFormProps) {
  const { t } = useTranslation('builtInComponents');
  const {
    data,
    busiGroups,
    groupedDatasourceList,
    reloadGroupedDatasourceList,
    datasourceCateOptions,
    initialDatasourceQueries,
    contextBound,
    initialBgid,
    submitText,
    submitDisabled,
    beforeSubmit,
    onSuccess,
  } = props;
  const datasourceCates = _.filter(datasourceCateOptions, (item) => !!item.alertRule || _.includes(item.type, 'metric'));
  const [form] = Form.useForm();

  const { derivedCate, multiCate } = useMemo(() => parseCate(data), [data]);
  const allowSubmit = !multiCate;

  // 回退羚牛现有 v6 通知媒介与告警接收组选择器
  const [notifyChannels, setNotifyChannels] = useState<{ ident: string; name: string }[]>([]);
  const [notifyGroups, setNotifyGroups] = useState<{ id: number; name: string }[]>([]);

  useEffect(() => {
    getNotifiesList()
      .then((res) => {
        if (Array.isArray(res)) {
          setNotifyChannels(
            _.map(
              _.filter(res, (item: any) => !item?.hide),
              (item: any) => ({
                ident: item?.ident || String(item),
                name: item?.name || item?.ident || String(item),
              }),
            ),
          );
        }
      })
      .catch(() => setNotifyChannels([]));

    getTeamInfoList()
      .then((res) => {
        const list = res?.dat?.list || res?.list || [];
        setNotifyGroups(Array.isArray(list) ? list : []);
      })
      .catch(() => setNotifyGroups([]));
  }, []);

  return (
    <>
      {!allowSubmit && <Alert className='mb-2' message={t('import_to_buisGroup_invaild')} type='error' showIcon />}
      <Form
        layout='vertical'
        form={form}
        initialValues={{
          import: data,
          bgid: initialBgid,
          datasource_cate: derivedCate,
          datasource_queries: initialDatasourceQueries,
          enabled: false,
          notify_channels: [],
          notify_groups: [],
        }}
        onFinish={(vals) => {
          const raw = contextBound ? data : vals.import;
          let list: any[] = [];
          try {
            list = JSON.parse(raw);
            if (!Array.isArray(list)) {
              list = [list];
            }
            list = _.map(list, (item) => {
              // 清洗 id 类字段及上游模板可能携带的公网 callbacks 外呼地址
              const record = _.omit(item, [
                'id',
                'group_id',
                'create_at',
                'create_by',
                'update_at',
                'update_by',
                'callbacks',
                'notify_rule_ids',
              ]);
              return {
                ...record,
                cate: record.cate === 'host' ? 'host' : derivedCate || record.cate,
                datasource_queries: vals?.datasource_queries,
                disabled: vals.enabled ? 0 : 1,
                notify_version: 0,
                notify_channels: vals.notify_channels || [],
                notify_groups: _.map(vals.notify_groups || [], (gid) => String(gid)),
                callbacks: [],
              };
            });
          } catch (e) {
            message.error(t('json_msg') || t('format_failed'));
            return;
          }
          createRule(vals.bgid, list).then((res) => {
            const failed = _.some(res, (val) => !!val);
            if (failed) {
              Modal.error({
                title: t('common:error.clone'),
                content: (
                  <div>
                    {_.map(res, (val, key) => (
                      <div key={key}>
                        {key}: {val}
                      </div>
                    ))}
                  </div>
                ),
              });
            } else {
              message.success(t('common:success.clone'));
              onSuccess?.();
            }
          });
        }}
      >
        <div className='flex gap-3'>
          <Form.Item
            className='flex-1 min-w-0'
            label={t('common:business_group')}
            name='bgid'
            rules={[
              {
                required: true,
              },
            ]}
          >
            <Select showSearch optionFilterProp='children'>
              {_.map(busiGroups, (item) => {
                return (
                  <Select.Option key={item.id} value={item.id}>
                    {item.name}
                  </Select.Option>
                );
              })}
            </Select>
          </Form.Item>
          <Form.Item className='shrink-0' label={t('common:table.enabled')} name='enabled' valuePropName='checked'>
            <Switch />
          </Form.Item>
        </div>
        <Form.Item label={t('common:datasource.type')} name='datasource_cate' hidden={contextBound || !derivedCate}>
          <Select disabled>
            {_.map(datasourceCates, (item) => {
              return (
                <Select.Option key={item.value} value={item.value}>
                  {item.label}
                </Select.Option>
              );
            })}
          </Select>
        </Form.Item>
        {derivedCate && (
          <div style={contextBound ? { display: 'none' } : undefined}>
            <DatasourceValueSelectV2
              datasourceList={groupedDatasourceList?.[derivedCate] || []}
              reloadGroupedDatasourceList={reloadGroupedDatasourceList || (() => {})}
            />
          </div>
        )}
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item label={t('notify_channels')} name='notify_channels'>
              <Select mode='multiple' allowClear showSearch optionFilterProp='children'>
                {_.map(notifyChannels, (ch) => (
                  <Select.Option key={ch.ident} value={ch.ident}>
                    {ch.name}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label={t('notify_groups')} name='notify_groups'>
              <Select mode='multiple' allowClear showSearch optionFilterProp='children'>
                {_.map(notifyGroups, (grp) => (
                  <Select.Option key={grp.id} value={String(grp.id)}>
                    {grp.name}
                  </Select.Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        {!contextBound && (
          <Form.Item
            label={t('content')}
            name='import'
            rules={[
              {
                required: true,
              },
            ]}
          >
            <Input.TextArea className='code-area' rows={16} />
          </Form.Item>
        )}
        {beforeSubmit}
        <Form.Item className='mb-0'>
          <Button type='primary' htmlType='submit' disabled={!allowSubmit || submitDisabled}>
            {submitText || t('common:btn.import')}
          </Button>
        </Form.Item>
      </Form>
    </>
  );
}
