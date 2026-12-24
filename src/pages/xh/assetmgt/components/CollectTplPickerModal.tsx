import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Empty, Input, Modal, Select, Space, Spin, Tag } from 'antd';
import CodeMirror from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/stream-parser';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { EditorView } from '@codemirror/view';
import { getComponents, getPayloads } from '@/pages/builtInComponents/services';
import { Component, Payload, TypeEnum } from '@/pages/builtInComponents/types';
import { HOST_DEFAULT_OVERLAP_PLUGINS, isUnsupportedAgentCate } from './collectMeta';

const getPayloadSelectKey = (p?: Payload): number | string | undefined => {
  if (!p) return undefined;
  if (typeof p.uuid === 'number' && p.uuid > 0) return p.uuid;
  if (typeof p.id === 'number' && p.id > 0) return p.id;
  return `${p.cate || ''}:${p.name || ''}`;
};

export interface CollectTplPickerModalProps {
  visible: boolean;
  defaultComponent?: string;
  defaultCate?: string;
  onCancel: () => void;
  onApply: (tpl: { content: string; cate: string; name: string; component?: string }) => void;
}

const CollectTplPickerModal: React.FC<CollectTplPickerModalProps> = ({
  visible,
  defaultComponent,
  defaultCate,
  onCancel,
  onApply,
}) => {
  const [loading, setLoading] = useState(false);
  const [components, setComponents] = useState<Component[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<number | undefined>();
  const [payloads, setPayloads] = useState<Payload[]>([]);
  const [selectedPayloadKey, setSelectedPayloadKey] = useState<number | string | undefined>();
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    getComponents()
      .then((list) => {
        const arr = Array.isArray(list) ? list : [];
        setComponents(arr);
        const matched =
          (defaultComponent
            ? arr.find((c) => c.ident.toLowerCase() === defaultComponent.toLowerCase())
            : undefined) ||
          (defaultCate
            ? arr.find((c) => c.ident.toLowerCase() === defaultCate.toLowerCase())
            : undefined);
        setSelectedCompId(matched?.id ?? arr[0]?.id);
      })
      .catch(() => setComponents([]))
      .finally(() => setLoading(false));
  }, [visible, defaultComponent, defaultCate]);

  useEffect(() => {
    if (!visible || !selectedCompId) {
      setPayloads([]);
      return;
    }
    setLoading(true);
    getPayloads<Payload[]>({
      component_id: selectedCompId,
      type: TypeEnum.collect,
    })
      .then((res) => {
        const valid = (Array.isArray(res) ? res : []).filter((item) => {
          const cateLower = (item.cate || '').trim().toLowerCase();
          const nameLower = (item.name || '').trim().toLowerCase();
          if (isUnsupportedAgentCate(cateLower)) return false;
          if (HOST_DEFAULT_OVERLAP_PLUGINS.has(cateLower)) return false;
          if (cateLower === 'oracle' && nameLower === 'metric.toml') return false;
          return true;
        });
        setPayloads(valid);
        const byCate = defaultCate
          ? valid.find((p) => (p.cate || '').toLowerCase() === defaultCate.toLowerCase())
          : undefined;
        setSelectedPayloadKey(getPayloadSelectKey(byCate || valid[0]));
      })
      .catch(() => setPayloads([]))
      .finally(() => setLoading(false));
  }, [visible, selectedCompId, defaultCate]);

  const filteredPayloads = useMemo(() => {
    if (!keyword.trim()) return payloads;
    const kw = keyword.trim().toLowerCase();
    return payloads.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(kw) ||
        (p.cate || '').toLowerCase().includes(kw),
    );
  }, [payloads, keyword]);

  const activePayload = useMemo(
    () =>
      filteredPayloads.find((p) => getPayloadSelectKey(p) === selectedPayloadKey) ||
      filteredPayloads[0],
    [filteredPayloads, selectedPayloadKey],
  );

  const activeCompIdent = useMemo(
    () => components.find((c) => c.id === selectedCompId)?.ident,
    [components, selectedCompId],
  );

  return (
    <Modal
      title='从集成中心选择采集配置模板'
      visible={visible}
      width={820}
      onCancel={onCancel}
      okButtonProps={{ disabled: !activePayload }}
      okText='填入当前草稿'
      onOk={() => {
        if (!activePayload) return;
        onApply({
          content: activePayload.content || '',
          cate: activePayload.cate,
          name: activePayload.name,
          component: activeCompIdent,
        });
      }}
    >
      <Spin spinning={loading}>
        <Space style={{ marginBottom: 12, width: '100%' }} wrap>
          <Select
            showSearch
            style={{ width: 220 }}
            placeholder='选择集成组件'
            optionFilterProp='label'
            value={selectedCompId}
            onChange={(val) => setSelectedCompId(val)}
            options={components.map((c) => ({
              label: c.ident,
              value: c.id,
            }))}
          />
          <Select
            showSearch
            style={{ width: 280 }}
            placeholder='选择采集模板'
            optionFilterProp='label'
            value={getPayloadSelectKey(activePayload)}
            onChange={(val) => setSelectedPayloadKey(val)}
            options={filteredPayloads.map((p) => ({
              label: `[${p.cate}] ${p.name}`,
              value: getPayloadSelectKey(p)!,
            }))}
          />
          <Input
            allowClear
            style={{ width: 200 }}
            placeholder='筛选模板名 / 插件名'
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </Space>

        {activePayload ? (
          <>
            <div style={{ marginBottom: 8 }}>
              <Tag color='blue'>插件：{activePayload.cate}</Tag>
              <Tag>{activePayload.name}</Tag>
            </div>
            <Alert
              type='info'
              showIcon
              style={{ marginBottom: 8 }}
              message='填入草稿后请根据实际目标地址修改连接参数；若模板中 [[instances]] 被 # 注释，请先取消注释。'
            />
            <CodeMirror
              value={activePayload.content || ''}
              height='300px'
              editable={false}
              basicSetup
              extensions={[StreamLanguage.define(toml), EditorView.lineWrapping]}
            />
          </>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description='当前组件暂无可直接下发的静态 TOML 采集模板'
          />
        )}
      </Spin>
    </Modal>
  );
};

export default CollectTplPickerModal;
