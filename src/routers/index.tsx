/*
 * Copyright 2022 Nightingale Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */
import React from 'react';
import { Switch, Route, useLocation, Redirect } from 'react-router-dom';
import querystring from 'query-string';
import _ from 'lodash';
import NotFound from '@/pages/notFound';
import Page403 from '@/pages/notFound/Page403';
import Login from '@/pages/login';
import Home from '@/pages/home';
import Overview from '@/pages/login/overview';
import LoginCallback from '@/pages/loginCallback';
import LoginCallbackCAS from '@/pages/loginCallback/cas';
import LoginCallbackOAuth from '@/pages/loginCallback/oauth';
import LicenseBase from '@/pages/license/base';
import LicenseBaseLic from '@/pages/license/base/license';
import LicenseDevice from '@/pages/license/device';
import LogoSet from '@/pages/system/logo_set';
import ParameterSet from '@/pages/system/parameters';
import AlertRules, { Add as AlertRuleAdd, Edit as AlertRuleEdit } from '@/pages/alertRules';
import AlertRulesBuiltin, { Detail as AlertRulesBuiltinDetail } from '@/pages/alertRulesBuiltin';
import Profile from '@/pages/account/profile';
import { List as Dashboard, Detail as DashboardDetail, Share as DashboardShare } from '@/pages/dashboard';
import Chart from '@/pages/chart';
import Groups from '@/pages/user/groups';
import Users from '@/pages/user/users';
import Business from '@/pages/user/business';
import { Metric as MetricExplore, Log as LogExplore } from '@/pages/explorer';        
import LogOperate from '@/pages/log/operlog';
import LogSystem from '@/pages/log/syslog';
import IndexPatterns, { Fields as IndexPatternFields } from '@/pages/log/IndexPatterns';
import ObjectExplore from '@/pages/monitor/object';
import Shield, { Add as AddShield, Edit as ShieldEdit } from '@/pages/warning/shield';
import Subscribe, { Add as SubscribeAdd, Edit as SubscribeEdit } from '@/pages/warning/subscribe';
import Event from '@/pages/event';
import EventShanshu from '@/pages/event/shanshu';
import EventDetail from '@/pages/event/detail';
import orderformDetail from '@/pages/event/orderformdetail';
import historyEvents from '@/pages/historyEvents';
import historyEventsShanshu from '@/pages/historyEvents/shanshu';
import XhAssetMgt from '@/pages/xh/assetmgt';
import XhAssetAdd from '@/pages/xh/assetmgt/Add';
import RoomOverview from '@/pages/xh/roomOverview';
import RoomManage from '@/pages/xh/roomManage';
import CabinetGroupManage from '@/pages/xh/cabinetGroupManage';
import CabinetManage from '@/pages/xh/cabinetManage';
import IotAssetMgt from '@/pages/sxxc/iotAssetMgt';
import IotAssetMgtView from '@/pages/sxxc/iotAssetMgt/Form';
import XhMonitor from '@/pages/xh/monitor';
import XhMonitorAdd from '@/pages/xh/monitor/Add';
import XhMonitorMutiAdd from '@/pages/xh/monitor/MutiAdd';
import orderformEvents from '@/pages/orderformEvents';
import Targets from '@/pages/targets';
import DictTypes from  '@/pages/dictType/index';
import AssetMgt, { Add as AddInfoAsset } from '@/pages/assetmgt/index';
import Assets, { Add as AddAsset, Edit as EditAsset } from '@/pages/assets';
import Demo from '@/pages/demo';
import TaskTpl from '@/pages/taskTpl';
import TaskTplAdd from '@/pages/taskTpl/add';
import TaskTplDetail from '@/pages/taskTpl/detail';
import TaskTplModify from '@/pages/taskTpl/modify';
import TaskTplClone from '@/pages/taskTpl/clone';
// import InspectionPlans from '@/pages/inspection/plans';
// import InspectionApplyList from '@/pages/inspection/applylist';
// import InspectionPlansAdd from '@/pages/inspection/form/index';
import Task from '@/pages/task';
import TaskAdd from '@/pages/task/add';
import TaskResult from '@/pages/task/result';
import TaskDetail from '@/pages/task/detail';
import Version from '@/pages/help/version';
import Servers from '@/pages/help/servers';
import Datasource, { Form as DatasourceAdd } from '@/pages/datasource';
import RecordingRule, { Add as RecordingRuleAdd, Edit as RecordingRuleEdit } from '@/pages/recordingRules';
import TraceExplorer, { Dependencies as TraceDependencies } from '@/pages/traceCpt/Explorer';
import DashboardBuiltin, { Detail as DashboardBuiltinDetail } from '@/pages/dashboardBuiltin';
import Permissions from '@/pages/permissions';
import Organization from '@/pages/organization';
import SSOConfigs from '@/pages/help/SSOConfigs';
import NotificationTpls from '@/pages/help/NotificationTpls';
import NotificationSettings from '@/pages/help/NotificationSettings';
import ProtectedRoute from './ProtectedRoute';
import { dynamicPackages, Entry } from '@/utils';
// @ts-ignore
import { Jobs as StrategyBrain } from 'plus:/datasource/anomaly';
// @ts-ignore
import plusLoader from 'plus:/utils/loader';
// @ts-ignore
import useIsPlus from 'plus:/components/useIsPlus';
import Topo from '@/pages/topoGraph/Designer';
import Apiservice, {Add as ApiServiceAdd, Edit as ApiServiceEdit, Detail as ApiServiceDetail} from '@/pages/apiService';
import ScreenAddress, {Add as ScreenAddressAdd, Edit as ScreenAddressEdit, Detail as ScreenAddressDetail} from '@/pages/sxxc/screenAddress';
import Board from '@/pages/dashboard/Detail/Board'
import DataRoom from '@/pages/dataRoom';
import ScreenView from '@/pages/sxxc/screenView';
import { List as Dashboardxc, Detail as DashboardDetailxc, Share as DashboardSharexc } from '@/pages/sxxc/dashboardxc';
import healthReport from '@/pages/sxxc/healthReport'
import resourceAnalysis from '@/pages/sxxc/healthReport/resourceAnalysis'
import workOrder from '@/pages/sxxc/workorder'
import productionPlan from '@/pages/sxxc/productionPlan'
// import serverVideoAsset from "@/pages/sxxc/serverVideoAsset";
// import serverVideoAlarm from "@/pages/sxxc/serverVideoAlarm";

