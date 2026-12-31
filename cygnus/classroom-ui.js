// Synchronous offline counterpart of cygnus.yeyu_engine.backtest.
// Only the supplied ETF history enters the calculation. No quotes or execution.
function offlineBacktest(bars, {lookback = 10, hold = 5, cost_bps = 10} = {}, target = "IWM") {
  const version = "cygnus.yeyu.relative-weakness.v1";
  const symbols = ["IWM", "SPY", "QQQ"];
  if (!symbols.includes(target)) throw Error("回测标的无效");
  const targetIndex = symbols.indexOf(target), peers = symbols.filter(s => s !== target);
  const blank = () => ({
    start: null, end: null, days: 0, trades: 0, win_pct: null, return_pct: null,
    max_drawdown_pct: null, benchmark_pct: null, avg_trade_pct: null, qualified: false
  });
  const out = {
    version, status: "insufficient_data", reason: "缺少完整交易日",
    params: {}, start: null, end: null, days: 0, split: null,
    signal: {date: null, active: false, iwm_pct: null, spy_pct: null,
             qqq_pct: null, reason: "缺少信号所需的日线"},
    train: blank(), test: blank(), all: blank(), trades: [], curve: [],
    walk_forward: [], range_flags: [], executable: false,
    notes: [
      "仅回测 IWM 标的方向。收盘回看指定期数，IWM 跌幅同时大于 SPY 和 QQQ 时，下一交易日开盘模拟做空。",
      "入场日计为第 1 天，持满指定交易日后收盘退出。不叠仓，训练段与检验段各自只开能完整持有的交易。",
      "预热后按时间切分 70% / 30%，同一规则不调参。反复查看或改参数会削弱样本外检验的独立性。",
      "每笔按初始净值等额计算，不复投。单边成本含假设的手续费和滑点，按开平两次成交额分别扣除。",
      "曲线按收盘盯市，回撤为高点到低点的百分比。基准为区间首日开盘做空 IWM 至尾日收盘，现金基准为零。",
      "样本外分半年列示：按平仓日计笔数，跨期盈亏按每日盯市分摊至初始本金。分段不换参数、不额外平仓。",
      "行情采用输入的日线口径，未建模融券可得性、借券费、分红、利息、税费、保证金与盘中跳空强平。",
      "筛选要求检验段至少 60 天、10 笔平仓、扣费收益超过现金和基准。通过也仅供人工复核，不代表未来收益。"
    ]
  };

  // Keep the signed snapshot’s default rule and its identifiers intact.
  if (target !== "IWM") {
    out.version = version + ".explore." + target;
    out.notes[0] = target + " 独立试算。下跌且同时跑输 " + peers.join(" 和 ") + " 时，下一交易日开盘模拟做空该标的。";
    out.notes[4] = out.notes[4].replace("IWM", target);
  }
  // Match the Python report's SHA-256 data identifiers even for file:// readers
  // without WebCrypto. Both payloads below are bounded canonical ASCII JSON.
  function digest(text) {
    const k = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
                                0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const bytes = new DataView(new ArrayBuffer(Math.ceil((text.length + 9) / 64) * 64));
    for (let i = 0; i < text.length; i++) bytes.setUint8(i, text.charCodeAt(i));
    bytes.setUint8(text.length, 128);
    bytes.setUint32(bytes.byteLength - 4, text.length * 8);
    const rotate = (v, n) => (v >>> n) | (v << (32 - n));
    const w = new Uint32Array(64);
    for (let block = 0; block < bytes.byteLength; block += 64) {
      for (let i = 0; i < 16; i++) w[i] = bytes.getUint32(block + 4 * i);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        const s0 = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3);
        const s1 = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10);
        w[i] = w[i - 16] + s0 + w[i - 7] + s1;
      }
      let [a,b,c,d,e,f,g,last] = h;
      for (let i = 0; i < 64; i++) {
        const sum1 = rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25);
        const t1 = last + sum1 + ((e & f) ^ (~e & g)) + k[i] + w[i];
        const sum0 = rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22);
        const t2 = sum0 + ((a & b) ^ (a & c) ^ (b & c));
        last = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d;
      h[4] += e; h[5] += f; h[6] += g; h[7] += last;
    }
    return Array.from(h, x => x.toString(16).padStart(8, "0")).join("");
  }
  function decimal(x) {
    if (Object.is(x, -0)) return "-0.0";
    if (Number.isInteger(x)) return x + ".0";
    if (x < 0.0001) return x.toExponential().replace(/e-(\d)$/, "e-0$1");
    return String(x);
  }
  function pct(rate) {
    const value = rate * 100;
    // Exact halfway values at six decimals are odd multiples of 1/128.
    // Python rounds ties to even, whereas toFixed rounds ties away from zero.
    if (Math.abs(value) * 128 % 4 === 1) return Number(value.toFixed(7).slice(0, -1));
    return Number(value.toFixed(6));
  }
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  function check(value, min, max, label, integer = false) {
    if (!(integer ? Number.isInteger(value) : Number.isFinite(value)) || value < min || value > max) {
      throw new Error(`${label} 须为 ${min} 至 ${max} 的${integer ? "整数" : "有限数值"}`);
    }
  }
  const dates = [], prices = {}, flags = [];
  try {
    check(lookback, 1, 252, "回看期", true);
    check(hold, 1, 63, "持有期", true);
    check(cost_bps, 0, 500, "单边基点");
    out.params = {lookback, hold, cost_bps};
    out.rule_id = digest(`["${out.version}",{"cost_bps":${decimal(cost_bps)},"hold":${hold},"lookback":${lookback}}]`);
    if (!object(bars)) throw new Error("日线须按 IWM、SPY、QQQ 分组");
    for (const symbol of symbols) {
      const rows = symbol in bars ? bars[symbol] : [];
      if (!Array.isArray(rows) || rows.length > 10000) throw new Error("每个标的最多支持 10000 条日线");
      if (!rows.length) {
        out.reason = "等待 IWM、SPY 和 QQQ 的共同日线";
        return out;
      }
      const days = [], values = [];
      let previous = null;
      for (const row of rows) {
        if (!object(row)) throw new Error("日线格式错误");
        const {date, open, close, low, high} = row;
        const day = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
          ? Date.parse(date) : NaN;
        if (!Number.isFinite(day) || date.startsWith("0000") || new Date(day).toISOString().slice(0, 10) !== date)
          throw new Error("日期须为有效的 YYYY-MM-DD");
        if (previous !== null && (day <= previous || day - previous > 7 * 86400000))
          throw new Error(symbol + " 日期重复、倒序或缺口超过一周");
        if (("complete" in row && row.complete !== true) || ("partial" in row && row.partial !== false))
          throw new Error(symbol + " 含未收盘日线");
        check(open, 0.0001, 1000000, "开盘价");
        check(close, 0.0001, 1000000, "收盘价");
        if ("low" in row || "high" in row) {
          check(low, 0.0001, 1000000, "最低价");
          check(high, 0.0001, 1000000, "最高价");
          if (high < low) throw new Error(symbol + " 日内最高价低于最低价");
          if (low > Math.min(open, close) || high < Math.max(open, close)) flags.push([symbol, date]);
        }
        previous = day;
        days.push(date);
        values.push([open, close]);
      }
      if (!dates.length) dates.push(...days);
      else if (days.length !== dates.length || days.some((d, i) => d !== dates[i]))
        throw new Error("三条日线的交易日不一致，不能补值或跳过缺失日");
      prices[symbol] = values;
    }
  } catch (error) {
    out.status = "invalid_data";
    out.reason = error.message;
    return out;
  }
  if (flags.length) {
    out.range_flags = flags;
    out.notes.unshift(`有 ${flags.length} 根日线的开盘价或收盘价超出所报日内范围，待核对。按原始开收盘价回放，未修补或使用高低价。`);
  }
  const n = dates.length, first = lookback + 1, split = first + Math.floor((n - first) * 7 / 10);
  const pairs = symbols.slice().sort().map(symbol => {
    const rows = prices[symbol].map(([o,c]) => `[${decimal(o)},${decimal(c)}]`);
    return `"${symbol}":[${rows.join(",")}]`;
  });
  out.input_id = digest(`[${JSON.stringify(dates)},{${pairs.join(",")}}]`);
  out.start = dates[0];
  out.end = dates[n - 1];
  out.days = n;
  const changes = i => symbols.map(k => prices[k][i][1] / prices[k][i - lookback][1] - 1);
  const triggered = rates => rates[targetIndex] < Math.min(0, rates[(targetIndex+1)%3], rates[(targetIndex+2)%3]);
  if (n >= first) {
    const rates = changes(n - 1), active = triggered(rates);
    out.signal = {date: out.end, active, iwm_pct: pct(rates[0]), spy_pct: pct(rates[1]),
                  qqq_pct: pct(rates[2]), reason: active ? "IWM 下跌且同时跑输 SPY 和 QQQ"
                                                      : "IWM 未同时满足下跌并跑输 SPY、QQQ 的条件"};
  }
  if (target !== "IWM" && out.signal.date) {
    out.signal.reason = target + (out.signal.active ? " 下跌且同时跑输 " : " 未同时满足下跌并跑输 ") + peers.join("、");
  }
  if (Math.min(split - first, n - split) < hold) {
    out.reason = "预热和时间切分后，训练或检验区间不足一个完整持有期";
    return out;
  }
  const fee = cost_bps / 10000, underlying = prices[target];
  const short = (open, close, exit) => (open - close - fee * (open + (exit ? close : 0))) / open;
  function drawdown(marks, prior = 0) {
    let peak = 1 + prior, worst = 0;
    if (peak <= 0) return null;
    for (const value of marks) {
      const equity = 1 + value;
      peak = Math.max(peak, equity);
      worst = Math.max(worst, (peak - equity) / peak);
    }
    return pct(worst);
  }
  function stats(start, marks, returns) {
    const end = start + marks.length - 1, worst = drawdown(marks), count = returns.length;
    const benchmark = short(underlying[start][0], underlying[end][1], true);
    const total = marks[marks.length - 1];
    return {
      start: dates[start], end: dates[end], days: marks.length, trades: count,
      win_pct: count ? pct(returns.filter(v => v > 0).length / count) : null,
      return_pct: pct(total), max_drawdown_pct: worst, benchmark_pct: pct(benchmark),
      avg_trade_pct: count ? pct(returns.reduce((sum, r) => sum + r, 0) / count) : null,
      qualified: marks.length >= 60 && count >= 10 && total > Math.max(benchmark, 0) && worst < 100
    };
  }
  function forward(marks) {
    const exits = new Set(out.trades.filter(t => t.period === "test").map(t => t.exit));
    const half = day => day.slice(0, 4) + (day.slice(5, 7) <= "06" ? " H1" : " H2");
    let start = split, prior = 0;
    while (start < n) {
      const period = half(dates[start]);
      let stop = start, count = 0;
      while (stop < n && half(dates[stop]) === period) {
        if (exits.has(dates[stop])) count++;
        stop++;
      }
      const segment = marks.slice(start - split, stop - split), last = segment[segment.length - 1];
      out.walk_forward.push({
        period, start: dates[start], end: dates[stop - 1], days: stop - start, trades: count,
        return_pct: pct(last - prior), max_drawdown_pct: drawdown(segment, prior)
      });
      start = stop;
      prior = last;
    }
  }

  out.status = "ok";
  out.split = dates[split];
  const allMarks = [], allReturns = [];
  for (const [period, start, stop] of [["train", first, split], ["test", split, n]]) {
    const marks = [], returns = [];
    const offset = allMarks.length ? allMarks[allMarks.length - 1] : 0;
    let realized = 0, entry = null, exit = null;
    for (let i = start; i < stop; i++) {
      const close = underlying[i][1];
      if (entry === null && i + hold <= stop && triggered(changes(i - 1))) {
        entry = i;
        exit = i + hold - 1;
      }
      let value = realized;
      if (entry !== null) {
        const open = underlying[entry][0], pnl = short(open, close, i === exit);
        value += pnl;
        if (i === exit) {
          realized = value;
          out.trades.push({
            signal: dates[entry - 1], entry: dates[entry], exit: dates[i], entry_price: open,
            exit_price: close, net_pct: pct(pnl), period
          });
          returns.push(pnl);
          entry = null;
        }
      }
      marks.push(value);
      allMarks.push(offset + value);
      const benchmark = short(underlying[first][0], close, i === n - 1);
      out.curve.push({date: dates[i], strategy_pct: pct(offset + value), benchmark_pct: pct(benchmark), period});
    }
    allReturns.push(...returns);
    out[period] = stats(start, marks, returns);
    if (period === "test") forward(marks);
  }
  out.all = stats(first, allMarks, allReturns);
  if (out.test.days < 60 || out.test.trades < 10) out.reason = "检验段样本不足，需至少 60 天且有 10 笔完整交易";
  else if (out.test.qualified) out.reason = "检验段扣费后超过两项基准，仅供复核";
  else out.reason = "检验段未同时通过收益与回撤条件";
  return out;
}

