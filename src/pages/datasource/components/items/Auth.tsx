import React from 'react';
import { Col, Form, Input, Row } from 'antd';
import { buildWriteOnlyPasswordRules, getWriteOnlyPlaceholder } from '@/utils/writeOnlySecret';
import { DatasourceClearSecretButton, useDatasourceWriteOnly } from '@/pages/datasource/writeOnlyContext';

export default function Auth({ namePrefix, type }) {
  const { isPathConfigured, isPathCleared } = useDatasourceWriteOnly();
  const secretFieldPath = [...namePrefix, `${type}.access_key_secret`];
  const secretDotPath = secretFieldPath.join('.');
  const isConfigured = isPathConfigured(secretDotPath);
  const isCleared = isPathCleared(secretDotPath);

  return (
    <>
      <div className='page-title'>授权</div>
      <Row gutter={16}>
        <Col flex={'1'}>
          <Form.Item label='AccessKey ID' name={[...namePrefix, `${type}.access_key_id`]} rules={[{ required: true }]}>
            <Input placeholder='请输入AccessKey ID' />
          </Form.Item>
        </Col>
        <Col flex={'1'}>
          <Form.Item
            label={
              <span>
                AccessKey Secret
                <DatasourceClearSecretButton dotPath={secretDotPath} fieldNamePath={secretFieldPath} />
              </span>
            }
            name={secretFieldPath}
            rules={buildWriteOnlyPasswordRules({
              required: true,
              isConfigured,
              isCleared,
            })}
          >
            <Input.Password
              autoComplete='new-password'
              placeholder={getWriteOnlyPlaceholder({
                isConfigured,
                isCleared,
                defaultPlaceholder: '请输入AccessKey Secret',
              })}
            />
          </Form.Item>
        </Col>
        <Col>
          <div style={{ width: '30px' }}></div>
        </Col>
      </Row>
    </>
  );
}
