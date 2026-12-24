import React, { useContext } from 'react';
import { Route, Redirect, RouteProps } from 'react-router-dom';
import { CommonStateContext } from '@/App';

export interface ProtectedRouteProps extends RouteProps {
  /** 仅允许 Admin 角色访问 */
  adminOnly?: boolean;
  /** 要求的菜单/操作权限点（string 或 string[]，满足其一即放行；Admin 默认放行） */
  requiredPerm?: string | string[];
  /** 编译期/全局特性开关，false 时不渲染 */
  enabled?: boolean;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  adminOnly = false,
  requiredPerm,
  enabled = true,
  component: Component,
  render,
  children,
  ...rest
}) => {
  const { profile, permList } = useContext(CommonStateContext);

  if (enabled === false) {
    return null;
  }

  const isProfileLoaded = Boolean(
    profile && (Array.isArray(profile.roles) || profile.id || profile.username),
  );
  const isAdmin = Boolean(profile?.roles?.includes('Admin'));
  const hasPerm = (() => {
    if (adminOnly) {
      return isAdmin;
    }
    if (isAdmin || !requiredPerm) {
      return true;
    }
    const perms = Array.isArray(requiredPerm) ? requiredPerm : [requiredPerm];
    if (perms.length === 0) {
      return true;
    }
    return Array.isArray(permList) && perms.some((perm) => permList.includes(perm));
  })();

  return (
    <Route
      {...rest}
      render={(routeProps) => {
        if (!isProfileLoaded) {
          return null;
        }
        if (!hasPerm) {
          return <Redirect to='/403' />;
        }
        if (Component) {
          return <Component {...routeProps} />;
        }
        if (render) {
          return render(routeProps);
        }
        if (typeof children === 'function') {
          return (children as any)(routeProps);
        }
        return (children as React.ReactNode) ?? null;
      }}
    />
  );
};

export default ProtectedRoute;