;
/* Standalone, ephemeral IWM calculations mirroring yeyu_engine.py. No storage or network. */
(() => {
  'use strict';

  // Keep decimal arithmetic exact through the grid and round half-even only on output.
  const scale = 10n ** 24n;
  const min = (x, y) => x < y ? x : y;
  const max = (x, y) => x > y ? x : y;
  function fixed(n) {
    const [digits, exponent = '0'] = String(n).split('e');
    const [whole, fraction = ''] = digits.split('.');
    const shift = 24 + Number(exponent) - fraction.length;
    if (shift < 0) throw Error('离线演算不支持超过 24 位小数');
    return BigInt(whole + fraction) * 10n ** BigInt(shift);
  }
  function rounded(n, digits = 2, denominator = 1n) {
    const factor = 10n ** BigInt(digits);
    const divisor = scale * denominator;
    const x = (n < 0n ? -n : n) * factor;
    let q = x / divisor;
    const twice = (x % divisor) * 2n;
    if (twice > divisor || (twice === divisor && q % 2n)) q++;
    return Number(String(n < 0n ? -q : q) + 'e-' + digits);
  }
  const value = n => Number(String(n) + 'e-24');
  const record = v => v && typeof v === 'object' && !Array.isArray(v);
  function checked(v, floor, name) {
    if (!Number.isFinite(v) || v < floor || v > 1e6) {
      throw Error(name + ' 须为 ' + floor + ' 至 1000000 的有限数值');
    }
    return v;
  }
  function input(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())) return Number(v);
    return NaN;
  }
  function spread(args) {
    if (!record(args) || !['PDS', 'CCS'].includes(args.kind)) throw Error('只支持 PDS 或 CCS');
    const low = checked(input(args.low), .01, '低行权价');
    const high = checked(input(args.high), .01, '高行权价');
    const fees = checked(input(args.fees === undefined ? 0 : args.fees), 0, '整组总费用');
    const quantity = input(args.quantity === undefined ? 1 : args.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) throw Error('组合数量 须为 1 至 1000 的整数');
    if (low >= high) throw Error('高行权价须大于低行权价');
    if (args.symbol !== undefined && args.symbol !== 'IWM') throw Error('仅支持 IWM');
    return {kind: args.kind, low, high, fees, quantity};
  }
  function offlinePayoff(args) {
    const p = spread(args);
    const premium = checked(input(args.premium), .000001, '每股净权利金');
    const lo = fixed(p.low), width = fixed(p.high) - lo, px = fixed(premium);
    const size = BigInt(p.quantity * 100), fee = fixed(p.fees);
    if (px >= width) throw Error('净权利金须小于行权价差');
    const net = (p.kind === 'CCS' ? px : -px) * size - fee;
    const gain = p.kind === 'CCS' ? net : net + width * size;
    if (gain <= 0n) throw Error('费用已覆盖潜在收益，没有正收益区间');
    // Use price times contract size so fractional breakeven needs no intermediate rounding.
    const base = lo * size, be = base + gain;
    const grid = new Set([be]);
    for (let i = -10n; i <= 20n; i++) grid.add(max(0n, base + width * size * i / 10n));
    const points = Array.from(grid).sort((a, b) => a < b ? -1 : 1).map(x => ({
      price: value(x / size),
      pnl: rounded(gain - min(width * size, max(0n, x - base)))
    }));
    return {...p, premium, net_cash: rounded(net), max_profit: rounded(gain),
      max_loss: rounded(width * size - gain), breakeven: rounded(be, 8, size), points, executable: false};
  }

  function date(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s) || s.startsWith('0000') ||
        !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) {
      throw Error('日期须为有效的 YYYY-MM-DD');
    }
    return s;
  }
  function timestamp(s) {
    const match = typeof s === 'string' && s.length <= 40 &&
      /^(\d{4}-\d\d-\d\d)[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.(\d+))?)?(Z|[+-]\d\d:\d\d)$/.exec(s);
    if (!match || !Number.isFinite(Date.parse(s))) throw Error('快照缺少带时区的观察时间');
    date(match[1]);
    return new Date(s).toISOString().slice(0, 19) + '.' + (match[3] || '').padEnd(6, '0').slice(0, 6);
  }
  function matched(obs, p, when) {
    if (!Array.isArray(obs.legs) || obs.legs.length > 256) throw Error('快照的期权腿格式错误');
    const pair = new Map();
    for (const leg of obs.legs) {
      if (!record(leg)) throw Error('期权腿须为对象');
      if (leg.type !== p.kind[0] || ![p.low, p.high].includes(leg.strike)) continue;
      if (pair.has(leg.strike)) throw Error('快照的期权腿重复或行权价异常');
      if ('expiry' in leg && leg.expiry !== obs.expiry) throw Error('期权腿到期日不一致');
      if (('symbol' in leg && leg.symbol !== 'IWM') || ('multiplier' in leg && leg.multiplier !== 100)) {
        throw Error('只支持 IWM 标准每张 100 股的合约');
      }
      if ('at' in leg && timestamp(leg.at) !== when) throw Error('期权腿观察时间不一致');
      if (leg.halted || (('status' in leg || obs.source === 'IBKR') && leg.status !== 'REALTIME')) return null;
      const bid = fixed(checked(leg.bid, 0, '买价')), ask = fixed(checked(leg.ask, .000001, '卖价'));
      if (bid > ask) throw Error('买卖价倒挂');
      pair.set(leg.strike, {bid, ask});
    }
    const a = pair.get(p.low), b = pair.get(p.high);
    if (!a?.bid || !b?.bid) return null;
    const sign = p.kind === 'PDS' ? 1n : -1n;
    return {entry: (b.ask - a.bid) * sign, close: (b.bid - a.ask) * sign};
  }
  function offlineReplay(args, quotes = []) {
    const p = spread(args), expiry = date(args.expiry);
    const out = {...p, expiry, status: 'insufficient_data', reason: '至少需要两组同期双边报价',
      entry_at: null, entry_price: null, exit_at: null, exit_price: null, pnl: null,
      count: 0, skipped: 0, points: [], executable: false};
    const points = [], size = BigInt(p.quantity * 100), fee = fixed(p.fees);
    let previous, initial;
    try {
      if (!Array.isArray(quotes) || quotes.length > 10000) throw Error('每组最多支持 10000 个报价快照');
      for (const obs of quotes) {
        if (!record(obs)) throw Error('快照须为对象');
        if (obs.expiry !== expiry || ('symbol' in obs && obs.symbol !== 'IWM')) {
          out.skipped++;
          continue;
        }
        const when = timestamp(obs.at);
        if (when.slice(0, 10) > expiry) throw Error('快照超过期权到期日');
        const {source, at} = obs;
        if (typeof source !== 'string' || !source.trim() || source.trim().length > 160) throw Error('快照缺少来源');
        const spot = checked(obs.spot, .0001, '标的价格');
        const pair = matched(obs, p, when);
        if (!pair) {
          out.skipped++;
          continue;
        }
        if (previous && when <= previous) throw Error('同一组合的快照须按时间严格递增');
        previous = when;
        const {entry, close} = pair;
        if (initial === undefined) {
          if (entry <= 0n || entry >= fixed(p.high) - fixed(p.low)) throw Error('首组报价无法按有效价差建仓');
          initial = entry;
        }
        const pnl = (p.kind === 'PDS' ? close - initial : initial - close) * size - fee;
        points.push({at, spot, source, entry_price: value(entry), exit_price: value(close), pnl: rounded(pnl)});
      }
    } catch (e) {
      return {...out, status: 'invalid_data', reason: e.message};
    }
    out.points = points;
    out.count = points.length;
    if (points.length) Object.assign(out, {entry_at: points[0].at, entry_price: points[0].entry_price});
    if (points.length > 1) {
      const last = points[points.length - 1];
      Object.assign(out, {status: 'ok', reason: '首组可用报价建仓、末组反向报价平仓的估算，无实际成交',
        exit_at: last.at, exit_price: last.exit_price, pnl: last.pnl});
    }
    return out;
  }

  function offlineDraft(args, quotes) {
    const expiry = date(args.expiry), now = new Date();
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/New_York'}).format(now);
    if (expiry <= today || [0, 6].includes(new Date(expiry).getUTCDay())) {
      throw Error('仅支持未来工作日的复核草稿，挂牌日期须向券商核对');
    }
    const p = offlinePayoff(args);
    if (fixed(p.premium) % (scale / 100n)) throw Error('请将草稿的组合净价限定至美分');
    const side = p.kind === 'PDS' ? '净支出上限' : '净收入下限';
    const summary = 'IWM ' + expiry + ' ' + p.kind + ' · 买开 ' + p.high + p.kind[0] +
      ' / 卖开 ' + p.low + p.kind[0] + ' · ' + p.quantity + ' 组 · ' + side + ' USD ' + p.premium.toFixed(2) + '/股';
    const r = offlineReplay(args, quotes);
    const reference = r.count ? '最近匹配的历史报价时间 ' + r.points[r.count - 1].at :
      '无匹配的同期双边报价，按手填假设演算';
    const copy = '请先用 IBKR 核对实时双边报价、合约、账户和购买力，给我待确认组合预览。' + summary +
      '。1:1 组合限价 DAY，禁止拆腿，账户待我选择。' + reference + '。按每张 100 股、总费用假设 ' +
      p.fees.toFixed(2) + ' 美元，理论最大亏损 ' + p.max_loss.toFixed(2) + ' 美元，最大盈利 ' +
      p.max_profit.toFixed(2) + ' 美元，到期平衡 ' + p.breakeven.toFixed(4) +
      '。核查提前指派和到期留下股票头寸的风险。请勿直接提交。';
    return {id: 'offline-' + now.getTime(), summary, at: now.toISOString(), status: 'local_review_only',
      copy, ai: '当前仅做公式演算，未调用 AI。草稿未发送至券商。', executable: false};
  }

  Object.assign(globalThis, {offlinePayoff, offlineReplay, offlineDraft});
})();