import autoInspect from '@/pages/sxxc/autoInspect'
import topology from '@/pages/sxxc/topology'
import TaskStrategy from '@/pages/sxxc/taskStrategy';
import TaskManage from '@/pages/sxxc/taskManage'
import TaskInstance from '@/pages/sxxc/taskInstance'
import InspectionList from '@/pages/sxxc/inspectionList'
import InspectionLog from '@/pages/sxxc/inspectionList/log'
import InspectionReport from '@/pages/sxxc/inspectionReport'
import DutyManage from '@/pages/sxxc/dutyManage'
// 第六步d：AI 配置三页（照 fe v9.1.0 src/pages/aiConfig/）。pub 没有 lazy/Suspense，直接 import；
// 三行 locale 是因为 pub 的 i18n 不自动收集词条，得有人 import 才会注册。
import AiConfigAgentList from '@/pages/aiConfig/agents/pages/List';
import AiConfigLLMConfigList from '@/pages/aiConfig/llmConfigs/pages/List';
import AiConfigSkillList from '@/pages/aiConfig/skills/pages/List';
import '@/pages/aiConfig/agents/locale';
import '@/pages/aiConfig/llmConfigs/locale';
import '@/pages/aiConfig/skills/locale';
// N20（新日志浏览）：照夜莺 fe ee48e701 的做法，新页挂 /log/explorer 进菜单，老经典页改挂 /log/explorer-legacy、菜单撤、功能留（拍板 M239 ③）。
// fe 用 src/pages/logExplorer/entry.tsx + import.meta.glob 自动注册；pub 没有这套机制（src/utils/index.ts 只有 dynamicPackages），
// 这里照上面 aiConfig 那段手写一条（n20 拍板 D-3），并把 entry.tsx 里的两个副作用 import（locale / style.less）搬到这里——
// 不搬 locale 那行，新页所有文案会显示成 log_explorer.xxx 的键原文；不搬 style.less，页面没样式。entry.tsx 本身照搬进来但没人 import。
import LogExplorerNG from '@/pages/logExplorer';
import '@/pages/logExplorer/locale';
import '@/pages/logExplorer/style.less';

