import request, { applyMethodOverride, resolveMethodOverrideMode } from '@/utils/request';

describe('request X-HTTP-Method-Override runtime switch (__LN_METHOD_OVERRIDE__)', () => {
  const originalWindowOverride = (window as any).__LN_METHOD_OVERRIDE__;

  afterEach(() => {
    if (originalWindowOverride === undefined) {
      delete (window as any).__LN_METHOD_OVERRIDE__;
    } else {
      (window as any).__LN_METHOD_OVERRIDE__ = originalWindowOverride;
    }
  });

  describe('resolveMethodOverrideMode', () => {
    it('defaults to DELETE when unset, empty, or unrecognized', () => {
      expect(resolveMethodOverrideMode(undefined)).toBe('DELETE');
      expect(resolveMethodOverrideMode(null)).toBe('DELETE');
      expect(resolveMethodOverrideMode('')).toBe('DELETE');
      expect(resolveMethodOverrideMode('   ')).toBe('DELETE');
      expect(resolveMethodOverrideMode('UNKNOWN_MODE')).toBe('DELETE');
      expect(resolveMethodOverrideMode(123)).toBe('DELETE');
    });

    it('parses DELETE, ALL, and OFF case-insensitively', () => {
      expect(resolveMethodOverrideMode('DELETE')).toBe('DELETE');
      expect(resolveMethodOverrideMode('delete')).toBe('DELETE');
      expect(resolveMethodOverrideMode('  DeLeTe  ')).toBe('DELETE');
      expect(resolveMethodOverrideMode('ALL')).toBe('ALL');
      expect(resolveMethodOverrideMode('all')).toBe('ALL');
      expect(resolveMethodOverrideMode('  AlL ')).toBe('ALL');
      expect(resolveMethodOverrideMode('OFF')).toBe('OFF');
      expect(resolveMethodOverrideMode('off')).toBe('OFF');
      expect(resolveMethodOverrideMode(' Off ')).toBe('OFF');
    });
  });

  describe('mode = DELETE (default and explicit)', () => {
    it('rewrites only DELETE to POST + X-HTTP-Method-Override: DELETE when window.__LN_METHOD_OVERRIDE__ is unset', () => {
      delete (window as any).__LN_METHOD_OVERRIDE__;

      const delRes = applyMethodOverride('delete', { 'X-Custom': '1' });
      expect(delRes.method).toBe('POST');
      expect(delRes.headers['X-HTTP-Method-Override']).toBe('DELETE');
      expect(delRes.headers['X-Custom']).toBe('1');

      for (const nativeMethod of ['PUT', 'PATCH', 'GET', 'POST']) {
        const res = applyMethodOverride(nativeMethod, {});
        expect(res.method).toBe(nativeMethod);
        expect(res.headers['X-HTTP-Method-Override']).toBeUndefined();
      }
    });

    it('rewrites only DELETE when window.__LN_METHOD_OVERRIDE__ is explicitly set to "DELETE" / "delete" or unrecognized', () => {
      for (const val of ['DELETE', 'delete', '', 'invalid-value']) {
        (window as any).__LN_METHOD_OVERRIDE__ = val;

        const delRes = applyMethodOverride('DELETE', {});
        expect(delRes.method).toBe('POST');
        expect(delRes.headers['X-HTTP-Method-Override']).toBe('DELETE');

        const putRes = applyMethodOverride('PUT', {});
        expect(putRes.method).toBe('PUT');
        expect(putRes.headers['X-HTTP-Method-Override']).toBeUndefined();
      }
    });
  });

  describe('mode = ALL (case-insensitive)', () => {
    it('rewrites DELETE, PUT, and PATCH to POST + X-HTTP-Method-Override, while keeping GET and POST native', () => {
      for (const cfg of ['ALL', 'all', ' AlL ']) {
        (window as any).__LN_METHOD_OVERRIDE__ = cfg;

        for (const m of ['DELETE', 'delete', 'PUT', 'put', 'PATCH', 'patch']) {
          const res = applyMethodOverride(m, { Accept: 'application/json' });
          expect(res.method).toBe('POST');
          expect(res.headers['X-HTTP-Method-Override']).toBe(m.toUpperCase());
          expect(res.headers['Accept']).toBe('application/json');
        }

        for (const m of ['GET', 'get', 'POST', 'post']) {
          const res = applyMethodOverride(m, {});
          expect(res.method).toBe(m);
          expect(res.headers['X-HTTP-Method-Override']).toBeUndefined();
        }
      }
    });
  });

  describe('mode = OFF (case-insensitive)', () => {
    it('keeps all HTTP methods native and never attaches X-HTTP-Method-Override', () => {
      for (const cfg of ['OFF', 'off', ' Off ']) {
        (window as any).__LN_METHOD_OVERRIDE__ = cfg;

        for (const m of ['DELETE', 'PUT', 'PATCH', 'GET', 'POST']) {
          const res = applyMethodOverride(m, {});
          expect(res.method).toBe(m);
          expect(res.headers['X-HTTP-Method-Override']).toBeUndefined();
        }
      }

      const undefRes = applyMethodOverride(undefined, {});
      expect(undefRes.method).toBeUndefined();
      expect(undefRes.headers['X-HTTP-Method-Override']).toBeUndefined();
    });
  });

  describe('umi-request request interceptor integration', () => {
    const originalFetch = window.fetch;

    afterEach(() => {
      window.fetch = originalFetch;
    });

    it('wires window.__LN_METHOD_OVERRIDE__ through real request() execution', async () => {
      const mockFetch = jest.fn().mockImplementation(async (url: string) => {
        const makeResp = () => ({
          status: 200,
          url,
          headers: {
            get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : ''),
          },
          json: async () => ({ err: '', dat: {} }),
          text: async () => JSON.stringify({ err: '', dat: {} }),
          clone: () => makeResp(),
        });
        return makeResp();
      });
      (window as any).fetch = mockFetch;

      delete (window as any).__LN_METHOD_OVERRIDE__;
      await request('/api/takin/users/1', { method: 'DELETE' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('POST');
      expect(mockFetch.mock.calls[0][1].headers['X-HTTP-Method-Override']).toBe('DELETE');

      mockFetch.mockClear();
      await request('/api/takin/users/1', { method: 'PUT' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('PUT');
      expect(mockFetch.mock.calls[0][1].headers['X-HTTP-Method-Override']).toBeUndefined();

      mockFetch.mockClear();
      (window as any).__LN_METHOD_OVERRIDE__ = 'all';
      await request('/api/takin/users/1', { method: 'PUT' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('POST');
      expect(mockFetch.mock.calls[0][1].headers['X-HTTP-Method-Override']).toBe('PUT');

      mockFetch.mockClear();
      await request('/api/takin/users/1', { method: 'PATCH' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('POST');
      expect(mockFetch.mock.calls[0][1].headers['X-HTTP-Method-Override']).toBe('PATCH');

      mockFetch.mockClear();
      (window as any).__LN_METHOD_OVERRIDE__ = 'off';
      await request('/api/takin/users/1', { method: 'DELETE' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][1].method).toBe('DELETE');
      expect(mockFetch.mock.calls[0][1].headers['X-HTTP-Method-Override']).toBeUndefined();
    });
  });
});
