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
import React, { useState, useEffect, useRef, useContext } from 'react';
import { CommonStateContext } from '@/App';
import { useHistory } from 'react-router-dom';
import _ from 'lodash';
import Cookies from 'js-cookie';
import { getBigScreen2, getDashboards, getNav2 } from '@/services/sxxc/bigScreen';
import { Dropdown, Menu, message, Select ,Carousel } from 'antd';
import { DownOutlined, AppstoreOutlined } from '@ant-design/icons';
import './index.less'

export function isSameOriginUrl(
  rawUrl: string,
  baseOrigin: string = typeof window !== 'undefined' ? window.location.origin : '',
): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || !baseOrigin || baseOrigin === 'null') return false;
  if (/^www\./i.test(trimmed)) return false;
  if (/^https?:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) return false;
  if (!trimmed.startsWith('/') && !/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed, baseOrigin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === baseOrigin
    );
  } catch {
    return false;
  }
}

export function resolveScreenUrl(
  rawCode: string,
  baseUrl: string,
  accessToken?: string,
  baseOrigin: string = typeof window !== 'undefined' ? window.location.origin : '',
): { targetUrl: string; shouldPostToken: boolean } {
  const code = typeof rawCode === 'string' ? rawCode : '';
  if (
    code.startsWith('http') ||
    code.startsWith('https') ||
    code.startsWith('www.') ||
    code.startsWith('//')
  ) {
    if (isSameOriginUrl(code, baseOrigin)) {
      const targetUrl = accessToken
        ? (code.includes('?')
            ? `${code}&token=${encodeURIComponent(accessToken)}`
            : `${code}?token=${encodeURIComponent(accessToken)}`)
        : code;
      return { targetUrl, shouldPostToken: Boolean(accessToken) };
    }
    // 跨域外部地址：严禁拼接 access_token，严禁通过 postMessage 传递 Token
    return { targetUrl: code, shouldPostToken: false };
  }
  return {
    targetUrl: `${baseUrl}?code=${code}`,
    shouldPostToken: false,
  };
}

