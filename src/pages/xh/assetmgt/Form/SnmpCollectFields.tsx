import React, { useMemo } from 'react';
import { Card, Col, Form, Input, InputNumber, Row, Select } from 'antd';
import type { FormInstance } from 'antd';
import type {
  SnmpCatalog,
  SnmpCatalogDeviceType,
  SnmpCatalogModel,
  SnmpCatalogVendor,
} from '@/services/assets';

export const SNMP_DEFAULT_PORT = 161;
export const SNMP_DEFAULT_VERSION = 'v3';
export const SNMP_DEFAULT_SEC_LEVEL = 'authPriv';
export const SNMP_DEFAULT_AUTH_PROTOCOL = 'SHA256';
export const SNMP_DEFAULT_PRIV_PROTOCOL = 'AES';

export const SNMP_PASSWORD_FIELDS = ['community', 'auth_password', 'priv_password'] as const;

const DEFAULT_VERSIONS = ['v2c', 'v3'];
const DEFAULT_SEC_LEVELS = ['noAuthNoPriv', 'authNoPriv', 'authPriv'];
const DEFAULT_AUTH_PROTOCOLS = ['MD5', 'SHA', 'SHA224', 'SHA256', 'SHA384', 'SHA512'];
const DEFAULT_PRIV_PROTOCOLS = ['DES', 'AES', 'AES192', 'AES192C', 'AES256', 'AES256C'];
const DEFAULT_INTERVAL_OPTIONS = [
  { label: '15s', value: '15s' },
  { label: '30s', value: '30s' },
  { label: '60s', value: '60s' },
  { label: '300s', value: '300s' },
];

const VERSION_LABELS: Record<string, string> = {
  v2c: 'SNMP v2c',
  v3: 'SNMP v3',
};

const SEC_LEVEL_LABELS: Record<string, string> = {
  authPriv: 'authPriv（认证并加密）',
  authNoPriv: 'authNoPriv（仅认证不加密）',
  noAuthNoPriv: 'noAuthNoPriv（无认证无加密）',
};

/**
 * 判断编辑态详情是否属于老 switch_legacy 存量资产（无 snmp_dir_type）。
 * 此类老资产必须保持原动态 params（address + community）表单，严禁强切四级下拉。
 */
export function isLegacySwitchAsset(assetDetail: any): boolean {
  if (!assetDetail) {
    return false;
  }
  const dirType = typeof assetDetail?.params?.snmp_dir_type === 'string'
    ? assetDetail.params.snmp_dir_type.trim()
    : '';
  return assetDetail.plugin === 'switch_legacy' && !dirType;
}

/**
 * 判断资产详情是否属于新 SNMP 模式。
 */
export function isSnmpAssetDetail(assetDetail: any): boolean {
  if (!assetDetail) {
    return false;
  }
  const dirType = typeof assetDetail?.params?.snmp_dir_type === 'string'
    ? assetDetail.params.snmp_dir_type.trim()
    : '';
  return assetDetail.plugin === 'snmp' || Boolean(dirType);
}

/**
 * 组装提交给后端的干净 SNMP params 载荷：
 * - 确保 snmp_port 为有效数字（默认 161）
 * - 按协议版本与安全级别仅保留对应字段，清除无关或回显元数据字段
 * - 编辑态未修改的空密码或占位值直接省略，由后端保留原库密文
 */
