import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { Form } from 'antd';

jest.mock('@/App', () => {
  const ReactMod = require('react');
  return {
    __esModule: true,
    CommonStateContext: ReactMod.createContext({
      profile: { id: 1, roles: ['Admin'] },
      permList: [],
      perms: [],
      busiGroups: [{ id: 1, name: 'DefaultBusiGroup' }],
    }),
    initTheme: { title: 'test', logo: '', icon: '' },
    normalizeLogoUrl: (v?: string) => v,
    default: () => null,
  };
});

jest.mock('@uiw/react-codemirror', () => ({
  __esModule: true,
  default: ({ value, onChange, editable = true }: any) =>
    require('react').createElement('textarea', {
      'data-testid': 'codemirror-toml-stub',
      readOnly: editable === false,
      value: value ?? '',
      onChange: (e: any) => onChange?.(e.target.value),
    }),
}));

jest.mock('@codemirror/view', () => ({
  __esModule: true,
  EditorView: { lineWrapping: {}, theme: () => ({}) },
}));

jest.mock('@codemirror/stream-parser', () => ({
  __esModule: true,
  StreamLanguage: { define: () => ({}) },
}));

jest.mock('@codemirror/legacy-modes/mode/toml', () => ({
  __esModule: true,
  toml: {},
}));

jest.mock('@/services/assets', () => ({
  __esModule: true,
  getAssetDefaultConfig: jest.fn(),
}));

import '@/i18n';
import { getAssetDefaultConfig } from '@/services/assets';
import {
  buildAssetCollectDeepLink,
  detectSecretPlaceholders,
  evaluateDependsOn,
  getPluginPrereqNotice,
  getUnsupportedCateGuidance,
  hasActiveTomlInstancesBlock,
  isUnsupportedAgentCate,
  matchAssetTypeForComponent,
  parseComponentsDeepLink,
  SECRET_CONFIGURED_SENTINEL,
  validateCollectTomlPreSubmit,
} from '@/pages/xh/assetmgt/components/collectMeta';
import AssetCollectConfigCard from '@/pages/xh/assetmgt/components/AssetCollectConfigCard';
import { AssetParamFieldSchema } from '@/pages/xh/assetmgt/components/AssetDynamicParams';
import { normalizeComponentLogoUrl } from '@/pages/builtInComponents/utils';
import { markPackStep, readPackProgress } from '@/pages/builtInComponents/packProgress';
import TableNGCompat, {
  buildTableNGModel,
} from '@/pages/dashboard/Renderer/Renderer/TableNGCompat';