export default function ScreenView() {
  // const origin = window.location.origin
  const history = useHistory();
  const [screenList, setScreenList] = useState<any>([]);
  const [selectGroup, setSelectGroup] = useState<any>('')
  const { busiGroups } = useContext(CommonStateContext);
  const [nav2, setNav2] = useState<any>([]);
  const [url, setUrl] = useState<any>('')
  const [urls, setUrls] = useState<any>('')
  const [carousel_interval, setcarousel_interval] = useState<any>(3000)
  // const [first, setFirst] = useState<any>('')
  const [activeColor, setActiveColor] = useState<any>(null)
  // const timestamp = new Date().getTime();
  // const baseUrl = ' http://localhost:7521/#/bigscreen/preview'
  // const baseUrl = '/dataroom/#/bigscreen/preview'
   const timestamp = new Date().getTime();
  const baseUrl = `/dataroom/?timestamp=${timestamp}#/bigscreen/preview`
  // console.log('baseUrl', baseUrl);
  // console.log('url', url);
  const token = Cookies.get('access_token')
  
  const carouselRef: any = useRef(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const shouldPostTokenRef = useRef<boolean>(false);

  const handleIframeLoad = () => {
    if (
      !shouldPostTokenRef.current ||
      !token ||
      !url ||
      !isSameOriginUrl(url, window.location.origin)
    ) {
      return;
    }
    iframeRef.current?.contentWindow?.postMessage({ token }, window.location.origin);
  };

  const goBoard = ({ key }) => {
    // console.log(key);
    const labelValue = busiGroups.filter(item => item.id == key)[0]?.label_value
    getDashboards(key).then(res => {
      if (res.length > 0) {
        // const groupUrl = `/dashboards/${res[0].id}?themeMode=dark&viewMode=fullscreen`
        // setUrl(groupUrl)
        setSelectGroup(key)
        if (labelValue) {
          const arr = res.filter(item => item.tags == labelValue)
          if (arr.length > 0) {
            const id = arr[0].id
            history.push(`/dashboardsxc/${id}?themeMode=dark&viewMode=fullscreen`)
          } else {
            history.push(`/dashboardsxc/${res[0].id}?themeMode=dark&viewMode=fullscreen`)
          }
        } else {
          history.push(`/dashboardsxc/${res[0].id}?themeMode=dark&viewMode=fullscreen`)
        }

      } else {
        message.warning("当前业务组暂未配置仪表盘");
      }
    })
  }
  // tab切换
  const handleClick = (item) => {
    let code = item.config || '';
    // 跳转新窗口
    if (item.displayType && item.displayType == '2') {
      if (code.startsWith('http') || code.startsWith('https') || code.startsWith('www.') || code.startsWith('//')) {
        window.open(code, '_blank', 'noopener,noreferrer');
      } else {
        window.open(`${baseUrl}?code=${code}`, '_blank');
      }
    } else {
      setActiveColor(item.id);
      const { targetUrl, shouldPostToken } = resolveScreenUrl(code, baseUrl, token);
      shouldPostTokenRef.current = shouldPostToken;
      setUrl(targetUrl);
      if (Array.isArray(urls)) {
        urls.forEach((urlItem, index) => {
          const code2 = urlItem['config'];
          if (code2 == code && carouselRef.current) {
            carouselRef.current.goTo(index);
          }
        });
      }
    }
  };
  const MyStyle = (styleString) => {
    // 将样式字符串转换为样式对象
    const styleObject = styleString.split(';').reduce((style, declaration) => {
      const [key, value] = declaration.split(':').map(part => part.trim());
      if (key && value) {
        style[key] = value;
      }
      return style;
    }, {});
    return styleObject;
  };
  const menu = (
    <Menu
      onClick={goBoard}
      selectedKeys={[selectGroup]}
    >
      {_.map(nav2, (item) => {
        return <Menu.Item key={item.busi_group}>{item.title}</Menu.Item>;
      })}
    </Menu>
  );

  // const menu1 = (
  //   <Menu
  //     selectable
  //     onClick={changeScreen}
  //     defaultSelectedKeys={[first]}
  //   >
  //     {_.map(screenList, (item) => {
  //       return <Menu.Item key={item.id}>{item.title}</Menu.Item>;
  //     })}
  //   </Menu>
  // );

  const goBack = () => {
    // 清除趋势图缓存数据
    localStorage.removeItem('card5Data')
    localStorage.removeItem('card7Data')
    history.push('/home')
    // window.location.href = '/home'
  }

  useEffect(() => {
    let busiGroup = localStorage.getItem('groupIds') || '';
    getBigScreen2(busiGroup).then(res => {
      console.log('busiGroup==',res)
      if (res.dat.list.length > 0) {
        const tabList = res.dat.list.filter(x => x.type == 1)
        setScreenList(tabList)
        setNav2(res.dat.list.filter(x => x.type == 2 && x.busi_group != 0))
        // tab页
        setActiveColor(tabList[0].id)
        // code值
        const code = tabList[0]['config'] || '';
        const { targetUrl, shouldPostToken } = resolveScreenUrl(code, baseUrl, token);
        shouldPostTokenRef.current = shouldPostToken;
        setUrl(targetUrl);
        const urlss:any = []
        res.dat.list.forEach(d => {
          const code = d['config']
          if (code.startsWith('http') || code.startsWith('https') || code.startsWith('www.')) {
          }else{
            if(code && d['carousel_mode'] == 2){
             
              const screenUrl = `${baseUrl}?code=${code}`
               console.log('screenUrl===',screenUrl)
              urlss.push({
                ...d,screenUrl
              })
              setcarousel_interval(d['carousel_interval'] * 1000)
            }
          }
        })
        console.log('urlss',urlss)
        setUrls(urlss)
      } 
      else {
        history.push(`/home`)
      }
    })
    // 获取二级导航
    // getNav2().then(res => {
    //   if (res.dat.length) {
    //     setNav2(res.dat)
    //   }
    // })
  }, []);
  const iframeLoaded = (index) => {
    console.log("onload")
  }
  return (
    <div className='screen-view'>
      <div className='screen1'>
        <div className='screen1-cont'>
          {/* 内部信息化部署时注掉 */}
          {/* {
            screenList.length >0 &&
            <div className='screen-tab'>
              {_.map(screenList, (item, index) => {
                return (
                  <div className={['c-tab', activeColor == item.id ? 'active' : null].join(" ")} style={{ width: item.bg_width / 18 + 'vw', height: item.bg_height / 18 + 'vw', background: item.bg_color, ...MyStyle(item.nav_template) }} key={item.id} onClick={() => handleClick(item)}>
                    <span className='title' style={{ fontSize: item.font_size / 18 + 'vw', color: item.font_color, ...MyStyle(item.nav_template) }}>{item.nav_name}</span>
                  </div>
                )
              })}
            </div>
          } */}

          {/* 下拉切换 */}
          {/* <div className='screen-groups'>
            <Dropdown overlay={menu1} arrow overlayClassName='screen-drop'>
              <div className='screen-icon icon1'>
                <span>切换大屏</span>
                <DownOutlined style={{fontSize: '0.52vw', marginLeft: '0.1vw'}} />
              </div>
            </Dropdown>
          </div> */}
          {
            nav2.length >0 &&
            <div className='screen-groups'>
              <Dropdown overlay={menu} arrow overlayClassName='screen-drop'>
                <div className='screen-icon icon2'>
                  <span>项目组</span>
                  <DownOutlined style={{ fontSize: '0.52vw', marginLeft: '0.1vw' }} />
                </div>
              </Dropdown>
            </div>
          }
          <div className='back1' onClick={goBack} title='返回'>
            <div className='back-icon'></div>
            <img src="/image/screenview/back.png" alt="" />
          </div>
        </div>
        {
          urls.length > 0 ? <Carousel ref={carouselRef} dots={false} autoplay style={{'width': '100%'}} autoplaySpeed={carousel_interval}>
          {
            _.map(urls,(item,index)=> {
              return <iframe  className='logFrame' key={index} src={item.screenUrl} sandbox="allow-top-navigation allow-forms allow-popups allow-same-origin allow-scripts"></iframe>
            })
          }
        </Carousel> : <iframe id="logFrame" ref={iframeRef} src={url} onLoad={handleIframeLoad} sandbox="allow-top-navigation allow-forms allow-popups allow-same-origin allow-scripts"></iframe>
        }
      </div>
    </div>
  );
}
