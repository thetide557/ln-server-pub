import {
  buildEventAnnotationRows,
  isCtyunKafkaAnnotations,
  isHuaweiTrapAnnotations,
  isRedundantCtyunDescription,
  isRedundantTrapDescription,
  parseCtyunContentRows,
  parseTrapKvPairs,
} from './trapAnnotationUtils';

describe('trapAnnotationUtils SRE deduplication and dynamic kv splitting', () => {
  it('parses comma and semicolon delimited key=value pairs without splitting ordinary commas inside values', () => {
    const commaRes = parseTrapKvPairs(
      '门限值=出网带宽使用率 >= 75, 当前值=83.07, 阈值规则名称=[预置]FusionSphere, OpenStack带宽规则',
    );
    expect(commaRes.hasKvStructure).toBe(true);
    expect(commaRes.pairs).toEqual([
      { key: '门限值', value: '出网带宽使用率 >= 75' },
      { key: '当前值', value: '83.07' },
      { key: '阈值规则名称', value: '[预置]FusionSphere, OpenStack带宽规则' },
    ]);

    const semiRes = parseTrapKvPairs('K1=V1;K2=V2_https://10.0.0.1:8443;K3=V3 Value;');
    expect(semiRes.hasKvStructure).toBe(true);
    expect(semiRes.pairs).toEqual([
      { key: 'K1', value: 'V1' },
      { key: 'K2', value: 'V2_https://10.0.0.1:8443' },
      { key: 'K3', value: 'V3 Value' },
    ]);

    const plainRes = parseTrapKvPairs('plain-non-kv-text');
    expect(plainRes.hasKvStructure).toBe(false);
    expect(plainRes.pairs).toEqual([]);
  });

  it('deduplicates legacy event 141171 annotations: merges identical 设备名称/设备IP, deduplicates synonyms, drops raw kv strings and redundant 描述', () => {
    const event141171 = {
      设备名称: '61.185.218.225',
      设备IP: '61.185.218.225',
      trap来源IP: '20.25.224.12',
      告警流水号: '29387997',
      所属区域: '陕西国资云_互联网区',
      弹性IP名称: '61.185.218.225',
      弹性IPID: 'AF2184B0EFC13709B539C33DB6CEF111',
      阈值规则名称: '[预置]FusionSphere OpenStack_1.0_出网带宽使用率阈值规则',
      门限值: '出网带宽使用率 >= 75',
      触发当前值: '83.07',
      附加信息: '门限值=出网带宽使用率 >= 75, 当前值=83.07, 阈值规则名称=[预置]FusionSphere OpenStack_1.0_出网带宽使用率阈值规则',
      扩展定位信息:
        '区域=陕西国资云_互联网区, 弹性IP名称=61.185.218.225, 弹性IPID=AF2184B0EFC13709B539C33DB6CEF111, IP地址=61.185.218.225',
      告警类型: '1 (通信告警)',
      源端告警级别: '1 (紧急)',
      源端确认状态: '0 (未确认)',
      设备自报时间: '2026-11-16 01:28:50',
      Trap接收时间: '2026-11-16 09:28:50',
      '告警ID(整型)': '-1',
      'Trap OID': '1.3.6.1.4.1.2011.2.15.2.4.3.3.0.1',
      SNMP引擎ID: '80001370011419e00c',
      SNMP版本: '3',
      描述: '设备 61.185.218.225（区域：陕西国资云_互联网区）上报 1 (通信告警)，告警流水号 29387997，源端级别 1 (紧急)；门限值=出网带宽使用率 >= 75。',
    };

    const rows = buildEventAnnotationRows(event141171);
    const keys = rows.map((r) => r.key);

    expect(keys).not.toContain('设备名称');
    expect(keys[0]).toBe('设备IP');
    expect(keys).not.toContain('附加信息');
    expect(keys).not.toContain('扩展定位信息');
    expect(keys).not.toContain('区域');
    expect(keys).not.toContain('当前值');
    expect(keys).not.toContain('描述');
    // 动态拆出的新键 IP地址 排在 告警流水号 之后、告警类型 之前
    expect(keys).toContain('IP地址');
    expect(keys.indexOf('IP地址')).toBeGreaterThan(keys.indexOf('告警流水号'));
    expect(keys.indexOf('IP地址')).toBeLessThan(keys.indexOf('告警类型'));
  });

  it('handles slimmed 16-key Trap format: keeps distinct 设备名称 & 设备IP, filters "-" placeholders, and splits ";" kv pairs', () => {
    const slimTrap = {
      设备名称: 'dev-node-01',
      设备IP: '10.10.0.10',
      trap来源IP: '10.10.0.1',
      告警流水号: '27401495',
      弹性IP名称: '-',
      门限值: '-',
      附加信息: 'K1=V1;K2=V2',
      扩展定位信息: 'K3=V3;K4=-',
      告警类型: '4 (业务质量告警)',
      源端告警级别: '2 (重要)',
      描述: '设备 dev-node-01 上报 4 (业务质量告警)（告警流水号 27401495，源端级别 2 (重要)）',
    };

    const rows = buildEventAnnotationRows(slimTrap);
    expect(rows).toEqual([
      { key: '设备名称', value: 'dev-node-01' },
      { key: '设备IP', value: '10.10.0.10' },
      { key: 'trap来源IP', value: '10.10.0.1' },
      { key: '告警流水号', value: '27401495' },
      { key: 'K1', value: 'V1' },
      { key: 'K2', value: 'V2' },
      { key: 'K3', value: 'V3' },
      { key: '告警类型', value: '4 (业务质量告警)' },
      { key: '源端告警级别', value: '2 (重要)' },
    ]);
  });

  it('preserves plain-text 附加信息 and non-redundant 描述, and leaves non-Trap annotations untouched', () => {
    const customTrap = {
      设备IP: '10.0.0.1',
      告警流水号: '10001',
      附加信息: 'raw-additional-note',
      描述: 'custom-note-text',
    };
    expect(buildEventAnnotationRows(customTrap)).toEqual([
      { key: '设备IP', value: '10.0.0.1' },
      { key: '告警流水号', value: '10001' },
      { key: '附加信息', value: 'raw-additional-note' },
      { key: '描述', value: 'custom-note-text' },
    ]);

    const normalPromEvent = {
      原末尾属性: '原末尾属性值',
      空属性: '-',
    };
    expect(isHuaweiTrapAnnotations(normalPromEvent)).toBe(false);
    expect(isCtyunKafkaAnnotations(normalPromEvent)).toBe(false);
    expect(buildEventAnnotationRows(normalPromEvent)).toEqual([
      { key: '原末尾属性', value: '原末尾属性值' },
      { key: '空属性', value: '-' },
    ]);
    expect(isRedundantTrapDescription('设备 1.1.1.1 上报 通信告警')).toBe(true);
    expect(isRedundantTrapDescription('CPU > 90%')).toBe(false);
  });

  it('splits CTYun host20 18:01 production Trap-forwarded alert in both backend-purified and unpurified raw JSON forms without colliding with Huawei Trap OID', () => {
    const baseTop = {
      '告警事件ID(converge_id)': '9d038f23-049d-4b70-9674-3e1c578a85ad',
      设备IP: '127.0.0.1',
      '资源池(IDC)': 'cn-sn-sia15-hybrid-industry',
      关联告警项: '[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）',
      告警标题: '[[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）] 127.0.0.1',
      告警类型: 'OtherAlert',
      源端告警级别: '1 (灾难)',
      首次触发时间: '2026-12-03 18:01:46',
      首次接收时间: '2026-12-03 18:01:47.102',
      描述: '资源池 cn-sn-sia15-hybrid-industry 设备 127.0.0.1 上报 [[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）] [[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）] 127.0.0.1（事件ID 9d038f23-049d-4b70-9674-3e1c578a85ad，源端级别 1 (灾难)）',
    };

    // 1) 后端提纯态（经 SQL 将 \n 转为 " | "、= 转为 "≡"）
    const purifiedEvent = {
      ...baseTop,
      告警内容: '告警对象：1.3.6.1.2.1.1.6.0: just\u00a0here | Trap OID：.1.3.6.1.4.1.37945.1.1.131339',
    };

    expect(isCtyunKafkaAnnotations(purifiedEvent)).toBe(true);
    expect(isHuaweiTrapAnnotations(purifiedEvent)).toBe(false);
    // 即使顶层已有 Trap OID，只要含 告警事件ID(converge_id) 也绝不误入华为分支
    expect(isHuaweiTrapAnnotations({ ...purifiedEvent, 'Trap OID': '.1.3.6.1.4.1.37945.1.1.131339' })).toBe(false);

    const purifiedRows = buildEventAnnotationRows(purifiedEvent);
    expect(purifiedRows).toEqual([
      { key: '告警事件ID(converge_id)', value: '9d038f23-049d-4b70-9674-3e1c578a85ad' },
      { key: '设备IP', value: '127.0.0.1' },
      { key: '资源池(IDC)', value: 'cn-sn-sia15-hybrid-industry' },
      { key: '关联告警项', value: '[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）' },
      { key: '告警标题', value: '[[trap告警]电压大于UNR值（trapOverVoltageNonRecoverableHigh）] 127.0.0.1' },
      { key: '告警对象', value: '1.3.6.1.2.1.1.6.0: just here' },
      { key: '告警类型', value: 'OtherAlert' },
      { key: '源端告警级别', value: '1 (灾难)' },
      { key: '首次触发时间', value: '2026-12-03 18:01:46' },
      { key: '首次接收时间', value: '2026-12-03 18:01:47.102' },
      { key: 'Trap OID', value: '.1.3.6.1.4.1.37945.1.1.131339' },
    ]);

    // 2) 未提纯原始多行态（含 \u00a0、缩进续行、处理建议：— 与 ──────────────── 原始数据 ──────────────── JSON）
    const unpurifiedRawContent =
      '设备IP：127.0.0.1\n' +
      '告警：电压大于UNR值（trapOverVoltageNonRecoverableHigh）\n' +
      '告警对象：\n' +
      '  1.3.6.1.2.1.1.6.0：just\u00a0here\n' +
      '处理建议：—\n' +
      '──────────────── 原始数据 ────────────────\n' +
      '{"1.3.6.1.2.1.1.6.0":"just\u00a0here","1.3.6.1.6.3.1.1.4.1.0":"1.3.6.1.4.1.37945.1.1.131339","idc":"cn-sn-sia15-hybrid-industry","ip":"127.0.0.1","oid":".1.3.6.1.4.1.37945.1.1.131339"}';

    const unpurifiedEvent = {
      ...baseTop,
      告警内容: unpurifiedRawContent,
    };
    expect(buildEventAnnotationRows(unpurifiedEvent)).toEqual(purifiedRows);
  });

  it('splits CTYun V2 single-line metric threshold alerts (with = or SQL-escaped ≡ and optional IP:) into 监控指标 and 当前触发值', () => {
    expect(
      parseCtyunContentRows('21.40.143.40:云管数据库当前sql执行超时个数≡2 个'),
    ).toEqual([
      { key: '监控指标', value: '云管数据库当前sql执行超时个数' },
      { key: '当前触发值', value: '2 个' },
    ]);

    const metricEvent = {
      '告警事件ID(converge_id)': 'v2-metric-001',
      设备IP: '21.40.143.40',
      '资源池(IDC)': 'cn-sn-sia15-hybrid-industry',
      关联告警项: '数据库SQL超时告警',
      告警标题: '云管数据库SQL超时',
      告警内容: '云管数据库当前sql执行超时个数≡2 个',
      告警类型: 'RDSAlert',
      源端告警级别: '4 (警告)',
      首次触发时间: '2026-12-03 18:10:00',
      首次接收时间: '2026-12-03 18:10:01.005',
      备注占位: '-',
      描述: '资源池 cn-sn-sia15-hybrid-industry 设备 21.40.143.40 上报 [数据库SQL超时告警] 云管数据库SQL超时（事件ID v2-metric-001，源端级别 4 (警告)）',
    };

    expect(buildEventAnnotationRows(metricEvent)).toEqual([
      { key: '告警事件ID(converge_id)', value: 'v2-metric-001' },
      { key: '设备IP', value: '21.40.143.40' },
      { key: '资源池(IDC)', value: 'cn-sn-sia15-hybrid-industry' },
      { key: '关联告警项', value: '数据库SQL超时告警' },
      { key: '告警标题', value: '云管数据库SQL超时' },
      { key: '监控指标', value: '云管数据库当前sql执行超时个数' },
      { key: '当前触发值', value: '2 个' },
      { key: '告警类型', value: 'RDSAlert' },
      { key: '源端告警级别', value: '4 (警告)' },
      { key: '首次触发时间', value: '2026-12-03 18:10:00' },
      { key: '首次接收时间', value: '2026-12-03 18:10:01.005' },
    ]);
  });

  it('retains non-empty 处理建议, falls back losslessly for free-text 告警内容, and keeps custom non-redundant 描述', () => {
    const adviceEvent = {
      '告警事件ID(converge_id)': 'ctyun-advice-002',
      设备IP: '10.20.30.40',
      '资源池(IDC)': 'cn-sn-sia15-hybrid-industry',
      关联告警项: '服务器电源模块故障',
      告警标题: 'PSU1 输入掉电',
      告警内容: '告警对象：PSU1 (Slot≡1) | 处理建议：请立即检查机柜A路PDU供电或更换电源模块 | Trap OID：.1.3.6.1.4.1.2011.2.235.1.1',
      告警类型: 'HardwareAlert',
      源端告警级别: '2 (严重)',
      自定义工单号: 'WO-20261203-09',
      描述: '值班SRE人工备注：已联系机房驻场核查A路市电',
    };

    expect(isRedundantCtyunDescription(adviceEvent.描述)).toBe(false);
    expect(
      isRedundantCtyunDescription('资源池 cn-sn-sia15 设备 10.20.30.40 上报 [服务器电源模块故障] PSU1'),
    ).toBe(true);

    expect(buildEventAnnotationRows(adviceEvent)).toEqual([
      { key: '告警事件ID(converge_id)', value: 'ctyun-advice-002' },
      { key: '设备IP', value: '10.20.30.40' },
      { key: '资源池(IDC)', value: 'cn-sn-sia15-hybrid-industry' },
      { key: '关联告警项', value: '服务器电源模块故障' },
      { key: '告警标题', value: 'PSU1 输入掉电' },
      { key: '告警对象', value: 'PSU1 (Slot=1)' },
      { key: '处理建议', value: '请立即检查机柜A路PDU供电或更换电源模块' },
      { key: '告警类型', value: 'HardwareAlert' },
      { key: '源端告警级别', value: '2 (严重)' },
      { key: 'Trap OID', value: '.1.3.6.1.4.1.2011.2.235.1.1' },
      { key: '自定义工单号', value: 'WO-20261203-09' },
      { key: '描述', value: '值班SRE人工备注：已联系机房驻场核查A路市电' },
    ]);

    // 纯自由文本无损兜底（含普通逗号多子句文本，也不吞字不误拆）
    const freeTextEvent = {
      '告警事件ID(converge_id)': 'ctyun-freetext-003',
      设备IP: '21.40.143.41',
      告警内容: '磁盘只读故障，请尽快排查文件系统挂载状态',
    };
    expect(buildEventAnnotationRows(freeTextEvent)).toEqual([
      { key: '告警事件ID(converge_id)', value: 'ctyun-freetext-003' },
      { key: '设备IP', value: '21.40.143.41' },
      { key: '告警内容', value: '磁盘只读故障，请尽快排查文件系统挂载状态' },
    ]);

    // 含前导 IP: + 逗号复合句（如 "21.40.143.40: CPU使用率持续高于90%, 当前值≡95.2%"）同样无损兜底保留完整文本
    expect(
      parseCtyunContentRows('21.40.143.40: CPU使用率持续高于90%, 当前值≡95.2%'),
    ).toEqual([
      { key: '告警内容', value: '21.40.143.40: CPU使用率持续高于90%, 当前值=95.2%' },
    ]);
  });

  describe('host20 live production edge-case samples (#40F tuple & depth-state-machine)', () => {
    it('unpacks positional tuple schema in events 27642 & 27654: renames outer IP to 节点标识(IP), isolates triggered [YES:0] metric, and folds 8 NA items without losing metric names', () => {
      const event27642Annotations = {
        SNMP引擎ID: '80001370011419e00c',
        SNMP版本: '3',
        'Trap OID': '1.3.6.1.4.1.2011.2.15.2.4.3.3.0.1',
        Trap接收时间: '2026-12-10 13:59:24',
        trap来源IP: '20.25.224.12',
        '告警ID(整型)': '52002',
        告警流水号: '30802395',
        告警类型: '2 (设备告警)',
        扩展定位信息: '区域=陕西国资云_互联网区, 定位=FSM',
        描述: '设备 CloudBlockStorage-Pod-20-25-224-5_cn-sxgzy-1 上报 2 (设备告警)（告警流水号 30802395，源端级别 2 (重要)）',
        源端告警级别: '2 (重要)',
        源端确认状态: '0 (未确认)',
        设备IP: 'CloudBlockStorage-Pod-20-25-224-5_cn-sxgzy-1',
        设备名称: 'CloudBlockStorage-Pod-20-25-224-5_cn-sxgzy-1',
        设备自报时间: '2026-12-10 05:59:10',
        附加信息:
          '云服务=CloudBlockStorage,服务=CloudBlockStorage,微服务=HC-FSM,上报节点管理ip=20.25.228.76,IP:网卡名(网卡降速:端口错包:端口故障:端口闪断:端口PCIe降速:端口丢包:PFC风暴:CRC错包:LACP丢包)=20.25.228.76-compute-AA:eth2(NA:NA:[YES:0]:NA:NA:NA:NA:NA:NA),所属集群=FCM01',
      };

      const rows = buildEventAnnotationRows(event27642Annotations);
      expect(rows).toEqual([
        { key: '设备IP', value: 'CloudBlockStorage-Pod-20-25-224-5_cn-sxgzy-1' },
        { key: 'trap来源IP', value: '20.25.224.12' },
        { key: '告警流水号', value: '30802395' },
        { key: '云服务', value: 'CloudBlockStorage' },
        { key: '服务', value: 'CloudBlockStorage' },
        { key: '微服务', value: 'HC-FSM' },
        { key: '上报节点管理ip', value: '20.25.228.76' },
        { key: '节点标识(IP)', value: '20.25.228.76-compute-AA' },
        { key: '网卡名', value: 'eth2' },
        { key: '端口故障', value: '[YES:0]' },
        {
          key: '未触发检测项(NA)',
          value: '网卡降速、端口错包、端口闪断、端口PCIe降速、端口丢包、PFC风暴、CRC错包、LACP丢包',
        },
        { key: '所属集群', value: 'FCM01' },
        { key: '区域', value: '陕西国资云_互联网区' },
        { key: '定位', value: 'FSM' },
        { key: '告警类型', value: '2 (设备告警)' },
        { key: '源端告警级别', value: '2 (重要)' },
        { key: '源端确认状态', value: '0 (未确认)' },
        { key: '设备自报时间', value: '2026-12-10 05:59:10' },
        { key: 'Trap接收时间', value: '2026-12-10 13:59:24' },
        { key: '告警ID(整型)', value: '52002' },
        { key: 'Trap OID', value: '1.3.6.1.4.1.2011.2.15.2.4.3.3.0.1' },
        { key: 'SNMP引擎ID', value: '80001370011419e00c' },
        { key: 'SNMP版本', value: '3' },
      ]);

      // All-NA variant renders 检测子项状态 without dropping metric names
      const allNaParsed = parseTrapKvPairs(
        'IP:网卡名(网卡降速:端口错包)=20.25.228.76-compute-AA:eth2(NA:NA)',
        { hasTopLevelDeviceIp: false },
      );
      expect(allNaParsed.pairs).toEqual([
        { key: 'IP', value: '20.25.228.76-compute-AA' },
        { key: '网卡名', value: 'eth2' },
        { key: '检测子项状态', value: '全部无异常 (均为 NA：网卡降速、端口错包)' },
      ]);

      // CTYun KeySchema：ValueTuple compatibility
      const ctyunTupleRows = parseCtyunContentRows(
        'IP:网卡名(网卡降速:端口错包:端口故障)：20.25.228.76-compute-AA:eth2(NA:NA:[YES:0]) | 处理建议：排查光模块',
        { 设备IP: '20.25.228.76' },
      );
      expect(ctyunTupleRows).toEqual([
        { key: '节点标识(IP)', value: '20.25.228.76-compute-AA' },
        { key: '网卡名', value: 'eth2' },
        { key: '端口故障', value: '[YES:0]' },
        { key: '未触发检测项(NA)', value: '网卡降速、端口错包' },
        { key: '处理建议', value: '排查光模块' },
      ]);
    });

    it('translates semicolon-delimited enum schema inside key parentheses for event 27577 without splitting inside parentheses', () => {
      const parsed = parseTrapKvPairs(
        '云服务=CloudBlockStorage,服务=CloudBlockStorage,微服务=HC-FSM,类型(0:其他类型; 1:hint类型; 2:pt hint类型; 3:链路亚健康类型)=1,所属集群=FCM01',
      );
      expect(parsed.hasKvStructure).toBe(true);
      expect(parsed.pairs).toEqual([
        { key: '云服务', value: 'CloudBlockStorage' },
        { key: '服务', value: 'CloudBlockStorage' },
        { key: '微服务', value: 'HC-FSM' },
        { key: '类型', value: '1 (hint类型)' },
        { key: '所属集群', value: 'FCM01' },
      ]);

      // Unmatched enum code preserves clean key and raw code
      const unmatched = parseTrapKvPairs('类型(0:其他类型; 1:hint类型)=99');
      expect(unmatched.pairs).toEqual([{ key: '类型', value: '99' }]);
    });

    it('formats multi-instance positional tuple list in event 27550 into concise title and readable multiline items without breaking on comma inside key parentheses', () => {
      const raw27550 =
        '云服务=CloudBlockStorage,服务=CloudBlockStorage,微服务=HC-FSM,上报节点管理ip=20.25.228.133...,上报OSD节点ID:存储IP(异常存储池ID:存储IP,异常类型)=65571:171.18.22.165(0:171.18.22.164),65569:171.18.22.165(0:171.18.22.164),65573:171.18.22.165(0:171.18.22.164)...,所属集群=FCM01';
      const parsed = parseTrapKvPairs(raw27550);

      expect(parsed.hasKvStructure).toBe(true);
      expect(parsed.pairs).toEqual([
        { key: '云服务', value: 'CloudBlockStorage' },
        { key: '服务', value: 'CloudBlockStorage' },
        { key: '微服务', value: 'HC-FSM' },
        { key: '上报节点管理ip', value: '20.25.228.133...' },
        {
          key: '上报OSD节点ID / 存储IP 明细',
          value: [
            '[1] 上报OSD节点ID=65571，存储IP=171.18.22.165（异常存储池ID=0，存储IP=171.18.22.164）',
            '[2] 上报OSD节点ID=65569，存储IP=171.18.22.165（异常存储池ID=0，存储IP=171.18.22.164）',
            '[3] 上报OSD节点ID=65573，存储IP=171.18.22.165（异常存储池ID=0，存储IP=171.18.22.164） ...',
          ].join('\n'),
        },
        { key: '所属集群', value: 'FCM01' },
      ]);
    });

    it('splits trailing keyless free-text error message after IP field into 异常详情 with 100% zero character loss in event 27595', () => {
      const raw27595 =
        '云服务=APIG,服务=S-APIGW,微服务=APIGW-APIGMGR,告警源IP=20.25.224.28,check db connect failed at etcd runmode, ErrMsg: register db Ping `default`, driver: bad connection，请查看对应节点日志/opt/cloud/logs/apimgr/run/apimgr.log分析';
      const parsed = parseTrapKvPairs(raw27595);

      expect(parsed.hasKvStructure).toBe(true);
      expect(parsed.pairs).toEqual([
        { key: '云服务', value: 'APIG' },
        { key: '服务', value: 'S-APIGW' },
        { key: '微服务', value: 'APIGW-APIGMGR' },
        { key: '告警源IP', value: '20.25.224.28' },
        {
          key: '异常详情',
          value:
            'check db connect failed at etcd runmode, ErrMsg: register db Ping `default`, driver: bad connection，请查看对应节点日志/opt/cloud/logs/apimgr/run/apimgr.log分析',
        },
      ]);
    });

    it('beautifies tight bracket semicolon metrics in event 27560, preserves embedded Python dict braces in event 27485, and filters "--" placeholders in event 27644', () => {
      // Event 27560: [k1:v1;k2:v2;k3:v3] -> [k1:v1; k2:v2; k3:v3]
      const raw27560 =
        '门限值=平均每次io请求等待时间 > 500或平均每次读io请求等待时间 > 500或平均每次写io请求等待时间 > 500, 当前值=[平均每次io请求等待时间:0;平均每次写io请求等待时间:4005.01;平均每次读io请求等待时间:0.33], 阈值规则名称=[预置]KV-Pool Availability Monitor_1.0_平均每次io请求等待时间&平均每次读io请求等待时间&平均每次写io请求等待时间阈值规则';
      const parsed27560 = parseTrapKvPairs(raw27560);
      expect(parsed27560.pairs).toEqual([
        {
          key: '门限值',
          value: '平均每次io请求等待时间 > 500或平均每次读io请求等待时间 > 500或平均每次写io请求等待时间 > 500',
        },
        {
          key: '当前值',
          value: '[平均每次io请求等待时间:0; 平均每次写io请求等待时间:4005.01; 平均每次读io请求等待时间:0.33]',
        },
        {
          key: '阈值规则名称',
          value:
            '[预置]KV-Pool Availability Monitor_1.0_平均每次io请求等待时间&平均每次读io请求等待时间&平均每次写io请求等待时间阈值规则',
        },
      ]);

      // Event 27485: embedded Python dict {'eth0': None, 'eth1': None} with commas inside value
      const raw27485 =
        "详细信息=bond: trunk0 slaves status is abnormal, logic_slaves:real_slaves is: {'eth0': None, 'eth1': None}, abnormal slave is:eth0, status is down., 主机名=DC1-D11-08U-AR2712K-ARMNode-15, 主机IP=20.25.228.69";
      const parsed27485 = parseTrapKvPairs(raw27485);
      expect(parsed27485.pairs).toEqual([
        {
          key: '详细信息',
          value:
            "bond: trunk0 slaves status is abnormal, logic_slaves:real_slaves is: {'eth0': None, 'eth1': None}, abnormal slave is:eth0, status is down.",
        },
        { key: '主机名', value: 'DC1-D11-08U-AR2712K-ARMNode-15' },
        { key: '主机IP', value: '20.25.228.69' },
      ]);

      // Event 27644: filters `--` placeholders and deduplicates exact key-values across 附加信息 & 扩展定位信息
      const event27644 = {
        设备IP: '20.25.225.1',
        告警流水号: '30802822',
        附加信息:
          'Fma的ip地址=20.25.225.1,机房=--,机架=--,U位=--,云服务=OBSV3,服务=OAM,微服务=OAM,Native告警源名称=OAM_20.25.225.1',
        扩展定位信息: '云服务=OBSV3,服务=OAM,本端节点IP=20.25.225.1,对端节点IP=20.25.225.2',
      };
      expect(buildEventAnnotationRows(event27644)).toEqual([
        { key: '设备IP', value: '20.25.225.1' },
        { key: '告警流水号', value: '30802822' },
        { key: 'Fma的ip地址', value: '20.25.225.1' },
        { key: '云服务', value: 'OBSV3' },
        { key: '服务', value: 'OAM' },
        { key: '微服务', value: 'OAM' },
        { key: 'Native告警源名称', value: 'OAM_20.25.225.1' },
        { key: '本端节点IP', value: '20.25.225.1' },
        { key: '对端节点IP', value: '20.25.225.2' },
      ]);

      // Events 27509 / 27589: values containing `=` or `==` inside threshold expressions are preserved intact
      const raw27509 =
        '门限值=bgp-broker bgp对等体协gr商状态监控 = 异常, 当前值=异常, bgp 对等体 ip=20.25.229.202';
      expect(parseTrapKvPairs(raw27509).pairs).toEqual([
        { key: '门限值', value: 'bgp-broker bgp对等体协gr商状态监控 = 异常' },
        { key: '当前值', value: '异常' },
        { key: 'bgp 对等体 ip', value: '20.25.229.202' },
      ]);
    });
  });
});