export function buildSnmpSubmitParams(
  rawParams: Record<string, any> | undefined,
  matchedDeviceType: SnmpCatalogDeviceType,
  matchedVendor: SnmpCatalogVendor | undefined,
  passwordPlaceholderValue: string,
): Record<string, any> {
  const src = rawParams || {};
  const parsedPort = Number(src.snmp_port);
  const snmpPort = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
    ? parsedPort
    : SNMP_DEFAULT_PORT;
  const snmpVersion = src.snmp_version === 'v2c' ? 'v2c' : SNMP_DEFAULT_VERSION;

  const result: Record<string, any> = {
    snmp_dir_type: matchedDeviceType.dir_key,
    snmp_vendor: matchedVendor?.vendor_key || (typeof src.snmp_vendor === 'string' ? src.snmp_vendor.trim() : ''),
    snmp_model: typeof src.snmp_model === 'string' ? src.snmp_model.trim() : '',
    snmp_port: snmpPort,
    snmp_version: snmpVersion,
  };

  if (typeof src.interval === 'string' && src.interval.trim() !== '') {
    result.interval = src.interval.trim();
  }

  const normalizePassword = (val: any): string | undefined => {
    if (typeof val !== 'string') {
      return undefined;
    }
    if (!val || val === passwordPlaceholderValue) {
      return undefined;
    }
    return val;
  };

  if (snmpVersion === 'v2c') {
    const community = normalizePassword(src.community);
    if (community !== undefined) {
      result.community = community;
    }
    return result;
  }

  const secLevel = typeof src.sec_level === 'string' && src.sec_level
    ? src.sec_level
    : SNMP_DEFAULT_SEC_LEVEL;
  result.sec_level = secLevel;
  result.sec_name = typeof src.sec_name === 'string' ? src.sec_name.trim() : '';
  result.context_name = typeof src.context_name === 'string' ? src.context_name.trim() : '';

  if (secLevel === 'authNoPriv' || secLevel === 'authPriv') {
    result.auth_protocol = typeof src.auth_protocol === 'string' && src.auth_protocol
      ? src.auth_protocol
      : SNMP_DEFAULT_AUTH_PROTOCOL;
    const authPassword = normalizePassword(src.auth_password);
    if (authPassword !== undefined) {
      result.auth_password = authPassword;
    }
  }

  if (secLevel === 'authPriv') {
    result.priv_protocol = typeof src.priv_protocol === 'string' && src.priv_protocol
      ? src.priv_protocol
      : SNMP_DEFAULT_PRIV_PROTOCOL;
    const privPassword = normalizePassword(src.priv_password);
    if (privPassword !== undefined) {
      result.priv_password = privPassword;
    }
  }

  return result;
}

export interface SnmpCollectFieldsProps {
  form: FormInstance;
  catalog?: SnmpCatalog | null;
  isEdit: boolean;
  isView: boolean;
  storedPasswordFields: string[];
  selectedModel?: SnmpCatalogModel;
  panelBaseProps: any;
}

