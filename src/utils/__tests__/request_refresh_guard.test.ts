import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Switch, Route } from 'react-router-dom';
import { message } from 'antd';
import Cookies from 'js-cookie';

jest.mock('@/App', () => {
  const ReactMod = require('react');
  return {
    __esModule: true,
    CommonStateContext: ReactMod.createContext({
      profile: {},
      permList: [],
      busiGroups: [],
    }),
    initTheme: {
      title: 'test',
      logo: '',
      icon: '',
    },
    normalizeLogoUrl: (val?: string) => val,
    default: () => null,
  };
});

import '@/i18n';
import request, {
  clearAuthStorage,
  combineLoginURL,
  __resetRequestAuthGuardForTest,
} from '@/utils/request';
import { CommonStateContext } from '@/App';
import ProtectedRoute from '@/routers/ProtectedRoute';
import { isSameOriginUrl, resolveScreenUrl } from '@/pages/sxxc/screenView';
import LoginNormal from '@/pages/login/loginNormal';
import LoginSso from '@/pages/login/loginSso';

function makeJsonResponse(status: number, url: string, body: any) {
  const text = JSON.stringify(body);
  const resp: any = {
    status,
    url,
    headers: {
      get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : ''),
    },
    json: async () => body,
    text: async () => text,
    clone: () => makeJsonResponse(status, url, body),
  };
  return resp;
}

