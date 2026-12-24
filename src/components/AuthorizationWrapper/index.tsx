import React, { useContext, useMemo } from 'react';
import _ from 'lodash';
import { useTranslation } from 'react-i18next';
import { CommonStateContext } from '@/App';
import './locale';

interface Props {
  allowedPerms: string | string[];
  children: JSX.Element;
  showUnauthorized?: boolean;
}

export const checkIsAuthorized = (
  allowedPerms: string | string[],
  perms?: string[],
  profile?: { admin?: boolean; roles?: string[] },
): boolean => {
  if (Boolean(profile?.admin || profile?.roles?.includes('Admin'))) {
    return true;
  }
  const required = Array.isArray(allowedPerms) ? allowedPerms : [allowedPerms];
  const list = Array.isArray(perms) ? perms : [];
  return _.every(required, (perm) => _.includes(list, perm));
};

export default function index(props: Props) {
  const { t } = useTranslation();
  // step6f（ES 升级轮）：fe v9.1.0 的 ICommonState 里权限点数组叫 `perms`，
  // 羚牛 pub 里叫 `permList`（`src/App.tsx:87`），同时兼容 `perms` 别名与 Admin 角色放行。
  const { permList, perms, profile } = useContext(CommonStateContext);
  const { allowedPerms, children, showUnauthorized } = props;
  const authorized = useMemo(() => {
    return checkIsAuthorized(allowedPerms, permList || perms || [], profile);
  }, [allowedPerms, permList, perms, profile]);

  if (authorized) {
    return React.cloneElement(children, _.omit(props, ['allowedPerms', 'children', 'showUnauthorized']));
  }
  if (showUnauthorized) {
    return <>{t('unauthorized')}</>;
  }
  return null;
}

export const useIsAuthorized = (allowedPerms: string[]) => {
  const { permList, perms, profile } = useContext(CommonStateContext);
  return useMemo(() => {
    return checkIsAuthorized(allowedPerms, permList || perms || [], profile);
  }, [allowedPerms, permList, perms, profile]);
};