const SnmpCollectFields: React.FC<SnmpCollectFieldsProps> = ({
  form,
  catalog,
  isEdit,
  isView,
  storedPasswordFields,
  selectedModel,
  panelBaseProps,
}) => {
  const watchedVersion = Form.useWatch(['params', 'snmp_version'], form);
  const watchedSecLevel = Form.useWatch(['params', 'sec_level'], form);
  const watchedInterval = Form.useWatch(['params', 'interval'], form);

  const snmpVersion = watchedVersion || SNMP_DEFAULT_VERSION;
  const secLevel = watchedSecLevel || SNMP_DEFAULT_SEC_LEVEL;
  const isMibPending = selectedModel ? !selectedModel.mib_ready : false;

  const storedSet = useMemo(() => new Set(storedPasswordFields || []), [storedPasswordFields]);

  const versionOptions = useMemo(() => {
    const list = catalog?.versions?.length ? catalog.versions : DEFAULT_VERSIONS;
    return list.map((v) => ({
      value: v,
      label: VERSION_LABELS[v] || v,
    }));
  }, [catalog]);

  const secLevelOptions = useMemo(() => {
    const list = catalog?.v3_sec_levels?.length ? catalog.v3_sec_levels : DEFAULT_SEC_LEVELS;
    return list.map((v) => ({
      value: v,
      label: SEC_LEVEL_LABELS[v] || v,
    }));
  }, [catalog]);

  const authProtocolOptions = useMemo(() => {
    const list = catalog?.v3_auth_protocols?.length ? catalog.v3_auth_protocols : DEFAULT_AUTH_PROTOCOLS;
    return list.map((v) => ({ value: v, label: v }));
  }, [catalog]);

  const privProtocolOptions = useMemo(() => {
    const list = catalog?.v3_priv_protocols?.length ? catalog.v3_priv_protocols : DEFAULT_PRIV_PROTOCOLS;
    return list.map((v) => ({ value: v, label: v }));
  }, [catalog]);

  const intervalOptions = useMemo(() => {
    if (
      typeof watchedInterval === 'string' &&
      watchedInterval.trim() !== '' &&
      !DEFAULT_INTERVAL_OPTIONS.some((opt) => opt.value === watchedInterval)
    ) {
      return [{ label: watchedInterval, value: watchedInterval }, ...DEFAULT_INTERVAL_OPTIONS];
    }
    return DEFAULT_INTERVAL_OPTIONS;
  }, [watchedInterval]);

  const hasStoredCommunity = isEdit && storedSet.has('community');
  const hasStoredAuthPwd = isEdit && storedSet.has('auth_password');
  const hasStoredPrivPwd = isEdit && storedSet.has('priv_password');

  const requireCommunity = !isMibPending && !hasStoredCommunity;
  const requireSecName = !isMibPending;
  const requireAuthPwd = !isMibPending && !hasStoredAuthPwd;
  const requirePrivPwd = !isMibPending && !hasStoredPrivPwd;

  const handleVersionChange = (nextVersion: string) => {
    if (nextVersion === 'v3') {
      const curParams = form.getFieldValue('params') || {};
      const patch: Record<string, any> = { ...curParams, snmp_version: 'v3' };
      if (!patch.sec_level) {
        patch.sec_level = SNMP_DEFAULT_SEC_LEVEL;
      }
      if (!patch.auth_protocol) {
        patch.auth_protocol = SNMP_DEFAULT_AUTH_PROTOCOL;
      }
      if (!patch.priv_protocol) {
        patch.priv_protocol = SNMP_DEFAULT_PRIV_PROTOCOL;
      }
      form.setFieldsValue({ params: patch });
    }
  };

  const handleSecLevelChange = (nextLevel: string) => {
    const curParams = form.getFieldValue('params') || {};
    const patch: Record<string, any> = { ...curParams, sec_level: nextLevel };
    if ((nextLevel === 'authNoPriv' || nextLevel === 'authPriv') && !patch.auth_protocol) {
      patch.auth_protocol = SNMP_DEFAULT_AUTH_PROTOCOL;
    }
    if (nextLevel === 'authPriv' && !patch.priv_protocol) {
      patch.priv_protocol = SNMP_DEFAULT_PRIV_PROTOCOL;
    }
    form.setFieldsValue({ params: patch });
  };

  const buildV3PasswordRules = (label: string, required: boolean) => [
    {
      required,
      message: `请输入${label}`,
    },
    {
      validator: (_rule: any, value: any) => {
        if (!value) {
          return Promise.resolve();
        }
        if (String(value).length < 8) {
          return Promise.reject(new Error(`${label}长度不能少于 8 位`));
        }
        return Promise.resolve();
      },
    },
  ];

  const showAuthFields = snmpVersion === 'v3' && (secLevel === 'authNoPriv' || secLevel === 'authPriv');
  const showPrivFields = snmpVersion === 'v3' && secLevel === 'authPriv';

  return (
    <Card {...panelBaseProps} title='SNMP 协议与密钥配置' className='card_base'>
      <Row gutter={10}>
        <Col span={12}>
          <Form.Item
            label='SNMP 端口'
            name={['params', 'snmp_port']}
            initialValue={SNMP_DEFAULT_PORT}
            rules={[
              { required: true, message: '请输入 SNMP 端口' },
              {
                type: 'number',
                min: 1,
                max: 65535,
                message: '端口范围需在 1 ~ 65535 之间',
              },
            ]}
          >
            <InputNumber
              min={1}
              max={65535}
              precision={0}
              style={{ width: '100%' }}
              placeholder='默认 161'
            />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label='SNMP 协议版本'
            name={['params', 'snmp_version']}
            initialValue={SNMP_DEFAULT_VERSION}
            rules={[{ required: true, message: '请选择 SNMP 协议版本' }]}
          >
            <Select
              style={{ width: '100%' }}
              options={versionOptions}
              placeholder='请选择 SNMP 协议版本'
              onChange={handleVersionChange}
            />
          </Form.Item>
        </Col>

        {snmpVersion === 'v2c' && (
          <Col span={12}>
            <Form.Item
              label='团体字 (Community)'
              name={['params', 'community']}
              rules={[{ required: requireCommunity, message: '请输入团体字 (Community)' }]}
            >
              <Input.Password
                autoComplete='new-password'
                visibilityToggle={!isView}
                placeholder={
                  isView
                    ? hasStoredCommunity
                      ? '已配置团体字'
                      : '未配置'
                    : hasStoredCommunity
                      ? '已配置团体字，留空表示不修改'
                      : '请输入团体字 (Community)'
                }
              />
            </Form.Item>
          </Col>
        )}

        {snmpVersion === 'v3' && (
          <>
            <Col span={12}>
              <Form.Item
                label='安全级别'
                name={['params', 'sec_level']}
                initialValue={SNMP_DEFAULT_SEC_LEVEL}
                rules={[{ required: true, message: '请选择安全级别' }]}
              >
                <Select
                  style={{ width: '100%' }}
                  options={secLevelOptions}
                  placeholder='请选择安全级别'
                  onChange={handleSecLevelChange}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label='用户名'
                name={['params', 'sec_name']}
                rules={[{ required: requireSecName, whitespace: true, message: '请输入 SNMP v3 用户名' }]}
              >
                <Input placeholder='请输入 SNMP v3 用户名' />
              </Form.Item>
            </Col>

            {showAuthFields && (
              <>
                <Col span={12}>
                  <Form.Item
                    label='认证算法'
                    name={['params', 'auth_protocol']}
                    initialValue={SNMP_DEFAULT_AUTH_PROTOCOL}
                    rules={[{ required: true, message: '请选择认证算法' }]}
                  >
                    <Select
                      style={{ width: '100%' }}
                      options={authProtocolOptions}
                      placeholder='请选择认证算法'
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    label='认证密码'
                    name={['params', 'auth_password']}
                    rules={buildV3PasswordRules('认证密码', requireAuthPwd)}
                  >
                    <Input.Password
                      autoComplete='new-password'
                      visibilityToggle={!isView}
                      placeholder={
                        isView
                          ? hasStoredAuthPwd
                            ? '已配置认证密码'
                            : '未配置'
                          : hasStoredAuthPwd
                            ? '已配置认证密码，留空表示不修改'
                            : '请输入认证密码（不少于 8 位）'
                      }
                    />
                  </Form.Item>
                </Col>
              </>
            )}

            {showPrivFields && (
              <>
                <Col span={12}>
                  <Form.Item
                    label='加密算法'
                    name={['params', 'priv_protocol']}
                    initialValue={SNMP_DEFAULT_PRIV_PROTOCOL}
                    rules={[{ required: true, message: '请选择加密算法' }]}
                  >
                    <Select
                      style={{ width: '100%' }}
                      options={privProtocolOptions}
                      placeholder='请选择加密算法'
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    label='加密密码'
                    name={['params', 'priv_password']}
                    rules={buildV3PasswordRules('加密密码', requirePrivPwd)}
                  >
                    <Input.Password
                      autoComplete='new-password'
                      visibilityToggle={!isView}
                      placeholder={
                        isView
                          ? hasStoredPrivPwd
                            ? '已配置加密密码'
                            : '未配置'
                          : hasStoredPrivPwd
                            ? '已配置加密密码，留空表示不修改'
                            : '请输入加密密码（不少于 8 位）'
                      }
                    />
                  </Form.Item>
                </Col>
              </>
            )}

            <Col span={12}>
              <Form.Item
                label='上下文名称'
                name={['params', 'context_name']}
                initialValue=''
              >
                <Input placeholder='选填，默认为空' />
              </Form.Item>
            </Col>
          </>
        )}

        <Col span={12}>
          <Form.Item
            label='采集周期'
            name={['params', 'interval']}
          >
            <Select
              allowClear
              style={{ width: '100%' }}
              options={intervalOptions}
              placeholder='留空继承探针默认周期'
            />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  );
};

export default SnmpCollectFields;
