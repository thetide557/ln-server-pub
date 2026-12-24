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
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import queryString from 'query-string';
import { authCallbackCAS, getDeepseektoken } from '@/services/login';
import { getBigScreen, getBigScreen2 } from '@/services/sxxc/bigScreen';
import { getBusiGroups } from '@/services/common';
import Cookies from 'js-cookie';
// N33 批 F：登录成功后的站内回跳（照上游 `ee48e701:src/pages/login/index.tsx:189`）
import { goAfterLogin } from '@/pages/login/redirect';

export default function index() {
  const location = useLocation();
  const query = queryString.parse(location.search);
  const [err, setErr] = useState();

  useEffect(() => {
    authCallbackCAS({
      ticket: query.ticket,
      state: localStorage.getItem("CAS_state"),
      redirect: query.redirect || '/',
    })
      .then((res) => {
        console.log('state', localStorage.getItem("CAS_state"));
        console.log('CAS', res);
        if (res.err === '') {
          if (res.dat && res.dat.access_token && res.dat.refresh_token) {
            Cookies.set('access_token', res.dat.access_token);
            Cookies.set('refresh_token', res.dat.refresh_token);
            // 嵌入的子项目之前用的local
            localStorage.setItem('access_token', res.dat.access_token);
            localStorage.setItem('refresh_token', res.dat.refresh_token);
            // 资产管理默认左侧树
            localStorage.setItem('left_asset_type', '-1');
            // N33 批 F：照上游 `ee48e701:src/pages/login/index.tsx:189` 加回跳；只跳站内路径（`redirect.ts`）
            // 两个来源：先看本页地址栏的 ?redirect=，再看回调接口回的 res.dat.redirect，两个都要过白名单
            goAfterLogin(() => {
              getBusiGroups().then(res => {
                let busiGroups = res.dat;
                let groupIds = ''
                if (busiGroups.length > 0) {
                  groupIds = busiGroups.map(item => item.id).toString()
                }
                getBigScreen2(groupIds).then(res => {
                  const list = res.dat?.list?.filter((item: any) => item.type == 1) || [];
                  if (list.length > 0) {
                    window.location.href = '/screenView'
                  } else {
                    window.location.href = '/home';
                  }
                }).catch(_ => {
                  window.location.href = '/home';
                })
              }).catch(_ => {
                window.location.href = '/home';
              })
            }, location.search, res.dat.redirect);
            localStorage.removeItem("CAS_state");
            // 获取deepseek的toekn
            getDeepseektoken().then(res => {
              if (res?.dat?.deepseek_token) {
                localStorage.setItem('deepseek_token', res.dat.deepseek_token);
              }
            })
          } else {
            console.log(res.dat);
          }
        } else {
          setErr(res.err);
        }
      })
      .catch((res) => {
        setErr(res.message);
      });
  }, []);
  if (err === undefined) return null;
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100%',
        textAlign: 'center',
      }}
    >
      <div>
        <h1>第三方登录验证失败</h1>
        <div style={{ fontSize: 14 }}>{err}</div>
        <div>
          <a href='/login'>返回登录页</a>
        </div>
      </div>
    </div>
  );
}
