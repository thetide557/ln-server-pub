import React, { useRef, useEffect, useContext, useState } from 'react';
import Cookies from 'js-cookie';
import { CommonStateContext } from '@/App';
// import PageLayout from '@/components/pageLayout';
// import { DeleteOutlined, DownOutlined, EditOutlined, PlusSquareOutlined, PoweroffOutlined, SearchOutlined, UndoOutlined, UserOutlined } from '@ant-design/icons';

const workOrder = function () {
  const token = Cookies.get('access_token')
  const { permList, profile } = useContext(CommonStateContext);
  const isAdmin = Boolean(profile?.admin || profile?.roles?.includes('Admin'));
  const [url, setUrl] = useState('');
  useEffect(() => {
    const timestamp = new Date().getTime();
    const safePerms = Array.isArray(permList) ? permList : [];
    if (isAdmin) {
      setUrl(`/workorder/?time=${timestamp}`)
    } else if (!safePerms.includes('/workorder/order') && !safePerms.includes('/workorder/ticket/index')) {
      setUrl(`/workorder/?time=${timestamp}#/ticket/space`)
    } else if (!safePerms.includes('/workorder/order')) {
      setUrl(`/workorder/?time=${timestamp}#/ticket/index`)
    } else {
      setUrl(`/workorder/?time=${timestamp}`)
    }
  }, [permList, isAdmin])
  return <iframe src={url} style={{ width: '100%', height: '100%' }}></iframe>
};

export default workOrder;
