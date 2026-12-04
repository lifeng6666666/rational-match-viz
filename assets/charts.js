// 理性相亲匹配图 —— 交互逻辑与图表
// 分布假设见页面「数据与假设」一节
(function () {
  'use strict';

  var style = getComputedStyle(document.documentElement);
  var accent = style.getPropertyValue('--accent').trim();
  var accent2 = style.getPropertyValue('--accent2').trim();
  var ink = style.getPropertyValue('--ink').trim();
  var muted = style.getPropertyValue('--muted').trim();
  var rule = style.getPropertyValue('--rule').trim();
  var bg2 = style.getPropertyValue('--bg2').trim();

  /* ================= 数学 ================= */

  // Abramowitz & Stegun 7.1.26 近似
  function erf(x) {
    var sign = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741,
        a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
    var t = 1 / (1 + p * x);
    var y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    return sign * y;
  }
  function normalCdf(x, mu, sd) {
    return 0.5 * (1 + erf((x - mu) / (sd * Math.SQRT2)));
  }
  // P(X >= x)，X ~ Normal
  function normalTail(x, mu, sd) { return 1 - normalCdf(x, mu, sd); }
  // P(X >= x)，X ~ LogNormal(median, sigma)
  function lognormalTail(x, median, sigma) {
    if (x <= 0) return 1;
    return 1 - normalCdf(Math.log(x), Math.log(median), sigma);
  }

  /* ================= 数据 ================= */

  var DIST = {
    male:   { height: { mu: 172, sd: 6.2 }, income: { median: 4800, sigma: 0.70 } },
    female: { height: { mu: 160, sd: 6.0 }, income: { median: 4000, sigma: 0.55 } }
  };

  // 学历 × 收入 相关性校正：给定学历档位下，收入分布整体上移、离散度略降
  // （学历越高收入中位数越高——正相关不能再按独立相乘，否则联合比例被低估）
  var EDU_INC = {
    college:  { mult: 1.10, sigma: 0.70 }, // 大专及以上
    bachelor: { mult: 1.35, sigma: 0.65 }, // 本科及以上
    c211:     { mult: 1.60, sigma: 0.60 }, // 985/211 及以上
    master:   { mult: 1.90, sigma: 0.55 }  // 硕士及以上
  };

  var CATS = {
    looks: [
      { key: 'none',   label: '无特别要求', p: 100 },
      { key: 'mid',    label: '中等及以上', p: 60 },
      { key: 'midup',  label: '中上及以上', p: 30 },
      { key: 'high',   label: '高（前 10%）', p: 10 },
      { key: 'extreme',label: '极高（前 2%）', p: 2 }
    ],
    edu: [
      { key: 'none',    label: '无特别要求', p: 100 },
      { key: 'college', label: '大专及以上', p: 45 },
      { key: 'bachelor',label: '本科及以上', p: 28 },
      { key: 'c211',    label: '985/211 及以上', p: 8 },
      { key: 'master',  label: '硕士及以上', p: 5 }
    ],
    // 年龄：两侧统一使用难易档位（+0~−N 式），仅可单侧设置
    age: [
      { key: 'none',  label: '同龄及以上（无难度）', p: 100 },
      { key: 'n1',    label: '可小 1 岁（−1）', p: 85 },
      { key: 'n2',    label: '可小 2 岁（−2）', p: 75 },
      { key: 'n3',    label: '可小 3 岁（−3）', p: 65 },
      { key: 'n5',    label: '可小 5 岁（−5）', p: 50 }
    ],
    char: [
      { key: 'none', label: '无特别要求', p: 100 },
      { key: 'c1',   label: '情绪稳定、好相处', p: 55 },
      { key: 'c2',   label: '温和有趣、三观契合', p: 28 },
      { key: 'c3',   label: '极佳、情绪价值高', p: 12 }
    ],
    fam: [
      { key: 'none', label: '无特别要求', p: 100 },
      { key: 'f1',   label: '父母有保障、无重担', p: 50 },
      { key: 'f2',   label: '独生或保障完备', p: 25 },
      { key: 'f3',   label: '和睦且有资产支持', p: 10 }
    ]
  };

  var CAT_P = {}; // key -> p
  Object.keys(CATS).forEach(function (f) {
    CATS[f].forEach(function (o) { CAT_P[f + ':' + o.key] = o.p; });
  });

  var FACTORS = [
    { id: 'height', name: '身高' },
    { id: 'edu',    name: '学历' },
    { id: 'income', name: '收入' },
    { id: 'looks',  name: '长相' },
    { id: 'age',    name: '年龄' },
    { id: 'char',   name: '性格' },
    { id: 'fam',    name: '家庭' }
  ];

  var GENDER_TEXT = {
    female: { self: '女生', ta: '男生', selfMin: 145, selfMax: 185, taMin: 160, taMax: 200 },
    male:   { self: '男生', ta: '女生', selfMin: 160, selfMax: 200, taMin: 145, taMax: 185 }
  };

  var DEFAULTS = {
    female: {
      self: { height: 160, income: 5000, looks: 'midup', edu: 'none', age: 'none', char: 'none', fam: 'none' },
      ta:   { height: 175, income: 10000, looks: 'none', edu: 'none', age: 'none', char: 'none', fam: 'none' }
    },
    male: {
      self: { height: 175, income: 10000, looks: 'midup', edu: 'none', age: 'none', char: 'none', fam: 'none' },
      ta:   { height: 160, income: 5000, looks: 'none', edu: 'none', age: 'none', char: 'none', fam: 'none' }
    }
  };

  var state = {
    gender: 'female',
    self: clone(DEFAULTS.female.self),
    ta: clone(DEFAULTS.female.ta)
  };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ================= 计算 ================= */

  function poolGender(side) {
    if (side === 'self') return state.gender;
    return state.gender === 'female' ? 'male' : 'female';
  }

  function factorP(side, factor) {
    var v = state[side][factor];
    var pool = poolGender(side);
    if (factor === 'height') return normalTail(v, DIST[pool].height.mu, DIST[pool].height.sd) * 100;
    if (factor === 'income') {
      // 学历×收入相关校正：设置了学历时，收入按「该学历人群」的条件分布计算
      var d = DIST[pool].income;
      var c = EDU_INC[state[side].edu];
      var median = c ? d.median * c.mult : d.median;
      var sigma = c ? c.sigma : d.sigma;
      return lognormalTail(v, median, sigma) * 100;
    }
    return CAT_P[factor + ':' + v];
  }

  function jointP(side) {
    var p = 1;
    FACTORS.forEach(function (f) { p *= factorP(side, f.id) / 100; });
    return p * 100;
  }

  /* ================= 格式化 ================= */

  function fmtP(p) { return p >= 1 ? p.toFixed(1) + '%' : p.toFixed(2) + '%'; }
  // 联合比率乘积：统一保留四位小数
  function fmtJointP(p) { return p.toFixed(4) + '%'; }
  function fmt1inN(p) {
    if (p >= 50) return '超过一半的同龄人';
    var n = Math.max(1, Math.round(100 / p));
    return '约每 ' + n + ' 个同龄人中 1 人';
  }
  function fmtInc(v) {
    if (v === 0) return '不限';
    return v >= 10000 ? (v / 10000).toFixed(1).replace(/\.0$/, '') + ' 万元/月' : v.toLocaleString('en-US') + ' 元/月';
  }

  /* ================= 填充下拉框 ================= */

  var SEL_IDS = { looks: 'looks', edu: 'edu', age: 'age', char: 'char', fam: 'fam' };
  Object.keys(SEL_IDS).forEach(function (f) {
    ['self', 'ta'].forEach(function (side) {
      var sel = document.getElementById(side + '-' + SEL_IDS[f]);
      CATS[f].forEach(function (o) {
        var opt = document.createElement('option');
        opt.value = o.key;
        opt.textContent = o.label + '（约 ' + (o.p >= 100 ? '100' : o.p) + '%）';
        sel.appendChild(opt);
      });
      sel.value = state[side][f];
    });
  });

  /* ================= 渲染 ================= */

  var els = {};
  ['self', 'ta'].forEach(function (side) {
    els[side] = {
      height: document.getElementById(side + '-height'),
      heightV: document.getElementById(side + '-height-v'),
      income: document.getElementById(side + '-income'),
      incomeV: document.getElementById(side + '-income-v')
    };
    FACTORS.forEach(function (f) {
      if (f.id !== 'height' && f.id !== 'income') {
        els[side][f.id] = document.getElementById(side + '-' + f.id);
      }
      els[side][f.id + 'P'] = document.getElementById(side + '-' + f.id + '-p');
    });
  });

  // 点阵：预先建 1000 个点，更新时只切换 class
  function buildGrid(id) {
    var grid = document.getElementById(id);
    var dots = [];
    for (var i = 0; i < 1000; i++) {
      var d = document.createElement('div');
      d.className = 'dot';
      grid.appendChild(d);
      dots.push(d);
    }
    return dots;
  }
  var gridSelf = buildGrid('grid-self');
  var gridTa = buildGrid('grid-ta');

  function updateGrid(dots, p) {
    var on = Math.min(1000, Math.max(0, Math.round(p * 10)));
    for (var i = 0; i < 1000; i++) dots[i].classList.toggle('on', i < on);
  }

  function applyGenderUI() {
    var g = GENDER_TEXT[state.gender];
    document.getElementById('btn-female').classList.toggle('active', state.gender === 'female');
    document.getElementById('btn-male').classList.toggle('active', state.gender === 'male');
    document.getElementById('self-title').textContent = '我的条件';
    document.getElementById('self-sub').textContent = '比例的分母是适龄' + g.self + '人群';
    document.getElementById('ta-title').textContent = '我期望的 TA';
    document.getElementById('ta-sub').textContent = '比例的分母是适龄' + g.ta + '人群';
    document.getElementById('grid-self-title').textContent = '1000 个同龄' + g.self + '中，达到我这样条件的人';
    document.getElementById('grid-ta-title').textContent = '1000 个适龄' + g.ta + '中，满足我全部要求的人';

    ['self', 'ta'].forEach(function (side) {
      var min = side === 'self' ? g.selfMin : g.taMin;
      var max = side === 'self' ? g.selfMax : g.taMax;
      els[side].height.min = min;
      els[side].height.max = max;
      // 滑杆值始终从状态同步（新范围内做钳制），保证性别切换后互换的条件正确落位
      var v = Math.min(max, Math.max(min, state[side].height));
      els[side].height.value = v;
      state[side].height = v;
    });

    // 布局铁律：左边永远是女生框（红）、右边永远是男生框（蓝）；男生视角时交换位置与配色
    var mv = state.gender === 'male';
    document.getElementById('panels').classList.toggle('male-view', mv);
    document.getElementById('dot-panels').classList.toggle('male-view', mv);
    document.getElementById('result-band').classList.toggle('male-view', mv);
  }

  // 年龄单侧锁定：一边设置了（非默认），另一边禁用并清空
  function refreshAgeLocks() {
    var selfSet = state.self.age !== 'none';
    var taSet = state.ta.age !== 'none';
    els.self.age.disabled = taSet;
    els.ta.age.disabled = selfSet;
    els.self.age.title = taSet ? '已在「期望的 TA」侧设置年龄，年龄仅可单侧设置' : '';
    els.ta.age.title = selfSet ? '已在「我的条件」侧设置年龄，年龄仅可单侧设置' : '';
  }

  // 各项比例明细表
  function renderDetail(pSelf, pTa) {
    var rows = FACTORS.map(function (f) {
      var ps = factorP('self', f.id), pt = factorP('ta', f.id);
      var cs = f.id === 'income' && state.self.edu !== 'none' && state.self.income > 0;
      var ct = f.id === 'income' && state.ta.edu !== 'none' && state.ta.income > 0;
      return '<tr><td>' + f.name + '</td><td class="num-self">' + fmtP(ps) + (cs ? ' *' : '') +
        '</td><td class="num-ta">' + fmtP(pt) + (ct ? ' *' : '') + '</td></tr>';
    });
    rows.push('<tr class="total-row"><td>联合比例（相乘）</td><td class="num-self">' + fmtJointP(pSelf) +
      '</td><td class="num-ta">' + fmtJointP(pTa) + '</td></tr>');
    document.getElementById('detail-tbody').innerHTML = rows.join('');
  }

  function render() {
    // 单项
    FACTORS.forEach(function (f) {
      ['self', 'ta'].forEach(function (side) {
        var p = factorP(side, f.id);
        els[side][f.id + 'P'].textContent = fmtP(p);
        if (f.id === 'height') {
          els[side].heightV.textContent = side === 'self'
            ? state[side].height + ' cm'
            : '≥ ' + state[side].height + ' cm';
        }
        if (f.id === 'income') {
          els[side].incomeV.textContent = side === 'self'
            ? fmtInc(state[side].income)
            : (state[side].income === 0 ? '不限' : '≥ ' + fmtInc(state[side].income));
          // 学历条件激活时，收入比例是条件比例，加 * 标记
          var cond = state[side].edu !== 'none' && state[side].income > 0;
          els[side][f.id + 'P'].textContent = fmtP(p) + (cond ? ' *' : '');
          els[side][f.id + 'P'].title = cond
            ? '条件比例：给定该学历档位下的收入分布（学历×收入正相关，已作相关校正）'
            : '';
        }
      });
    });

    var pSelf = jointP('self');
    var pTa = jointP('ta');
    document.getElementById('p-self').textContent = fmtJointP(pSelf);
    document.getElementById('p-ta').textContent = fmtJointP(pTa);
    document.getElementById('n-self').textContent = fmt1inN(pSelf);
    document.getElementById('n-ta').textContent = fmt1inN(pTa);
    document.getElementById('rank-self').textContent = '前 ' + (pSelf >= 50 ? '50+' : fmtJointP(pSelf).replace('%', '')) + '%';
    document.getElementById('rank-ta').textContent = '前 ' + (pTa >= 50 ? '50+' : fmtJointP(pTa).replace('%', '')) + '%';

    // 年龄单侧锁定 + 各项明细
    refreshAgeLocks();
    renderDetail(pSelf, pTa);

    // 点阵
    updateGrid(gridSelf, pSelf);
    updateGrid(gridTa, pTa);
    document.getElementById('grid-self-n').textContent = Math.round(pSelf * 10);
    document.getElementById('grid-ta-n').textContent = Math.round(pTa * 10);

    // 对等判定
    var chip = document.getElementById('v-chip');
    var text = document.getElementById('v-text');
    var r = pSelf > 0 ? pTa / pSelf : Infinity;
    chip.className = 'v-chip';
    if (pSelf === 0 || pTa === 0) {
      chip.classList.add('low');
      text.textContent = '当前条件下联合比例接近 0，建议放宽至最常见的水平。';
    } else if (r >= 0.6 && r <= 1.6) {
      chip.classList.add('balanced');
      text.textContent = '要求的对象与你的稀缺程度基本相当（比值 ' + r.toFixed(2) +
        '），供需对等、相遇概率高，是理性匹配。';
    } else if (r < 0.6) {
      chip.classList.add('high');
      text.textContent = '你要求的 TA 比你自己稀缺约 ' + (1 / r).toFixed(1) +
        ' 倍（自身 ' + fmtJointP(pSelf) + ' vs 要求 ' + fmtJointP(pTa) +
        '），竞争会非常激烈；想保持对等，建议放宽一两项门槛，或提升自身对应条件。';
    } else {
      chip.classList.add('low');
      text.textContent = '你本人比所要求的对象更稀缺约 ' + r.toFixed(1) +
        ' 倍（自身 ' + fmtJointP(pSelf) + ' vs 要求 ' + fmtJointP(pTa) +
        '），你处于主动一方，可以保持要求，甚至小幅上调。';
    }

    updateCharts(pSelf, pTa);
  }

  /* ================= 图表 ================= */

  var chartStack = echarts.init(document.getElementById('chart-stack'), null, { renderer: 'svg' });
  var chartFactors = echarts.init(document.getElementById('chart-factors'), null, { renderer: 'svg' });

  var commonAxis = {
    axisLine: { lineStyle: { color: rule } },
    axisLabel: { color: muted },
    axisTick: { show: false }
  };

  function updateCharts(pSelf, pTa) {
    // 图1：条件叠加衰减曲线（对数轴）
    var xLabels = FACTORS.map(function (f) { return f.name; });
    function cumSeries(side, color) {
      var acc = 1;
      var data = FACTORS.map(function (f) {
        acc *= factorP(side, f.id) / 100;
        return +(acc * 100).toFixed(4);
      });
      return {
        name: side === 'self' ? '我的联合比例' : '要求 TA 的联合比例',
        type: 'line',
        data: data,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: color },
        itemStyle: { color: color },
        label: {
          show: true, position: 'top', color: color,
          fontSize: 10, fontFamily: 'JetBrainsMono, monospace',
          formatter: function (p) {
            return fmtJointP(p.value);
          }
        },
        areaStyle: { color: color, opacity: 0.06 }
      };
    }
    chartStack.setOption({
      animation: false,
      tooltip: { trigger: 'axis', appendToBody: true, valueFormatter: function (v) { return v + '%'; } },
      legend: { top: 0, textStyle: { color: muted }, itemStyle: { } },
      grid: { left: 60, right: 30, top: 40, bottom: 40 },
      xAxis: Object.assign({ type: 'category', data: xLabels, boundaryGap: true }, commonAxis),
      yAxis: Object.assign({
        type: 'log', min: 0.01, max: 100,
        axisLabel: { color: muted, formatter: '{value}%' },
        splitLine: { lineStyle: { color: rule, type: 'dashed' } }
      }),
      series: [cumSeries('self', accent), cumSeries('ta', accent2)]
    }, true);

    // 图2：单项条件比例对比
    var selfData = FACTORS.map(function (f) { return +factorP('self', f.id).toFixed(1); });
    var taData = FACTORS.map(function (f) { return +factorP('ta', f.id).toFixed(1); });
    chartFactors.setOption({
      animation: false,
      tooltip: {
        trigger: 'axis', appendToBody: true,
        valueFormatter: function (v) { return v + '%'; }
      },
      legend: { top: 0, textStyle: { color: muted } },
      grid: { left: 50, right: 30, top: 40, bottom: 40 },
      xAxis: Object.assign({ type: 'category', data: FACTORS.map(function (f) { return f.name; }) }, commonAxis),
      yAxis: Object.assign({
        type: 'value', max: 100,
        axisLabel: { color: muted, formatter: '{value}%' },
        splitLine: { lineStyle: { color: rule, type: 'dashed' } }
      }),
      series: [
        {
          name: '我的条件比例', type: 'bar', data: selfData, barMaxWidth: 26,
          itemStyle: { color: accent, borderRadius: [4, 4, 0, 0] },
          label: { show: true, position: 'top', color: muted, fontSize: 10, formatter: '{c}%' }
        },
        {
          name: '要求 TA 的比例', type: 'bar', data: taData, barMaxWidth: 26,
          itemStyle: { color: accent2, borderRadius: [4, 4, 0, 0] },
          label: { show: true, position: 'top', color: muted, fontSize: 10, formatter: '{c}%' }
        }
      ]
    }, true);
  }

  window.addEventListener('resize', function () {
    chartStack.resize();
    chartFactors.resize();
  });

  /* ================= 事件 ================= */

  // 切换性别：两侧表格的条件值互换（镜像场景），女生侧永远在左
  function switchGender(g) {
    if (state.gender === g) return;
    state.gender = g;
    var t = state.self;
    state.self = state.ta;
    state.ta = t;
    applyGenderUI();
    syncControls();
    render();
  }
  document.getElementById('btn-female').addEventListener('click', function () {
    switchGender('female');
  });
  document.getElementById('btn-male').addEventListener('click', function () {
    switchGender('male');
  });
  document.getElementById('btn-reset').addEventListener('click', function () {
    state.self = clone(DEFAULTS[state.gender].self);
    state.ta = clone(DEFAULTS[state.gender].ta);
    syncControls();
    render();
  });

  function syncControls() {
    ['self', 'ta'].forEach(function (side) {
      FACTORS.forEach(function (f) {
        if (f.id === 'height') els[side].height.value = state[side].height;
        else if (f.id === 'income') els[side].income.value = state[side].income;
        else els[side][f.id].value = state[side][f.id];
      });
    });
  }

  ['self', 'ta'].forEach(function (side) {
    FACTORS.forEach(function (f) {
      if (f.id === 'height' || f.id === 'income') {
        els[side][f.id].addEventListener('input', function () {
          state[side][f.id] = +this.value;
          render();
        });
      } else {
        els[side][f.id].addEventListener('change', function () {
          state[side][f.id] = this.value;
          render();
        });
      }
    });
  });

  /* ================= 启动 ================= */

  applyGenderUI();
  syncControls();
  render();
})();
