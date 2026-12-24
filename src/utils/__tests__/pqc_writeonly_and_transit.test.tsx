import React, { useState } from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react';
import { Form } from 'antd';
import * as nodeCrypto from 'crypto';

jest.mock('@/App', () => ({
  CommonStateContext: React.createContext({
    profile: { id: 1, roles: ['Admin'] },
    permList: [],
    busiGroups: [],
  }),
  initTheme: { title: 'Takin', icon: '', logo: '' },
  normalizeLogoUrl: (u: string) => u,
}));

import '@/i18n';
import '@/pages/aiConfig/llmConfigs/locale';
import {
  OAEP_WIRE_PREFIX,
  __resetTransitCryptoCacheForTest,
  encryptTransitPassword,
} from '@/utils/transitCrypto';
import {
  ENDPOINT_CHANGED_REENTER_HINT,
  LLM_ENDPOINT_CHANGED_REENTER_HINT,
  SECRET_CONFIGURED_SENTINEL,
  WRITE_ONLY_CLEARED_PLACEHOLDER,
  WRITE_ONLY_PLACEHOLDER,
  buildClearSecrets,
  buildWriteOnlyPasswordRules,
  containsSecretSentinel,
  getWriteOnlyPlaceholder,
  hasEndpointChanged,
  isSecretConfigured,
} from '@/utils/writeOnlySecret';
import { DatasourceWriteOnlyProvider } from '@/pages/datasource/writeOnlyContext';
import HTTP from '@/pages/datasource/components/items/HTTP';
import BasicAuth from '@/pages/datasource/components/items/BasicAuth';
import LLMConfigForm from '@/pages/aiConfig/llmConfigs/pages/Form';

