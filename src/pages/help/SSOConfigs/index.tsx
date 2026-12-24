import React, { useState, useEffect, useContext } from 'react';
import { Alert, Tabs, Button, Card, message } from 'antd';
import _ from 'lodash';
import { useTranslation } from 'react-i18next';
import CodeMirror from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import PageLayout from '@/components/pageLayout';
import { getSSOConfigs, putSSOConfig } from './services';
import { CommonStateContext } from '@/App';
import { SSOConfigType } from './types';
import {
  SECRET_CONFIGURED_SENTINEL,
  containsSecretSentinel,
  isSecretConfigured,
} from '@/utils/writeOnlySecret';
import './locale';
//@ts-ignore
import Global from 'plus:/parcels/SSOConfigs/Global';

export default function index() {
  const { t } = useTranslation('SSOConfigs');
  const [data, setData] = useState<SSOConfigType[]>([]);
  const { profile, permList } = useContext(CommonStateContext);

  useEffect(() => {
    getSSOConfigs().then((res) => {
      setData(res);
    });
  }, []);

  return (
    <PageLayout title={t('title')}>
      <main
        style={{
          padding: '10px 12px',
        }}
      >
        <Global SSOConfigs={data} />
        <Card
          bordered
          size='small'
          bodyStyle={{
            paddingTop: 2,
          }}
        >
          <Tabs>
            {data.map((item) => {
              return (
                <Tabs.TabPane tab={item.name} key={item.id}>
                  <div>
                    {(containsSecretSentinel(item.content) ||
                      isSecretConfigured(item, ['content', 'client_secret'])) && (
                      <Alert
                        type='info'
                        showIcon
                        style={{ marginBottom: 12 }}
                        message={`已检测到加密凭据占位符 ${SECRET_CONFIGURED_SENTINEL}：保持该占位符不变将继续复用服务端已加密凭据；若修改了 SSO 服务端地址，请将占位符替换为真实密钥后再保存。`}
                      />
                    )}
                    <CodeMirror
                      value={item.content}
                      onChange={(value) => {
                        const dataClone = _.cloneDeep(data);
                        const curItem = _.find(dataClone, (i) => i.id === item.id);
                        if (curItem) {
                          curItem.content = value;
                        }
                        setData(dataClone);
                      }}
                      height='auto'
                      theme='light'
                      basicSetup
                      editable
                      extensions={[
                        EditorView.lineWrapping,
                        EditorView.theme({
                          '&': {
                            backgroundColor: '#F6F6F6 !important',
                          },
                          '&.cm-editor.cm-focused': {
                            outline: 'unset',
                          },
                        }),
                      ]}
                    />
                    {
                      (profile.roles?.includes("Admin") || permList.includes("/help/sso/save")) && <Button 
                      type='primary'
                      style={{ marginTop: 16 }}
                      onClick={() => {
                        const curItem = _.find(data, (i) => i.id === item.id);
                        if (curItem) {
                          putSSOConfig(curItem).then(() => {
                            message.success(t('common:success.save'));
                          });
                        }
                      }}
                    >
                      {t('common:btn.save')}
                    </Button>
                    }
                  </div>
                </Tabs.TabPane>
              );
            })}
          </Tabs>
        </Card>
      </main>
    </PageLayout>
  );
}