// N33 批 E（后端交接 FE-OAUTH-CONSENT-01）：内置 OAuth 授权服务器的「同意页」，照夜莺 fe ee48e701
// src/pages/oauthConsent/。fe 那边是 React.lazy（fe routers/index.tsx:42），pub 没有 lazy/Suspense
// （同本文件 :125 那条注释），所以直接 import；locale 那行是副作用 import，不搬它页面文案会显示成
// oauthConsent.xxx 的键原文（照上面 aiConfig / logExplorer 两段的做法）。
// 这页在**登录态路由**里，不加进 src/App.tsx 的 anonymousRoutes——上游 index.tsx:18-25 的注释写明
// 未登录访问是先绕一趟 /login（含 SSO）再回来（lead 拍板 L-06，用户已确认）。
import OAuthConsent from '@/pages/oauthConsent';
import '@/pages/oauthConsent/locale';
import IpSegmentPage from '@/pages/sxxc/ipSegment';
import IpSegmentIpList from '@/pages/sxxc/ipSegment/ipList';
import BuiltInComponentsList from '@/pages/builtInComponents/List';
import BuiltInAlertDetail from '@/pages/builtInComponents/AlertRules/Detail';
import BuiltInDashboardDetail from '@/pages/builtInComponents/Dashboards/Detail';
import '@/pages/builtInComponents/locale';
import '@/pages/builtInComponents/style.less';
import MetricsBuiltinList from '@/pages/metricsBuiltin/List';
import '@/pages/metricsBuiltin/locale';
import '@/pages/metricsBuiltin/style.less';

const ENABLE_IBEX = import.meta.env.VITE_ENABLE_IBEX === 'true';

const Packages = dynamicPackages();
let lazyRoutes = Packages.reduce((result: any, module: Entry) => {
  return (result = result.concat(module.routes));
}, []);

function RouteWithSubRoutes(route) {
  return (
    <Route
      path={route.path}
      render={(props) => (
        // pass the sub-routes down to keep nesting
        <route.component {...props} routes={route.routes} />
      )}
    />
  );
}

