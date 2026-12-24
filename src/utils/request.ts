/** Request 网络请求工具 更详细的 api 文档: https://github.com/umijs/umi-request */
import { extend } from "umi-request";
import { message, notification } from "antd";
import _ from "lodash";
import { UpdateAccessToken } from "@/services/login";
import Cookies from 'js-cookie';
import i18next from 'i18next';

/** 异常处理程序，所有的error都被这里处理，页面无法感知具体error */
const errorHandler = (error: Error): Response => {
  // 忽略掉 setting getter-only property "data" 的错误
  // 这是 umi-request 的一个 bug，当触发 abort 时 catch callback 里面不能 set data
  if (
    error.name !== "AbortError" &&
    error.message !== 'setting getter-only property "data"'
  ) {
    const isSilent = Boolean(
      (error as any)?.silence || (error as any)?.request?.options?.silence,
    );
    if (!isSilent) {
      message.error(error.message);
    }
  }
  throw error;
};

/** 处理后端返回的错误信息 */
const processError = (res: any): string => {
  if (res?.error) {
    return _.isString(res?.error) ? res.error : JSON.stringify(res?.error);
  }
  if (res?.err) {
    return _.isString(res?.err) ? res.err : JSON.stringify(res?.err);
  }
  if (res?.errors) {
    return _.isString(res?.errors) ? res.errors : JSON.stringify(res?.errors);
  }
  if (res?.message) {
    return _.isString(res?.message)
      ? res.message
      : JSON.stringify(res?.message);
  }
  return JSON.stringify(res);
};

/** 配置request请求时的默认参数 */
const request = extend({
  errorHandler,
  // credentials: "include",
  credentials: "omit",  // 无论是否跨域，都不携带 Cookie。
});

// 全局变量：缓存正在进行的刷新 Token 请求，防止并发 401 时重复调用 refresh 接口
let refreshTokenPromise: Promise<any> | null = null;
// 全局单次跳转锁：防止并发 401 在跳转等待期内重复弹窗或重复触发 /login 套娃重定向
let isRedirectingToLogin = false;
let redirectTimer: ReturnType<typeof setTimeout> | null = null;

export const clearAuthStorage = (): void => {
  Cookies.remove("access_token");
  Cookies.remove("refresh_token");
  [
    "access_token",
    "refresh_token",
    "deepseek_token",
    "curBusiId",
    "groupIds",
    "userId",
    "password",
    "passwordLdap",
  ].forEach((key) => {
    localStorage.removeItem(key);
  });
};

// 拼登录跳转地址：已在 /login 下不再嵌套；redirect 用 encodeURIComponent 编码，
// 避免把内层 query 漏到外层造成 /login?redirect=/login?redirect=… 套娃（照 fe v9.1.0 request.tsx:78-80）
export const combineLoginURL = (): string => {
  if (location.pathname.indexOf("/login") === 0) return "/login";
  return `/login${location.pathname != "/" ? "?redirect=" + encodeURIComponent(location.pathname + location.search) : ""}`;
};

export const redirectToLoginOnce = (warnMsg?: string, delayMs = 1000): void => {
  clearAuthStorage();
  if (location.pathname.indexOf("/login") === 0 || isRedirectingToLogin) {
    return;
  }
  isRedirectingToLogin = true;
  const targetUrl = combineLoginURL();
  if (warnMsg) {
    message.warning(warnMsg);
  }
  if (delayMs > 0) {
    redirectTimer = setTimeout(() => {
      redirectTimer = null;
      location.href = targetUrl;
    }, delayMs);
  } else {
    location.href = targetUrl;
  }
};

/** 仅供单测重置模块级续期/跳转锁状态 */
export const __resetRequestAuthGuardForTest = (): void => {
  refreshTokenPromise = null;
  isRedirectingToLogin = false;
  if (redirectTimer) {
    clearTimeout(redirectTimer);
    redirectTimer = null;
  }
};

export type MethodOverrideMode = "DELETE" | "ALL" | "OFF";

export const resolveMethodOverrideMode = (rawMode?: unknown): MethodOverrideMode => {
  if (typeof rawMode === "string") {
    const normalized = rawMode.trim().toUpperCase();
    if (normalized === "OFF") {
      return "OFF";
    }
    if (normalized === "ALL") {
      return "ALL";
    }
    if (normalized === "DELETE") {
      return "DELETE";
    }
  }
  return "DELETE";
};

export const applyMethodOverride = (
  method: string | undefined,
  headers: Record<string, any> = {},
  rawMode: unknown = typeof window !== "undefined" ? (window as any).__LN_METHOD_OVERRIDE__ : undefined,
): { method: string | undefined; headers: Record<string, any> } => {
  const nextHeaders: Record<string, any> = { ...headers };
  if (typeof method !== "string") {
    return { method, headers: nextHeaders };
  }
  const mode = resolveMethodOverrideMode(rawMode);
  if (mode === "OFF") {
    return { method, headers: nextHeaders };
  }
  const upperMethod = method.trim().toUpperCase();
  const shouldOverride =
    mode === "ALL"
      ? upperMethod === "DELETE" || upperMethod === "PUT" || upperMethod === "PATCH"
      : upperMethod === "DELETE";
  if (shouldOverride) {
    nextHeaders["X-HTTP-Method-Override"] = upperMethod;
    return { method: "POST", headers: nextHeaders };
  }
  return { method, headers: nextHeaders };
};

request.interceptors.request.use((url, options) => {
  const baseHeaders: Record<string, any> = {
    ...options.headers,
    Authorization: `Bearer ${Cookies.get("access_token") || ""}`,
    "X-Language": i18next.language,
    "Bg-debug": 1,
  };
  const { method, headers } = applyMethodOverride(options.method, baseHeaders);
  return {
    url,
    options: { ...options, method, headers },
  };
});

