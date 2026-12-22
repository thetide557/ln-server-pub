import request from "@/utils/request";
import { RequestMethod } from "@/store/common";
import { assetsType } from "@/store/assetsInterfaces";

export const getAssets = function (bgid, query, organization_id) {
  return request("/api/takin/assets", {
    method: RequestMethod.Get,
    params: {
      bgid,
      query,
      organization_id,
    },
  });
};

export const getAssets1 = function (params) {
  return request("/api/takin/assets", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAssetsByCondition = function (params) {
  return request("/api/takin/xh/assets/filter", {
    method: RequestMethod.Get,
    params,
  });
  // return request("/api/takin/assets", {
  //     method: RequestMethod.Get,
  //     params: {
  //         bgid:1
  //     }
  // })
};

export const getAssetsByN9eCondition = function (params) {
  return request("/api/takin/xh/assets/filter", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAssetsByConditionSimple = function (params) {
  return request("/api/takin/xh/assets/simple", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAssetScopeTreeChildren = function (params) {
  return request("/api/takin/assets/scope-tree/children", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAssetScopeTree = function (params) {
  return request("/api/takin/assets/scope-tree", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAssetScopeTreeAssets = function (params) {
  return request("/api/takin/assets/scope-tree/assets", {
    method: RequestMethod.Get,
    params,
  });
};

export interface AssetRegion {
  id: number;
  name: string;
  status: number;
}

export const getAssetRegionList = function (params: { page: number; limit: number; query?: string }) {
  return request('/api/takin/region/list', { method: RequestMethod.Get, params });
};

export const getAssetRegionOptions = async function (): Promise<AssetRegion[]> {
  const regions: AssetRegion[] = [];
  const limit = 100;
  let page = 1;
  while (true) {
    const { dat } = await getAssetRegionList({ page, limit });
    const items: AssetRegion[] = dat?.list || [];
    regions.push(...items);
    if (!items.length || regions.length >= dat.total || items.length < limit) return regions;
    page += 1;
  }
};

export const createAssetRegion = function (data: { name: string; sort: number; status: number; remark?: string }) {
  return request('/api/takin/region', {
    method: RequestMethod.Post,
    data: { ...data, parent_id: 0, level: 1 },
  });
};

export const getAssetsByMonitor = function (params) {
  return request("/api/takin/xh/assets/monitor", {
    method: RequestMethod.Get,
    params,
  });
};

// 获取资产列表 告警数据分权分域
export const getAssetsByGroupsMember = function (params) {
  return request("/api/takin/busi-groups/member", {
    method: RequestMethod.Get,
    params,
  });
};

export const getAsset = function (id: string) {
  return request(`/api/takin/assets/${id}`, {
    method: RequestMethod.Get,
  });
};
export const getXhAsset = function (id: string) {
  return request(`/api/takin/xh/assets/id?asset=` + id, {
    method: RequestMethod.Get,
  });
};

export const getAssetBoard = function (id: string | number) {
  return request(`/api/takin/xh/asset/${id}/board`, {
    method: RequestMethod.Get,
  });
};

export const addAsset = function (data: assetsType) {
  return request("/api/takin/assets", {
    method: RequestMethod.Post,
    data,
  });
};

//针对西航项目
export const insertXHAsset = function (data) {
  return request("/api/takin/xh/assets", {
    method: RequestMethod.Post,
    data,
  });
};
export const updateXHAsset = function (data) {
  return request("/api/takin/xh/assets", {
    method: RequestMethod.Put,
    data,
  });
};

export const addXHAssetExpansion = function (data, asset, type) {
  return request(
    "/api/takin/xh/assets-expansion?asset=" + asset + "&type=" + type,
    {
      method: RequestMethod.Put,
      data,
    },
  );
};

export const putOptionalMetrics = function (data) {
  return request("/api/takin/assets/optmetrics", {
    method: RequestMethod.Put,
    data,
  });
};
export const updateAsset = function (data: assetsType) {
  return request("/api/takin/assets", {
    method: RequestMethod.Put,
    data,
  });
};

//删除
export const deleteAssets = function (data: { ids: string[] }) {
  return request(`/api/takin/assets`, {
    method: RequestMethod.Delete,
    data,
  });
};

export const deleteXhAssets = function (data: any) {
  return request(`/api/takin/xh/assets/batch-del`, {
    method: RequestMethod.Post,
    data,
  });
};

//获取默认配置模板
export const getAssetDefaultConfig = function (type: string, data) {
  return request(`/api/takin/assets/config/default/${type}`, {
    method: RequestMethod.Post,
    data,
  });
};

//获取可用监控探针
export const getAssetsIdents = function () {
  return request("/api/takin/assets/idents", {
    method: RequestMethod.Get,
  });
};

export const getAssetsMonitor = function (
  start_at: number,
  end_at: number,
  monitorids: number[],
) {
  return request(
    "/api/takin/xh/monitoring/data?start=" + start_at + "&end=" + end_at,
    {
      method: RequestMethod.Post,
      data: { ids: monitorids },
    },
  );
};

//获取资产类型
export const getAssetstypes = function () {
  return request("/api/takin/assets/types", {
    method: RequestMethod.Get,
  });
};

//获取资产类型
export const getAssetstypesByParams = function (params: any) {
  return request("/api/takin/assets/types", {
    method: RequestMethod.Get,
    params,
  });
};

// 获取监控资产
export const getMonitorAssetstypes = function (params: any) {
  return request("/api/takin/assets/monitortypes", {
    method: RequestMethod.Get,
    params,
  });
};

export function bindTags(data) {
  return bindOrUnbindTags(true, data);
}

export function unbindTags(data) {
  return bindOrUnbindTags(false, data);
}

// 绑定/解绑标签
export function bindOrUnbindTags(isBind, data) {
  return request(`/api/takin/assets/tags`, {
    method: isBind ? RequestMethod.Post : RequestMethod.Delete,
    data,
  });
}

// 修改/移出业务组
export function moveTargetBusi(data) {
  return request(`/api/takin/assets/bgid`, {
    method: RequestMethod.Put,
    data: Object.assign({ bgid: 0 }, data),
  });
}

// 修改对象备注
export function updateTargetNote(data) {
  return request(`/api/takin/assets/note`, {
    method: RequestMethod.Put,
    data,
  });
}

// 获取监控对象标签列表
export function getAssetsTags(params) {
  return request(`/api/takin/assets/tags`, {
    method: RequestMethod.Get,
    params,
  });
}

// 修改对象备注
export function updateAssetNote(data) {
  return request(`/api/takin/assets/note`, {
    method: RequestMethod.Put,
    data,
  });
}

export function getOrganizationTree(data) {
  return request(`/api/takin/organization`, {
    method: RequestMethod.Get,
    data,
  });
}

export const importXhAssetSetData = function (url, data) {
  return request(url, {
    headers: {
      enctype: "multipart/form-data",
    },
    body: data,
    method: RequestMethod.Post,
  });
};
export function exportXhAssetSetData(data) {
  return request(`/api/takin/xh/asset/export-xls`, {
    method: RequestMethod.Post,
    data,
  });
}

export function getAssetDirectoryTree() {
  return request(`/api/takin/asset-directory/tree`, {
    method: RequestMethod.Get,
  });
}
export function insertAssetDirectoryTree(data) {
  return request(`/api/takin/asset-directory`, {
    method: RequestMethod.Post,
    data,
  });
}
export function deleteAssetDirectoryTree(id: any) {
  return request(`/api/takin/asset-directory/` + id, {
    method: RequestMethod.Delete,
  });
}
export function updateAssetDirectoryTree(params) {
  return request(`/api/takin/asset-directory`, {
    method: RequestMethod.Put,
    params,
  });
}

export function moveAssetDirectoryTree(params) {
  return request(`/api/takin/asset-directory/move`, {
    method: RequestMethod.Get,
    params,
  });
}

export function getOrganizationsByIds(data) {
  return request(`/api/takin/organization/name`, {
    method: RequestMethod.Post,
    data,
  });
}
export const addOrganization = function (data) {
  return request("/api/takin/organization", {
    method: RequestMethod.Post,
    data,
  });
};

//修改
export const updateOrganization = function (data) {
  return request(`/api/takin/organization`, {
    method: RequestMethod.Put,
    data,
  });
};
//删除
export const deleteOrganization = function (id) {
  return request(`/api/takin/organization/${id}`, {
    method: RequestMethod.Delete,
  });
};

//修改资产所属组织
export const changeAssetOrganization = function (data) {
  return request(`/api/takin/assets/orgnazation`, {
    method: RequestMethod.Put,
    data,
  });
};

// 获取指标列表
export const getMonitoringOptions = function () {
  return request(`/api/takin/monitoring/options`, {
    method: RequestMethod.Get,
  });
};

// 查询资产组织树分组
export const getAssetstypesNew = function (params: any) {
  return request("/api/takin/assets/assettissuetree", {
    method: RequestMethod.Get,
    params,
  });
};
// 监控指标组织树列表
export const getMonitortree = function (params: any) {
  // return request('/api/takin/assets/monitortree', {
  return request("/api/takin/assets/monitortree", {
    method: RequestMethod.Get,
    params,
  });
};

export const addAssetstypesNew = function (data: any) {
  return request("/api/takin/assets/assettissuetree", {
    method: RequestMethod.Post,
    data,
  });
};

export const editAssetstypesNew = function (data: any) {
  return request("/api/takin/assets/assettissuetree", {
    method: RequestMethod.Put,
    data,
  });
};

export const delAssetstypesNew = function (params: any) {
  return request("/api/takin/assets/assettissuetree", {
    method: RequestMethod.Delete,
    params,
  });
};

// 新增资产分组
export const addXhAssetstypesNew = function (data: any) {
  return request("/api/takin/xh/group", {
    method: RequestMethod.Post,
    data,
  });
};
// 修改资产分组
export const editXhAssetstypesNew = function (data: any, id: any) {
  return request(`/api/takin/xh/updategroup?group_id=${id}`, {
    method: RequestMethod.Put,
    data,
  });
};
// 删除资产分组
export const delXhAssetstypesNew = function (id) {
  return request(`/api/takin/xh/deletegroup?group_id=${id}`, {
    method: RequestMethod.Delete,
  });
};

// 查询资产清单维保信息
export const getMaintenanceInfoById = function (id) {
  return request("/api/takin/asset-maintenance-info/" + id, {
    method: RequestMethod.Get,
  });
};

// 更新资产清单维保信息
export const editMaintenanceInfo = function (data) {
  return request("/api/takin/asset-maintenance-info", {
    method: RequestMethod.Put,
    data,
  });
};

// 新增维保信息
export const addMaintenanceHistory = function (data) {
  return request("/api/takin/asset-maintenance-history", {
    method: RequestMethod.Post,
    data,
  });
};

// 查询维保历史
export const getMaintenanceHistory = function ({
  id,
  actual_maintenance_date,
}) {
  return request(
    "/api/takin/asset-maintenance-history?assetId=" +
      id +
      "&actual_maintenance_date=" +
      actual_maintenance_date,
    {
      method: RequestMethod.Get,
    },
  );
};

// 查询资产上下架历史
export const getAssetShelfHistory = function (params) {
  return request("/api/takin/xh/assets/query-by-date", {
    method: RequestMethod.Get,
    params,
  });
};

// 资产批量上架和下架
export const batchShelfXhAssets = function (data: any) {
  return request(`/api/takin/assets/batch-shelf`, {
    method: RequestMethod.Post,
    data,
  });
};

export interface SnmpCatalogModel {
  model_key: string;
  model_label: string;
  mib_ready: boolean;
  oid_count: number;
}

export interface SnmpCatalogVendor {
  vendor_key: string;
  vendor_label: string;
  models: SnmpCatalogModel[];
}

export interface SnmpCatalogDeviceType {
  dir_key: string;
  asset_type: string;
  label: string;
  vendors: SnmpCatalogVendor[];
}

export interface SnmpCatalog {
  device_types: SnmpCatalogDeviceType[];
  versions: string[];
  v3_sec_levels: string[];
  v3_auth_protocols: string[];
  v3_priv_protocols: string[];
}

// 获取硬件 SNMP 四级联动目录元数据
export const getAssetSnmpCatalog = function (): Promise<{
  dat?: SnmpCatalog;
  err?: string;
}> {
  return request("/api/takin/assets/snmp-catalog", {
    method: RequestMethod.Get,
  });
};
