import {
  buildSnmpSubmitParams,
  isLegacySwitchAsset,
  isSnmpAssetDetail,
  SNMP_DEFAULT_PORT,
} from './SnmpCollectFields';
import type { SnmpCatalogDeviceType, SnmpCatalogVendor } from '@/services/assets';

const sampleVendor: SnmpCatalogVendor = {
  vendor_key: 'h3c',
  vendor_label: '华三',
  models: [
    { model_key: 'F5000-CN60-D', model_label: 'F5000-CN60-D', mib_ready: true, oid_count: 14 },
  ],
};

const sampleDeviceType: SnmpCatalogDeviceType = {
  dir_key: 'firewall',
  asset_type: '防火墙',
  label: '防火墙',
  vendors: [sampleVendor],
};

describe('SnmpCollectFields helpers', () => {
  test('legacy switch_legacy asset stays on legacy form while new snmp enters cascade mode', () => {
    expect(isLegacySwitchAsset({ plugin: 'switch_legacy', params: { address: '1.2.3.4' } })).toBe(true);
    expect(isSnmpAssetDetail({ plugin: 'switch_legacy', params: { address: '1.2.3.4' } })).toBe(false);

    expect(isLegacySwitchAsset({ plugin: 'snmp', params: { snmp_dir_type: 'switch' } })).toBe(false);
    expect(isSnmpAssetDetail({ plugin: 'snmp', params: { snmp_dir_type: 'switch' } })).toBe(true);

    expect(isLegacySwitchAsset({ plugin: 'switch_legacy', params: { snmp_dir_type: 'switch' } })).toBe(false);
    expect(isSnmpAssetDetail({ plugin: 'switch_legacy', params: { snmp_dir_type: 'switch' } })).toBe(true);
  });

  test('buildSnmpSubmitParams builds clean v2c payload and strips untouched password', () => {
    const createPayload = buildSnmpSubmitParams(
      {
        snmp_dir_type: 'firewall',
        snmp_vendor: 'h3c',
        snmp_model: 'F5000-CN60-D',
        snmp_port: '12611',
        snmp_version: 'v2c',
        community: 'demo-comm-val',
        sec_name: 'stale-v3-user',
        interval: ' 30s ',
        fields_with_a_password_entered: ['community'],
      },
      sampleDeviceType,
      sampleVendor,
      'haveValue',
    );

    expect(createPayload).toEqual({
      snmp_dir_type: 'firewall',
      snmp_vendor: 'h3c',
      snmp_model: 'F5000-CN60-D',
      snmp_port: 12611,
      snmp_version: 'v2c',
      interval: '30s',
      community: 'demo-comm-val',
    });

    const editPayload = buildSnmpSubmitParams(
      {
        snmp_vendor: 'h3c',
        snmp_model: 'F5000-CN60-D',
        snmp_port: undefined,
        snmp_version: 'v2c',
        community: 'haveValue',
      },
      sampleDeviceType,
      sampleVendor,
      'haveValue',
    );
    expect(editPayload.snmp_port).toBe(SNMP_DEFAULT_PORT);
    expect('community' in editPayload).toBe(false);
  });

  test('buildSnmpSubmitParams handles v3 sec_level pruning and edit password preservation', () => {
    const authPrivEdit = buildSnmpSubmitParams(
      {
        snmp_vendor: 'h3c',
        snmp_model: 'F5000-CN60-D',
        snmp_port: 12612,
        snmp_version: 'v3',
        sec_level: 'authPriv',
        sec_name: 'monitor_user',
        auth_protocol: 'SHA256',
        auth_password: 'new-auth-value',
        priv_protocol: 'AES',
        priv_password: '',
        context_name: '',
      },
      sampleDeviceType,
      sampleVendor,
      'haveValue',
    );

    expect(authPrivEdit).toEqual({
      snmp_dir_type: 'firewall',
      snmp_vendor: 'h3c',
      snmp_model: 'F5000-CN60-D',
      snmp_port: 12612,
      snmp_version: 'v3',
      sec_level: 'authPriv',
      sec_name: 'monitor_user',
      context_name: '',
      auth_protocol: 'SHA256',
      auth_password: 'new-auth-value',
      priv_protocol: 'AES',
    });
    expect('priv_password' in authPrivEdit).toBe(false);

    const authNoPriv = buildSnmpSubmitParams(
      {
        snmp_vendor: 'h3c',
        snmp_model: 'F5000-CN60-D',
        snmp_port: 161,
        snmp_version: 'v3',
        sec_level: 'authNoPriv',
        sec_name: 'ro_user',
        auth_protocol: 'SHA',
        auth_password: 'auth-only-val',
        priv_protocol: 'AES',
        priv_password: 'should-be-dropped',
      },
      sampleDeviceType,
      sampleVendor,
      'haveValue',
    );
    expect('priv_protocol' in authNoPriv).toBe(false);
    expect('priv_password' in authNoPriv).toBe(false);
    expect(authNoPriv.auth_protocol).toBe('SHA');

    const noAuth = buildSnmpSubmitParams(
      {
        snmp_vendor: 'h3c',
        snmp_model: 'F5000-CN60-D',
        snmp_port: 161,
        snmp_version: 'v3',
        sec_level: 'noAuthNoPriv',
        sec_name: 'guest',
        auth_protocol: 'SHA256',
        auth_password: 'drop-me',
      },
      sampleDeviceType,
      sampleVendor,
      'haveValue',
    );
    expect('auth_protocol' in noAuth).toBe(false);
    expect('auth_password' in noAuth).toBe(false);
    expect('priv_protocol' in noAuth).toBe(false);
  });
});
