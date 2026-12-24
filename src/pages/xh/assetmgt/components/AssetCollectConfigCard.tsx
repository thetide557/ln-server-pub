import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Form, FormInstance, Input, message, Modal, Radio, Row, Space, Tag } from 'antd';
import CodeMirror from '@uiw/react-codemirror';
import { StreamLanguage } from '@codemirror/stream-parser';
import { toml } from '@codemirror/legacy-modes/mode/toml';
import { EditorView } from '@codemirror/view';
import { getAssetDefaultConfig } from '@/services/assets';
import AssetDynamicParams, {
  AssetParamFieldSchema,
  ControlledSecretPasswordInput,
} from './AssetDynamicParams';
import CollectTplPickerModal from './CollectTplPickerModal';
import {
  detectSecretPlaceholders,
  getPluginPrereqNotice,
  SECRET_CONFIGURED_SENTINEL,
  validateCollectTomlPreSubmit,
} from './collectMeta';

export interface AssetCollectConfigCardProps {
  form: FormInstance;
  panelBaseProps?: Record<string, any>;
  currentType?: string;
  plugin?: string;
  componentHint?: string;
  paramsSchema: AssetParamFieldSchema[];
  mode?: string;
  assetId?: string | number | null;
  storedPasswordFields?: string[];
  onPasswordDraftChange?: (fieldName: string, draftValue: string) => void;
}

