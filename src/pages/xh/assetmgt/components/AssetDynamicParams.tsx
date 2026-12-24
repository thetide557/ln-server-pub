import React, { useMemo, useState } from 'react';
import { Button, Checkbox, Col, Form, FormInstance, Input, InputNumber, Row, Select, Space } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import {
  evaluateDependsOn,
  PASSWORD_PLACEHOLDER_VALUE,
  SECRET_CONFIGURED_SENTINEL,
} from './collectMeta';
import { WRITE_ONLY_PLACEHOLDER } from '@/utils/writeOnlySecret';

export interface AssetParamFieldSchema {
  name: string;
  label: string;
  type?:
    | 'input'
    | 'password'
    | 'select'
    | 'checkbox'
    | 'boolean'
    | 'number'
    | 'stringArray'
    | 'keyValue'
    | 'textarea'
    | string;
  required?: boolean | string;
  default?: any;
  placeholder?: string;
  tip?: string;
  min?: number;
  max?: number;
  unit?: { symbol?: string; name?: string } | string;
  depends_on?: Array<Record<string, any>>;
  options?: Array<{ label: string; value: any }>;
}

interface ControlledPasswordProps {
  value?: string;
  onChange?: (val: any) => void;
  placeholder?: string;
  hasStoredValue?: boolean;
  disabled?: boolean;
  onDraftChange?: (nextVal: string) => void;
}

export const ControlledSecretPasswordInput: React.FC<ControlledPasswordProps> = ({
  value,
  onChange,
  placeholder,
  hasStoredValue,
  disabled,
  onDraftChange,
}) => {
  const isSentinel = value === PASSWORD_PLACEHOLDER_VALUE || value === SECRET_CONFIGURED_SENTINEL;
  const displayValue = isSentinel ? '' : value || '';

  return (
    <Input.Password
      disabled={disabled}
      visibilityToggle={!disabled}
      value={displayValue}
      placeholder={
        placeholder ||
        (hasStoredValue || isSentinel ? WRITE_ONLY_PLACEHOLDER : '请输入密码')
      }
      onChange={(e) => {
        const nextVal = e.target.value;
        const formVal = !nextVal && hasStoredValue ? PASSWORD_PLACEHOLDER_VALUE : nextVal;
        onDraftChange?.(nextVal);
        onChange?.(formVal);
      }}
    />
  );
};

interface KeyValueInputProps {
  value?: Record<string, string>;
  onChange?: (next: Record<string, string>) => void;
  disabled?: boolean;
}

export const KeyValuePairsInput: React.FC<KeyValueInputProps> = ({
  value,
  onChange,
  disabled,
}) => {
  const pairs = useMemo(() => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return [] as Array<{ k: string; v: string }>;
    }
    return Object.entries(value).map(([k, v]) => ({ k, v: String(v ?? '') }));
  }, [value]);

  const [rows, setRows] = useState<Array<{ k: string; v: string }>>(() =>
    pairs.length > 0 ? pairs : [{ k: '', v: '' }],
  );

  const emit = (nextRows: Array<{ k: string; v: string }>) => {
    setRows(nextRows);
    const obj: Record<string, string> = {};
    nextRows.forEach(({ k, v }) => {
      const trimmedKey = k.trim();
      if (trimmedKey) {
        obj[trimmedKey] = v;
      }
    });
    onChange?.(obj);
  };

  return (
    <div>
      {rows.map((row, idx) => (
        <Space key={idx} style={{ display: 'flex', marginBottom: 6 }} align='baseline'>
          <Input
            disabled={disabled}
            placeholder='Key'
            value={row.k}
            onChange={(e) => {
              const next = rows.slice();
              next[idx] = { ...next[idx], k: e.target.value };
              emit(next);
            }}
          />
          <Input
            disabled={disabled}
            placeholder='Value'
            value={row.v}
            onChange={(e) => {
              const next = rows.slice();
              next[idx] = { ...next[idx], v: e.target.value };
              emit(next);
            }}
          />
          {!disabled && rows.length > 1 && (
            <MinusCircleOutlined
              style={{ color: '#ff4d4f' }}
              onClick={() => {
                const next = rows.filter((_, i) => i !== idx);
                emit(next);
              }}
            />
          )}
        </Space>
      ))}
      {!disabled && (
        <Button
          type='dashed'
          size='small'
          icon={<PlusOutlined />}
          onClick={() => setRows([...rows, { k: '', v: '' }])}
        >
          添加键值对
        </Button>
      )}
    </div>
  );
};

export interface AssetDynamicParamsProps {
  form: FormInstance;
  fields: AssetParamFieldSchema[];
  active?: boolean;
  currentType?: string;
  mode?: string;
  assetId?: string | number | null;
  storedPasswordFields?: string[];
  onPasswordDraftChange?: (fieldName: string, draftValue: string) => void;
}

