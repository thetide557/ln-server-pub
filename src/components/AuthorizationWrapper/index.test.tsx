/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, renderHook } from '@testing-library/react';

const mockRequest = jest.fn((_url: string, _options?: any) => Promise.resolve({ dat: { id: 1, update_at: 100 } }));

jest.mock('@/utils/request', () => ({
  __esModule: true,
  default: (url: string, options?: any) => mockRequest(url, options),
}));

jest.mock('@/App', () => ({
  __esModule: true,
  CommonStateContext: React.createContext<any>({
    permList: [],
    profile: undefined,
  }),
}));

jest.mock('react-i18next', () => ({
  __esModule: true,
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh_CN' } }),
}));

import { CommonStateContext } from '@/App';
import AuthorizationWrapper, { checkIsAuthorized, useIsAuthorized } from './index';
import WorkOrder from '@/pages/sxxc/workorder/index';
import { getDashboardPure } from '@/services/dashboardV2';
import { RequestMethod } from '@/store/common';

const makeWrapper =
  (contextValue: any) =>
  ({ children }: { children: React.ReactNode }) =>
    <CommonStateContext.Provider value={contextValue}>{children}</CommonStateContext.Provider>;

describe('AuthorizationWrapper, useIsAuthorized and checkIsAuthorized', () => {
  it('allows access via Admin shortcut when profile.admin === true even if permList is empty', () => {
    const adminProfile = { admin: true, roles: [] };
    expect(checkIsAuthorized(['/log/index-patterns/put', '/dashboards/put'], [], adminProfile)).toBe(true);

    const wrapper = makeWrapper({ permList: [], profile: adminProfile });
    const { result } = renderHook(() => useIsAuthorized(['/log/index-patterns/put']), { wrapper });
    expect(result.current).toBe(true);

    render(
      <CommonStateContext.Provider value={{ permList: [], profile: adminProfile }}>
        <AuthorizationWrapper allowedPerms='/log/index-patterns/put'>
          <button type='button'>编辑索引模式</button>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(screen.getByRole('button', { name: '编辑索引模式' })).toBeInTheDocument();
  });

  it('allows access via Admin shortcut when profile.roles includes Admin (even without profile.admin and missing permList item)', () => {
    const roleAdminProfile = { roles: ['Admin'] };
    expect(checkIsAuthorized('/log/index-patterns/put', ['/dashboards'], roleAdminProfile)).toBe(true);

    const wrapper = makeWrapper({ permList: ['/dashboards'], profile: roleAdminProfile });
    const { result } = renderHook(() => useIsAuthorized(['/log/index-patterns/put']), { wrapper });
    expect(result.current).toBe(true);

    render(
      <CommonStateContext.Provider value={{ permList: [], profile: roleAdminProfile }}>
        <AuthorizationWrapper allowedPerms={['/log/index-patterns/put', '/ai-config/skills']}>
          <span data-testid='admin-protected'>受保护内容</span>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(screen.getByTestId('admin-protected')).toHaveTextContent('受保护内容');
  });

  it('checks permList accurately for Standard user (both single string and string[]) and supports showUnauthorized', () => {
    const standardProfile = { admin: false, roles: ['Standard'] };
    const perms = ['/log/index-patterns', '/log/index-patterns/put', '/dashboards'];

    // 单个 string 与 string[] 全部包含时返回 true
    expect(checkIsAuthorized('/log/index-patterns/put', perms, standardProfile)).toBe(true);
    expect(checkIsAuthorized(['/log/index-patterns', '/dashboards'], perms, standardProfile)).toBe(true);

    // 缺失任一权限时返回 false
    expect(checkIsAuthorized(['/log/index-patterns', '/dashboards/del'], perms, standardProfile)).toBe(false);

    const wrapper = makeWrapper({ permList: perms, profile: standardProfile });
    const { result: okHook } = renderHook(() => useIsAuthorized(['/log/index-patterns']), { wrapper });
    expect(okHook.current).toBe(true);
    const { result: denyHook } = renderHook(() => useIsAuthorized(['/log/index-patterns', '/ai-config/llm-configs']), {
      wrapper,
    });
    expect(denyHook.current).toBe(false);

    // 组件渲染：有权限时透传渲染子元素，无权限默认返回 null，开启 showUnauthorized 时渲染 unauthorized 文案
    const { rerender, container } = render(
      <CommonStateContext.Provider value={{ permList: perms, profile: standardProfile }}>
        <AuthorizationWrapper allowedPerms='/log/index-patterns/put'>
          <span data-testid='std-ok'>普通用户可见</span>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(screen.getByTestId('std-ok')).toBeInTheDocument();

    rerender(
      <CommonStateContext.Provider value={{ permList: perms, profile: standardProfile }}>
        <AuthorizationWrapper allowedPerms='/dashboards/del'>
          <span data-testid='std-denied'>无权不可见</span>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(screen.queryByTestId('std-denied')).toBeNull();
    expect(container.textContent).toBe('');

    rerender(
      <CommonStateContext.Provider value={{ permList: perms, profile: standardProfile }}>
        <AuthorizationWrapper allowedPerms={['/log/index-patterns', '/dashboards/del']} showUnauthorized>
          <span data-testid='std-denied'>无权不可见</span>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(screen.queryByTestId('std-denied')).toBeNull();
    expect(screen.getByText('unauthorized')).toBeInTheDocument();
  });

  it('safely returns false without throwing when profile or permList is undefined', () => {
    expect(checkIsAuthorized('/log/index-patterns', undefined, undefined)).toBe(false);
    expect(checkIsAuthorized(['/log/index-patterns'], undefined, {} as any)).toBe(false);

    const wrapper = makeWrapper({ permList: undefined, profile: undefined });
    const { result } = renderHook(() => useIsAuthorized(['/log/index-patterns']), { wrapper });
    expect(result.current).toBe(false);

    const { container } = render(
      <CommonStateContext.Provider value={{ permList: undefined, profile: undefined }}>
        <AuthorizationWrapper allowedPerms='/log/index-patterns'>
          <span>不应渲染</span>
        </AuthorizationWrapper>
      </CommonStateContext.Provider>,
    );
    expect(container.textContent).toBe('');
  });
});

describe('workOrder Admin shortcut & getDashboardPure silence option', () => {
  it('routes Admin directly to /workorder/?time=... instead of downgrading to #/ticket/space when permList is empty', () => {
    const { container: adminContainer } = render(
      <CommonStateContext.Provider value={{ permList: [], profile: { roles: ['Admin'] } }}>
        <WorkOrder />
      </CommonStateContext.Provider>,
    );
    const adminIframe = adminContainer.querySelector('iframe');
    expect(adminIframe?.getAttribute('src')).toMatch(/^\/workorder\/\?time=\d+$/);

    const { container: guestContainer } = render(
      <CommonStateContext.Provider value={{ permList: undefined, profile: { admin: false, roles: ['Guest'] } }}>
        <WorkOrder />
      </CommonStateContext.Provider>,
    );
    const guestIframe = guestContainer.querySelector('iframe');
    expect(guestIframe?.getAttribute('src')).toMatch(/^\/workorder\/\?time=\d+#\/ticket\/space$/);
  });

  it('passes silence: true when calling getDashboardPure', async () => {
    mockRequest.mockClear();
    const res = await getDashboardPure('1');
    expect(mockRequest).toHaveBeenCalledWith('/api/takin/board/1/pure', {
      method: RequestMethod.Get,
      silence: true,
    });
    expect(res).toEqual({ id: 1, update_at: 100 });
  });
});