const AssetCollectConfigCard: React.FC<AssetCollectConfigCardProps> = ({
  form,
  panelBaseProps = {},
  currentType,
  plugin,
  componentHint,
  paramsSchema,
  mode,
  assetId,
  storedPasswordFields = [],
  onPasswordDraftChange,
}) => {
  const isReadOnly = mode === 'view';
  const hasFormSchema = Array.isArray(paramsSchema) && paramsSchema.length > 0;
  const watchedParams = Form.useWatch('params', form) || {};
  const watchedConfigs: string = Form.useWatch('configs', form) || '';
  const effectivePlugin = watchedParams?.plugin_override || plugin;

  const [configMode, setConfigMode] = useState<'form' | 'custom_toml'>(() => {
    if (watchedParams?.config_mode === 'custom_toml') return 'custom_toml';
    return hasFormSchema ? 'form' : 'custom_toml';
  });
  const [pickerVisible, setPickerVisible] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);

  // 当切换资产类型或后端回填详情时，同步 config_mode
  useEffect(() => {
    const modeInForm = form.getFieldValue(['params', 'config_mode']);
    if (modeInForm === 'custom_toml') {
      setConfigMode('custom_toml');
    } else if (modeInForm === 'form' && hasFormSchema) {
      setConfigMode('form');
    } else if (!hasFormSchema && currentType) {
      setConfigMode('custom_toml');
      form.setFieldsValue({
        params: {
          ...(form.getFieldValue('params') || {}),
          config_mode: 'custom_toml',
        },
      });
    } else if (hasFormSchema && !modeInForm) {
      setConfigMode('form');
    }
  }, [currentType, hasFormSchema, watchedParams?.config_mode, form]);

  const prereqNotice = useMemo(
    () => getPluginPrereqNotice(effectivePlugin),
    [effectivePlugin],
  );

  const secretDetection = useMemo(
    () => detectSecretPlaceholders(watchedConfigs, watchedParams),
    [watchedConfigs, watchedParams],
  );

  const switchMode = async (nextMode: 'form' | 'custom_toml') => {
    setConfigMode(nextMode);
    const prevParams = form.getFieldValue('params') || {};
    form.setFieldsValue({
      params: {
        ...prevParams,
        config_mode: nextMode,
      },
    });

    // 从标准表单切入高级 TOML 且当前草稿为空时，自动根据当前已填表单生成初始 TOML 草稿
    if (nextMode === 'custom_toml' && !watchedConfigs && currentType && hasFormSchema) {
      setPreviewLoading(true);
      try {
        const res = await getAssetDefaultConfig(currentType, prevParams);
        const draft =
          typeof res?.dat === 'string'
            ? res.dat
            : res?.dat?.content ?? res?.dat?.configs ?? '';
        if (draft) {
          form.setFieldsValue({ configs: draft });
        }
      } catch {
        // 后端无对应默认模板时允许用户直接选集成中心模板或手写
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const handlePreviewDefaultToml = async () => {
    if (!currentType) return;
    setPreviewLoading(true);
    try {
      const curParams = form.getFieldValue('params') || {};
      const res = await getAssetDefaultConfig(currentType, curParams);
      const draft =
        typeof res?.dat === 'string'
          ? res.dat
          : res?.dat?.content ?? res?.dat?.configs ?? '';
      Modal.info({
        title: `${currentType} 默认渲染 TOML 预览`,
        width: 720,
        content: (
          <CodeMirror
            value={draft || '# 暂无默认模板输出'}
            height='280px'
            editable={false}
            basicSetup
            extensions={[StreamLanguage.define(toml), EditorView.lineWrapping]}
          />
        ),
      });
    } catch {
      message.warning('当前资产类型暂不支持默认 TOML 预览，可切换高级 TOML 模式从集成中心载入模板');
    } finally {
      setPreviewLoading(false);
    }
  };

  // 未选择资产类型且无表单项又无草稿时不渲染空卡片
  if (!currentType && !hasFormSchema && !watchedConfigs) {
    return null;
  }

  // 物理服务器 / 虚拟服务器若无自定义扩展参数且非 custom_toml 则保持原样不额外展示空卡
  if (
    (currentType === '物理服务器' || currentType === '虚拟服务器') &&
    !hasFormSchema &&
    watchedParams?.config_mode !== 'custom_toml'
  ) {
    return null;
  }

  return (
    <>
      <Card
        {...panelBaseProps}
        className='card_base'
        title={
          <Space>
            <span>采集与扩展属性</span>
            {effectivePlugin && <Tag color='geekblue'>plugin: {effectivePlugin}</Tag>}
          </Space>
        }
        extra={
          <Space>
            <Radio.Group
              size='small'
              optionType='button'
              buttonStyle='solid'
              disabled={isReadOnly}
              value={configMode}
              onChange={(e) => switchMode(e.target.value)}
            >
              <Radio.Button value='form' disabled={!hasFormSchema}>
                标准表单模式
              </Radio.Button>
              <Radio.Button value='custom_toml'>高级 TOML 模式</Radio.Button>
            </Radio.Group>
            {configMode === 'form' && hasFormSchema && (
              <Button size='small' loading={previewLoading} onClick={handlePreviewDefaultToml}>
                预览 TOML
              </Button>
            )}
            {configMode === 'custom_toml' && !isReadOnly && (
              <Button size='small' type='primary' ghost onClick={() => setPickerVisible(true)}>
                从集成中心选模板
              </Button>
            )}
          </Space>
        }
      >
        <Form.Item hidden name={['params', 'config_mode']} initialValue={configMode}>
          <Input />
        </Form.Item>
        <Form.Item hidden name={['params', 'plugin_override']}>
          <Input />
        </Form.Item>

        {prereqNotice && (
          <Alert
            type='warning'
            showIcon
            style={{ marginBottom: 16 }}
            message={prereqNotice}
          />
        )}

        {secretDetection.hasConfiguredSentinel && (
          <Alert
            type='info'
            showIcon
            style={{ marginBottom: 16 }}
            message={`已检测到受保护的加密凭据占位符（${SECRET_CONFIGURED_SENTINEL} / {{secret:*}}）：保持占位符不变即可继续复用已存加密凭据；如需更新口令，请在下方凭据槽输入新值或直接替换占位符。`}
          />
        )}

        {hasFormSchema && (
          <div style={{ display: configMode === 'form' ? 'block' : 'none' }}>
            <AssetDynamicParams
              form={form}
              fields={paramsSchema}
              active={configMode === 'form'}
              currentType={currentType}
              mode={mode}
              assetId={assetId}
              storedPasswordFields={storedPasswordFields}
              onPasswordDraftChange={onPasswordDraftChange}
            />
          </div>
        )}

        <div style={{ display: configMode === 'custom_toml' || !hasFormSchema ? 'block' : 'none' }}>
          <Form.Item
            label='TOML 采集配置'
            name='configs'
            labelCol={{ span: 3 }}
            wrapperCol={{ span: 20 }}
            rules={[
              {
                validator: async (_rule, val) => {
                  if (configMode !== 'custom_toml' && hasFormSchema) return;
                  const check = validateCollectTomlPreSubmit(effectivePlugin, val);
                  if (!check.valid) {
                    throw new Error(check.error);
                  }
                },
              },
            ]}
          >
            <CodeMirror
              value={watchedConfigs}
              height='340px'
              basicSetup
              editable={!isReadOnly}
              onChange={(nextVal) => {
                form.setFieldsValue({ configs: nextVal });
              }}
              extensions={[
                StreamLanguage.define(toml),
                EditorView.lineWrapping,
                EditorView.theme({
                  '&': {
                    border: '1px solid #d9d9d9',
                    borderRadius: '2px',
                    backgroundColor: '#fafafa',
                  },
                  '&.cm-editor.cm-focused': {
                    outline: 'none',
                    borderColor: '#40a9ff',
                  },
                }),
              ]}
            />
          </Form.Item>

          {secretDetection.secretSlots.length > 0 && (
            <Row gutter={10}>
              {secretDetection.secretSlots.map((slot) => (
                <Col span={12} key={`secret-slot-${slot}`}>
                  <Form.Item
                    label={`凭据槽 (${slot})`}
                    name={['params', '__secret_inputs', slot]}
                  >
                    <ControlledSecretPasswordInput
                      disabled={isReadOnly}
                      hasStoredValue
                      placeholder='已配置加密凭据，留空保持不变，输入新值则覆盖更新'
                    />
                  </Form.Item>
                </Col>
              ))}
            </Row>
          )}
        </div>
      </Card>

      <CollectTplPickerModal
        visible={pickerVisible}
        defaultComponent={componentHint || currentType}
        defaultCate={effectivePlugin}
        onCancel={() => setPickerVisible(false)}
        onApply={(tpl) => {
          const applyDraft = () => {
            const curParams = form.getFieldValue('params') || {};
            form.setFieldsValue({
              configs: tpl.content,
              params: {
                ...curParams,
                config_mode: 'custom_toml',
              },
            });
            setPickerVisible(false);
            message.success(`已载入模板 [${tpl.cate}] ${tpl.name}`);
          };
          if (watchedConfigs && watchedConfigs.trim()) {
            Modal.confirm({
              title: '覆盖当前 TOML 草稿？',
              content: `即将用模板 [${tpl.cate}] ${tpl.name} 替换编辑器中的现有内容。`,
              onOk: applyDraft,
            });
          } else {
            applyDraft();
          }
        }}
      />
    </>
  );
};

export default AssetCollectConfigCard;