const AssetDynamicParams: React.FC<AssetDynamicParamsProps> = ({
  form,
  fields,
  active = true,
  currentType,
  mode,
  assetId,
  storedPasswordFields = [],
  onPasswordDraftChange,
}) => {
  const watchedParams = Form.useWatch('params', form) || {};
  const [showRootWarning, setShowRootWarning] = useState(false);
  const isReadOnly = mode === 'view';

  const visibleFields = useMemo(() => {
    return (fields || []).filter((f) => evaluateDependsOn(f.depends_on, watchedParams));
  }, [fields, watchedParams]);

  const renderControl = (field: AssetParamFieldSchema, isRequired: boolean) => {
    const fieldType = (field.type || 'input').trim();

    if (fieldType === 'select') {
      return (
        <Select
          style={{ width: '100%' }}
          options={field.options || []}
          placeholder={field.placeholder || `请选择${field.label}`}
          allowClear={!isRequired}
          disabled={isReadOnly}
        />
      );
    }

    if (fieldType === 'password') {
      const currentVal = watchedParams?.[field.name];
      const hasStored =
        Boolean(assetId) &&
        (storedPasswordFields.includes(field.name) ||
          currentVal === PASSWORD_PLACEHOLDER_VALUE ||
          currentVal === SECRET_CONFIGURED_SENTINEL);
      return (
        <ControlledSecretPasswordInput
          disabled={isReadOnly}
          hasStoredValue={hasStored}
          placeholder={
            hasStored
              ? WRITE_ONLY_PLACEHOLDER
              : field.placeholder || `请输入${field.label}`
          }
          onDraftChange={(nextVal) => onPasswordDraftChange?.(field.name, nextVal)}
        />
      );
    }

    if (fieldType === 'checkbox' || fieldType === 'boolean') {
      return <Checkbox disabled={isReadOnly} />;
    }

    if (fieldType === 'number') {
      return (
        <InputNumber
          style={{ width: '100%' }}
          min={field.min}
          max={field.max}
          disabled={isReadOnly}
          placeholder={field.placeholder || `请输入${field.label}`}
        />
      );
    }

    if (fieldType === 'stringArray') {
      return (
        <Select
          mode='tags'
          open={false}
          tokenSeparators={[',', ' ']}
          style={{ width: '100%' }}
          disabled={isReadOnly}
          placeholder={field.placeholder || `输入${field.label}后按回车或逗号分隔`}
        />
      );
    }

    if (fieldType === 'keyValue') {
      return <KeyValuePairsInput disabled={isReadOnly} />;
    }

    if (fieldType === 'textarea') {
      return (
        <Input.TextArea
          disabled={isReadOnly}
          autoSize={{ minRows: 2, maxRows: 6 }}
          placeholder={field.placeholder || `请填写${field.label}`}
        />
      );
    }

    if (currentType === '宿主机' && field.name === 'user') {
      return (
        <>
          <Input
            disabled={isReadOnly}
            placeholder={field.placeholder || `请填写${field.label}`}
            onChange={(e) => {
              setShowRootWarning(e.target.value === 'root');
            }}
          />
          {showRootWarning && (
            <div
              style={{
                color: '#faad14',
                fontSize: 12,
                marginTop: 4,
                lineHeight: '16px',
              }}
            >
              请慎用 root 账号，建议使用已开通的监控账号。
            </div>
          )}
        </>
      );
    }

    const unitSuffix =
      typeof field.unit === 'string'
        ? field.unit
        : typeof field.unit === 'object' && field.unit?.symbol
        ? field.unit.symbol
        : undefined;

    return (
      <Input
        disabled={isReadOnly}
        suffix={unitSuffix}
        placeholder={field.placeholder || `请填写${field.label}`}
      />
    );
  };

  return (
    <Row gutter={10}>
      {visibleFields.map((field) => {
        const isCheckbox = field.type === 'checkbox' || field.type === 'boolean';
        const isFullWidth = field.type === 'textarea' || field.type === 'keyValue';
        const isRequired =
          Boolean(field.required) && String(field.required).toLowerCase() !== 'false';

        return (
          <Col span={isFullWidth ? 24 : 12} key={`col-${field.name}`}>
            <Form.Item
              label={field.label}
              name={['params', field.name]}
              tooltip={field.tip}
              initialValue={field.default}
              labelCol={isFullWidth ? { span: 4 } : undefined}
              wrapperCol={isFullWidth ? { span: 19 } : undefined}
              valuePropName={isCheckbox ? 'checked' : 'value'}
              rules={
                !active || isCheckbox
                  ? undefined
                  : [{ required: isRequired, message: `请完善${field.label}` }]
              }
            >
              {renderControl(field, isRequired)}
            </Form.Item>
          </Col>
        );
      })}
    </Row>
  );
};

export default AssetDynamicParams;
