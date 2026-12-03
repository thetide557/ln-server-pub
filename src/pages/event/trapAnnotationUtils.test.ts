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
});