/**
 * 响应拦截
 */
request.interceptors.response.use(
  async (response, options) => {
    // console.log(response);
    const { status } = response;
    if (status === 200) {
      if (options.responseType == "blob") {
        return response;
      } else {
        const contentType = response.headers.get("content-type") || "";
        if (contentType.includes("text/html")) {
          throw {
            name: "Invalid JSON response",
            message: `接口返回了非 JSON 页面 (${response.url})`,
            silence: options.silence,
            response,
          };
        }
        return response
          .clone()
          .json()
          .then((data) => {
            const { url } = response;
            // TODO: 糟糕的逻辑，后端返回的数据结构不统一，需要兼容
            // /n9e/datasource/ 返回的数据结构是 { error: '', data: [] }
            // proxy/prometheus 返回的数据结构是 { status: 'success', data: {} }
            // proxy/elasticsearch 返回的数据结构是 { ...data }
            // proxy/jeager 返回的数据结构是 { data: [], errors: [] }
            if (
              _.some([`sxxcTask`, `biz/analysis`], (item) => {
                return url.includes(item);
              })
            ) {
              return data;
            } else if (
              _.some(["/api/takin/proxy", "/api/takin-plus/proxy", "/probe/v1"], (item) => {
                return url.includes(item);
              })
            ) {
              return data;
            } else if (
              _.some(["/api/v1", "/api/v2", "/api/takin/datasource"], (item) => {
                return url.includes(item);
              })
            ) {
              if (!data.error) {
                return { ...data, success: true };
              } else {
                throw {
                  name: processError(data),
                  message: processError(data),
                  silence: options.silence,
                  data,
                  response,
                };
              }
            } else {
              // n9e 和 n9e-plus 大部分接口返回的数据结构是 { err: '', dat: {} }
              if (
                data.err === "" ||
                data.status === "success" ||
                data.error === ""
              ) {
                return { ...data, success: true };
              } else {
                throw {
                  name: processError(data),
                  message: processError(data),
                  silence: options.silence,
                  data,
                  response,
                };
              }
            }
          });
      }
    } else if (status === 401) {
      return response.clone().text().then((text) => {
        let data: any = null;
        try {
          data = JSON.parse(text);
        } catch (e) {
          data = { err: text };
        }

        if (data?.err_code === 'LOGIN_CONFLICT') {
          refreshTokenPromise = null;
          redirectToLoginOnce(data.err || '您已在其他地方登录，请重新登录', 1000);
          throw {
            name: 'LOGIN_CONFLICT',
            message: '',
            silence: true,
            data,
            response,
          };
        }

        if (response.url.includes('/auth/logout')) {
          refreshTokenPromise = null;
          clearAuthStorage();
          throw {
            name: 'UNAUTHORIZED',
            message: '',
            silence: true,
            data,
            response,
          };
        }

        if (response.url.includes('/auth/refresh')) {
          refreshTokenPromise = null;
          redirectToLoginOnce('登录状态已过期，请重新登录', 1000);
          throw {
            name: 'UNAUTHORIZED',
            message: '',
            silence: true,
            data,
            response,
          };
        }

        if (Cookies.get("refresh_token")) {
          // 检查是否正在进行刷新请求，防止并发 401 时重复调用 refresh 接口
          if (!refreshTokenPromise) {
            // 只有第一个 401 请求会发起刷新，后续请求共享同一个 Promise
            refreshTokenPromise = UpdateAccessToken()
              .then((res) => {
                if (!res || res.err || !res.dat?.access_token) {
                  throw new Error(res?.err || 'REFRESH_TOKEN_FAILED');
                }
                // 刷新完成后必须清空缓存，否则下次 Token 过期时无法发起新的刷新
                refreshTokenPromise = null;
                const { access_token, refresh_token } = res.dat;
                Cookies.set("access_token", access_token);
                if (refresh_token) {
                  Cookies.set("refresh_token", refresh_token);
                  localStorage.setItem('refresh_token', refresh_token);
                }
                localStorage.setItem('access_token', access_token);
                return res;
              })
              .catch(() => {
                // 无论续期返回 401/400/403/500 还是异常拒绝，统一清态、重置锁并单次幂等跳登录页
                refreshTokenPromise = null;
                redirectToLoginOnce('登录状态已过期，请重新登录', 1000);
                throw {
                  name: 'UNAUTHORIZED',
                  message: '',
                  silence: true,
                  data,
                  response,
                };
              });
          }
          // 所有 401 请求共享同一个刷新 Promise 的结果
          return refreshTokenPromise.then((res) => {
            // 刷新成功，重新发送原始请求（带上新 Token）
            const { access_token } = res.dat;
            const newOptions = {
              ...options,
              headers: {
                ...options.headers,
                Authorization: `Bearer ${access_token}`,
              },
            };
            return request(response.url, newOptions);
          });
        } else {
          redirectToLoginOnce(undefined, 0);
          throw {
            name: 'UNAUTHORIZED',
            message: '',
            silence: true,
            data,
            response,
          };
        }
      });
    } else {
      return response
        .clone()
        .text()
        .then((data) => {
          let errObj = {};
          try {
            const parsed = JSON.parse(data);
            const errMessage = processError(parsed);
            errObj = {
              name: errMessage,
              message: errMessage,
              data: parsed,
            };
          } catch (error) {
            errObj = {
              name: data,
              message: data,
            };
          }
          throw {
            ...errObj,
            silence: options.silence,
          };
        });
    }
  },
  {
    global: false,
  }
);

export default request;