;
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const fill = (id, text) => { $(id).textContent = text ?? ''; };
  const el = (type, value, cls) => {
    const node = document.createElement(type);
    if (value != null) node.textContent = String(value);
    if (cls) node.className = cls;
    return node;
  };
  const list = x => Array.isArray(x) ? x : [];
  const valid = Number.isFinite;
  const decimal = (n, digits=2) => valid(n) ? n.toFixed(digits) : '—';
  const pct = n => valid(n) ? (n > 0 ? '+' : '') + decimal(n) + '%' : '—';
  const money = n => valid(n) ? (n < 0 ? '−' : '') + '$' + decimal(Math.abs(n)) : '—';
  const stamp = s => {
    if (!s) return '未记录';
    if (/^\d{4}-\d\d-\d\d$/.test(s)) return s;
    const d = new Date(s);
    return valid(+d) ? d.toLocaleString('sv-SE',{timeZone:'America/Toronto',hour12:false}).slice(0,16) : '时间未知';
  };
  const status = (id,text='',error=false) => {
    fill(id, text);
    $(id).classList.toggle('error', error);
  };
  const metrics = (id,items) => $(id).replaceChildren(...items.map(([k,v,c])=>{
    const block = el('div', null, 'metric');
    block.append(el('span',k),el('strong',v,c));
    return block;
  }));
  function table(id,head,rows) {
    const group = (type,tag,data) => {
      const section = el(type);
      data.forEach(row=>{
        const tr = el('tr');
        row.forEach(value=>tr.append(el(tag,value ?? '—')));
        section.append(tr);
      });
      return section;
    };
    $(id).replaceChildren(group('thead','th',[head]),group('tbody','td',rows));
  }
  let state = {}, selected, kind='PDS', pendingReview=false, currentTest, currentPayoff, calcSeq=0, testSeq=0;

  function svg(tag,attrs={},value) {
    const item = document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attrs).forEach(([k,v])=>item.setAttribute(k,String(v)));
    if (value != null) item.textContent=value;
    return item;
  }
  function plot(id,points,marker,markerLabel) {
    const host=$(id), width=Math.max(232,host.clientWidth), h=225, left=68, bottom=192, right=width-14;
    host.replaceChildren();
    const data=list(points).filter(p=>valid(p.y)&&valid(p.x));
    if(data.length<2){host.append(el('div','可绘制数据不足','empty'));return;}
    const values=data.flatMap(p=>[p.y,p.b]).filter(valid);
    let min=Math.min(0,...values), max=Math.max(0,...values);
    if(min===max){min-=1;max+=1;}
    const from=data[0].x,to=data[data.length-1].x;
    const x=n=>left+(right-left)*(n-from)/(to-from||1);
    const y=n=>bottom-(bottom-24)*(n-min)/(max-min);
    const name=id==='equity'?'ETF 回测累计收益率，浅色区间为样本外':'IWM 标的价格及到期盈亏（美元）';
    const chart=svg('svg',{viewBox:'0 0 '+width+' '+h,role:'img','aria-label':name});
    const line=(x1,y1,x2,y2,cls)=>chart.append(svg('line',{x1,y1,x2,y2,class:cls}));
    const label=(value,x,y,anchor='start')=>chart.append(svg('text',{x,y,'text-anchor':anchor},value));
    if(valid(marker)&&marker>=from&&marker<=to){
      const pos=x(marker);
      const zone=id==='equity'?{x:pos,width:right-pos}:{x:left,width:pos-left};
      chart.append(svg('rect',{...zone,y:24,height:bottom-24,class:'wash'}));
      line(pos,24,pos,bottom,'marker');
      label(markerLabel,Math.max(left+40,Math.min(pos,right-44)),14,'middle');
    }
    for(let i=0;i<=4;i++){
      const num=min+(max-min)*i/4;
      line(left,y(num),right,y(num),'ruler');
      label(id==='equity'?num.toFixed(1)+'%':num.toLocaleString('en-US',{maximumFractionDigits:1,notation:'compact'}),left-7,y(num)+4,'end');
    }
    line(left,y(0),right,y(0),'axis');
    const ticks=width<480?1:width<700?2:4;
    for(let i=0;i<=ticks;i++){
      const p=data[Math.round((data.length-1)*i/ticks)];
      label(p.label,x(p.x),215,i===0?'start':i===ticks?'end':'middle');
    }
    for(const key of ['b','y']){
      let gap=true,d='';
      for(const p of data){
        if(!valid(p[key])){gap=true;continue;}
        d+=(gap?'M':'L')+x(p.x).toFixed(2)+' '+y(p[key]).toFixed(2)+' ';
        gap=false;
      }
      if(d) chart.append(svg('path',{d,class:key==='y'?'trace':'trace comparison'}));
    }
    const cursor=svg('line',{y1:24,y2:bottom,class:'cursor'});
    const dot=svg('circle',{r:4.5,class:'point'});
    chart.append(cursor,dot);
    const scrub=el('input'),readout=el('output');
    scrub.type='range';scrub.id=id+'Cursor';scrub.min='0';scrub.max=String(data.length-1);
    scrub.setAttribute('aria-label',id==='equity'?'选择历史交易日':'选择到期假设价格');
    readout.setAttribute('for',scrub.id);
    function move(index){
      const p=data[index];
      cursor.setAttribute('x1',x(p.x));cursor.setAttribute('x2',x(p.x));
      dot.setAttribute('cx',x(p.x));dot.setAttribute('cy',y(p.y));
      readout.textContent=id==='equity'?p.label+'　策略 '+pct(p.y)+'　基准 '+pct(p.b):
        '假设 IWM 到期 '+p.label+'　净盈亏 '+money(p.y);
      scrub.value=String(index);scrub.setAttribute('aria-valuetext',readout.textContent);
      host.dataset.index=String(index);
    }
    scrub.oninput=()=>move(scrub.valueAsNumber);
    chart.addEventListener('pointerdown',e=>{
      const box=chart.getBoundingClientRect(),pos=(e.clientX-box.left)*width/box.width;
      let closest=0;
      for(let i=1;i<data.length;i++)if(Math.abs(x(data[i].x)-pos)<Math.abs(x(data[closest].x)-pos))closest=i;
      move(closest);
    });
    const initial=id==='equity'?data.length-1:Math.floor(data.length/2);
    const selectedIndex=Number(host.dataset.index);
    move(data[selectedIndex]?selectedIndex:initial);
    host.append(chart,scrub,readout);
  }
  function graphTest() {
    const rows=list(currentTest?.curve);
    plot('equity',rows.map((p,i)=>({x:i,y:p.strategy_pct,b:p.benchmark_pct,label:p.date})),rows.findIndex(p=>p.period==='test'),'样本外');
  }
  function graphOption() {
    const p=currentPayoff;
    if(!p) return;
    plot('payoff',list(p.points).map(t=>({x:t.price,y:t.pnl,label:'$'+decimal(t.price)})),p.breakeven,'平衡 '+decimal(p.breakeven));
  }
  let timer;
  window.addEventListener('resize',()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{if(currentTest?.status==='ok')graphTest();graphOption();},120);
  });
  function history(id,rows,key) {
    const holder=$(id);
    holder.replaceChildren();
    for(const item of list(rows)){
      const p=el('p',item[key]);
      p.append(el('small',stamp(item.at)+(item.asof?' · 数据截至 '+stamp(item.asof):'')));
      if(key==='summary'&&item.copy){
        const show=el('details'), btn=el('button','复制这份草稿','quiet');
        btn.type='button';btn.onclick=()=>copy(item.copy,btn);
        show.append(el('summary','查看当时的复核内容'),el('pre',item.copy),el('span',item.ai,'muted'),btn);
        holder.append(p,show);
        continue;
      }
      holder.append(p);
    }
    if(!holder.childElementCount) holder.append(el('p','还没有记录。','muted'));
  }
  // Selection is the only classroom state retained between unlocks.
  const funds=['IWM','SPY','QQQ'];
  const common=[...funds,'DIA','NVDA','MU','AVGO','AMD','TSLA','GLD','TLT'];
  const defaultsByTab={today:funds,library:[],backtest:funds,options:['IWM']};
  const filterName={today:'信号标的',library:'课堂标的',backtest:'回测标的',options:'演算标的'};
  const preferenceKey=k=>'cygnus.classroom.symbols.v1.'+k;
  const ticker=s=>typeof s==='string'&&/^[A-Z][A-Z0-9.\-]{0,14}$/.test(s);
  const cleanSymbols=a=>[...new Set(a.filter(ticker))];
  const filters={}, unsaved=new Set();
  let catalog=[], expanded=false, recordIndex=new WeakMap();
  const snapshotTests=new Map();
  function snapshotTest(symbol){
    if(!snapshotTests.has(symbol)){
      snapshotTests.set(symbol,symbol==='IWM'?state.report:offlineBacktest(bars,state.report?.params||{},symbol));
    }
    return snapshotTests.get(symbol);
  }
  for(const [key,initial] of Object.entries(defaultsByTab)){
    filters[key]=[...initial];
    try{
      const raw=localStorage.getItem(preferenceKey(key));
      if(raw===null||raw.length>20000)continue;
      let data;
      try{data=JSON.parse(raw);}catch{continue;}
      if(!Array.isArray(data)||!data.every(ticker)||data.length>(key==='options'?40:1000))continue;
      if((key==='today'||key==='backtest')&&data.some(s=>!funds.includes(s)))continue;
      filters[key]=cleanSymbols(data);
    }catch{unsaved.add(key);}
  }
  function recordSymbols(r) {
    if(!r||typeof r!=='object')return [];
    if(!recordIndex.has(r)){
      const pieces=[r.symbol,...list(r.symbols)].filter(v=>typeof v==='string')
        .flatMap(v=>v.toUpperCase().split(/[\s,，;；、/|]+/)).map(v=>v.replace(/^\$/,''));
      recordIndex.set(r,cleanSymbols(pieces));
    }
    return recordIndex.get(r);
  }
  function rebuildCatalog(){
    recordIndex=new WeakMap();
    catalog=cleanSymbols(state.sources.records.flatMap(recordSymbols)).sort();
  }
  const inLibrary=r=>!filters.library.length||recordSymbols(r).some(t=>filters.library.includes(t));
  function choicesFor(key){
    if(key==='library')return cleanSymbols([...common,...catalog,...filters.library]);
    if(key==='options')return cleanSymbols([...common,...filters.options]);
    return funds;
  }
  function renderPanel(reset=false){
    $('symbolPanel').hidden=section==='ticket';
    if(section==='ticket')return;
    if(reset){expanded=false;$('symbolInput').value='';status('symbolNotice');}
    const picked=filters[section], libraryTab=section==='library', manual=section==='options';
    const all=choicesFor(section), query=$('symbolInput').value.trim().toUpperCase();
    const matches=all.filter(s=>s.includes(query));
    const visible=expanded||query?matches:matches.filter((s,i)=>i<11||picked.includes(s));
    fill('panelLabel',filterName[section]);
    fill('selectionCount',libraryTab&&!picked.length?'全部资料':'已选 '+picked.length+' 项');
    const selectables=query?matches:all;
    fill('pickAll',query?'选择匹配项':'全选');
    $('pickAll').disabled=selectables.length>1000||selectables.every(s=>picked.includes(s));
    $('pickNone').disabled=!picked.length;
    $('pickDefault').hidden=libraryTab;
    $('symbolTools').hidden=!(manual||libraryTab);
    $('symbolMore').hidden=!!query||(!expanded&&visible.length===all.length);
    $('symbolMore').setAttribute('aria-expanded',String(expanded));
    fill('symbolMore',expanded?'收起':'全部代码 ('+all.length+')');
    const chips=visible.map(s=>{
      const b=el('button',s,'quiet');b.type='button';b.dataset.ticker=s;
      b.setAttribute('aria-pressed',String(picked.includes(s)));
      b.onclick=()=>{
        choose(picked.includes(s)?picked.filter(t=>t!==s):[...picked,s]);
        const button=[...$('symbolList').children].find(v=>v.dataset.ticker===s);
        (button||$('symbolInput')).focus({preventScroll:true});
      };
      return b;
    });
    $('symbolList').replaceChildren(...chips);
    if(!visible.length)$('symbolList').append(el('span','未找到代码，可直接添加。','muted'));
    const hint=libraryTab?'命中任一已选代码即显示。清空可查看全部资料，含未标注代码的记录。':
      manual?'仅 IWM 有快照入口。其他标的可手填价差，按标准每张 100 股演算。':
      section==='today'?'仅筛选展示。默认策略仍跟踪 IWM。':'仅比较快照中的三只 ETF。试算不会修改默认策略。';
    fill('symbolHelp',hint+' '+(unsaved.has(section)?'浏览器无法保存，本页临时有效。':'本浏览器记住本页选择。'));
  }
  function choose(next){
    const codes=cleanSymbols(next);
    if(codes.length>(section==='options'?40:1000)){
      status('symbolNotice','已超过本页可显示的标的数量，请缩小选择范围。',true);return;
    }
    filters[section]=codes;
    try{localStorage.setItem(preferenceKey(section),JSON.stringify(codes));unsaved.delete(section);}
    catch{unsaved.add(section);}
    status('symbolNotice');
    renderPanel();
    if(section==='library'){selected=null;status('reviewStatus');inbox();}
    if(section==='today')overview();
    if(section==='backtest'){testSeq++;runComparisons();}
    if(section==='options')renderOptions();
  }
  $('pickNone').onclick=()=>{$('symbolInput').value='';choose([]);};
  $('pickAll').onclick=()=>{
    const query=$('symbolInput').value.trim().toUpperCase();
    $('symbolInput').value='';
    choose([...filters[section],...choicesFor(section).filter(s=>s.includes(query))]);
  };
  $('pickDefault').onclick=()=>{$('symbolInput').value='';choose(defaultsByTab[section]);};
  $('symbolInput').oninput=()=>{status('symbolNotice');renderPanel();};
  $('symbolMore').onclick=()=>{expanded=!expanded;renderPanel();};
  $('symbolAdd').onclick=()=>{
    const input=$('symbolInput');
    const add=input.value.toUpperCase().split(/[\s,，;；、]+/).filter(Boolean);
    if(!add.length||!add.every(ticker)){
      status('symbolNotice','请输入股票代码，多个代码可用逗号分隔。',true);input.focus();return;
    }
    input.value='';choose([...filters[section],...add]);input.focus();
  };
  $('symbolInput').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('symbolAdd').click();}
  };

  // These independent forms never read a quote, populate a ticket, or send data.
  function manualCase(symbol) {
    const block=el('article',null,'box manualCase'), form=el('form',null,'fields');
    block.dataset.case=symbol;
    const heading=el('div',null,'row apart');
    heading.append(el('h3',symbol+' 到期盈亏'),el('span','手填假设 · 无行情','tag'));
    const kind=el('select');kind.name='kind';
    kind.append(new Option('买入看跌价差','PDS'),new Option('卖出看涨价差','CCS'));
    const label=el('label','价差类型');label.append(kind);form.append(label);
    const premium=el('span','净支出 / 股');
    for(const [name,caption,value] of [['low','低行权价'],['high','高行权价'],['premium',premium],['quantity','组合数',1],['fees','总费用（美元）',0]]){
      const field=el('input'), label=el('label');
      field.type='number';field.step=name==='quantity'?'1':'0.01';
      field.min=name==='quantity'?'1':name==='fees'?'0':'0.01';
      field.name=name;field.required=true;field.autocomplete='off';
      if(value!==undefined)field.value=value;
      label.append(caption,field);form.append(label);
    }
    const run=el('button','计算 '+symbol);run.type='submit';form.append(run);
    const output=el('div',null,'manualResult');output.setAttribute('role','status');
    form.oninput=()=>{output.replaceChildren();};
    kind.onchange=()=>{
      premium.textContent=kind.value==='PDS'?'净支出 / 股':'净收入 / 股';
      form.elements.premium.value='';output.replaceChildren();
    };
    form.onsubmit=e=>{
      e.preventDefault();
      try{
        const p=offlinePayoff(Object.fromEntries(new FormData(form)));
        output.classList.remove('error');
        output.textContent=symbol+'　最大盈利 '+money(p.max_profit)+'　最大亏损 '+money(p.max_loss)+'　到期平衡价 '+money(p.breakeven);
      }catch(err){output.classList.add('error');output.textContent=err.message;}
    };
    block.append(heading,form,output);return block;
  }
  function renderOptions(reset=false){
    const picked=filters.options, iwm=picked.includes('IWM'), host=$('manualCases');
    const existing=new Map([...host.children].map(n=>[n.dataset.case,n]));
    host.replaceChildren(...picked.filter(s=>s!=='IWM').map(s=>
      (!reset&&existing.get(s))||manualCase(s)));
    if(!picked.length)host.append(el('p','选择一个或多个标的开始演算。','muted'));
    $('iwmOptions').hidden=$('quoteTime').hidden=!iwm;
    $('draft').disabled=!iwm||!currentPayoff;
    if(!iwm){
      $('draftOutput').hidden=true;$('ticket').textContent='';$('aiText').textContent='';
      status('draftStatus');
    }
    updateTicket();
    if(iwm&&section==='options')graphOption();
  }

  function overview() {
    const {report={},macro={},recommendation:rec={}}=state;
    fill('clock','快照生成于 '+stamp(state.now));
    fill('forecast',rec.title||'暂缺研究建议');
    fill('brief',rec.body);
    $('reasons').replaceChildren(...list(rec.reasons).map(s=>el('li',s)));
    fill('macro','宏观背景 · '+(macro.summary||macro.state||'暂不可用')+(macro.asof?'　'+stamp(macro.asof):''));
    const context=list(macro.observations);
    $('macroDetails').hidden=!context.length;
    table('macroRows',['指标','观察期','数值','来源','读取时间','状态'],context.map(r=>
      [r.label,r.when,r.status==='已撤回'?'—':r.value,r.source,stamp(r.captured_at),r.status]));
    const signal=report.signal||{};
    const picked=filters.today;
    $('defaultLead').hidden=!picked.includes('IWM');
    $('historyBox').hidden=$('defaultLead').hidden||!list(state.history).length;
    const assets=picked.map(s=>[s,signal[s.toLowerCase()+'_pct']]);
    fill('window',report.params?.lookback ? '近 '+report.params.lookback+' 个交易日' : '等待日线');
    const scale=Math.max(0.001,...assets.map(t=>Math.abs(t[1]||0)));
    $('assets').replaceChildren(...assets.map(([symbol,val])=>{
      const row=el('div',null,'asset');
      const axis=svg('svg',{viewBox:'0 0 200 15',preserveAspectRatio:'none',class:'bar','aria-hidden':'true'});
      axis.append(svg('rect',{x:0,y:4,width:200,height:7,fill:'#eef3f1'}));
      const w=valid(val)?99*Math.abs(val)/scale:0;
      axis.append(svg('rect',{x:val<0?100-w:100,y:4,width:w,height:7,rx:2,fill:val<0?'#b65e43':'#157366'}));
      axis.append(svg('path',{d:'M100 0V15',stroke:'#809592'}));
      row.append(el('strong',symbol),axis,el('output',pct(val),valid(val)?(val>=0?'up':'down'):''));
      return row;
    }));
    if(!picked.length)$('assets').append(el('p','选择标的查看相对强弱。','muted'));
    const checks=picked.map(symbol=>{
      const check=snapshotTest(symbol).signal||{};
      const label=check.date&&check.date===signal.date?(check.active?'符合':'未触发'):'数据不足';
      return symbol+' '+label;
    });
    fill('comparisonSignal',checks.length?'相对弱势试算　'+checks.join('　'):'');
    fill('marketDate',(state.source||'历史快照')+' · 日线截至 '+stamp(signal.date||state.asof)+' · '+(report.days??state.bars_count??'—')+' 个交易日');
    history('history',state.history,'title');
    history('drafts',state.drafts,'summary');
  }
  const sources={desk:'标的清单',class:'课堂复盘',video:'新增视频',discord:'Discord'};
  const statuses={unreviewed:'待复核',reviewed:'已复核',rejected:'已排除'};

  async function copy(text,button) {
    const old=button.textContent;
    try{await navigator.clipboard.writeText(text);button.textContent='已复制';}
    catch{button.textContent='请手动复制';}
    setTimeout(()=>{button.textContent=old;},1800);
  }
  function inbox() {
    const src=state.sources||{};
    const summary=$('sourceSummary');
    summary.replaceChildren();
    for(const [key,caption] of Object.entries(sources)){
      const total=list(src.records).filter(row=>row.source===key&&inLibrary(row)).length;
      const b=el('button',caption+'　'+total,'quiet');
      b.onclick=()=>{
        $('sourceType').value=key;
        $('search').value='';$('reviewType').value='';
        $('sourceType').dispatchEvent(new Event('input'));

      };
      summary.append(b);
    }

    library();
  }
  function library() {
    const query=$('search').value.trim().toLowerCase(), source=$('sourceType').value, review=$('reviewType').value;
    const records=list(state.sources?.records).filter(r=>
      inLibrary(r)&&(!source||r.source===source)&&(!review||r.status===review)&&
      (!query||[r.title,r.symbol,...list(r.symbols),r.body,r.date,r.at].join(' ').toLowerCase().includes(query))
    );
    const area=$('records'),reader=$('reader');
    const r=records.find(x=>x.id===selected)||records[0];
    selected=r?.id;
    fill('sourceCount',records.length+' 条匹配');
    reader.replaceChildren();area.replaceChildren();
    if(!r){
      reader.append(el('p','当前快照中没有匹配资料。可清空标的或调整其他条件。','muted'));return;
    }
    const showRecord=row=>{
      selected=row.id;
      for(const b of area.querySelectorAll('[data-record]')) b.setAttribute('aria-pressed',String(b.dataset.record===String(selected)));
      reader.replaceChildren();
      const tags=el('div',null,'row');
      tags.append(el('span',sources[row.source]||row.source,'tag'),el('span',statuses[row.status]||'待复核','tag '+(row.status==='reviewed'?'good':'warn')));
      const head=[row.date,row.at?'片段 '+row.at:null,recordSymbols(row).join(' / ')].filter(Boolean).join(' · ');
      const controls=el('div',null,'row');
      for(const [choice,label] of [['reviewed','记录已复核'],['rejected','排除线索'],['unreviewed','退回待复核']]){
        if(row.status===choice)continue;
        const btn=el('button',label,choice==='reviewed'?'':'quiet');
        btn.onclick=async()=>{
          if(pendingReview)return;
          pendingReview=true;btn.disabled=true;
          try{
            await api('review',{id:row.id,status:choice});
            row.status=choice;
            status('reviewStatus','已更新本页标记。锁定或刷新后清除。');
            library();
          }catch(e){status('reviewStatus',e.message,true);}
          finally{pendingReview=false;btn.disabled=false;}
        };
        controls.append(btn);
      }
      reader.append(tags,el('h3',row.title||row.symbol),el('p',head,'muted'),el('p',row.body||'本条没有文字摘要。','multiline'),
        el('p','发布 '+stamp(row.published_at)+' · 已知可见时间 '+stamp(row.available_at),'muted'),
        el('p','复核仅记录人工判断，不作为独立行情证据。','muted'),controls);
      reader.scrollTop=0;
    };
    let offset=0;
    function batch(){
      const end=Math.min(records.length,offset+75);
      for(;offset<end;offset++){
        const row=records[offset];
        const button=el('button');
        button.dataset.record=row.id;
        button.setAttribute('aria-pressed',String(selected===row.id));
        const heading=row.title&&row.symbol&&row.title.startsWith(row.symbol)?row.title:[row.symbol,row.title].filter(Boolean).join('　');
        button.append(el('small',[sources[row.source]||row.source,row.date,row.at,statuses[row.status]].filter(Boolean).join(' · ')),
          el('strong',heading));
        button.onclick=()=>showRecord(row);
        area.append(button);
      }
      if(offset<records.length){
        const more=el('button','显示更多');
        more.onclick=()=>{more.remove();batch();};area.append(more);
      }
    }
    const startIndex=records.indexOf(r);
    // Surface a relevant match without having to expand every preceding page.
    if(startIndex>=75)records.unshift(...records.splice(startIndex,1));
    batch();showRecord(r);
    const current=area.querySelector('[aria-pressed=true]');
    if(current)area.scrollTop=Math.max(0,current.getBoundingClientRect().top-area.getBoundingClientRect().top+area.scrollTop-45);
  }
  ['search','sourceType','reviewType'].forEach(id=>{$(id).addEventListener('input',()=>{selected=null;status('reviewStatus');library();});});
  let focusTarget=null, dirtyParams=false;
  function runComparisons(snapshot) {
    const picks=filters.backtest, form=$('runForm'), host=$('compare');
    $('baseCandidates').hidden=!picks.includes('IWM');
    host.replaceChildren();$('results').hidden=true;
    $('saveCandidate').disabled=true;status('saveStatus');fill('period','');
    if(!picks.length||dirtyParams||!form.checkValidity()){
      currentTest=null;
      status('testStatus',!picks.length?'选择标的查看回测。':'请核对参数，点击「运行回测」重新比较。');
      return;
    }
    const params=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]));
    const tests=new Map(picks.map(t=>[t,snapshot?snapshotTest(t):offlineBacktest(bars,params,t)]));
    const table=el('table'), header=el('thead'), head=el('tr'), body=el('tbody');
    for(const title of ['查看明细','回看涨跌','相对弱势','样本外净收益','最大回撤','平仓笔数','样本说明'])
      head.append(el('th',title));
    header.append(head);table.append(header,body);host.append(table);
    const controls=new Map();
    function openDetail(t) {
      for(const [symbol,b] of controls)b.setAttribute('aria-pressed',String(symbol===t));
      status('saveStatus');backtest(tests.get(t),t);
    }
    for(const [symbol,report] of tests){
      const row=el('tr'),cell=el('td'), btn=el('button',symbol,'quiet');
      btn.type='button';btn.onclick=()=>openDetail(symbol);controls.set(symbol,btn);
      cell.append(btn);row.append(cell);
      const signal=report.signal||{}, test=report.status==='ok'?report.test:null;
      const note=!test?report.reason:(test.days<60||test.trades<10?'样本不足':'已完成分段检验');
      const observation=signal.date?(signal.active?'符合':'不符合'):'—';
      for(const v of [pct(signal[symbol.toLowerCase()+'_pct']),observation,pct(test?.return_pct),
        pct(test?.max_drawdown_pct),test?.trades??'—',note])row.append(el('td',v));
      body.append(row);
    }
    openDetail(tests.has(focusTarget)?focusTarget:picks[0]);
  }

  function backtest(report, target) {
    focusTarget=target;
    fill('detailTitle',target+' 样本外表现'+(target==='IWM'?'':' · 独立试算'));
    fill('benchName','持续做空 '+target);
    $('saveCandidate').hidden=target!=='IWM';
    currentTest=report;
    delete $('equity').dataset.index;
    const validReport=report?.status==='ok';
    $('saveCandidate').disabled=!validReport || !ready || target!=='IWM';
    $('results').hidden=!validReport;
    fill('period',report?.start?report.start+' — '+report.end+' · '+report.days+' 日':'');
    if(!validReport){status('testStatus',report?.reason||'暂缺完整历史数据。',true);return;}
    const stats=report.test||{};
    status('testStatus','按时间划分样本，'+report.split+' 起为样本外。调整参数仅影响本次演算。');
    fill('qualified',stats.qualified?'达到初筛条件 · 仍需复核':'未通过样本外初筛');
    $('qualified').className='tag '+(stats.qualified?'good':'warn');
    metrics('metrics',[['净收益率',pct(stats.return_pct)],['最大回撤',valid(stats.max_drawdown_pct)?decimal(stats.max_drawdown_pct)+'%':'—'],['胜率',valid(stats.win_pct)?decimal(stats.win_pct,1)+'%':'—'],['完成交易',stats.trades??'—'],['持续做空',pct(stats.benchmark_pct)]]);
    graphTest();
    table('summary',['区间','交易日','笔数','净收益','持续做空','每笔平均'],[['样本内',report.train],['样本外',report.test],['全区间',report.all]].map(([label,s])=>[label,s?.days,s?.trades,pct(s?.return_pct),pct(s?.benchmark_pct),pct(s?.avg_trade_pct)]));
    const walk=list(report.walk_forward);
    $('walk').hidden=!walk.length;
    table('walkRows',['区间','开始','结束','交易日','笔数','收益贡献','最大回撤'],walk.map(t=>[
      t.period,t.start,t.end,t.days,t.trades,pct(t.return_pct),valid(t.max_drawdown_pct)?decimal(t.max_drawdown_pct)+'%':'—'
    ]));
    const trades=list(report.trades);
    fill('tradesLabel','模拟交易明细 · '+trades.length+' 笔');
    table('trades',['区间','信号日','入场日','入场价','平仓日','平仓价','净收益'],trades.slice().reverse().map(t=>[t.period==='test'?'样本外':'样本内',t.signal,t.entry,money(t.entry_price),t.exit,money(t.exit_price),pct(t.net_pct)]));
    $('notes').replaceChildren(...list(report.notes).map(t=>el('li',t)));
  }
  $('runForm').oninput=()=>{
    dirtyParams=true; $('compare').replaceChildren(); testSeq++;$('results').hidden=true;$('saveCandidate').disabled=true;
    status('testStatus','参数已修改，请运行回测后再加入对比。');status('saveStatus');
  };
  $('runForm').onsubmit=e=>{
    e.preventDefault();testSeq++;dirtyParams=false;status('saveStatus');
    runComparisons();
  };
  $('saveCandidate').onclick=async()=>{
    if(focusTarget!=='IWM'||currentTest?.status!=='ok'||!$('runForm').reportValidity())return;
    const version=testSeq;
    const {lookback,hold,cost_bps}=currentTest.params;
    $('saveCandidate').disabled=true;
    status('saveStatus','正在比较参数…');
    try{
      const next=await api('candidate',{lookback,hold,cost_bps});
      state.variants=next.variants;
      experiments(false);
      if(version===testSeq)status('saveStatus','已加入本页对比。总览建议仍沿用默认规则。');
    }catch(err){
      if(version===testSeq){status('saveStatus',err.message,true);$('saveCandidate').disabled=false;}
    }
  };
  const calc=$('calcForm'), field=k=>calc.elements.namedItem(k);
  const readArgs=()=>({
    kind,low:field('low').valueAsNumber,high:field('high').valueAsNumber,
    premium:field('premium').valueAsNumber,fees:field('fees').valueAsNumber,
    quantity:field('quantity').valueAsNumber,expiry:field('expiry').value
  });
  function spread() {
    const a=readArgs(), isPut=a.kind==='PDS';
    const leg=k=>list(state.legs).find(l=>l.expiry===a.expiry&&l.strike===a[k]&&l.type===(isPut?'P':'C'));
    const low=leg('low'),high=leg('high');
    fill('legs',!(a.low>0&&a.high>a.low)?'请核对两个行权价。':isPut?
      '买入 '+a.high+'P　/　卖出 '+a.low+'P':'卖出 '+a.low+'C　/　买入 '+a.high+'C');
    const quoted=[low,high].every(l=>valid(l?.bid)&&valid(l?.ask)&&l.ask>=l.bid&&l.bid>=0);
    let mid=null;
    if(quoted){
      const bid=isPut?high.bid-low.ask:low.bid-high.ask;
      const ask=isPut?high.ask-low.bid:low.ask-high.bid;
      mid=Math.round((bid+ask)*500)/1000;
      fill('quoteInfo','快照合成 Bid / Ask　'+decimal(bid)+' / '+decimal(ask)+'　中间价 '+decimal(mid,3)+'。该价格无成交保证。');
    }else fill('quoteInfo','没有匹配的双边报价。可以手动输入假设净价进行演算。');
    $('useMid').disabled=!(mid>0&&mid<a.high-a.low);
    return $('useMid').disabled?null:Math.round((mid+Number.EPSILON)*100)/100;
  }
  function replay(data) {
    const host=$('replay');
    host.hidden=false;
    host.replaceChildren(el('h3','期权双边报价回放'));
    if(data.status!=='ok'){
      host.append(el('p',data.reason||'暂缺可比的历史快照。','muted'));return;
    }
    host.append(el('p','共 '+data.count+' 个快照 · 首次建仓 '+decimal(data.entry_price)+' → 末次平仓 '+decimal(data.exit_price)+' · 估算净盈亏 '+money(data.pnl)),
      el('p',stamp(data.entry_at)+' — '+stamp(data.exit_at)+'。按不利一侧的历史报价计算，不采用手填净价，不代表真实成交。','muted'));
    if(list(data.points).length){
      const details=el('details'), scroller=el('div',null,'scroll trades'), rows=el('table');
      rows.id='replayRows';
      scroller.append(rows);
      details.append(el('summary','查看各观测时点'),scroller);
      host.append(details);
      table('replayRows',['时间','IWM','开仓价','平仓价','相对首笔盈亏','来源'],data.points.map(p=>[stamp(p.at),money(p.spot),decimal(p.entry_price),decimal(p.exit_price),money(p.pnl),p.source]));
    }
  }
  function invalidate() {
    calcSeq++;
    currentPayoff=null;updateTicket();
    $('draft').disabled=true;
    $('draftOutput').hidden=true;
    $('replay').hidden=true;
    $('risk').replaceChildren();$('payoff').replaceChildren();
    delete $('payoff').dataset.index;
    status('calcStatus','输入参数后点击「计算到期盈亏」。');
    status('draftStatus');
  }
  async function calculate() {
    invalidate();
    spread();
    const n=calcSeq, args=readArgs(), {expiry,...numbers}=args;
    if(!calc.checkValidity())return;
    status('calcStatus','演算中…');
    try{
      const p=await api('payoff?'+new URLSearchParams(numbers));
      if(n!==calcSeq)return;
      currentPayoff=p;updateTicket();
      status('calcStatus',expiry+' · '+p.quantity+' 组 · '+(p.net_cash<0?'建仓净支出 ':'建仓净收入 ')+money(Math.abs(p.net_cash)));
      metrics('risk',[['最大盈利',money(p.max_profit),'up'],['最大亏损',money(p.max_loss),'down'],['盈亏平衡价',money(p.breakeven)]]);
      graphOption();
      $('draft').disabled=!ready||!filters.options.includes('IWM');
      const data=await api('replay?'+new URLSearchParams(args)).catch(err=>({reason:'暂无法回放。'+err.message}));
      if(n===calcSeq)replay(data);
    }catch(err){if(n===calcSeq)status('calcStatus',err.message,true);}
  }
  function preset(value,init=false){
    kind=value==='CCS'?'CCS':'PDS';
    const defaults=state.defaults||{};
    document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(kind===b.dataset.kind)));
    fill('cashLabel',kind==='PDS'?'净支出 / 股':'净收入 / 股');
    if(init){
      field('expiry').value=defaults.expiry||list(state.legs)[0]?.expiry||'';
      field('fees').value=defaults.fees??0;
      field('quantity').value=defaults.quantity??1;
    }
    field('low').value=init&&defaults.low?defaults.low:kind==='PDS'?250:265;
    field('high').value=init&&defaults.high?defaults.high:kind==='PDS'?255:267;
    const mid=spread();
    const premium=mid??(init?defaults.premium:null);
    field('premium').value=valid(premium)?(Math.round((premium+Number.EPSILON)*100)/100).toFixed(2):'';
    calculate();
  }
  calc.addEventListener('input',e=>{
    invalidate();
    if(['expiry','low','high'].includes(e.target.name))field('premium').value='';
    spread();
  });
  calc.onsubmit=e=>{e.preventDefault();calculate();};
  document.querySelectorAll('[data-kind]').forEach(b=>{b.onclick=()=>preset(b.dataset.kind);});
  $('useMid').onclick=()=>{field('premium').value=spread()??'';calculate();};
  $('draft').onclick=async()=>{
    if(!filters.options.includes('IWM') || !currentPayoff || !calc.reportValidity())return;
    const n=calcSeq;
    $('draft').disabled=true;
    status('draftStatus','正在生成复核材料…');
    try{
      const res=await api('draft',readArgs());
      state.drafts=[res,...list(state.drafts)];
      history('drafts',state.drafts,'summary');
      if(n!==calcSeq)return;
      $('draftOutput').hidden=false;
      fill('ticket',res.copy||res.summary);
      fill('aiText',res.ai||'');
      const done=await navigator.clipboard?.writeText(res.copy||res.summary).then(()=>true,()=>false);
      if(n===calcSeq)status('draftStatus','草稿仅在本页可见 · 未向券商提交。'+
        (done?'已复制，可粘贴到 ChatGPT 核对 IBKR 组合。':'请使用下方按钮或手动复制。'));
    }catch(err){
      if(n===calcSeq){$('draft').disabled=false;status('draftStatus',err.message,true);}
    }
  };
  $('copy').onclick=()=>copy($('ticket').textContent,$('copy'));

  function experiments(reset=true){
    $('forward').replaceChildren(...list(state.variants).filter(v=>v.forward).map(v=>
      el('p',v.label+' · 仅统计 '+v.forward.after+' 之后的新信号，按最新日线重算 · '+
        (v.forward.trades?v.forward.trades+' 笔已平仓，累计 '+pct(v.forward.return_pct):'还没有完整交易'))));
    const form=$('runForm');
    if(reset)for(const key of ['lookback','hold','cost_bps']){
      if(valid(state.report?.params?.[key])) form.elements.namedItem(key).value=state.report.params[key];
    }
    $('variants').replaceChildren(...list(state.variants).map(v=>{
      const b=el('button',v.label+' · '+pct(v.return_pct)+' · '+(v.trades??'—')+' 笔','quiet');
      b.type='button';
      b.title='样本外收益率与完成交易笔数，点按重新演算';
      b.onclick=()=>{
        form.elements.namedItem('lookback').value=v.lookback;
        form.elements.namedItem('hold').value=v.hold;
        if(valid(v.cost_bps??state.report?.params?.cost_bps))form.elements.namedItem('cost_bps').value=v.cost_bps??state.report.params.cost_bps;
        focusTarget='IWM';form.requestSubmit();
      };
      return b;
    }));
    if(!$('variants').childElementCount) $('variants').append(el('small','运行回测后可以在这里跟踪参数。','muted'));
  }

