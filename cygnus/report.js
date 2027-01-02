(() => {
'use strict';
const T=window.CygnusTerrain, $=id=>document.getElementById(id);
const is=Number.isFinite, txt=(n,k=2)=>is(n)?n.toFixed(k):'—';
const number=n=>is(n)?n.toLocaleString('en-US'):'—';
const strike=n=>is(n)?String(Number(n.toFixed(4))):'—';
const dollars=n=>is(n)?(n<0?'−$':'$')+Math.abs(n).toLocaleString('en-US',
  {minimumFractionDigits:2,maximumFractionDigits:4,useGrouping:false}):'—';
const percent=(n,k=1)=>is(n)?txt(n,k)+'%':'—';
const signed=(n,k=2)=>is(n)?(n>0?'+':'')+percent(n,k):'—';
const delta=(n,base)=>is(n)&&base>0?100*(n/base-1):null;
const word=sign=>sign>0?'偏强':sign<0?'偏弱':'中性';
const dir=p=>p.side;
const quoteTime=v=>new Date(typeof v==='number'?v*1000:v);
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'short'});
const when=v=>v&&is(quoteTime(v).valueOf())?local.format(quoteTime(v))+' ET':'时间待核验';
const codes=/^[A-Z][A-Z0-9]{0,7}(?:\.[A-Z0-9]{1,3})?$/;
const warn=(message)=>{const bar=$('notice');bar.hidden=!message;bar.textContent=message;};
function node(tag,cls='',value){
  const el=document.createElement(tag);el.className=cls;if(value!=null)el.textContent=value;return el;
}
function div(cls,...children){const el=node('div',cls);el.append(...children);return el;}
const line=(text,cls='')=>node('p',cls,text);
const bold=text=>node('strong','',text);
function pill(text,tone=''){return node('span','tag '+tone,text);}
function action(label,fn,cls='soft'){
  const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;
}
const hosts=['investor.cisco.com','www.benzinga.com','www.washingtonexaminer.com','stockanalysis.com','www.interactivebrokers.com','www.barchart.com','www.optionseducation.org','finance.yahoo.com','www.tradingview.com',
  'www.sec.gov','www.cboe.com','marketdata.theocc.com','www.theocc.com','www.fidelity.com',
  'docs.polymarket.com','docs.kalshi.com','polymarket.com','kalshi.com','external-api-read.kalshi.com',
  'gamma-api.polymarket.com','arxiv.org','otexts.com','www.federalreserve.gov','home.treasury.gov','www.newyorkfed.org'];
