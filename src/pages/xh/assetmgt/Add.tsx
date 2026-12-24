import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import PageLayout from '@/components/pageLayout';
import queryString from 'query-string';
import Form from './Form';
import { parseComponentsDeepLink } from './components/collectMeta';

export default function () {
  const { t } = useTranslation('assets');

  const { search } = useLocation();
  const { mode } = queryString.parse(search);
  const [id] = useState(queryString.parse(search)['id']);
  const deepLink = parseComponentsDeepLink(search);

  const backPath =
    deepLink.fromComponents && deepLink.component
      ? `/components?component=${encodeURIComponent(deepLink.component)}&tab=tab_collectTpls`
      : '/xh/assetmgt';

  return (
    <PageLayout
      title={id != null ? (mode == 'view' ? '资产信息查看' : '资产信息修改') : '资产信息新增'}
      showBack
      backPath={backPath}
      backState={deepLink.fromComponents ? undefined : { isops: true }}
    >
      <Form></Form>
    </PageLayout>
  );
}