export default function Content() {
  const location = useLocation();
  const isPlus = useIsPlus();
  // 仪表盘在全屏和暗黑主题下需要定义个 dark 样式名
  let themeClassName = '';
  if (location.pathname.indexOf('/dashboard') === 0) {
    const query = querystring.parse(location.search);
    if (query?.viewMode === 'fullscreen' && query?.themeMode === 'dark') {
      themeClassName = 'theme-dark';
    }
  }

  return (
    <div className={`content ${themeClassName}`}>
      <Switch>
        <Route path='/home' component={Home} />
        <Route path='/demo' component={Demo} />
        <Route path='/overview' component={Overview} />
        <Route path='/login' component={Login} exact />
        <Route path='/callback' component={LoginCallback} exact />
        <Route path='/callback/cas' component={LoginCallbackCAS} exact />
        <Route path='/callback/oauth' component={LoginCallbackOAuth} exact />
        {/* N33 批 E：OAuth 同意页，后端 GET /oauth/authorize 校验完会 302 跳到这条根路径（mcpConsentPath = "/oauth-consent"）。走登录态路由，不进 anonymousRoutes。 */}
        <Route path='/oauth-consent' component={OAuthConsent} exact />
        <Route path='/metric/explorer' component={MetricExplore} exact />
        {/* N20：/log/explorer 换成新日志浏览页，老页改挂 /log/explorer-legacy（照 fe src/routers/index.tsx:222，菜单不加老页入口） */}
        <Route path='/log/explorer' component={LogExplorerNG} exact />
        <Route path='/log/explorer-legacy' component={LogExplore} exact />
        <Route path='/log/operlog' component={LogOperate} exact />
        <Route path='/log/syslog' component={LogSystem} exact />
        <Route path='/xh/assetmgt' component={XhAssetMgt} exact />
        <Route path='/xh/assetmgt/add' component={XhAssetAdd} exact />
        <Route path='/xh/roomOverview' component={RoomOverview} exact />
        <Route path='/xh/roomManage' component={RoomManage} exact />
        <Route path='/xh/cabinetGroupManage' component={CabinetGroupManage} exact />
        <Route path='/xh/cabinetManage' component={CabinetManage} exact />
        <Route path='/xh/iotassetmgt' component={IotAssetMgt} exact /> // 物联网资产管理
        <Route path='/xh/iotassetmgt/view' component={IotAssetMgtView} exact /> // 物联网资产管理查看操作

        <Route path='/xh/monitor' component={XhMonitor} exact />
        <Route path='/xh/monitor/add' component={XhMonitorAdd} exact />
        <Route path='/xh/monitor/muti/add' component={XhMonitorMutiAdd} exact />        
        <Route path='/log/index-patterns' component={IndexPatterns} exact />
        <Route path='/log/index-patterns/:id' component={IndexPatternFields} exact />
        <Route path='/object/explorer' component={ObjectExplore} exact />
        <Route path='/busi-groups' component={Business} />
        <Route path='/users' component={Users} />
        <Route path='/user-groups' component={Groups} />
        <Route path='/account/profile/:tab' component={Profile} />

        <Route path='/dashboard/:id' exact component={DashboardDetail} />
        <Route path='/dashboards/:id' exact component={DashboardDetail} />
        <Route path='/dashboards/share/:id' component={DashboardShare} />
        <Route path='/dashboards' component={Dashboard} />
        <ProtectedRoute exact path='/components' requiredPerm='/components' component={BuiltInComponentsList} />
        <ProtectedRoute exact path='/components/alert/detail' requiredPerm='/components' component={BuiltInAlertDetail} />
        <ProtectedRoute exact path='/components/dashboard/detail' requiredPerm='/components' component={BuiltInDashboardDetail} />
        <ProtectedRoute exact path='/metrics-built-in' requiredPerm='/metrics-built-in' component={MetricsBuiltinList} />
        <Route path='/dashboards-built-in' exact render={() => <Redirect to='/components?tab=tab_dashboards' />} />
        <Route path='/dashboards-built-in/detail' exact render={() => <Redirect to='/components?tab=tab_dashboards' />} />
        <Route path='/chart/:ids' component={Chart} />
        <Route path='/board/:id' exact component={Board}/>

        <Route exact path='/alert-rules/add/:bgid' component={AlertRuleAdd} />
        <Route exact path='/alert-rules/edit/:id' component={AlertRuleEdit} />
        <Route exact path='/alert-rules' component={AlertRules} />
        <Route exact path='/alert-rules-built-in' render={() => <Redirect to='/components?tab=tab_alertRules' />} />
        <Route exact path='/alert-rules-built-in/detail' render={() => <Redirect to='/components?tab=tab_alertRules' />} />
        <Route exact path='/alert-rules/brain/:id' component={StrategyBrain} />
        <Route exact path='/alert-mutes' component={Shield} />
        <Route exact path='/alert-mutes/add/:from?' component={AddShield} />
        <Route exact path='/alert-mutes/edit/:id' component={ShieldEdit} />
        <Route exact path='/alert-subscribes' component={Subscribe} />
        <Route exact path='/alert-subscribes/add' component={SubscribeAdd} />
        <Route exact path='/alert-subscribes/edit/:id' component={SubscribeEdit} />

        {!isPlus && [
          <Route key='recording-rules' exact path='/recording-rules/:id?' component={RecordingRule} />,
          <Route key='recording-rules-add' exact path='/recording-rules/add/:group_id' component={RecordingRuleAdd} />,
          <Route key='recording-rules-edit' exact path='/recording-rules/edit/:id' component={RecordingRuleEdit} />,
        ]}

        <Route exact path='/alert-cur-events' component={Event} />
        <Route exact path='/alert-events-shanshu-cur' component={EventShanshu} />
        <Route exact path='/alert-his-events' component={historyEvents} />
        <Route exact path='/alert-events-shanshu-his' component={historyEventsShanshu} />
        <Route exact path='/alert-orderform-events' component={orderformEvents} />
        <Route exact path='/alert-orderform-events/:eventId' component={orderformDetail} />
        <Route exact path='/alert-cur-events/:eventId' component={EventDetail} />
        <Route exact path='/alert-his-events/:eventId' component={EventDetail} />
        <Route exact path='/alert-events-shanshu-his/:eventId' component={EventDetail} />
        <Route exact path='/alert-events-shanshu-cur/:eventId' component={EventDetail} />
        <Route exact path='/targets' component={Targets} />

        <Route exact path='/assetmgt' component={AssetMgt} />
        <Route exact path='/assetmgt/add/:orgid' component={AddInfoAsset} />

        <Route exact path='/assets' component={Assets} />
        <Route exact path='/assets/add/:bgid' component={AddAsset} />
        <Route exact path='/assets/:id' component={EditAsset} />
        <Route exact path='/types/dictype' component={DictTypes} />
        {ENABLE_IBEX && [
          <ProtectedRoute key='job-tpls' exact path='/job-tpls' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskTpl} />,
          <ProtectedRoute key='job-tpls-add' exact path='/job-tpls/add' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskTplAdd} />,
          <ProtectedRoute key='job-tpls-add-task' exact path='/job-tpls/add/task' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskAdd} />,
          <ProtectedRoute key='job-tpls-detail' exact path='/job-tpls/:id/detail' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskTplDetail} />,
          <ProtectedRoute key='job-tpls-modify' exact path='/job-tpls/:id/modify' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskTplModify} />,
          <ProtectedRoute key='job-tpls-clone' exact path='/job-tpls/:id/clone' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskTplClone} />,
          <ProtectedRoute key='job-tasks' exact path='/job-tasks' enabled={ENABLE_IBEX} requiredPerm='/job-tasks' component={Task} />,
          <ProtectedRoute key='job-tasks-add' exact path='/job-tasks/add' enabled={ENABLE_IBEX} requiredPerm='/job-tpls' component={TaskAdd} />,
          <ProtectedRoute key='job-tasks-result' exact path='/job-tasks/:id/result' enabled={ENABLE_IBEX} requiredPerm='/job-tasks' component={TaskResult} />,
          <ProtectedRoute key='job-tasks-detail' exact path='/job-tasks/:id/detail' enabled={ENABLE_IBEX} requiredPerm='/job-tasks' component={TaskDetail} />,
        ]}

        <Route exact path='/help/version' component={Version} />
        <Route exact path='/help/servers' component={Servers} />
        <Route exact path='/help/source' component={Datasource} />
        <Route exact path='/help/source/:action/:type' component={DatasourceAdd} />
        <Route exact path='/help/source/:action/:type/:id' component={DatasourceAdd} />
        <Route exact path='/help/sso' component={SSOConfigs} />
        <Route exact path='/ai-config/agents' component={AiConfigAgentList} />
        <Route exact path='/ai-config/llm-configs' component={AiConfigLLMConfigList} />
        <Route exact path='/ai-config/skills' component={AiConfigSkillList} />
         <Route exact path='/license/base' component={LicenseBase} />
         <Route exact path='/license/base/:id' component={LicenseBaseLic} />
         <Route exact path='/license/device' component={LicenseDevice} /> 
         <Route exact path='/system/logo' component={LogoSet} /> 
         <Route exact path='/system/parameters' component={ParameterSet} /> 
        <Route exact path='/help/notification-tpls' component={NotificationTpls} />
        <ProtectedRoute exact path='/help/notification-settings' adminOnly component={NotificationSettings} />

        <Route exact path='/trace/explorer' component={TraceExplorer} />
        <Route exact path='/trace/dependencies' component={TraceDependencies} />
        {/* <Route exact path='/inspection/plans' component={InspectionPlans} />
        <Route exact path='/inspection/applylist' component={InspectionApplyList} />
        <Route exact path='/inspection/plans/add' component={InspectionPlansAdd} /> */}
        <Route exact path='/permissions' component={Permissions} />
        <Route exact path='/organizations' component={Organization} />
        <Route exact path='/bigscreen/topo' component={Topo} />
        <Route exact path='/bigscreen' component={DataRoom} />
        <Route exact path='/bigScreen/api-service' component={Apiservice}/>
        <Route exact path='/bigScreen/api-service/add' component={ApiServiceAdd}/>
        <Route exact path='/bigScreen/api-service/:id/edit' component={ApiServiceEdit}/>
        <Route exact path='/bigScreen/api-service/:id' component={ApiServiceDetail}/>
        <Route path='/screenView' component={ScreenView} exact />
        <Route exact path='/bigscreen/address' component={ScreenAddress}/>
        <Route exact path='/bigscreen/address/add' component={ScreenAddressAdd}/>
        <Route exact path='/bigscreen/address/:id/edit' component={ScreenAddressEdit}/>
        <Route exact path='/bigscreen/address/:id' component={ScreenAddressDetail}/>
        <Route path='/dashboardxc/:id' exact component={DashboardDetailxc} />
        <Route path='/dashboardsxc/:id' exact component={DashboardDetailxc} />
        <Route exact path='/dashboardsxc/share/:id' component={DashboardSharexc} />
        <Route exact path='/dashboardsxc' component={Dashboardxc} />
        <Route exact path='/autoInspect' component={autoInspect} />
        <Route exact path='/healthReport' component={healthReport} />
        <Route exact path='/healthReport/resourceAnalysis' component={resourceAnalysis} />
        <Route exact path='/resourceAnalysis'>
          <Redirect to='/healthReport/resourceAnalysis' />
        </Route>
        <Route exact path='/workOrder' component={workOrder} />
        <Route exact path='/productionplan' component={productionPlan} />
        {/* <Route path='/serverVideoAsset' component={serverVideoAsset} exact /> */}
        {/* <Route path='/serverVideoAlarm' component={serverVideoAlarm} exact /> */}

        <Route exact path='/bigscreen/topology' component={topology} />
        <Route exact path='/taskManage/taskManage' component={TaskManage} />
        <Route exact path='/taskManage/taskInstance/:inspectionLogId?' component={TaskInstance} />

        <Route exact path='/inspection/inspectionList' component={InspectionList} />
        <Route exact path='/inspection/inspectionLog/:inspectionId?' component={InspectionLog} />
        <Route exact path='/inspection/inspectionReport/:inspectionId?' component={InspectionReport} />
        <Route exact path='/taskManage/strategy' component={TaskStrategy} />
        <Route exact path='/sxxc/dutyManage' component={DutyManage} />
        <Route exact path='/ipSegment' component={IpSegmentPage} />
        <Route exact path='/ipSegment/ip/:segmentId' component={IpSegmentIpList} />

        {lazyRoutes.map((route, i) => (
          <RouteWithSubRoutes key={i} {...route} />
        ))}
        {_.map(plusLoader.routes, (route, i) => (
          <RouteWithSubRoutes key={i} {...route} />
        ))}
        <Route path='/' exact>
          <Redirect to='/home' />
        </Route>
        <Route exact path='/403' component={Page403} />
        <Route exact path='/404' component={NotFound} />
        <Route exact path='*' component={NotFound} />
      </Switch>
    </div>
  );
}