function link(text,url,source=false){
  let u;
  try{u=new URL(url);}catch{return node('span','dim',text);}
  // News domains are accepted only after validating against the server feed registry.
  if(u.protocol!=='https:'||u.username||u.password||u.port||!u.host||
     (!source&&!hosts.includes(u.hostname))||/[\x00-\x1f\\]/.test(url))return node('span','dim',text);
  const a=node('a','out',text+' ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function more(label,children,cls=''){
  const details=node('details',cls);details.append(node('summary','',label),...children);return details;
}
function heading(index,label,right){
  const h=node('h2','',label),row=div('heading',node('span','order',index),h);
  if(right)row.append(right);return row;
}
const stat=(key,value,cls='')=>div('stat',node('small','',key),node('strong',cls,value));
function links(list){return div('links',...list);}
function canadaQuote(d){
  return d.scope===13&&d.currency==='CAD'&&d.venue==='TSX'&&/^[A-Z][A-Z0-9]{0,7}\.TO$/.test(d.symbol)&&
    ['ETF','股票','CDR'].includes(d.instrument)&&is(d.spot)&&d.spot>0&&is(d.ts)&&
    Array.isArray(d.returns)&&d.returns.length===7&&d.options?.state==='tsx'&&!d.options.plan&&
    d.options.symbol===d.symbol&&d.options.marketAsOf===d.asOf;
}
function presentCanada(d){
  const t=d.study||{},g=t.strength,fmtCa=n=>is(n)?'C'+dollars(n):'—';
  const move=n=>is(n)?(n>0?'+':'')+percent(n,2):'—';
  const tone=n=>n>0?'positive':n<0?'negative':'';
  const root=d.symbol.slice(0,-3),name=d.instrument==='CDR'?'加拿大存托凭证':d.instrument;
  document.title=d.symbol+' · 加拿大行情 | Cygnus';
  $('identity').replaceChildren(div('headline',node('h1','',d.symbol),node('strong','price',fmtCa(d.spot)),
      pill(move(d.move),d.move>0?'sky':d.move<0?'amber':'')),
    line('TSX  ·  '+name+'  ·  加元 CAD  ·  '+when(d.ts)+'  ·  '+(d.close?'收盘时段':'延迟行情'),'dim'));
  for(const id of ['ibkrAI','funding','review-choice','company-lens','prediction']){
    const area=$(id);if(!area)continue;area.hidden=true;
    if(id!=='ibkrAI')area.replaceChildren();
  }
  const strength=g?T.strengthText(g):'历史样本不足';
  const gap=v=>is(v)&&v>0?move((d.spot/v-1)*100):'—';
  $('overview').replaceChildren(heading('TSX','加元走势',pill(strength,g?.side>0?'sky':g?.side<0?'amber':'')),
    line('现价相对 20 日均线 '+gap(t.ma20)+'，相对 50 日均线 '+gap(t.ma50)+'。趋势分衡量走势强弱，不能当作盈利概率。'),
    line('本页只核验多伦多上市的 '+d.symbol+'，不换算美元，也不套用美股行业评分或期权合约。','dim'));
  const chart=div('chart');
  T.chart(chart,t,'CAD');
  $('trend').replaceChildren(heading('01','加元价格与均线'),chart,div('stats four',
      stat('前 20 日低',fmtCa(t.low)),stat('前 20 日高',fmtCa(t.high)),stat('RSI 14',txt(t.rsi,1)),stat('HV20',percent(t.hv,2))));
  const boxes=['近一周','近一个月','近三个月','近半年','年初至今','近一年'].map((key,i)=>
        stat(key,move(d.returns[i+1]),tone(d.returns[i+1])));
  $('spread').replaceChildren(heading('02','区间涨跌'),div('stats three',...boxes),
    line('区间涨跌按加元收盘价比较，未计入分红和换汇。','mini'));
  $('stories').replaceChildren(heading('03','核验依据'),
    line('趋势分使用价格与均线位置、近期持续性和涨跌幅度。历史不足时保留空缺。'),
    line(d.instrument==='CDR'?'CDR 是在加拿大挂牌的存托凭证，与美国原股分别报价。':d.instrument==='ETF'?'ETF 报价为交易所成交价，可能偏离基金净值。':'若同一公司在美国挂牌，两个市场的计价币种和交易时段可能不同。','dim'));
  $('events').replaceChildren(heading('04','原始行情'),
    links([link('TradingView · TSX','https://www.tradingview.com/chart/?symbol='+encodeURIComponent('TSX:'+root)+'&interval=D'),
           link('Yahoo 历史价格','https://finance.yahoo.com/quote/'+d.symbol+'/history/')]),
    line('交易所取多伦多，货币取 CAD。请核对代码后缀与最后成交时间。','mini'));
  $('audit').replaceChildren(line(d.source+'  ·  行情核对 '+when(d.checked)+'  ·  仅供研究'));
}

function validOptions(d){
  if(d.symbol?.endsWith('.TO')||d.currency==='CAD'||d.venue==='TSX')return canadaQuote(d);
  const x=d.options;
  return x&&x.version===2&&x.symbol===d.symbol&&x.marketAsOf===d.asOf&&Number.isInteger(x.checked)&&
    !Object.hasOwn(x,'pairs')&&
    (x.state==='ok'?Number.isInteger(x.validUntil)&&T.valid(x.plan,d.study?.strength?.side):x.plan===null&&Object.hasOwn(T.states,x.state));
}
/* Non-overlapping calendar holding periods. No option premiums are reconstructed.
   Start at the 50th observation to have a trailing price regime on each entry.
   End on the last valid quote up to the target date, within four days.
   A missing week inside a window or lookback disqualifies that observation. */
function historyRate(history,pair,net,spot,currentScore){
  if(!Array.isArray(history?.bars)||history.bars.length<51||!is(net)||!(spot>0))return null;
  const bars=history.bars,days=pair.days;
  if(bars.some((x,i)=>!Array.isArray(x)||!Number.isInteger(x[0])||!is(x[1])||x[1]<=0||
     (i>0&&x[0]<=bars[i-1][0])))return null;
  const anchor=Date.parse(history.start+'T00:00:00Z');
  if(!is(anchor))return null;
  const stamp=i=>new Date(anchor+bars[i][0]*86400000).toISOString().slice(0,10);
  const wins={hit:0,n:0,match:0,similar:0,examples:[]};
  const vote=r=>r>1?1:r< -1?-1:0;
  const mean=arr=>arr.reduce((a,v)=>a+v[1],0)/arr.length;
  for(let i=49; i<bars.length-1;){
    const end=bars[i][0]+days;
    if(end>bars.at(-1)[0])break;
    let j=i;
    while(j+1<bars.length&&bars[j+1][0]<=end)j++;
    if(j<=i||end-bars[j][0]>4||bars.slice(i-48,j+1).some((b,k)=>b[0]-bars[i-49+k][0]>6)){
      i++;continue;
    }
    const px=bars[i][1],ma20=mean(bars.slice(i-19,i+1)),ma50=mean(bars.slice(i-49,i+1));
    const reg=vote(delta(px,ma20))+vote(delta(ma20,ma50))+vote(delta(px,bars[i-20][1]));
    const success=T.payout(pair,spot*bars[j][1]/px)>net+1e-9;
    if(!wins.n)wins.start=stamp(i);
    wins.end=stamp(j);
    wins.examples.push({first:stamp(i),last:wins.end,reg,success,change:delta(bars[j][1],px)});
    wins.n++;if(success)wins.hit++;
    if(reg===currentScore){wins.similar++;if(success)wins.match++;}
    i=j;
  }
  return wins.n?wins:null;
}
function observed(v,n){return n<1?'无匹配样本':v+' / '+n+(n<30?' · 样本少':' · '+percent(v/n*100));}
function decimal(raw,dflt){
  const text=raw.trim();
  return !text?dflt:/^(?:\d{1,7}(?:\.\d{0,4})?|\.\d{1,4})$/.test(text)?Number(text):NaN;
}
let version=0,holder=null;
const pairName=p=>p.label+' · '+p.expiry;
function title(ctx){
  const {data:d}=ctx;
  const price=div('headline',node('h1','',d.symbol),node('strong','price',dollars(d.spot)),
     node('span',d.move<0?'negative':d.move>0?'positive':'',signed(d.move)));
  $('identity').replaceChildren(price,line(d.sector+(d.scope===12&&d.sector!=='ETF'?' ETF':'')+'  ·  '+(d.source||'行情来源待核')+'  ·  '+when(d.ts||d.asOf),'dim'));
  document.title=d.symbol+' · '+(ctx.active?pairName(ctx.active):'方向')+' 核验 | Cygnus';
}
function focusData(d){
  const s=d.study||{},n=s.score,dir=is(n)?Math.sign(n):0;
  const levels=[d.spot,s.ma20,s.ma50];
  if(!levels.every(x=>is(x)&&x>0)||!Array.isArray(s.votes)||s.votes.length!==3||!is(n))
    return {dir:0,explain:'走势样本不足，保留可核对的原始数据。'};
  const zone=delta(d.spot,s.ma20),gap=delta(s.ma20,s.ma50),perf=delta(d.spot,s.tail.at(-21));
  const detail='价格'+(zone>=0?'高于':'低于')+' SMA20 '+percent(Math.abs(zone),2)+'，SMA20 '+
    (gap>=0?'高于':'低于')+' SMA50 '+percent(Math.abs(gap),2)+'，近 20 日'+(perf>=0?'上涨':'下跌')+percent(Math.abs(perf),2)+'。';
  return {dir,zone,gap,perf,explain:detail};
}
function targetLine(p){
  if(p.regime==='move')return '观察双向大幅波动。价格若停在中间，时间损耗可能吃掉权利金。';
  if(p.regime==='range')return '观察到期仍在当前区间的情景。突破两端都会侵蚀收益。';
  const limited=['CBF','PBF','CCO','PCO','CBW','PBW'].includes(p.kind);
  const text='用 '+dollars(Number(p.target.toFixed(2)))+' 附近的'+(p.side>0?'上涨':'下跌')+'情景比较结构。';
  return text+(limited?'越过目标区后盈利可能缩小，方向看对也会亏损。':'这个价位仅用于压力测试。');
}
function decision(ctx){
  const {data:d,active:p}=ctx,box=$('overview'),x=d.options;
  if(!p){
    const issue=ctx.missing?'原方案已变化，未替换成其他合约。':T.stateText(x);
    const wait=div('conclusion',pill('暂不选约','amber'),node('h2','',x.state==='conflict'&&!ctx.missing?'个股研究有分歧':'先等一等'),line(issue));
    if(ctx.missing)wait.append(action('重新筛选本标的',()=>{location.hash=new URLSearchParams({scope:d.scope,symbol:d.symbol}).toString();}));
    if(x.barStatus&&x.barStatus!=='ok')wait.append(line('日线状态 '+x.barStatus,'small'));
    box.replaceChildren(wait);return;
  }
  const s=ctx.values||{data:T.calc(p,p.premium,d.spot,p.fee),example:true,net:p.premium,fee:p.fee};
  const scanned=x.screen;
  const a=div('conclusion',div('tags',pill(p.side===0?(p.regime==='range'?'区间':'波动放大'):word(p.side),p.side>0?'sky':p.side<0?'amber':''),
    pill(p.expiry+' 到期'),pill(p.days+' 个日历日')));
  const wait=Math.abs(d.study.score)===1;
  a.append(node('h2','',p.label),line(T.planText(p),'leg-summary'),line(targetLine(p),'small'));
  a.append(line('筛过 '+scanned.checkedDates+' 个到期日、'+number(scanned.scanned)+' 组结构，'+number(scanned.passed)+' 组符合初筛。只列综合得分最高的一组。','mini'));
  const b=div('compare selected'),credit=p.credit;
  const condition=T.intent(p)+(credit?' ≥ ':' ≤ ')+dollars(Math.abs(p.limit));
  const state=!s.data?'检查输入':!s.data.acceptable?'等待 · 成本过高':wait?'等待 · 方向仅一票':s.example&&!p.quote?'只供询价':s.example?'核对报价时刻':'复核手填报价';
  b.append(div('pair-head',bold(condition),pill(state,!s.data?.acceptable||wait?'amber':'mint')));
  if(s.data){
    const z=T.chance(p,d.spot,s.data.net);
    b.append(node('strong','chance',T.probability(z)),line('到期盈利概率的模型范围 · '+(s.example?(p.quote?'本地报价':'假设满足门槛'):'手填价')+'，实际胜率未知。','small'),
      div('stats three',stat('每组最大亏损',dollars(s.data.loss),'negative'),stat('回本价',s.data.roots.map(v=>txt(v)).join(' / ')||'无盈利区间'),
      stat('每组最高盈亏',s.data.gain==null?'不封顶':dollars(s.data.gain),s.data.gain==null||s.data.gain>0?'positive':'negative')));
    b.append(line('按'+T.intent(p)+' '+dollars(Math.abs(s.net))+' 及每组费用 '+dollars(s.fee)+' 试算。'+
      (p.quote?'逐腿合成报价，最早一腿 '+when(p.quote.at)+'，总买卖价差 '+dollars(p.quote.spread)+'。需核对可成交组合。':'未取得期权买卖盘，门槛不代表可成交报价。'),'small'));
  }else b.append(line('净价或费用无效，已停止计算。','amber'));
  if(p.events.length)b.append(line('到期前有议息决定 · '+p.events.join('、'),'hint'));
  if(d.scope!==12)b.append(line('未核准财报日、分红与公司行动，需核对公司公告。','mini'));
  box.replaceChildren(a,b);
}
function issuer(ctx){
  const {data:d,active:p}=ctx,box=$('company-lens'),eq=d.options.equity;
  box.replaceChildren();box.hidden=!eq;
  if(!eq)return;
  const rel=eq.industryOpposes?'行业逆风 · 趋势折减':eq.sectorView&&eq.sectorView!=='待验证'?'行业'+eq.sectorView:'行业待核验';
  const windows=eq.windows;
  const peers=windows.map(w=>w.sector.edge);
  const leader=peers.every(n=>is(n)&&n>0), lag=peers.every(n=>is(n)&&n<0);
  const title=leader?'两个窗口都跑赢同行':lag?'两个窗口都跑输同行':peers.some(n=>!is(n))?'同行可比样本不足':'相对强弱尚不一致';
  const heading=div('byline',node('h2','',d.symbol+' · '+title),pill(rel,eq.industryOpposes?'amber':''));
  const left=div('lens-price',heading);
  const grid=node('table','lens-table');
  grid.setAttribute('aria-label','个股和同一行情快照的价格变化，单位为百分比');
  const head=grid.createTHead().insertRow();
  for(const cell of ['周期','个股','同行中位','领先同行','全池中位'])head.append(node('th','',cell));
  const body=grid.createTBody();
  for(const w of windows){
    const row=body.insertRow(),edge=w.sector.edge;
    row.append(node('th','',w.n+' 日'),node('td','',signed(w.stock)),node('td','',signed(w.sector.median)),
      node('td',edge>0?'sky':edge<0?'amber':'',is(edge)?(edge>0?'+':'')+txt(edge):'—'),node('td','',signed(w.market.median)));
  }
  left.append(grid,line(eq.benchmark+' · '+d.sector+'，已排除本公司。领先数值为百分点，负数表示落后。','mini'));
  const test=p?.resilienceTest;
  if(eq.industryOpposes){
    const explanation='个股'+(eq.side>0?'偏强':'偏弱')+'，行业研究'+eq.sectorView+'。'+
      (test?'这组因逆风扣 '+txt(Math.abs(p.parts.headwind),2)+' 分，方向和报价门槛不变。':'会单独核对策略在逆风中的风险。');
    left.append(line(explanation,'lens-note'));
    if(eq.trend)left.append(line(T.adjustment(eq.trend)+'。5 日、20 日中 '+eq.confirmed+' 个窗口获得个股与同类比较支持，'+(eq.ownSupports?'有':'暂无')+'同向公司研究。','small'));
  }
  const details=[
    line('以 '+when(eq.asOf)+' 的行情池为参照。按 5 或 20 个日线间隔比较价格变化，盘中包含延迟价，不计分红。同行和全池都用中位数，全池数值不代表指数收益。'),
    ...windows.map(w=>line(w.n+' 日有效样本　同行 '+w.sector.used+'/'+w.sector.total+'，全池 '+w.market.used+'/'+w.market.total+'。')),
    line('至少需要 6 个同行、30 个全池样本，且各自覆盖率达到 70%。缺失项留空。'),
    line('行业预测看未来 5 个交易日相对标普的表现。行业与技术反向时，从 4 分的风险扣分上限开始。每个窗口个股自身涨跌、对同行及对全池的差值都符合方向，上限减 1 分。有效公司研究也同向，再减 1 分。'),
    line('当前确认 '+eq.confirmed+'/2 个窗口，'+(eq.ownSupports?'公司独立研究同向':'未获公司独立研究同向确认')+'。本次扣分上限 '+eq.drag+' 分。'),
    line('在到期价持平、反向移动半个模型目标幅度两个情景下，取亏损占最大亏损的平均比例，盈利按零亏损计算。扣分为该比例乘以上限。只比较已过筛的同向结构，权重未经实盘校准。')
  ];
  if(test)details.push(line('本组按初筛成本，反向测试价 '+dollars(test.against)+'，平均亏损比例 '+percent(test.lossRatio*100,2)+'。手填价仅用于盈亏试算。'));
  left.append(more('复核样本和排序规则',details));
  const note=eq.review, right=div('lens-business');
  const trace=(label,text)=>div('review-copy',bold(label),node('span','',text));
  if(note){
    right.append(div('byline',node('h3','',note.title),pill('案例复核 · '+note.through)),trace('已知',note.fact));
    if(note.estimate)right.append(trace('研报估算',note.estimate));
    right.append(trace('假设',note.hypothesis));
    const z=note.reaction;
    if(z)right.append(trace('时间线','事前 10 个交易日 '+signed(z.prior)+'，事件当日 '+signed(z.first)+'。从 '+z.base+' 收盘至 '+note.through+' 收盘共 '+signed(z.since)+'。'));
    if(z&&note.benchmarks?.length){
      const list=note.benchmarks.map(x=>link(x.name+' '+x.symbol+' '+signed(x.change),'https://finance.yahoo.com/quote/'+x.symbol+'/history/'));
      right.append(div('review-copy',bold('同期'),div('lens-peers',...list)),
        line('均按同一时段收盘价计算。ETF 业务构成不同，短期同涨不能确定涨因。','mini'));
    }
    right.append(trace('反证',note.counter),trace('再验证',note.check),links(note.refs.map(([label,url])=>link(label,url))),
      line('有日期的案例只供核对，未给方向、胜率或排序加分。','mini'));
  }else{
    right.append(node('h3','','公司本身有哪些证据？'));
    if(d.company?.confidence){
      right.append(trace('研究',d.company.thesis),trace('反证',d.company.counter),trace('失效',d.company.invalidate));
    }else{
      right.append(line('暂无通过核验的公司独立结论。相对强弱能描述表现，涨跌原因仍需核对。'),
        trace('业务','查主要客户、收入结构和产品需求，尤其留意与所属板块不同的业务。'),
        trace('事件','核对事件发生前的行情、公司公告及新订单。若行情已先行，另查同期消息。'));
    }
    right.append(line('下方「新闻与研究」区分直接报道、板块背景和仅关联代码的线索。','small'));
  }
  box.append(left,right);
}

function assumptions(ctx,p){
  const x=ctx.data.options,screen=x.screen,parts=p.parts;
  const labels={target:'目标效率',shape:'附近情景',openInterest:'未平仓量',tenor:'期限',stability:'模型一致',simplicity:'复杂度',capital:'风险占用',pricing:'门槛距离',event:'议息影响',price:'已知净价',headwind:'行业逆风'};
  return more('为什么选这组与这个日期',[
    line('线上筛选 · '+screen.mode+'，启用 '+screen.enabled+' / '+screen.methods+' 种'+(screen.budget!=null?'，预算上限 '+dollars(screen.budget):'，未指定预算')+(screen.requireQuote?'，要求逐腿报价。':'。')),
    line('按方向和挂牌情况生成候选。'+screen.minDays+'–'+screen.maxDays+' 个日历日内，考察 '+screen.checkedDates+' 个到期日，其中 '+screen.dates+' 个有组合通过。'),
    line('本组还有 '+p.sessions+' 个交易日，最少每份对应未平仓 '+number(p.depth)+' 张。逐腿除以所需张数后不足 20 就不入选。持仓量无法保证流动性。'),
    line('本组得分 '+txt(p.score,1)+' · 仅用于排序，权重未经交易回测。'),
    div('parts',...Object.entries(parts).map(([k,v])=>div('byline',node('small','',labels[k]||k),bold((v>0?'+':'')+txt(v,1))))),
    line('优先约 21 个交易日、风险较小且接近目标区间时能盈利的组合。用 20、63、252 日历史方差估算振幅，趋势强度决定测试位移。区间交易另看前端波动与议息日。','small'),
    line('净价门槛取三种分布中最低的期望到期价值，扣除费用和缓冲。缓冲取该价值高于最差到期价值部分的 5%，至少每股 1 美分。按美分向下取整，并遵守已设预算。卖方净收以负成本计算，显示时转为正数。按每张 '+dollars(screen.unitFee)+' 估计往返费用，试算时可手改。','small'),
    line('需调整策略范围、到期窗口、费用、风险上限或要求真实报价，请运行 Research / Configure-Options.cmd 后重开预览。若市场给不出这个价格，就没有达到门槛。无买卖盘时只比较形态。跨期、依赖持股担保或需无限风险的结构不参加。','small')
  ]);
}
function numbers(ctx){
  const {active:p,values:v,data:d}=ctx,area=$('numbers');
  if(!area||!p||!v?.data){area?.replaceChildren();return;}
  const z=T.chance(p,d.spot,v.data.net);
  const fmtRate=x=>percent(100*x);
  const result=historyRate(ctx.ev?.history,p,v.data.net,d.spot,d.study.score);
  const body=[
    div('stats three',stat('HV20 零漂移',fmtRate(z.A)),stat('波动缩放',fmtRate(z.B)),stat('原始历史',fmtRate(z.D))),
    line('三者都按股价到期时逐腿结算、减去净成本与费用后严格大于零计算。情景差异不等于置信区间。','small'),
    line('每组模型期望盈亏　'+['A','B','D'].map(tag=>dollars(100*(p.gross[tag]-v.data.net))).join(' / ')+'，顺序同上。','small'),
  ];
  if(result)body.push(line('按当前相对回本条件复算历史股价。全部 '+observed(result.hit,result.n)+'，相同技术净票 '+observed(result.match,result.similar)+'。','small'),
    line(result.start+' 至 '+result.end+'，约 '+p.days+' 日互不重叠的价格窗口。未重建历史期权报价、IV 或成交。','mini'));
  else body.push(line(ctx.pending?'正在读取非重叠历史窗口…':'非重叠历史不足或时点不符。','mini'));
  area.replaceChildren(more('三种模型与历史情景',body));
}

function trend(ctx){
  const {data:d,active:p}=ctx,t=d.study,c=$('trend'),s=focusData(d);
  const venue=['NYSE','NASDAQ','CBOE','AMEX'].includes(d.venue)?d.venue+':':'';
  const list=links([
    link('TradingView 日线','https://www.tradingview.com/chart/?symbol='+encodeURIComponent(venue+d.symbol)+'&interval=D'),
    link('历史价格','https://finance.yahoo.com/quote/'+d.symbol.replace('.','-')+'/history/'),
    link('VIX 口径','https://www.cboe.com/tradable-products/vix')]);
  const shown=d.options.equity?.trend||T.trend(t?.strength,d.scope,d.industry,d.company);
  c.replaceChildren(heading('01','股价与均线',pill(shown?'趋势'+T.strengthText(shown):'样本不足',t?.strength?.side>0?'sky':t?.strength?.side<0?'amber':'')));
  if(!is(s.zone)){c.append(line(s.explain),list);return;}
  const plot=div('chart');
  T.chart(plot,t);c.append(plot);
  const votes=div('votes');
  for(const [i,key] of ['价格相对 SMA20','SMA20 相对 SMA50','近 20 交易日涨跌'].entries()){
    const sign=t.votes[i],match=sign===0?'中性':p?(sign===dir(p)?'支持':'反证'):word(sign);
    votes.append(div('vote',node('span','',key),bold(signed([s.zone,s.gap,s.perf][i])),
      pill(match+' '+(sign>0?'+1':sign<0?'−1':'0'),sign>0?'sky':sign<0?'amber':'')));
  }
  c.append(votes);
  const direction=(t.score>0?'+':'')+t.score;
  c.append(line('净方向票 '+direction+'。每项偏离超过 1% 才记方向，一票仅作观察，方向明确仍需核价。技术分衡量趋势强度。','small'));
  if(p?.side){
    const pos=dir(p), check=t.ma20*(1+.01*pos),opposite=t.ma20*(1-.01*pos);
    const role=pos*t.score>=2?'顺势条件':'方向确认';
    const threshold=pos>0?'高于':'低于';
    c.append(div('checklist',
      line(role+'　'+(pos*t.score>=2?'维持':'等待')+'至少两票'+(pos>0?'偏强':'偏弱')+'。行业逆风会下调趋势强度。按当前 SMA20，股价'+threshold+' '+dollars(check)+' 才给这一项加分。'),
      line('失效条件　'+(pos*t.score<2?'目前尚未满足。':'同向净票降至两票以下时暂停。')+'股价'+(pos>0?'低于':'高于')+' '+dollars(opposite)+' 时，价格这一票会转为反向。均线随行情滚动。')));
  }
  c.append(div('stats four',stat('前 20 日低',dollars(t.low)),stat('前 20 日高',dollars(t.high)),stat('RSI 14',txt(t.rsi,1)),stat('HV20',percent(t.hv,2))));
  c.append(line('前高与前低均取收盘价。VIX '+(d.vix?txt(d.vix.price)+' · '+when(d.vix.asOf):'待核验')+'，反映标普 500 波动预期。','small'));
  if(shown)c.append(line(T.adjustment(shown)+'。趋势强度不预测交易胜率。','small'));
  if(t.strength)c.append(more('趋势分计算与数据窗口',[line('原始技术分 '+t.strength.value+'。行业反向时，每档扣原分的 5% × 行业证据强度。起始 4 档，每个同向比较窗口及同向公司研究各减一档。ETF 保留原分。期权排序单独核对风险，不重复套用折扣。'),line('净票 '+t.strength.parts[0]+'/45，近 10 日持续性 '+t.strength.parts[1]+'/30，20 日波动调整幅度 '+t.strength.parts[2]+'/25。SMA 取最近 20 或 50 个样本的算术平均。最后一个样本为'+(d.close?'收盘价':'盘中延迟价')+'。')]));
  const replay=d.options.replay;
  if(replay?.rows?.length){
    const lines=replay.rows.map(x=>line(x.days+' 个交易日　'+(x.n?replay.side?x.wins+' / '+x.n+' 次净正收益，均值 '+txt(x.base/100,2)+'%　·　只做强信号 '+x.kept+' 次，含空仓均值 '+txt(x.strict/100,2)+'%':'方向中性 '+x.n+' 次，绝对涨跌幅中位数 '+txt(x.medianAbs,2)+'%':'无同向样本')+(x.n>0&&x.n<30?'（样本少）':'')));
    c.append(more('个股回测 · 股价方向，非期权胜率',[
        line('2022 年起至 '+replay.through+'，取与当前技术方向相同的非重叠窗口。信号次日收盘开始，跳过缺失窗口。'),
        ...lines,line('按股价涨跌计算，偏弱取反，每次扣 0.10% 假设往返成本。强信号要求至少两张净方向票，空仓计零。中性只看波动。没有代入今日合约、行业观点或新闻。','small')
    ]));
  }
  c.append(list);
}
function input(label,placeholder,raw='',onEdit){
  const e=node('input','');e.type='text';e.inputMode='decimal';e.setAttribute('aria-label',label);
  e.placeholder=placeholder;e.maxLength=12;e.value=raw;e.autocomplete='off';
  e.addEventListener('input',()=>onEdit(e.value));return e;
}
function field(name,el){const box=node('label','');box.append(node('small','',name),el);return box;}
function chain(ctx,p,apply){
  const note=div('reading'),fields=div('quote-matrix'),inputs=[];
  for(const label of ['合约','买价 Bid','卖价 Ask','IV %'])fields.append(node('small','',label));
  let cross=null;
  function update(){
    cross=null;
    note.replaceChildren();
    let high=0,low=0,valid=true;
    const ivs=[];
    for(const {leg,bid,ask,iv} of inputs){
      const b=decimal(bid.value,NaN),a=decimal(ask.value,NaN),v=decimal(iv.value,NaN);
      if(!(b>0&&a>=b))valid=false;
      high+=leg.qty*(leg.qty>0?a:b);
      low+=leg.qty*(leg.qty>0?b:a);
      if(is(v)&&v>0)ivs.push(v);
    }
    if(valid){
      const gap=high-low,mid=(high+low)/2;
      const bottom=p.credit?-high:low,top=p.credit?-low:high;
      note.append(line('合成'+T.intent(p)+'区间 '+dollars(bottom)+' 至 '+dollars(top)+'，宽 '+dollars(gap)+'。买腿按 Ask、卖腿按 Bid，对应 '+dollars(bottom<0?high:Math.abs(high))+'。'));
      if(bottom<=0||!T.calc(p,high,ctx.data.spot,0)||!T.calc(p,low,ctx.data.spot,0)){
        note.append(line('价格跨零或超出结构边界，核实报价是否同步。暂停代入。','amber'));
      }else{
        cross=Number(Math.abs(high).toFixed(4));
        note.append(line('合成中点 '+dollars(Math.abs(mid))+'。盘口宽度相对中点 '+percent(gap/Math.abs(mid)*100)+'。不保证成交。','small'));
      }
    }else note.append(line('各腿使用同一时刻的正数买卖价，Ask 不低于 Bid。','small'));
    if(ivs.length)note.append(line('已填 IV 范围 '+percent(Math.min(...ivs))+' – '+percent(Math.max(...ivs))+
      '，标的 HV20 为 '+percent(ctx.data.study.hv)+'。不改动预测分布。','small'));
    use.disabled=cross===null;
  }
  p.legs.forEach(leg=>{
    const name=T.legText(leg),bid=input(name+' Bid','—','',update),ask=input(name+' Ask','—','',update),iv=input(name+' IV','—','',update);
    inputs.push({leg,bid,ask,iv});fields.append(bold(name),bid,ask,iv);
  });
  const use=action('代入买腿 Ask、卖腿 Bid',()=>{if(cross!==null)apply(cross);});
  update();
  return more('用各腿买卖价复算净价',[fields,note,use]);
}
function comparison(screen,p){
  if(!Array.isArray(screen?.byKind))return null;
  const rows=screen.byKind.slice().sort((a,b)=>Number(b.kind===p?.kind)-Number(a.kind===p?.kind)||b.passed-a.passed||b.scanned-a.scanned);
  const table=node('table','lens-table method-audit'),head=table.createTHead().insertRow();
  table.setAttribute('aria-label','各策略生成与通过的组合数量');
  for(const cell of ['结构','实际比较','通过'])head.append(node('th','',cell));
  const body=table.createTBody();
  for(const r of rows){
    const row=body.insertRow();
    const winner=r.kind===p?.kind;
    if(winner)row.classList.add('selected-kind');
    row.append(node('th','',r.kind+' · '+r.label+(winner?' · 选中':'')),node('td','',number(r.scanned)),node('td','',number(r.passed)));
  }
  return more('实际比较 '+screen.compared+' 种策略，'+screen.qualified+' 种有合格组合',[
    line('已启用 '+screen.enabled+' 种。在 '+screen.checkedDates+' 个到期日比较 '+number(screen.scanned)+' 组，'+number(screen.passed)+' 组通过条件。比较为 0 表示方向、波动环境或可用行权价未生成候选。只展示排名第一的完整方案。','small'),
    line(screen.book==='local'?'筛选含组合买卖盘，仍须核对实际成交价。':'依据挂牌、持仓量及模型门槛筛选，尚无可成交报价。','small'),table
  ],'method-disclosure');
}
function spread(ctx){
  const {active:p,data:d}=ctx,root=$('spread'),wire=d.symbol.replace('.','-');
  root.replaceChildren(heading('02','合约与盈亏'));
  const audit=comparison(d.options.screen,p);if(audit)root.append(audit);
  const occ=link('OCC 挂牌与持仓量','https://marketdata.theocc.com/series-search?symbolType=U&symbol='+encodeURIComponent(d.root));
  const barchart=link('Barchart 期权链','https://www.barchart.com/stocks/quotes/'+wire+'/options');
  const funding=$('funding');funding.hidden=true;funding.replaceChildren();
  if(!p){root.append(line('本次不显示替代合约。'),links([barchart,occ]));return;}
  const yahoo=link('按到期日查链','https://finance.yahoo.com/quote/'+wire+'/options/?date='+Date.parse(p.expiry)/1000);
  const docs=link('OIC 结构说明','https://www.optionseducation.org/strategies/all-strategies');
  const legs=div('legs');
  for(const l of p.legs){
    legs.append(div('leg',node('small',l.qty>0?'sky':'amber',(l.qty>0?'买入':'卖出')+'开仓 × '+Math.abs(l.qty)),
      bold(strike(l.strike)+' '+(l.right==='C'?'Call':'Put')),node('small','','未平仓量 '+number(l.oi))));
  }
  const surface=div('research-calc'),area=div('');area.id='numbers';
  root.append(line(p.expiry+' 到期　·　OCC '+(d.options.bookSource==='cache'?'缓存 ':'查询 ')+when(d.options.checked),'small'),legs,
    links([barchart,yahoo,occ,docs]),surface,area);
  ctx.funding=window.CygnusFunding?.mount(funding,p,d.spot,{surface,hv:d.study.hv});
  T.sensitivity(surface,p,d.spot,d.study.hv,values=>{
    if(ctx!==holder)return;
    ctx.values=values;ctx.funding?.update(values);decision(ctx);numbers(ctx);
  });
  const price=surface.querySelector('input');
  root.append(chain(ctx,p,value=>{price.value=String(value);price.dispatchEvent(new Event('input'));}),assumptions(ctx,p));
  root.append(line('按每张 100 股、所有腿按比例结算。最大亏损不含提前指派、交割资金、滑点和分腿风险。信用结构还需核实权限和保证金。','small'));
}

const matchText={symbol:'标的相关',proxy:'指数 / 资产代理',sector:'行业背景',tag:'仅代码关联',macro:'宏观背景'};
const topics={
  defense:['国防与政府客户','查具体采购方、合同、实施范围和拨款。地缘冲突本身无法证实公司参与或新增收入。'],
  cyber:['网络安全','确认是客户需求、产品受益还是公司自身面临攻击、赔付与修复成本。'],
  rates:['利率','融资成本和估值可能受影响，先核对利率路径与公布日。'],
  inflation:['通胀','核对定价能力、投入成本和实际利率的变化。'],
  growth:['增长','就业与增长数据可能改变需求预期，要结合行业敏感度。'],
  funding:['融资','查现金流、摊薄、利差和债务到期表，区分已落实融资与意向。'],
  results:['经营','将业绩和指引与事前预期比较，并核对利润率。'],
  policy:['监管','查正式文件、生效日和公司的实际敞口。'],
  supply:['供需','确认订单、库存和售价是否同向，排查一次性因素。'],
  price:['行情','股价类标题可能复述已经计入的价格变化，避免重复计票。'],
  context:['其他','核对标题中的主角、时间和原文。']
};
function published(x){
  const row=div('story',div('byline',pill(matchText[x.match]||x.source),node('small','',x.source+'  ·  '+when(x.published_at))),
    link(x.title,x.url,true));
  const z=x.reaction;
  if(z&&x.match==='symbol'){
    if(z.pending)row.append(line('报道发布后的首个收盘尚未确认。','mini'));
    else if(is(z.prior)&&is(z.first))row.append(line('截至 '+z.base+' 的 5 日 '+signed(z.prior)+'，'+z.day+' 当日 '+signed(z.first)+
      (z.intraday?'。盘中发布，当日涨跌含发布前的交易。':'。按发布时间对齐，不能据此确定涨跌原因。'),'mini'));
  }
  return row;
}
function modelReport(label,r,p){
  const root=div('review-block');
  if(!r)return root;
  if(!r.confidence){
    root.append(line(label+'待验证 · '+(r.reason||'尚无有效评分'),'small'));return root;
  }
  const type=r.view==='偏强'?'sky':r.view==='偏弱'?'amber':'';
  const related=p&&r.view!=='中性'?(r.view===word(dir(p))?'方向相近':'方向相反'):'仅供对照';
  const desc=div('byline',bold(label),pill(r.view+' '+r.confidence,type),node('small','',related));
  root.append(desc,line('未来 5 个交易日相对标普 500 · '+when(r.asOf),'small'));
  for(const [title,key] of [['判断','thesis'],['反证','counter'],['撤回条件','invalidate']]){
    if(r[key])root.append(div('review-copy',bold(title),node('span','',r[key])));
  }
  root.append(more('核对这份研究引用的 '+r.refs.length+' 条资料',r.refs.map(x=>{
    const head=Number.isInteger(x.sourceNumber)?'['+x.sourceNumber+'] ':'';
    return div('story',node('small','',head+x.source+' · '+when(x.kind==='news'?x.published_at:x.observed_at)),link(x.title,x.url,true));
  })));
  return root;
}
function stories(ctx){
  const {data:d,ev,pending,active:p}=ctx,s=$('stories');
  const wire=d.symbol.replace('.','-');
  const stock=d.scope!==12;
  const ext=[link('Yahoo 新闻','https://finance.yahoo.com/quote/'+wire+'/news/')];
  if(stock)ext.push(link('SEC 公司申报','https://www.sec.gov/edgar/browse/?CIK='+encodeURIComponent(d.symbol)+'&owner=exclude'));
  s.replaceChildren(heading('03','新闻、判断与反证'),links(ext));
  const news=ev?.news||[], direct=news.filter(x=>x.match==='symbol'), context=news.filter(x=>x.match!=='symbol');
  if(pending)s.append(line('核对最近 72 小时的新闻中…','dim'));
  else if(!ev)s.append(line('新闻接口未返回有效资料。','amber'));
  else{
    const publishers=new Set(direct.map(x=>x.source));
    const theme=[...new Set(direct.map(x=>x.topic))].slice(0,2);
    if(direct.length){
      s.append(line('标题提及标的 '+direct.length+' 条，来自 '+publishers.size+' 个来源。标题只能提供待核实线索。'));
      for(const k of theme){const info=topics[k]||topics.context;s.append(line(info[0]+' · '+info[1],'hint'));}
      for(const x of direct)s.append(published(x));
    }else s.append(line('近 72 小时的可用标题中，暂未找到直接提及 '+d.symbol+' 的报道。','amber'));
    if(context.length)s.append(more('查看 '+context.length+' 条行业、宏观或代码关联线索',context.map(published)));
    if(!['ok','empty'].includes(ev.status.news))s.append(line('标的新闻查询暂不可用，本页仅显示已核对到的公开资料。','small'));
  }
  if(d.company)s.append(modelReport('单独跟踪研究',d.company,p));
  else s.append(line('暂无该标的独立 AI 结论。可回到预览点「＋ 跟踪」请求研究。','small'));
  if(d.industry)s.append(modelReport(d.sector+'行业研究',d.industry,p));
  else s.append(line('没有对应的行业研究，未套用其他板块评分。','small'));
  s.append(line('模型使用公开标题，可能误读或缺少正文语境。行业相对强弱和标的绝对涨跌可以同时相反。','small'));
}


function horizon(v,p){
  const close=quoteTime(v.closes_at);
  if(!is(+close)||+close<=Date.now())return 'expired';
  if(!p)return 'unbound';
  // A same-day close after 16:00 ET cannot confirm the regular session.
  return local.format(close)>p.expiry+' 16:00'?'later':'during';
}
function suitable(v){
  const age=Date.now()-Date.parse(v.observed_at);
  return is(age)&&age>=-180000&&age<3600000&&is(v.probability)&&v.probability>0&&v.probability<1&&
    is(v.spread)&&v.spread>=0&&v.spread<=.1&&is(v.volume)&&v.volume>=100&&horizon(v,null)!=='expired';
}
function contextLine(record,p){
  if(!p)return '先核对问题和结算规则。';
  if(horizon(record,p)==='later')return '截止晚于期权，只作远期背景，不作为本次方向确认。';
  if(record.match==='macro'||record.match==='sector'){
    const info=topics[record.topic]||topics.context;
    return info[1]+' 只能作为共同风险，不能直接推出 '+p.kind+' 盈利。';
  }
  if(record.match==='proxy')return '事件针对指数或相关资产，其点位和价格不能直接套入 ETF 行权价。';
  if(record.topic!=='price')return (topics[record.topic]||topics.context)[1]+' 事件结果与股价的方向仍需验证。';
  if(/\b(?:hit|touch|high|low|ever)\b/i.test(record.title))return '触及价位和到期收盘是两个条件，盘中触及后仍可能回撤。';
  if(/\b(?:closes?|end of)\b/i.test(record.title)){
    const same=when(record.closes_at).slice(0,10)===p.expiry;
    return (same?'仍需核对结算时刻、标的和门槛。':'结算日与本组到期日不同。')+' YES 中点不能当作期权的胜率。';
  }
  return '核对事件用的是涨跌、触价还是收盘价，再与回本条件比较。';
}
function eventItem(v,p){
  const wrap=div('event');
  const chance=div('yes',bold(percent(v.probability*100)),node('small','','YES 中点'));
  const tags=div('byline',pill(matchText[v.match]),pill(({during:'到期窗口内',later:'到期之后',unbound:'仅供参考'})[horizon(v,p)]||'已失效'));
  wrap.append(div('question',div('stem',tags,link(v.title,v.url)),chance));
  const deltaText=is(v.change24hPp)?' · 约 24h '+(v.change24hPp>0?'+':'')+txt(v.change24hPp,1)+' 个百分点':' · 暂无可比 24h 变动';
  wrap.append(line(contextLine(v,p),'insight'),line('价差 '+txt(v.spread*100,1)+'¢ · 24h 量 '+number(Math.round(v.volume))+(v.kind==='kalshi'?' 张':'（平台口径）')+deltaText,'small'));
  wrap.append(line('采集 '+when(v.observed_at)+' · 截止 '+when(v.closes_at),'small'));
  if(v.raw)wrap.append(link('核对原始合约数据',v.raw));
  return wrap;
}
function candidates(items,p){
  // Prefer eligible period first, then the nearest dated question with a tighter
  // spread. Do not cherry-pick the largest YES price or average across venues.
  const score=v=>v.match==='symbol'?0:v.match==='proxy'?1:v.match==='sector'?2:3;
  const live=items.filter(suitable).sort((a,b)=>score(a)-score(b)||a.closes_at.localeCompare(b.closes_at)||
     a.spread-b.spread||b.volume-a.volume);
  const matched=live.filter(v=>score(v)<2),during=matched.filter(v=>horizon(v,p)!=='later');
  const later=matched.filter(v=>horizon(v,p)==='later');
  const macro=live.filter(v=>score(v)>=2&&horizon(v,p)!=='later');
  return {matched,during,later,macro};
}
function events(ctx){
  const {ev,active:p}=ctx,container=$('events');
  container.replaceChildren(heading('04','预测市场与期限'));
  if(ctx.pending){container.append(line('核对 Polymarket 和 Kalshi 的挂牌、期限与盘口…','dim'));return;}
  if(!ev){container.append(line('预测市场服务暂未返回有效资料。没有据此作方向判断。','amber'));return;}
  container.append(line('只展示未截止、采集不足一小时、买卖价差不超过 10¢ 且近 24 小时量至少 100 的二元合约。两个平台分别核算。','small'));
  for(const name of ['Polymarket','Kalshi']){
    const key=name.toLowerCase(),summary=candidates(ev.venues[key],p),state=ev.status[key];
    const box=div('venue');box.dataset.venue=key;
    const {during,macro,later}=summary;
    const attr=during[0]?.match==='symbol'?'标的相关':during.length?'仅有代理':macro.length?'仅背景':'缺少同期事件';
    box.append(div('byline',node('h3','',name),pill(attr,during.length?'mint':'')));
    const feeds=ev.feeds?.[key]||0;
    box.append(line('近一次批量采集 '+when(ev.batchAt)+' · '+(feeds?feeds+' 组来源有合格盘口':'未确认合格批量来源')+
        (ev.excluded?.[key]?' · '+ev.excluded[key]+' 条标的或代理合约未通过筛选':''),'small'));
    if(!['ok','macro','empty'].includes(state))box.append(line('标的查询未完成（'+(state||'暂不可用')+'），仅引用仍有效的线上记录。','amber'));
    if(!during.length)box.append(line((state==='macro'?'本标的尚未配置专属系列。':'')+
      (p?'本轮已查范围未找到可直接验证这份方案的同期合约。':'仅核对事件，未与组合日期配对。'),'small'));
    const picked=during[0]||macro[0];
    if(picked)box.append(eventItem(picked,p));
    const extras=[...during.slice(1,3),...(picked!==macro[0]?macro.slice(0,1):[]),...later.slice(0,2)];
    if(extras.length)box.append(more('查看其他事件及期限差异（'+extras.length+'）',extras.map(v=>eventItem(v,p))));
    if(!picked&&!extras.length)box.append(line('没有合格的可展示记录。','small'));
    const searchURL=key==='polymarket'?'https://polymarket.com/search?_q=':'https://kalshi.com/markets?search=';
    const docs=key==='polymarket'?'https://docs.polymarket.com/concepts/prices-orderbook':'https://docs.kalshi.com/api-reference/market/get-market';
    box.append(links([link('到平台查 '+ctx.data.symbol,searchURL+encodeURIComponent(ctx.data.symbol)),link('盘口定义',docs)]));
    container.append(box);
  }
  container.append(line('事件价格回答各自的问题。相同事件在两处挂牌只算同一线索，不相加、不计入技术分。截止时间采用平台字段，具体价格和结算条款请查原文。','small'));
}
function prediction(ctx){
  const {data:d}=ctx,x=d.options,z=x.forecast,r=$('prediction'),m=x.context||{};
  r.replaceChildren();
  if(!z?.rows?.length&&!x.context){r.hidden=true;return;}
  r.hidden=false;
  const forecast=div('card'),risk=div('card');
  r.append(forecast,risk);
  forecast.append(heading('05','价格分布与反证'));
  const prices=div('scenarios');
  for(const row of z?.rows||[]){
    const {profiles:a,meta:t}=row;
    const [low,mid,high]=a.B.returns.map(v=>t.startClose*(1+v));
    const tile=div('future',div('byline',bold(t.horizon+' 个交易日'),pill(row.to)),
      node('small','','历史波动缩放 · 中间 80%'),
      node('strong','range',dollars(low)+' – '+dollars(high)),
      line('中位 '+dollars(mid)+'　上涨占比 '+percent(a.B.up*100),'small'));
    prices.append(tile);
  }
  forecast.append(prices);
  const first=z?.rows?.[0]?.meta,card=z?.report;
  if(first){
    forecast.append(line('起点 '+first.asOf+' 完整收盘 '+dollars(first.startClose)+'。区间是历史模拟分位数，无法保证覆盖未来价格。','small'));
    const tests=[];
    for(const {profiles:p,meta:t} of z.rows){
      tests.push(bold(t.horizon+' 日 · '+number(t.n)+' 个已结束窗口，可重叠'));
      const labels={A:'HV20 零漂移',B:'历史波动缩放',D:'原始历史',C:m.index+' 滞后一日',J:'JEPA 对照',R:'原始近邻'};
      for(const name of ['A','B','D','C','J','R'])if(p[name]){
        const f=p[name];
        tests.push(div('forecast-row',node('span','',labels[name]),bold(percent(f.up*100)),node('small','',f.returns.map(v=>signed(v*100,1)).join(' / '))));
      }
      if(t.matched)tests.push(line('JEPA 匹配 '+t.matched+' 个互不重叠窗口。相似历史仅作对照。','small'),
        ...t.examples.map(ex=>line(ex.start+' → '+ex.end+'　'+signed(ex.actual*100),'mini')));
      if(m.index&&!p.C)tests.push(line(m.index+' 同期历史不足，暂不加入对照。','mini'));
    }
    if(!z.trained)tests.push(line('标的不在已验证的训练面板，或模型记录不可用。隐藏学习模型结果。','small'));
    forecast.append(more('看各模型的上涨占比与 10 / 50 / 90 分位收益',tests));
  }else forecast.append(line('历史不足或时间对不上，暂不计算。','amber'));
  if(card){
    const tests=[line('19 个固定标的。用 2020 年底前的样本训练，在 2021–2023 与 2024–2026 分段向前检验。对五个涨跌门槛等权计算概率误差，Brier 越低越好。')];
    for(const period of ['2026-5','2026-21','2023-5','2023-21']){
      const a=card.metrics[period],s=a.scores,b=a.paired['J-B'];
      tests.push(line((period.startsWith('2026')?'2024–26':'2021–23')+' · '+period.split('-')[1]+' 日 · '+number(s.B.n)+' 个标的窗口，'+b.dates+' 个共同起点','hint'),
        line('波动缩放 '+txt(s.B.brier,5)+'　JEPA '+txt(s.J.brier,5)+'　HV20 '+txt(s.A.brier,5)+'　未学习近邻 '+txt(s.R.brier,5),'small'),
        line('JEPA 减波动缩放，时间分块 95% 区间 ['+txt(b.low,5)+', '+txt(b.high,5)+']。','mini'));
    }
    tests.push(line('JEPA 对照没有通过两期限、三基准的联合检验。保留观察，选约权重为零。存在选股、幸存、数据修订和市场环境偏差。没有历史期权买卖价，未验证交易收益。','small'),
      line('Principia 记录校验 · 已检查实验、证据和结论引用的可移植子集。未运行完整框架。','mini'),
      line('实验结果编号 '+card.id+'　报告 SHA-256 '+card.summary,'mini'),
      links([link('JEPA 原论文','https://arxiv.org/abs/2301.08243'),link('时序预测检验','https://otexts.com/fpp3/tscv.html')]));
    forecast.append(more('样本外检验 · JEPA 暂不参与选约',tests));
  }
  risk.append(heading('06','波动、资金与事件'));
  const fact=(name,stamp,value,desc)=>risk.append(div('factor',div('byline',bold(name),node('small','',stamp)),line(value),node('small','',desc)));
  if(m.vol){
    const [a,b,c]=m.vol.values;
    fact('Cboe 波动率',m.vol.date,'9 日 '+txt(a)+'   /   30 日 '+txt(b)+'   /   3 月 '+txt(c),
      '短端比 3 月'+(m.vol.front>0?'高':m.vol.front===0?'相同':'低')+' '+txt(Math.abs(m.vol.front))+' 点。反映标普波动预期，个股 IV 另查。');
  }else risk.append(line('三种波动率指数缺少可比日期。','small'));
  if(m.breadth){
    const b=m.breadth;
    fact('标普 500 市场宽度',when(b.asOf),number(b.up)+' / '+number(b.covered)+' 上涨　'+number(b.above)+' / '+number(b.trend)+' 站上 SMA20','按证券数量统计，权重股和大多数股票可能不同步。');
  }else risk.append(line('标普成分行情未同步或覆盖不足 90%。','small'));
  if(m.treasury){
    const [a,b,c]=m.treasury.values;
    fact('美国国债',m.treasury.date,'1 月 '+percent(a,2)+'   /   2 年 '+percent(b,2)+'   /   10 年 '+percent(c,2),'10 年减 2 年 '+txt(m.treasury.slope,1)+' 个基点。');
  }else risk.append(line('暂无新鲜的美国国债曲线。','small'));
  if(m.rates)fact('美元隔夜资金',m.rates.date,'SOFR '+percent(m.rates.values[0],2)+'   /   EFFR '+percent(m.rates.values[1],2),'两者相差 '+txt(m.rates.basis,1)+' 个基点。仅作背景。');
  else risk.append(line('未匹配到同日 SOFR、EFFR。','small'));
  if(m.fomc?.length)fact('美联储议息决定','预定日期',m.fomc.slice(0,2).join('　/　'),ctx.active?
     (ctx.active.events.length?'跨议息日，已降低该到期日的评分。':'已知议息日在合约窗口外。'):'用官方日历复核。');
  else risk.append(line('暂未取得议息日程，事件风险未知。','amber'));
  const missing=Object.entries(m.sources||{}).filter(([,v])=>v.state!=='ok').map(([k,v])=>k+' '+v.state);
  if(missing.length)risk.append(line('暂缺 '+missing.join(' · '),'mini'));
  risk.append(links([link('Cboe','https://www.cboe.com/tradable_products/vix/vix_historical_data'),
    link('美国财政部','https://home.treasury.gov/treasury-daily-interest-rate-xml-feed'),
    link('SOFR','https://www.newyorkfed.org/markets/reference-rates/sofr'),link('EFFR','https://www.newyorkfed.org/markets/reference-rates/effr'),
    link('FOMC 日历','https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm')]));
}
function audit(ctx){
  const {data:d,ev}=ctx;
  $('audit').replaceChildren(more('资料边界与时间',[
    line('价格 '+when(d.ts||d.asOf)+' · OCC 状态 '+(d.options.occStatus||'未查询')+' · 研究读取 '+when(d.generated)+' · 新闻和市场读取 '+when(ev?.generated)+'。'),
    line('日期均为纽约时间。显示的是打开页面时的快照。手填数据在本页内试算，按重新核验会清空。新闻与事件需自行复核。'),
    links([link('OIC 期权工具','https://www.optionseducation.org/options-quotes-calculators'),link('OCC 合约检索','https://www.theocc.com/market-data/market-data-reports/series-and-trading-data/series-search')])
  ]),line('CYGNUS  /  只读研究　·　不连接交易账户，不自动提交委托。','small'));
}
function present(ctx){
  title(ctx);decision(ctx);issuer(ctx);trend(ctx);spread(ctx);stories(ctx);events(ctx);prediction(ctx);audit(ctx);
}
function syncEvidence(ctx,ev){
  if(ctx!==holder)return;
  ctx.pending=false;
  if(ev?.marketAsOf===ctx.data.asOf&&ev.checked===ctx.data.checked&&Array.isArray(ev.news)&&Array.isArray(ev.venues?.polymarket)&&Array.isArray(ev.venues?.kalshi)){
    ctx.ev=ev;
  }else ctx.loadFail=true;
  decision(ctx);stories(ctx);events(ctx);audit(ctx);
  if(ctx.active)numbers(ctx);
  limitAge(ctx);
}
// A page kept open should not present an hour-old event as live. This is a
// local display guard only. It never polls or contacts any external service.
let guard=0;
function limitAge(ctx){
  if(ctx!==holder)return;
  clearTimeout(guard);
  const d=ctx.data, ev=ctx.ev;
  const ends=[Date.parse(d.generated)+15*60000];
  if(ctx.active)ends.push((d.options.checked+21600)*1000,d.options.validUntil*1000);
  if(ctx.active?.quote&&!d.close)ends.push((ctx.active.quote.at+120)*1000);
  const endRef=r=>{
    if(r.kind==='news')ends.push(Date.parse(r.published_at)+72*3600000);
    else ends.push(Date.parse(r.observed_at)+3600000,Date.parse(r.closes_at));
  };
  for(const item of [d.industry,d.company])if(item?.confidence){
    ends.push(Date.parse(item.asOf)+6*3600000);
    item.refs.forEach(endRef);
  }
  if(ev){
    ev.news.forEach(endRef);
    for(const items of Object.values(ev.venues)){
      const {during,later,macro}=candidates(items,ctx.active);
      [...during.slice(0,3),...later.slice(0,2),...macro.slice(0,1)].forEach(endRef);
    }
  }
  const remaining=Math.min(...ends.filter(is))-Date.now();
  if(remaining>0){guard=setTimeout(()=>limitAge(ctx),Math.min(1000*900,remaining+50));return;}
  // Preserve the user's typed prices until they elect to refresh.
  warn('市场或研究资料已到复核时间。下方保留旧快照和本次手填值，请记下净价后点「重新核验」。');
  $('review').classList.add('aged');
  const stale=$('overview');
  stale.replaceChildren(div('conclusion',node('h2','','待重新核验'),line('已停止显示旧方向与概率。资料读取于 '+when(d.generated)+'。')));
  ctx.funding?.expire();
  $('numbers')?.replaceChildren();$('prediction').replaceChildren();
  $('spread').querySelectorAll('.ct-numbers,.ct-surface,.ct-sub').forEach(el=>el.replaceChildren());
  $('stories').replaceChildren(heading('03','新闻与研究需更新'));
  $('events').replaceChildren(heading('04','预测市场需更新'));
  $('review').querySelectorAll('input,button').forEach(el=>el.disabled=true);
  holder=null;
}
function channel(){
  const [s,id,...extra]=location.hash.slice(1).split('/');
  if(extra.length||!s||!codes.test(s)||s.length>11||!/^[a-f0-9]{32}$/.test(id||'')||parent===window){
    $('opening').textContent='请在 Cygnus 首页解锁后输入股票或 ETF 代码。';return;
  }
  const ch=new MessageChannel(), port=ch.port1;
  const start=Date.now();
  const loading='正在核对 '+s+(s.endsWith('.TO')?' 的多伦多加元行情':' 的行情、合约和历史样本');
  $('opening').textContent=loading+'…';
  const clock=setInterval(()=>{
    $('opening').textContent=loading+' · '+Math.floor((Date.now()-start)/1000)+' 秒';
  },1000);
  function failure(message){
    $('review').hidden=true;$('opening').hidden=false;$('opening').textContent=message;
  }
  const alarm=setTimeout(()=>{clearInterval(clock);port.close();failure('查询超时。请点上方「重新核验」。');},62000);
  port.onmessage=event=>{
    clearTimeout(alarm);clearInterval(clock);
    if(event.data?.error==='busy'){failure('正在处理其他查询，请稍后重新核验。');return;}
    const v=event.data?.value,d=v?.report;
    if(!d||v.executable!==false||v.version!==1||v.source!=='nas-public'||d.symbol!==s||
       !Number.isInteger(d.scope)||d.scope<0||d.scope>13||!validOptions(d)||!is(Date.parse(d.asOf))){
      failure('暂时未能核验 '+s+'。请确认代码与数据可用性，稍后重试。');return;
    }
    if(canadaQuote(d)){
      $('spread').setAttribute('aria-label','区间涨跌');
      $('stories').setAttribute('aria-label','核验依据');
      $('events').setAttribute('aria-label','原始行情');
      presentCanada(d);
      $('review').hidden=false;$('opening').hidden=true;
      return;
    }
    const ctx=holder={data:d,active:d.options.plan,missing:false,changed:false,ev:null,pending:true};
    $('review').hidden=false;$('opening').hidden=true;
    present(ctx);syncEvidence(ctx,v.evidence);
  };
  parent.postMessage({type:'cygnus-dossier',id},new URL(location.href).origin,[ch.port2]);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')port.postMessage('close');});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&holder)limitAge(holder);});
}
channel();
})();