describe('Lane 1D security hardening unit suite', () => {
  describe('request.ts 401 refresh storm & loop prevention', () => {
    const realFetch = window.fetch;
    const realLocation = window.location;
    let locStub: { href: string; pathname: string; search: string; origin: string };

    beforeEach(() => {
      jest.useFakeTimers();
      __resetRequestAuthGuardForTest();
      Cookies.remove('access_token');
      Cookies.remove('refresh_token');
      localStorage.clear();

      locStub = {
        href: 'http://localhost/targets?page=2',
        pathname: '/targets',
        search: '?page=2',
        origin: 'http://localhost',
      };
      delete (window as any).location;
      (window as any).location = locStub;
    });

    afterEach(() => {
      __resetRequestAuthGuardForTest();
      jest.useRealTimers();
      window.fetch = realFetch;
      delete (window as any).location;
      (window as any).location = realLocation;
    });

    it.each([400, 401, 403, 500])(
      'cleans dual storage, suppresses red error storm, and redirects once when /auth/refresh fails with HTTP %i',
      async (refreshFailStatus) => {
        Cookies.set('access_token', 'expired-placeholder-at');
        Cookies.set('refresh_token', 'expired-placeholder-rt');
        localStorage.setItem('access_token', 'expired-placeholder-at');
        localStorage.setItem('refresh_token', 'expired-placeholder-rt');
        localStorage.setItem('curBusiId', '42');
        localStorage.setItem('password', 'legacy-placeholder-1');
        localStorage.setItem('passwordLdap', 'legacy-placeholder-2');

        const warnSpy = jest.spyOn(message, 'warning').mockImplementation((() => ({} as any)) as any);
        const errSpy = jest.spyOn(message, 'error').mockImplementation((() => ({} as any)) as any);

        const mockFetch = jest.fn().mockImplementation(async (url: string) => {
          if (url.includes('/auth/refresh')) {
            // Note: relative URL starting at index 0 to also verify includes('/auth/refresh') vs old indexOf > 0 bug
            return makeJsonResponse(refreshFailStatus, '/api/takin/auth/refresh', {
              err: 'invalid refresh token',
            });
          }
          return makeJsonResponse(401, url, { err: 'unauthorized' });
        });
        (window as any).fetch = mockFetch;

        // Fire 3 concurrent 401 business requests
        const results = await Promise.allSettled([
          request('/api/takin/busi-groups'),
          request('/api/takin/self/profile'),
          request('/api/takin/self/perms'),
        ]);

        expect(results.every((r) => r.status === 'rejected')).toBe(true);

        // Only 1 refresh call was made
        const refreshCalls = mockFetch.mock.calls.filter(([u]) => String(u).includes('/auth/refresh'));
        expect(refreshCalls).toHaveLength(1);

        // Zero red message.error popups, single warning popup
        expect(errSpy).not.toHaveBeenCalled();
        expect(warnSpy).toHaveBeenCalledTimes(1);

        // All dual-end storage & legacy cipher items must be wiped immediately
        expect(Cookies.get('access_token')).toBeUndefined();
        expect(Cookies.get('refresh_token')).toBeUndefined();
        expect(localStorage.getItem('access_token')).toBeNull();
        expect(localStorage.getItem('refresh_token')).toBeNull();
        expect(localStorage.getItem('curBusiId')).toBeNull();
        expect(localStorage.getItem('password')).toBeNull();
        expect(localStorage.getItem('passwordLdap')).toBeNull();

        // A late 401 arriving before the 1000ms redirect timer fires must NOT re-redirect or pop another warning
        await expect(request('/api/takin/late-poll')).rejects.toBeDefined();
        expect(warnSpy).toHaveBeenCalledTimes(1);

        jest.advanceTimersByTime(1000);
        expect(locStub.href).toBe('/login?redirect=%2Ftargets%3Fpage%3D2');

        warnSpy.mockRestore();
        errSpy.mockRestore();
      },
    );

    it('merges concurrent 401s and replays all requests with new token when /auth/refresh succeeds', async () => {
      Cookies.set('access_token', 'old-placeholder-at');
      Cookies.set('refresh_token', 'valid-placeholder-rt');

      let refreshed = false;
      const mockFetch = jest.fn().mockImplementation(async (url: string, opts: any) => {
        if (url.includes('/auth/refresh')) {
          refreshed = true;
          return makeJsonResponse(200, url, {
            err: '',
            dat: {
              access_token: 'fresh-placeholder-at',
              refresh_token: 'fresh-placeholder-rt',
            },
          });
        }
        if (!refreshed) {
          return makeJsonResponse(401, url, { err: 'expired' });
        }
        return makeJsonResponse(200, url, {
          err: '',
          dat: { authHeader: opts?.headers?.Authorization },
        });
      });
      (window as any).fetch = mockFetch;

      const [r1, r2] = await Promise.all([
        request('/api/takin/a'),
        request('/api/takin/b'),
      ]);

      expect(r1.dat.authHeader).toBe('Bearer fresh-placeholder-at');
      expect(r2.dat.authHeader).toBe('Bearer fresh-placeholder-at');
      expect(Cookies.get('access_token')).toBe('fresh-placeholder-at');
      expect(localStorage.getItem('access_token')).toBe('fresh-placeholder-at');
    });

    it('prevents nested /login?redirect=/login... when already on /login', () => {
      locStub.pathname = '/login';
      locStub.search = '?redirect=%2Fhome';
      expect(combineLoginURL()).toBe('/login');
    });

    it('clearAuthStorage removes legacy password & passwordLdap keys', () => {
      localStorage.setItem('password', 'legacy-1');
      localStorage.setItem('passwordLdap', 'legacy-2');
      localStorage.setItem('curBusiId', '9');
      clearAuthStorage();
      expect(localStorage.getItem('password')).toBeNull();
      expect(localStorage.getItem('passwordLdap')).toBeNull();
      expect(localStorage.getItem('curBusiId')).toBeNull();
    });
  });

  describe('ProtectedRoute role & permission enforcement', () => {
    const SecretComp = () => React.createElement('div', null, 'SECRET_VIEW');
    const ForbiddenComp = () => React.createElement('div', null, 'PAGE_403');
    const NotFoundComp = () => React.createElement('div', null, 'PAGE_404');

    function renderRoute(
      ctxValue: { profile: any; permList: string[] },
      routeProps: { adminOnly?: boolean; requiredPerm?: string | string[]; enabled?: boolean },
      initialEntry = '/protected',
    ) {
      return render(
        React.createElement(
          CommonStateContext.Provider,
          { value: ctxValue as any },
          React.createElement(
            MemoryRouter,
            { initialEntries: [initialEntry] },
            React.createElement(
              Switch,
              null,
              React.createElement(ProtectedRoute, {
                exact: true,
                path: '/protected',
                component: SecretComp,
                ...routeProps,
              }),
              React.createElement(Route, { exact: true, path: '/403', component: ForbiddenComp }),
              React.createElement(Route, { path: '*', component: NotFoundComp }),
            ),
          ),
        ),
      );
    }

    it('does not render protected component when enabled === false', () => {
      const { queryByText } = renderRoute(
        { profile: { id: 1, roles: ['Admin'] }, permList: [] },
        { enabled: false },
      );
      expect(queryByText('SECRET_VIEW')).toBeNull();
    });

    it('redirects non-Admin to /403 on adminOnly route and allows Admin', () => {
      const denied = renderRoute(
        { profile: { id: 2, roles: ['Standard'] }, permList: ['/help/notification-settings'] },
        { adminOnly: true },
      );
      expect(denied.queryByText('SECRET_VIEW')).toBeNull();
      expect(denied.queryByText('PAGE_403')).toBeTruthy();

      const allowed = renderRoute(
        { profile: { id: 1, roles: ['Admin'] }, permList: [] },
        { adminOnly: true },
      );
      expect(allowed.queryByText('SECRET_VIEW')).toBeTruthy();
    });

    it('enforces requiredPerm for non-Admin and redirects unauthorized users to /403', () => {
      const denied = renderRoute(
        { profile: { id: 2, roles: ['Standard'] }, permList: ['/dashboards'] },
        { requiredPerm: '/job-tpls' },
      );
      expect(denied.queryByText('SECRET_VIEW')).toBeNull();
      expect(denied.queryByText('PAGE_403')).toBeTruthy();

      const allowed = renderRoute(
        { profile: { id: 2, roles: ['Standard'] }, permList: ['/job-tpls'] },
        { requiredPerm: '/job-tpls' },
      );
      expect(allowed.queryByText('SECRET_VIEW')).toBeTruthy();
    });
  });

  describe('/screenView same-origin URL check & token leak blocker', () => {
    const ORIGIN = 'https://monitor.company.internal';

    it('accepts strictly same-origin URLs and relative internal paths', () => {
      expect(isSameOriginUrl('https://monitor.company.internal/bigscreen?id=1', ORIGIN)).toBe(true);
      expect(isSameOriginUrl('/dataroom/?timestamp=1#/bigscreen/preview', ORIGIN)).toBe(true);
    });

    it('rejects cross-origin, protocol-downgrade, port-mismatch, www.*, scheme-relative, and malformed URLs', () => {
      expect(isSameOriginUrl('https://attacker.example/collect', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('http://monitor.company.internal/downgrade', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('https://monitor.company.internal:8443/other-port', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('https://monitor.company.internal@attacker.example/x', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('//attacker.example/collect', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('www.attacker.example/collect', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('https:attacker.example/collect', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('javascript:alert(1)', ORIGIN)).toBe(false);
      expect(isSameOriginUrl('', ORIGIN)).toBe(false);
    });

    it('never appends token or enables postMessage for cross-origin external URLs', () => {
      const cross = resolveScreenUrl(
        'https://attacker.example/screen?view=1',
        '/dataroom/#/bigscreen/preview',
        'placeholder-access-token',
        ORIGIN,
      );
      expect(cross.targetUrl).toBe('https://attacker.example/screen?view=1');
      expect(cross.targetUrl).not.toContain('placeholder-access-token');
      expect(cross.shouldPostToken).toBe(false);

      const wwwCross = resolveScreenUrl(
        'www.attacker.example/screen',
        '/dataroom/#/bigscreen/preview',
        'placeholder-access-token',
        ORIGIN,
      );
      expect(wwwCross.targetUrl).toBe('www.attacker.example/screen');
      expect(wwwCross.shouldPostToken).toBe(false);

      const same = resolveScreenUrl(
        'https://monitor.company.internal/custom-screen?view=1',
        '/dataroom/#/bigscreen/preview',
        'placeholder-access-token',
        ORIGIN,
      );
      expect(same.targetUrl).toBe(
        'https://monitor.company.internal/custom-screen?view=1&token=placeholder-access-token',
      );
      expect(same.shouldPostToken).toBe(true);
    });
  });

  describe('LoginNormal & LoginSso zero localStorage password persistence', () => {
    const realFetch = window.fetch;
    const realLocation = window.location;

    beforeEach(() => {
      localStorage.clear();
      delete (window as any).location;
      (window as any).location = {
        href: 'http://localhost/login',
        pathname: '/login',
        search: '',
        origin: 'http://localhost',
      };
      (window as any).fetch = jest.fn().mockImplementation(async (url: string) => {
        if (url.includes('/auth/ifshowcaptcha')) {
          return makeJsonResponse(200, url, { err: '', dat: { show: false } });
        }
        if (url.includes('/auth/sso-config')) {
          return makeJsonResponse(200, url, {
            err: '',
            dat: { oidcDisplayName: 'OIDC', casDisplayName: 'CAS', oauthDisplayName: 'OAuth' },
          });
        }
        if (url.includes('/auth/login')) {
          return makeJsonResponse(200, url, {
            err: '',
            dat: { access_token: 'mock-at', refresh_token: 'mock-rt' },
          });
        }
        if (url.includes('/auth/deepseektoken')) {
          return makeJsonResponse(200, url, { err: '', dat: { deepseek_token: 'mock-ds' } });
        }
        return makeJsonResponse(200, url, { err: '', dat: { list: [] } });
      });
    });

    afterEach(() => {
      window.fetch = realFetch;
      delete (window as any).location;
      (window as any).location = realLocation;
    });

    it('LoginNormal purges legacy password keys on mount and never stores password on submit', async () => {
      localStorage.setItem('username', 'ops_user');
      localStorage.setItem('remember', 'true');
      localStorage.setItem('password', 'legacy-cipher-value');
      localStorage.setItem('passwordLdap', 'legacy-ldap-cipher-value');

      const utils = render(
        React.createElement(MemoryRouter, { initialEntries: ['/login'] }, React.createElement(LoginNormal)),
      );

      await waitFor(() => {
        expect(localStorage.getItem('password')).toBeNull();
        expect(localStorage.getItem('passwordLdap')).toBeNull();
      });
      expect(localStorage.getItem('username')).toBe('ops_user');

      const pwdInput = utils.container.querySelector('input[type="password"]') as HTMLInputElement;
      fireEvent.change(pwdInput, { target: { value: 'synthetic-input-value' } });
      const submitBtn = utils.container.querySelector('.submit_button') as HTMLElement;
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(localStorage.getItem('access_token')).toBe('mock-at');
      });
      expect(localStorage.getItem('password')).toBeNull();
      expect(localStorage.getItem('passwordLdap')).toBeNull();
    });

    it('LoginSso purges legacy password & passwordLdap keys on mount', async () => {
      localStorage.setItem('username', 'ops_user');
      localStorage.setItem('usernameLdap', 'ldap_user');
      localStorage.setItem('password', 'legacy-cipher-value');
      localStorage.setItem('passwordLdap', 'legacy-ldap-cipher-value');

      render(
        React.createElement(MemoryRouter, { initialEntries: ['/login'] }, React.createElement(LoginSso)),
      );

      await waitFor(() => {
        expect(localStorage.getItem('password')).toBeNull();
        expect(localStorage.getItem('passwordLdap')).toBeNull();
      });
      expect(localStorage.getItem('username')).toBe('ops_user');
      expect(localStorage.getItem('usernameLdap')).toBe('ldap_user');
    });
  });
});