// This controller runs in the classroom frame only. No server session or private key.
  let ready=false, bars={}, quotes=[], section='today', revision='';
  const sections={today:'today', library:'library', backtest:'backtest', options:'options', ticket:'review'};
  const embedded=window.parent!==window && location.origin!=='null';
  function send(action,fields={}) {
    if(embedded)window.parent.postMessage({type:'cygnus-classroom-'+action,...fields},location.origin);
  }

  async function api(path,payload) {
    if(!ready)throw Error('请先解锁研究快照。');
    const [route,query]=path.split('?');
    const args=payload||Object.fromEntries(new URLSearchParams(query));
    const simulate=()=>offlineBacktest(bars,{
      lookback:Number(args.lookback),hold:Number(args.hold),cost_bps:Number(args.cost_bps)
    });
    switch(route) {
      case 'review':return {ok:true};
      case 'candidate':{
        const r=simulate();
        if(r.status!=='ok')throw Error(r.reason);
        const {lookback,hold,cost_bps}=r.params;
        if(!state.variants.some(v=>v.lookback===lookback&&v.hold===hold&&v.cost_bps===cost_bps)){
          if(state.variants.length>=30)throw Error('本页最多对比 30 组参数。');
          state.variants.push({...r.params,...r.test,label:lookback+'日 / '+hold+'日 · '+cost_bps+' bp'});
        }
        return state;
      }
      case 'backtest':return simulate();
      case 'payoff':return offlinePayoff(args);
      case 'replay':return offlineReplay(args,quotes);
      case 'draft':return offlineDraft(args,quotes);
      default:throw Error('该操作在网页中不可用。');
    }
  }

  function updateTicket(){
    const p=currentPayoff;
    const a=readArgs();
    if(!filters.options.includes('IWM')){
      fill('ticketTitle','当前未选择 IWM');
      fill('ticketQuote','仅 IWM 快照支持委托复核。其他标的仅供手动演算。');
      $('ticketRisk').replaceChildren();
      return;
    }
    if(!p){
      fill('ticketTitle','请先完成期权演算');
      fill('ticketQuote','参数尚未核对。请在「期权演算」中填写价格并计算。');
      $('ticketRisk').replaceChildren();
      return;
    }
    const put=p.kind==='PDS';
    const pair=put?'买开 '+p.high+'P / 卖开 '+p.low+'P':'卖开 '+p.low+'C / 买开 '+p.high+'C';
    fill('ticketTitle','IWM · '+a.expiry+' · '+pair+' · '+p.quantity+' 组');
    const match=list(state.legs).filter(l=>l.expiry===a.expiry&&l.type===p.kind[0]&&[p.low,p.high].includes(l.strike));
    const details=match.length===2?'历史报价 '+stamp(state.quotes_at):'无匹配报价，净价仅为假设';
    fill('ticketQuote',details+' · DAY 组合限价 · 每股'+(put?'净支出上限 ':'净收入下限 ')+money(p.premium)+
        ' · 总费用假设 '+money(p.fees));
    metrics('ticketRisk',[
      [put?'净支出':'净收入',money(Math.abs(p.net_cash))],
      ['理论最大盈利',money(p.max_profit),'up'],['理论最大亏损',money(p.max_loss),'down'],
      ['到期平衡价',money(p.breakeven)]
    ]);
  }

  function language(lang) {
    const note=$('translation');
    note.hidden=!['en','fr'].includes(lang);
    note.lang=lang==='fr'?'fr':'en';
    note.textContent=lang==='fr'?'Ce module et les extraits de cours sont en chinois.':
      'This research module and its source excerpts are in Chinese.';
  }

  function navigate(next,source=false) {
    if(!ready||!Object.hasOwn(sections,next))return;
    section=next;
    renderPanel(true);
    for(const [key,id] of Object.entries(sections))$(id).hidden=key!==section;
    if(section==='ticket')updateTicket();
    if(section==='backtest'&&currentTest?.status==='ok')graphTest();
    if(section==='options')graphOption();
    window.scrollTo(0,0);
    if(source)send('select',{section});
  }

  function mount(payload,requested) {
    const next=payload?.state;
    if(!next||!Array.isArray(next.sources?.records)||!Array.isArray(payload.quotes)||
       !['IWM','SPY','QQQ'].every(k=>Array.isArray(payload.bars?.[k])))throw Error('不完整的研究快照');
    const when=payload.generated_at||next.now;
    if(ready&&revision&&when===revision){
      if(requested!==section)navigate(requested);
      status('mainStatus','当前已是此版快照。');
      return;
    }
    const previous=ready;
    bars=payload.bars;
    snapshotTests.clear();
    quotes=payload.quotes;
    state={...next,now:when,variants:list(next.variants),drafts:[]};
    if(!state.report?.signal||!Array.isArray(state.report?.curve)){
      state.report=offlineBacktest(bars,state.report?.params);
    }
    ready=true;
    $('waiting').hidden=true;
    $('main').hidden=false;
    $('ticket').textContent='';
    $('aiText').textContent='';
    status('reviewStatus');
    status('saveStatus');
    status('mainStatus',previous?'快照已更新。此前草稿与临时标记已清除，请重新核对净价。':'');
    overview();
    rebuildCatalog();
    inbox();
    experiments();
    testSeq++;
    dirtyParams=false;runComparisons(state.report);
    renderOptions(true);
    fill('quoteTime','IWM '+money(state.spot)+' · '+stamp(state.quotes_at)+' · 历史快照，须重新询价');
    const action=Object.hasOwn(sections,requested)?requested:section;
    if(previous){
      invalidate();
      spread();
      status('calcStatus','已保留原参数。请确认净价并重新计算。');
    }else{
      preset(state.defaults?.kind,true);
    }
    navigate(action);
    revision=when;
  }

  for(const button of document.querySelectorAll('[data-go]')){
    button.onclick=()=>navigate(button.dataset.go,true);
  }
  $('askJump').onclick=()=>{
    const symbols=section==='ticket'?filters.options.filter(s=>s==='IWM'):filters[section];
    const record=section==='library'&&state.sources.records.find(r=>r.id===selected);
    send('ask',{symbols:symbols.length?symbols:record?recordSymbols(record):[]});
  };
  $('refresh').onclick=()=>{
    send('refresh');
    status('mainStatus','已请求刷新，请核对快照时间。');
  };

  if(embedded){
    window.addEventListener('message',event=>{
      if(event.origin!==location.origin||event.source!==window.parent)return;
      const message=event.data;
      if(!message||typeof message!=='object')return;
      if(message.type==='cygnus-classroom-navigate'){
        language(message.lang);
        navigate(message.section);
      }else if(message.type==='cygnus-classroom-data'){
        try{
          language(message.lang);
          mount(message.payload,message.section);
        }catch{
          ready=false;
          $('main').hidden=true;
          $('waiting').hidden=false;
          fill('waiting','无法读取课堂数据。请刷新 Cygnus 快照。');
        }
      }
    });
    send('ready');
  }
})();