describe('Batch 2 · Lane 2D integration center, dual-mode TOML card & dashboard compat suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. Deep-link protocol & 4-level asset type matching (including Dameng -> dameng)', () => {
    const sampleAssetTypes = [
      { name: 'MySQL', plugin: 'mysql', form: [{ name: 'address', label: '地址', type: 'input' }] },
      { name: '达梦', plugin: 'dameng', form: [{ name: 'host', label: '主机', type: 'input' }] },
      { name: 'HTTP服务', plugin: 'http_response', form: [{ name: 'urls', label: 'URL', type: 'input' }] },
      { name: 'Nginx', plugin: 'nginx', form: [{ name: 'urls', label: '状态页', type: 'input' }] },
      {
        name: 'Prometheus Exporter 抓取',
        plugin: 'prometheus',
        form: [{ name: 'urls', label: '抓取端点', type: 'stringArray' }],
      },
      { name: '通用采集插件 (高级TOML)', plugin: 'custom_plugin', form: [] },
    ];

    it('builds and parses /xh/assetmgt/add deep links losslessly', () => {
      const url = buildAssetCollectDeepLink({
        component: 'ClickHouse',
        component_id: 18,
        cate: 'clickhouse',
        payload_uuid: 1983845499531644,
      });
      expect(url).toContain('/xh/assetmgt/add?');
      const parsed = parseComponentsDeepLink(url.split('?')[1]);
      expect(parsed).toEqual({
        fromComponents: true,
        component: 'ClickHouse',
        componentId: 18,
        cate: 'clickhouse',
        payloadUuid: 1983845499531644,
      });
    });

    it('routes Dameng / cate=dmdb strictly to native 达梦(dameng) and skips upstream dmdb payload', () => {
      const res = matchAssetTypeForComponent(sampleAssetTypes, {
        component: 'Dameng',
        cate: 'dmdb',
      });
      expect(res.assetType?.name).toBe('达梦');
      expect(res.effectivePlugin).toBe('dameng');
      expect(res.skipUpstreamPayloadDraft).toBe(true);
      expect(res.recommendedMode).toBe('form');
    });

    it('matches semantic alias, Prometheus generic type, sub-plugin isolation, and custom_toml fallback', () => {
      const httpRes = matchAssetTypeForComponent(sampleAssetTypes, {
        component: 'HTTP_Response',
        cate: 'http_response',
      });
      expect(httpRes.assetType?.name).toBe('HTTP服务');
      expect(httpRes.recommendedMode).toBe('form');

      const promRes = matchAssetTypeForComponent(sampleAssetTypes, {
        component: 'Canal',
        cate: 'prometheus',
      });
      expect(promRes.assetType?.name).toBe('Prometheus Exporter 抓取');
      expect(promRes.effectivePlugin).toBe('prometheus');

      // Sub-plugin nginx_upstream_check must NOT wrongly use Nginx (plugin: nginx) form
      const subPluginRes = matchAssetTypeForComponent(sampleAssetTypes, {
        component: 'Nginx',
        cate: 'nginx_upstream_check',
      });
      expect(subPluginRes.assetType?.name).toBe('通用采集插件 (高级TOML)');
      expect(subPluginRes.recommendedMode).toBe('custom_toml');
      expect(subPluginRes.effectivePlugin).toBe('nginx_upstream_check');

      const longTailRes = matchAssetTypeForComponent(sampleAssetTypes, {
        component: 'Consul',
        cate: 'consul',
      });
      expect(longTailRes.assetType?.name).toBe('通用采集插件 (高级TOML)');
      expect(longTailRes.recommendedMode).toBe('custom_toml');
    });

    it('writes and reads pack progress step green check on save completion', () => {
      markPackStep('ClickHouse', 'collect');
      const progress = readPackProgress();
      expect(progress.ClickHouse).toContain('collect');
    });
  });

  describe('2. T-NC unsupported agent cates & T3 host prerequisite notices', () => {
    it('identifies all 15 T-NC unsupported cates and provides alternative guidance where available', () => {
      const tncCates = [
        'akamai',
        'azure',
        'cdn',
        'cloudflare',
        'emqx',
        'iis',
        'logs-agent',
        'meraki',
        'mongodb_cluster',
        'openstack',
        'rabbitmq_exporter',
        'radius',
        'rocketmq',
        'sshd',
        'zabbix',
      ];
      tncCates.forEach((c) => {
        expect(isUnsupportedAgentCate(c)).toBe(true);
      });
      expect(isUnsupportedAgentCate('mysql')).toBe(false);
      expect(isUnsupportedAgentCate('prometheus')).toBe(false);
      expect(isUnsupportedAgentCate('dameng')).toBe(false);

      expect(getUnsupportedCateGuidance('rocketmq').alternative?.cate).toBe('prometheus');
      expect(getUnsupportedCateGuidance('mongodb_cluster').alternative?.cate).toBe('mongodb');
    });

    it('returns host prerequisite / approval warnings for T3 plugins', () => {
      expect(getPluginPrereqNotice('exec')).toContain('上级组长');
      expect(getPluginPrereqNotice('smart')).toContain('smartctl');
      expect(getPluginPrereqNotice('nvidia_smi')).toContain('nvidia-smi');
      expect(getPluginPrereqNotice('ipmi')).toContain('ipmitool');
      expect(getPluginPrereqNotice('mysql')).toBeUndefined();
    });
  });

  describe('3. TOML [[instances]] & security pre-submit validation', () => {
    it('rejects multi-instance TOML when [[instances]] is commented out and passes when active', () => {
      const commentedToml = `
interval = 15
# [[instances]]
# endpoints = ["http://127.0.0.1:4151/stats"]
`;
      expect(hasActiveTomlInstancesBlock(commentedToml)).toBe(false);
      const failRes = validateCollectTomlPreSubmit('nsq', commentedToml);
      expect(failRes.valid).toBe(false);
      expect(failRes.error).toContain('[[instances]]');

      const activeToml = `
interval = 15
[[instances]]
endpoints = ["http://127.0.0.1:4151/stats"]
`;
      expect(hasActiveTomlInstancesBlock(activeToml)).toBe(true);
      expect(validateCollectTomlPreSubmit('nsq', activeToml)).toEqual({ valid: true });
    });

    it('allows single-instance plugins without [[instances]] and blocks host-overlap or raw cipher injection', () => {
      const singleToml = `
interval = 15
collect_per_mount = true
`;
      expect(validateCollectTomlPreSubmit('nfsclient', singleToml)).toEqual({ valid: true });
      expect(validateCollectTomlPreSubmit('systemd', singleToml)).toEqual({ valid: true });

      const overlap = validateCollectTomlPreSubmit('netstat', singleToml);
      expect(overlap.valid).toBe(false);
      expect(overlap.error).toContain('双倍上报');

      const cipherInject = validateCollectTomlPreSubmit(
        'mysql',
        '[[instances]]\naddress = "{{cipher}}deadbeef"\n',
      );
      expect(cipherInject.valid).toBe(false);
    });
  });

  describe('4. 8-control AssetDynamicParams, depends_on, sentinel notice & dual-mode card rendering', () => {
    it('evaluates generic depends_on conditions (OR of ANDs)', () => {
      const oauthRefreshDep = [{ use_auth: true, auth_type: 'oauth2', oauth2_use_refresh: true }];
      expect(evaluateDependsOn(oauthRefreshDep, { use_auth: false })).toBe(false);
      expect(evaluateDependsOn(oauthRefreshDep, { use_auth: true, auth_type: 'basic' })).toBe(false);
      expect(
        evaluateDependsOn(oauthRefreshDep, {
          use_auth: true,
          auth_type: 'oauth2',
          oauth2_use_refresh: true,
        }),
      ).toBe(true);
      expect(evaluateDependsOn(undefined, {})).toBe(true);
    });

    it('detects __LN_SECRET_CONFIGURED__ and {{secret:*}} placeholders', () => {
      const d1 = detectSecretPlaceholders(
        '[[instances]]\nuser = "mon"\nfield_a = "__LN_SECRET_CONFIGURED__"\nfield_b = "{{secret:dsn_slot_0}}"\n',
        {},
      );
      expect(d1.hasConfiguredSentinel).toBe(true);
      expect(d1.secretSlots).toContain('dsn_slot_0');

      const d2 = detectSecretPlaceholders('', { api_auth: SECRET_CONFIGURED_SENTINEL });
      expect(d2.hasConfiguredSentinel).toBe(true);
      expect(d2.secretSlots).toContain('api_auth');
    });

    it('renders 8 control types, T3 warning banner, __LN_SECRET_CONFIGURED__ banner, and toggles form <-> custom_toml', async () => {
      const eightControlsSchema: AssetParamFieldSchema[] = [
        { name: 'endpoint', label: '连接地址', type: 'input', required: true },
        { name: 'auth_val', label: '认证口令', type: 'password' },
        {
          name: 'protocol',
          label: '协议',
          type: 'select',
          options: [
            { label: 'HTTP', value: 'http' },
            { label: 'HTTPS', value: 'https' },
          ],
        },
        { name: 'use_tls', label: '开启TLS', type: 'checkbox' },
        {
          name: 'tls_ca',
          label: 'CA证书内容',
          type: 'textarea',
          depends_on: [{ use_tls: true }],
        },
        { name: 'timeout_sec', label: '超时秒数', type: 'number', min: 1, max: 60 },
        { name: 'scrape_urls', label: '多抓取端点', type: 'stringArray' },
        { name: 'custom_headers', label: '自定义请求头', type: 'keyValue' },
      ];

      function HostForm() {
        const [form] = Form.useForm();
        return (
          <Form
            form={form}
            initialValues={{
              params: {
                use_tls: false,
                auth_val: SECRET_CONFIGURED_SENTINEL,
              },
              configs: `[[instances]]\nurls = ["http://127.0.0.1:9100/metrics"]\ntoken = "${SECRET_CONFIGURED_SENTINEL}"\n`,
            }}
          >
            <AssetCollectConfigCard
              form={form}
              currentType='ExecCustom'
              plugin='exec'
              paramsSchema={eightControlsSchema}
              mode='edit'
            />
          </Form>
        );
      }

      const utils = render(<HostForm />);

      // T3 exec yellow warning & __LN_SECRET_CONFIGURED__ placeholder notice are both displayed
      expect(utils.getByText(/高权限脚本采集插件提示/)).toBeTruthy();
      expect(utils.getByText(/已检测到受保护的加密凭据占位符/)).toBeTruthy();

      // Form controls rendered; depends_on textarea initially hidden because use_tls=false
      expect(utils.getByText('连接地址')).toBeTruthy();
      expect(utils.getByText('多抓取端点')).toBeTruthy();
      expect(utils.getByText('添加键值对')).toBeTruthy();
      expect(utils.queryByText('CA证书内容')).toBeNull();

      // Switch to 高级 TOML 模式
      fireEvent.click(utils.getByText('高级 TOML 模式'));
      await waitFor(() => {
        const editor = utils.getByTestId('codemirror-toml-stub');
        expect(editor).toBeTruthy();
        expect(editor).toBeVisible();
      });
    });

    it('hydrates initial TOML draft and preview modal from backend res.dat.content contract', async () => {
      const mockedGetDefault = getAssetDefaultConfig as jest.Mock;
      mockedGetDefault.mockResolvedValue({
        dat: { content: '[[instances]]\nurls = ["http://127.0.0.1:9100/metrics"]\n' },
        err: '',
      });

      const schema: AssetParamFieldSchema[] = [
        { name: 'urls', label: '抓取端点', type: 'stringArray', required: true },
      ];

      function EmptyTomlHostForm() {
        const [form] = Form.useForm();
        return (
          <Form
            form={form}
            initialValues={{
              configs: '',
              params: {
                config_mode: 'form',
                urls: ['http://127.0.0.1:9100/metrics'],
              },
            }}
          >
            <AssetCollectConfigCard
              form={form}
              currentType='Prometheus Exporter 抓取'
              plugin='prometheus'
              paramsSchema={schema}
              mode='edit'
            />
          </Form>
        );
      }

      const utils = render(<EmptyTomlHostForm />);

      // 1) Preview TOML reads res.dat.content
      fireEvent.click(utils.getByText('预览 TOML'));
      await waitFor(() => {
        expect(mockedGetDefault).toHaveBeenCalledWith(
          'Prometheus Exporter 抓取',
          expect.objectContaining({ config_mode: 'form' }),
        );
      });

      // 2) Switching to custom_toml when configs is empty auto-populates editor with res.dat.content
      fireEvent.click(utils.getByText('高级 TOML 模式'));
      await waitFor(() => {
        const editors = utils.getAllByTestId('codemirror-toml-stub') as HTMLTextAreaElement[];
        expect(editors.length).toBeGreaterThanOrEqual(2);
        editors.forEach((ed) => {
          expect(ed.value).toContain('http://127.0.0.1:9100/metrics');
        });
      });
    });
  });

  describe('5. Logo URL prefix normalization & TableNGCompat zero-package renderer', () => {
    it('normalizes legacy prefix <-> /api/takin component logo URLs while keeping base64 intact', () => {
      const legacyApiPrefix = ['/api', 'n9e'].join('/');
      expect(normalizeComponentLogoUrl(`${legacyApiPrefix}/integrations/icon/MySQL/mysql.png`)).toBe(
        '/api/takin/integrations/icon/MySQL/mysql.png',
      );
      expect(normalizeComponentLogoUrl('integrations/icon/Redis/redis.png')).toBe(
        '/api/takin/integrations/icon/Redis/redis.png',
      );
      expect(normalizeComponentLogoUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(
        'data:image/svg+xml;base64,PHN2Zz4=',
      );
    });

    it('executes joinByField + organize + threshold overrides in TableNGCompat', () => {
      const series = [
        {
          refId: 'A',
          metric: { ident: 'node-01', env: 'prod' },
          data: [[1700000000, 88.5]],
        },
        {
          refId: 'B',
          metric: { ident: 'node-01', env: 'prod' },
          data: [[1700000000, 42.1]],
        },
      ];
      const panelValues: any = {
        type: 'tableNG',
        custom: { showHeader: true, filterable: true, cellOptions: { type: 'none' } },
        transformationsNG: [
          { id: 'joinByField', options: { mode: 'outer', byField: 'ident' } },
          {
            id: 'organize',
            options: {
              excludeByName: { __time_0: true, __time_1: true, env_0: true, env_1: true },
              renameByName: { ident: '机器', '__value_#A': 'CPU利用率', '__value_#B': '内存利用率' },
            },
          },
        ],
        overrides: [
          {
            matcher: { id: 'byName', value: 'CPU利用率' },
            properties: {
              cellOptions: { type: 'gauge' },
              standardOptions: { util: 'percent', decimals: 1, min: 0, max: 100 },
              thresholds: {
                mode: 'absolute',
                steps: [
                  { color: '#2c9d3d', value: null, type: 'base' },
                  { color: '#ff4d4f', value: 85, type: '' },
                ],
              },
            },
          },
        ],
        options: { standardOptions: { decimals: 1 } },
      };

      const model = buildTableNGModel(series, panelValues);
      expect(model.columns.map((c) => c.displayName)).toEqual(['机器', 'CPU利用率', '内存利用率']);
      expect(model.rows).toHaveLength(1);
      expect(model.rows[0].cells['机器'].text).toBe('node-01');
      expect(model.rows[0].cells['CPU利用率'].color).toBe('#ff4d4f');
      expect(model.rows[0].cells['CPU利用率'].cellType).toBe('gauge');

      const rendered = render(<TableNGCompat values={panelValues} series={series} />);
      expect(rendered.getByText('机器')).toBeTruthy();
      expect(rendered.getByText('node-01')).toBeTruthy();
    });
  });
});
