import React, { createContext, useContext } from 'react';
import { Alert, Button, Form } from 'antd';
import _ from 'lodash';
import {
  ENDPOINT_CHANGED_REENTER_HINT,
  hasEndpointChanged,
  isSecretConfigured,
} from '@/utils/writeOnlySecret';

export interface DatasourceWriteOnlyContextValue {
  isEdit: boolean;
  rawData?: any;
  clearSecretsMap: Record<string, boolean>;
  toggleClearSecret: (dotPath: string, force?: boolean) => void;
  isPathConfigured: (candidatePaths: string | string[]) => boolean;
  isPathCleared: (dotPath: string) => boolean;
}

const defaultContextValue: DatasourceWriteOnlyContextValue = {
  isEdit: false,
  rawData: undefined,
  clearSecretsMap: {},
  toggleClearSecret: () => {},
  isPathConfigured: () => false,
  isPathCleared: () => false,
};

export const DatasourceWriteOnlyContext = createContext<DatasourceWriteOnlyContextValue>(defaultContextValue);

export function useDatasourceWriteOnly(): DatasourceWriteOnlyContextValue {
  return useContext(DatasourceWriteOnlyContext);
}

interface ProviderProps {
  isEdit: boolean;
  rawData?: any;
  clearSecretsMap: Record<string, boolean>;
  onToggleClearSecret: (dotPath: string, force?: boolean) => void;
  children: React.ReactNode;
}

export const DatasourceWriteOnlyProvider: React.FC<ProviderProps> = ({
  isEdit,
  rawData,
  clearSecretsMap,
  onToggleClearSecret,
  children,
}) => {
  const value: DatasourceWriteOnlyContextValue = {
    isEdit,
    rawData,
    clearSecretsMap,
    toggleClearSecret: onToggleClearSecret,
    isPathConfigured: (candidatePaths: string | string[]) =>
      Boolean(isEdit && rawData && isSecretConfigured(rawData, candidatePaths)),
    isPathCleared: (dotPath: string) => Boolean(clearSecretsMap[dotPath]),
  };

  return <DatasourceWriteOnlyContext.Provider value={value}>{children}</DatasourceWriteOnlyContext.Provider>;
};

interface ClearBtnProps {
  dotPath: string;
  candidatePaths?: string | string[];
  fieldNamePath?: (string | number)[];
}

export const DatasourceClearSecretButton: React.FC<ClearBtnProps> = ({
  dotPath,
  candidatePaths,
  fieldNamePath,
}) => {
  const { isPathConfigured, isPathCleared, toggleClearSecret } = useDatasourceWriteOnly();
  const form = Form.useFormInstance();
  const configured = isPathConfigured(candidatePaths || dotPath);
  if (!configured) {
    return null;
  }
  const cleared = isPathCleared(dotPath);

  return (
    <Button
      type='link'
      size='small'
      style={{ padding: '0 4px', height: 'auto', fontSize: 12 }}
      onClick={(e) => {
        e.preventDefault();
        const nextCleared = !cleared;
        toggleClearSecret(dotPath, nextCleared);
        if (fieldNamePath && form) {
          if (nextCleared) {
            form.setFields([{ name: fieldNamePath, value: '' }]);
          }
          Promise.resolve().then(() => {
            form.validateFields([fieldNamePath]).catch(() => {});
          });
        }
      }}
    >
      {cleared ? '撤销清空' : '清空已存凭据'}
    </Button>
  );
};

interface EndpointAlertProps {
  endpointPaths: (string | number)[][];
  secretFieldPath: (string | number)[];
  candidateSecretPaths: string | string[];
}

export const DatasourceEndpointChangeAlert: React.FC<EndpointAlertProps> = ({
  endpointPaths,
  secretFieldPath,
  candidateSecretPaths,
}) => {
  const { isEdit, rawData, isPathConfigured } = useDatasourceWriteOnly();
  if (!isEdit || !rawData || !isPathConfigured(candidateSecretPaths)) {
    return null;
  }

  return (
    <Form.Item noStyle shouldUpdate>
      {({ getFieldValue }) => {
        const curSecret = getFieldValue(secretFieldPath);
        if (typeof curSecret === 'string' && curSecret.trim() !== '') {
          return null;
        }
        const initialEndpoints = endpointPaths.map((p) => _.get(rawData, p));
        const currentEndpoints = endpointPaths.map((p) => getFieldValue(p));
        if (!hasEndpointChanged(initialEndpoints, currentEndpoints)) {
          return null;
        }
        return (
          <Alert
            type='warning'
            showIcon
            style={{ marginBottom: 12 }}
            message={ENDPOINT_CHANGED_REENTER_HINT}
          />
        );
      }}
    </Form.Item>
  );
};
