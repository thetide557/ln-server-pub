import React from 'react';
import { Form, Space, Input, Button, Row, Col } from 'antd';
import { DeleteOutlined, MinusCircleOutlined, PlusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { getWriteOnlyPlaceholder } from '@/utils/writeOnlySecret';
import { DatasourceClearSecretButton, useDatasourceWriteOnly } from '@/pages/datasource/writeOnlyContext';

export default function Headers() {
  const { t } = useTranslation('datasourceManage');
  const { isPathConfigured, isPathCleared } = useDatasourceWriteOnly();
  return (
    <div>
      <Form.List name={['http', 'headers']}>
        {(fields, { add, remove }) => (
          <>
            <div className='page-title' style={{ marginTop: '8px' }}>
              {t('form.headers')} <PlusCircleOutlined style={{ marginLeft: '16px', cursor: 'pointer', fontSize: '14px' }} onClick={() => add()} />
            </div>
            {fields.map(({ key, name }) => (
              <Row gutter={16} align='middle' key={key}>
                <Col flex={1}>
                  <Form.Item label='Header' name={[name, 'key']}>
                    <Input placeholder='X-Custom-Header' />
                  </Form.Item>
                </Col>
                <Col flex={1}>
                  <Form.Item noStyle shouldUpdate>
                    {({ getFieldValue }) => {
                      const headerKey = getFieldValue(['http', 'headers', name, 'key']);
                      const dotPath = headerKey ? `http.headers.${headerKey}` : '';
                      const isConfigured = Boolean(dotPath && isPathConfigured([dotPath, `settings.influxdb.headers.${headerKey}`]));
                      const isCleared = Boolean(dotPath && isPathCleared(dotPath));
                      return (
                        <Form.Item
                          label={
                            <span>
                              Value
                              {dotPath ? (
                                <DatasourceClearSecretButton
                                  dotPath={dotPath}
                                  candidatePaths={[dotPath, `settings.influxdb.headers.${headerKey}`]}
                                  fieldNamePath={['http', 'headers', name, 'value']}
                                />
                              ) : null}
                            </span>
                          }
                          name={[name, 'value']}
                        >
                          <Input
                            placeholder={getWriteOnlyPlaceholder({
                              isConfigured,
                              isCleared,
                              defaultPlaceholder: 'Header Value',
                            })}
                          />
                        </Form.Item>
                      );
                    }}
                  </Form.Item>
                </Col>
                <Col>
                  <MinusCircleOutlined style={{ cursor: 'pointer', fontSize: '14px', margin: '8px 16px 0 0' }} onClick={() => remove(name)} />
                </Col>
              </Row>
            ))}
          </>
        )}
      </Form.List>
    </div>
  );
}