function spkiDerToPem(derBuffer: ArrayBuffer): string {
  const b64 = Buffer.from(new Uint8Array(derBuffer)).toString('base64');
  const lines = b64.match(/.{1,64}/g) || [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----`;
}

function base64UrlToBuffer(b64url: string): Buffer {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const full = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  return Buffer.from(full, 'base64');
}

describe('Batch 3 · Lane 3D: WebCrypto RSA-OAEP-SHA256 Transit & Write-Only Zero-Echo Suite', () => {
  const subtle = (nodeCrypto.webcrypto as unknown as Crypto).subtle;

  beforeEach(() => {
    __resetTransitCryptoCacheForTest();
  });

  describe('1. Browser-native WebCrypto RSA-OAEP-SHA256 (transitCrypto)', () => {
    it('imports SPKI PEM, encrypts { p, ts } into oaep:v1:<kid>:<b64url>, and decrypts cleanly with private key', async () => {
      const keyPair = await subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: Buffer.from([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['encrypt', 'decrypt'],
      );
      const spkiDer = await subtle.exportKey('spki', keyPair.publicKey);
      const spkiPem = spkiDerToPem(spkiDer);

      const serverUnix = 1766620000;
      const syntheticInput = 'unit-test-input-alpha';

      const wireToken = await encryptTransitPassword(syntheticInput, {
        subtle,
        nowMs: () => serverUnix * 1000,
        configFetcher: async () => ({
          err: '',
          dat: {
            enabled: true,
            kid: 'k-oaep-01',
            server_unix: serverUnix,
            suite: 'RSA-OAEP-SHA256',
            oaep_public_key_pem: spkiPem,
          },
        }),
      });

      expect(wireToken.startsWith(`${OAEP_WIRE_PREFIX}k-oaep-01:`)).toBe(true);
      const parts = wireToken.split(':');
      expect(parts.length).toBe(4);
      const b64urlPayload = parts[3];
      // RFC 4648 §5 unpadded Base64URL
      expect(b64urlPayload).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(b64urlPayload.includes('=')).toBe(false);

      const decryptedBuf = await subtle.decrypt(
        { name: 'RSA-OAEP' },
        keyPair.privateKey,
        base64UrlToBuffer(b64urlPayload),
      );
      const parsed = JSON.parse(Buffer.from(new Uint8Array(decryptedBuf)).toString('utf8'));
      expect(parsed).toEqual({
        p: syntheticInput,
        ts: serverUnix,
      });

      // Idempotency guard: already-wrapped oaep:v1 token is never double-encrypted
      const secondPass = await encryptTransitPassword(wireToken, { subtle });
      expect(secondPass).toBe(wireToken);
    });

    it('caches crypto-config within TTL, advances ts monotonically, and refreshes after TTL expiry', async () => {
      const keyPair = await subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: Buffer.from([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['encrypt', 'decrypt'],
      );
      const spkiPem = spkiDerToPem(await subtle.exportKey('spki', keyPair.publicKey));

      let currentNowMs = 1_766_620_000_000;
      const requestSpy = jest.spyOn(require('@/utils/request'), 'default').mockImplementation(async () => ({
        err: '',
        dat: {
          enabled: true,
          kid: 'k-cache',
          server_unix: Math.floor(currentNowMs / 1000),
          suite: 'RSA-OAEP-SHA256',
          oaep_public_key_pem: spkiPem,
        },
      }));

      try {
        const token1 = await encryptTransitPassword('unit-test-input-1', {
          subtle,
          nowMs: () => currentNowMs,
        });
        expect(requestSpy).toHaveBeenCalledTimes(1);

        // +15s within 60s TTL -> reuses cached public key and advances ts by +15s
        currentNowMs += 15_000;
        const token2 = await encryptTransitPassword('unit-test-input-2', {
          subtle,
          nowMs: () => currentNowMs,
        });
        expect(requestSpy).toHaveBeenCalledTimes(1);

        const cipher2 = base64UrlToBuffer(token2.split(':')[3]);
        const plain2 = JSON.parse(
          Buffer.from(new Uint8Array(await subtle.decrypt({ name: 'RSA-OAEP' }, keyPair.privateKey, cipher2))).toString(
            'utf8',
          ),
        );
        expect(plain2).toEqual({
          p: 'unit-test-input-2',
          ts: 1_766_620_015,
        });
        expect(token1).not.toBe(token2);

        // +65s past 60s TTL -> auto-refreshes config
        currentNowMs += 50_000;
        await encryptTransitPassword('unit-test-input-3', {
          subtle,
          nowMs: () => currentNowMs,
        });
        expect(requestSpy).toHaveBeenCalledTimes(2);
      } finally {
        requestSpy.mockRestore();
      }
    });

    it('degrades safely when SubtleCrypto is unavailable (non-HTTPS HTTP) or backend enabled=false', async () => {
      const rawInput = 'unit-test-fallback-val';
      const noSubtleResult = await encryptTransitPassword(rawInput, {
        subtle: null,
      });
      expect(noSubtleResult).toBe(rawInput);

      const disabledResult = await encryptTransitPassword(rawInput, {
        subtle,
        configFetcher: async () => ({
          err: '',
          dat: { enabled: false, kid: 'oaep-v1', server_unix: 1766620000, oaep_public_key_pem: '' },
        }),
      });
      expect(disabledResult).toBe(rawInput);

      const errorResult = await encryptTransitPassword(rawInput, {
        subtle,
        configFetcher: async () => {
          throw new Error('network unreachable');
        },
      });
      expect(errorResult).toBe(rawInput);
    });
  });

  describe('2. Write-Only Zero-Echo Helpers (writeOnlySecret)', () => {
    it('matches configured_secrets dot-paths, shard wildcards, and metadata flags accurately', () => {
      const dsRecord = {
        configured_secrets: [
          'auth.basic_auth_password',
          'settings.ck.password',
          'settings.mysql.shards.0.mysql.password',
          'http.headers.Authorization',
        ],
      };

      expect(isSecretConfigured(dsRecord, 'auth.basic_auth_password')).toBe(true);
      expect(isSecretConfigured(dsRecord, 'settings.ck.password')).toBe(true);
      expect(isSecretConfigured(dsRecord, 'settings.mysql.shards.0.mysql.password')).toBe(true);
      expect(isSecretConfigured(dsRecord, 'settings.mysql.shards.1.mysql.password')).toBe(false);
      expect(isSecretConfigured(dsRecord, 'http.headers.Authorization')).toBe(true);
      expect(isSecretConfigured(dsRecord, 'http.headers.X-Trace')).toBe(false);

      const wildcardShardRecord = {
        configured_secrets: ['settings.mysql.shards[*].mysql.password'],
      };
      expect(isSecretConfigured(wildcardShardRecord, 'settings.mysql.shards.0.mysql.password')).toBe(true);

      expect(isSecretConfigured({ has_api_key: true }, 'api_key')).toBe(true);
      expect(isSecretConfigured({ has_secret: true }, 'basic_auth_pass')).toBe(true);
      expect(isSecretConfigured({ has_ext_password: true }, 'ext_password')).toBe(true);
      expect(
        isSecretConfigured({ configured_contacts: ['dingtalk_robot_token'] }, 'contacts.dingtalk_robot_token'),
      ).toBe(true);
      expect(isSecretConfigured({ content: SECRET_CONFIGURED_SENTINEL }, 'content')).toBe(true);
      expect(containsSecretSentinel(`client_secret = "${SECRET_CONFIGURED_SENTINEL}"`)).toBe(true);
    });

    it('builds clear_secrets and automatically excludes paths where a new replacement value was entered', () => {
      const clearState = {
        'auth.basic_auth_password': true,
        'settings.ck.password': true,
        'settings.os.basic.os.password': true,
        'http.headers.X-Old': false,
      };

      // User left basic_auth_password empty (so clear it), typed a new ck.password (so keep new value, do not clear!)
      const submittedValues = {
        auth: { basic_auth_password: '' },
        settings: {
          'ck.password': 'new-unit-input-value',
          'os.basic': {
            'os.password': '',
          },
        },
      };

      expect(buildClearSecrets(clearState, submittedValues)).toEqual([
        'auth.basic_auth_password',
        'settings.os.basic.os.password',
      ]);
    });

    it('detects endpoint changes and generates edit-safe validation rules & placeholders', () => {
      expect(
        hasEndpointChanged(
          { url: 'http://127.0.0.1:9090', nodes: ['10.0.0.1:9000'] },
          { url: 'http://127.0.0.1:9090 ', nodes: ['10.0.0.1:9000', ''] },
        ),
      ).toBe(false);

      expect(
        hasEndpointChanged(
          { url: 'http://127.0.0.1:9090' },
          { url: 'http://10.99.0.5:9090' },
        ),
      ).toBe(true);

      expect(getWriteOnlyPlaceholder({ isConfigured: false, defaultPlaceholder: '请输入' })).toBe('请输入');
      expect(getWriteOnlyPlaceholder({ isConfigured: true, isCleared: false })).toBe(WRITE_ONLY_PLACEHOLDER);
      expect(getWriteOnlyPlaceholder({ isConfigured: true, isCleared: true })).toBe(WRITE_ONLY_CLEARED_PLACEHOLDER);

      expect(buildWriteOnlyPasswordRules({ required: true, isConfigured: false })[0].required).toBe(true);
      expect(buildWriteOnlyPasswordRules({ required: true, isConfigured: true, isCleared: false })[0].required).toBe(
        false,
      );
      expect(buildWriteOnlyPasswordRules({ required: true, isConfigured: true, isCleared: true })[0].required).toBe(
        true,
      );
    });
  });

  describe('3. Datasource & AI LLM Write-Only Form Integration', () => {
    it('Datasource edit form allows empty configured password, warns on URL change, and toggles clear_secrets', async () => {
      const onCapturedSubmit = jest.fn();
      const rawData = {
        id: 42,
        plugin_type: 'tdengine',
        http: { url: 'http://127.0.0.1:6041', timeout: 10000 },
        auth: { basic_auth_user: 'ops_reader', basic_auth_password: '' },
        configured_secrets: ['auth.basic_auth_password'],
      };

      function Harness() {
        const [form] = Form.useForm();
        const [clearMap, setClearMap] = useState<Record<string, boolean>>({});
        return (
          <DatasourceWriteOnlyProvider
            isEdit
            rawData={rawData}
            clearSecretsMap={clearMap}
            onToggleClearSecret={(dotPath, force) =>
              setClearMap((prev) => ({
                ...prev,
                [dotPath]: typeof force === 'boolean' ? force : !prev[dotPath],
              }))
            }
          >
            <Form
              form={form}
              initialValues={rawData}
              onFinish={(vals) => {
                onCapturedSubmit({
                  ...vals,
                  clear_secrets: buildClearSecrets(clearMap, vals),
                });
              }}
            >
              <HTTP />
              <BasicAuth required pairRequired />
              <button type='submit' data-testid='ds-submit'>
                Submit
              </button>
            </Form>
          </DatasourceWriteOnlyProvider>
        );
      }

      const { container, queryByText, getByText, getByTestId } = render(<Harness />);
      const pwdInput = container.querySelector('#auth_basic_auth_password') as HTMLInputElement;
      expect(pwdInput).toBeTruthy();
      expect(pwdInput.getAttribute('placeholder')).toBe(WRITE_ONLY_PLACEHOLDER);
      expect(queryByText(ENDPOINT_CHANGED_REENTER_HINT)).toBeNull();

      // 1) Submitting directly without touching password passes required & pairRequired validation!
      fireEvent.click(getByTestId('ds-submit'));
      await waitFor(() => {
        expect(onCapturedSubmit).toHaveBeenCalledTimes(1);
      });
      expect(onCapturedSubmit.mock.calls[0][0].auth.basic_auth_password).toBe('');
      expect(onCapturedSubmit.mock.calls[0][0].clear_secrets).toEqual([]);

      // 2) Modifying URL triggers gentle endpoint-binding warning banner
      const urlInput = container.querySelector('#http_url') as HTMLInputElement;
      fireEvent.change(urlInput, { target: { value: 'http://10.20.30.40:6041' } });
      await waitFor(() => {
        expect(getByText(ENDPOINT_CHANGED_REENTER_HINT)).toBeTruthy();
      });

      // Typing a replacement credential dismisses the endpoint warning
      fireEvent.change(pwdInput, { target: { value: 'unit-replacement-val' } });
      await waitFor(() => {
        expect(queryByText(ENDPOINT_CHANGED_REENTER_HINT)).toBeNull();
      });

      // 3) Clicking "清空已存凭据" clears input and updates placeholder
      fireEvent.click(getByText('清空已存凭据'));
      await waitFor(() => {
        expect(pwdInput.getAttribute('placeholder')).toBe(WRITE_ONLY_CLEARED_PLACEHOLDER);
        expect(getByText('撤销清空')).toBeTruthy();
      });
    });

    it('AI LLM edit form honors has_api_key without sk-**** mask and warns when api_url changes', async () => {
      const initialRecord: any = {
        id: 9,
        name: 'prod-llm',
        enabled: true,
        is_default: false,
        api_type: 'openai',
        api_url: 'https://llm.corp.internal/v1',
        api_key: '',
        has_api_key: true,
        configured_secrets: ['api_key'],
        model: 'qwen-plus',
        extra_config: { proxy: '' },
      };

      let exposedForm: any;
      function LLMHarness() {
        const [form] = Form.useForm();
        exposedForm = form;
        const [clearMap, setClearMap] = useState<Record<string, boolean>>({});
        React.useEffect(() => {
          form.setFieldsValue(initialRecord);
        }, [form]);
        return (
          <LLMConfigForm
            form={form}
            initialRecord={initialRecord}
            clearSecretsMap={clearMap}
            onToggleClearSecret={(dotPath, force) =>
              setClearMap((prev) => ({
                ...prev,
                [dotPath]: typeof force === 'boolean' ? force : !prev[dotPath],
              }))
            }
          />
        );
      }

      const { container, queryByText, getByText } = render(<LLMHarness />);
      const apiKeyInput = container.querySelector('#api_key') as HTMLInputElement;
      expect(apiKeyInput).toBeTruthy();
      expect(apiKeyInput.getAttribute('placeholder')).toBe(WRITE_ONLY_PLACEHOLDER);

      // Validate passes when api_key is left empty in edit mode
      let validated: any;
      await act(async () => {
        validated = await exposedForm.validateFields();
      });
      expect(validated.api_key).toBe('');

      // Changing api_url shows re-enter API Key warning
      const apiUrlInput = container.querySelector('#api_url') as HTMLInputElement;
      fireEvent.change(apiUrlInput, { target: { value: 'https://new-gateway.corp.internal/v1' } });
      await waitFor(() => {
        expect(getByText(LLM_ENDPOINT_CHANGED_REENTER_HINT)).toBeTruthy();
      });

      // Typing new API Key clears the warning
      fireEvent.change(apiKeyInput, { target: { value: 'unit-new-llm-key' } });
      await waitFor(() => {
        expect(queryByText(LLM_ENDPOINT_CHANGED_REENTER_HINT)).toBeNull();
      });
    });
  });
});
