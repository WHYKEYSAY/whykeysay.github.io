/* Research-only quote preview. No broker, remote chart embed or order action. */
(()=>{'use strict';
const el=(kind,cls,text)=>{const d=document.createElement(kind);d.className=cls;if(text!=null)d.textContent=text;return d;};
const button=(cls,label,run)=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',run);return b;};
const svg=(tag,attrs={},text)=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  if(text!=null)e.textContent=text;return e;
};
const available=Number.isFinite;
const fmt=(v,d=2)=>available(v)?v.toFixed(d):'—';
const price=v=>available(v)?'$'+fmt(v,v<1?4:2):'—';
const strike=v=>String(Number(v.toFixed(4)));
const pct=v=>available(v)?(v>0?'+':'')+fmt(v)+'%':'—';
const dateFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'short'});
const at=v=>v?dateFmt.format(new Date(typeof v==='number'?v*1000:v))+' ET':'时间未知';
const finiteHistory=t=>Array.isArray(t?.tail)&&t.tail.length>=2&&t.tail.every(v=>available(v)&&v>0);
// Match equity.trend and the native renderer, rounded once, never used for order prices.
function trend(g,scope,sector,own){
  if(!g)return null;
  const fresh=s=>{
    const age=Date.now()-Date.parse(s?.asOf);
    return !!s&&!s.expired&&Number.isInteger(s.confidence)&&s.confidence>=45&&
      s.confidence<=100&&age>=0&&age<=21600000;
  };
  const side=s=>s?.view==='偏强'?1:s?.view==='偏弱'?-1:0;
  const seen=[1,2].includes(g.confirmed)?g.confirmed:0;
  let deduction=0;
  if(g.side&&scope!==12&&fresh(sector)&&side(sector)===-g.side){
    const units=4-seen-Number(fresh(own)&&side(own)===g.side);
    deduction=Math.floor((g.value*sector.confidence*units+1000)/2000);
  }
  return {side:g.side,raw:g.value,deduction,value:g.value-deduction};
}
function strengthText(g,compact=false){
  if(!g)return compact?'?':'待验证';
  const word=compact?(g.side>0?'↑':g.side<0?'↓':'·'):(g.side>0?'偏强 ':g.side<0?'偏弱 ':'中性 ');
  return word+(g.value===100?(compact?'满':'满格'):g.value);
}
function adjustment(g){
  return g?.deduction?'原始 '+g.raw+' − 行业逆风 '+g.deduction+' = '+g.value+' · 非胜率':'趋势满格也有亏损风险';
}
function label(t,s){
  const score=t?.score;
  if(!available(score))return ['样本不足',''];
  if(!score)return ['中性 · 核验波动',''];
  if(s?.view===(score>0?'偏弱':'偏强'))return [score>0?'偏强 · 行业分歧':'偏弱 · 行业分歧',''];
  return [score>0?'偏强 · 只看同向':'偏弱 · 只看同向',''];
}
function moving(v,w){
  let sum=0;
  return v.map((x,i)=>{sum+=x-(i<w?0:v[i-w]);return i+1>=w?sum/w:null;});
}
function line(values,x,y){
  let d='';
  values.forEach((v,i)=>{if(available(v))d+=(d?' L':'M')+fmt(x(i))+' '+fmt(y(v));});
  return d;
}
function mini(t){
  if(!finiteHistory(t))return null;
  const v=t.tail,lo=Math.min(...v),amp=Math.max(.0001,Math.max(...v)-lo);
  return line(v,i=>i/(v.length-1),a=>1-(a-lo)/amp);
}
function hover(r,board,s){
  const t=r.study, v=board?.vix;
  const g=trend(t?.strength,board?.scope,s,r.review);
  const out=[g?'个股趋势  '+strengthText(g)+(g.deduction?'  ·  逆风 −'+g.deduction:'  ·  非胜率'):'个股趋势待验证',at(t?.ts||board?.asOf)+(board?.close?' · 常规时段':' · 延迟行情')];
  out.push(v?'VIX '+fmt(v.price)+'  '+pct(v.change)+'  ·  '+at(v.asOf).slice(11):'VIX 暂缺');
  if(available(t?.rsi))out.push('RSI 14  '+fmt(t.rsi,1)+'  ·  HV 20  '+(available(t.hv)?fmt(t.hv,1)+'%':'—'));
  if(available(t?.low))out.push('前 20 日收盘  '+price(t.low)+' – '+price(t.high));
  if(t)out.push(label(t,s)[0]+'  ·  单击看地形');
  return out.join('\n');
}
function chart(root,t){
  if(!finiteHistory(t)){
    root.append(el('p','ct-sub','价格历史不足，暂不画推演图。'));return;
  }
  const values=t.tail, l=7,r=359,top=9,bt=109,n=values.length;
  const all=values.concat([t.low,t.high]).filter(available);
  const lo=Math.min(...all),hi=Math.max(...all), pad=Math.max((hi-lo)*.12,hi*.001);
  const x=i=>l+(r-l)*i/(n-1), y=v=>top+(bt-top)*(hi+pad-v)/(hi-lo+2*pad);
  const figure=svg('svg',{class:'ct-plot',viewBox:'0 0 434 128',role:'img',
     'aria-label':'最近 '+n+' 个交易日价格，最后价格 '+price(values[n-1])+'，前20日收盘区间 '+price(t.low)+' 至 '+price(t.high)});
  const legend=el('div','ct-legend');
  const readout=el('span','ct-readout','近 '+n+' 日 · '+price(values[n-1]));
  legend.append(readout,el('span','ct-ma','SMA20  '+fmt(t.ma20)),el('span','ct-mb','SMA50  '+fmt(t.ma50)));
  const levels=[[t.high,'高'],[t.low,'低']];
  if(available(t.low)&&available(t.high)){
    figure.append(svg('rect',{x:l,y:y(t.high),width:r-l,height:y(t.low)-y(t.high),fill:'#23423e',opacity:'.39'}));
    levels.forEach(([v,title],i)=>{
      figure.append(svg('line',{x1:l,x2:r+1,y1:y(v),y2:y(v),stroke:'#79918d','stroke-dasharray':'3 4'}));
      const cy=i?Math.max(y(v),Math.min(bt,y(t.high)+15)):Math.min(y(v),bt-15);
      figure.append(svg('text',{x:366,y:cy+4,fill:'#b5d2c9','font-size':10},title+' '+fmt(v)));
    });
  }
  for(const [v,c,w] of [[moving(values,50),'#ac9afb',1.4],[moving(values,20),'#e4b66a',1.5],[values,'#65ead2',1.9]]){
    const d=line(v,x,y);
    if(d)figure.append(svg('path',{d,fill:'none',stroke:c,'stroke-width':w,'stroke-linejoin':'round'}));
  }
  const ruler=svg('line',{x1:r,x2:r,y1:top,y2:bt,stroke:'#aacdc4',opacity:0});
  const dot=svg('circle',{cx:r,cy:y(values[n-1]),r:3,fill:'#8dffe1'});
  figure.append(ruler,dot,svg('text',{x:l,y:123,fill:'#94b0a7','font-size':10},(n-1)+' 个交易日前'),
    svg('text',{x:r,y:123,fill:'#94b0a7','font-size':10,'text-anchor':'end'},'最新样本'));
  function reveal(i){
    for(const key of ['x1','x2'])ruler.setAttribute(key,x(i));
    ruler.setAttribute('opacity',i===n-1?0:.5);
    dot.setAttribute('cx',x(i));dot.setAttribute('cy',y(values[i]));
    readout.textContent=(n-i<=1?'近 '+n+' 日':(n-1-i)+' 日前')+' · '+price(values[i]);
  }
  figure.addEventListener('pointermove',e=>{
    const b=figure.getBoundingClientRect();
    const target=(e.clientX-b.left)*434/b.width;
    reveal(Math.max(0,Math.min(n-1,Math.round((target-l)*(n-1)/(r-l)))));
  });
  figure.addEventListener('pointerleave',()=>reveal(n-1));
  root.append(legend,figure);
}
// A cash outflow is positive. Rights and signed quantities are explicit on every leg.
function payout(p,s){
  return p.legs.reduce((v,l)=>v+l.qty*Math.max(0,l.right==='C'?s-l.strike:l.strike-s),0);
}
function breaks(p,net){
  const k=[...new Set(p.legs.map(v=>v.strike))].sort((a,b)=>a-b);
  const slope=p.legs.reduce((v,l)=>v+(l.right==='C'?l.qty:0),0);
  if(slope>0)k.push(k.at(-1)+(Math.abs(net)+Math.abs(payout(p,k.at(-1)))+1)/slope);
  const out=[];let a=0;
  for(const b of k){
    const x=payout(p,a)-net,y=payout(p,b)-net;
    if(Math.abs(x-y)>1e-9&&Math.min(x,y)<=1e-9&&Math.max(x,y)>=-1e-9){
      const v=a+(b-a)*x/(x-y);
      if(v>0&&(!out.length||Math.abs(v-out.at(-1))>1e-7))out.push(v);
    }
    a=b;
  }
  return out;
}
const intent=p=>p.credit?'净收':'净付';
const legText=l=>(l.qty>0?'买':'卖')+Math.abs(l.qty)+'×'+strike(l.strike)+l.right;
const planText=p=>p.legs.map(legText).join('  /  ');
function calc(p,premium,spot,fees=0){
  if(![premium,spot,fees].every(available)||Math.abs(premium)<1e-8||p.credit!==(premium<0)||spot<0||fees<0||
     premium<=p.low+1e-9||(p.high!=null&&premium>=p.high-1e-9))return null;
  const net=premium+fees/100;
  const gain=p.high==null?null:100*(p.high-net);
  return {loss:100*(net-p.low),gain,roots:gain!==null&&gain<=0?[]:breaks(p,net),pnl:100*(payout(p,spot)-net),net,
    acceptable:net<=p.limit+p.fee/100+1e-8};
}
function chance(p,spot,net){
  const cuts=[0,...breaks(p,net)],sd=p.sd;
  let A=0,left=0;
  cuts.push(2*Math.max(...cuts,spot,...p.legs.map(l=>l.strike)));
  for(let i=1;i<cuts.length;i++){
    const x=cuts[i],right=i===cuts.length-1?1:ncdf((Math.log(x/spot)+sd*sd/2)/sd);
    if(payout(p,(cuts[i-1]+x)/2)>net+1e-9)A+=right-left;
    left=right;
  }
  const share=xs=>xs.filter(r=>payout(p,spot*(1+r))>net+1e-9).length/xs.length;
  const B=share(p.sample.B),D=share(p.sample.D);
  return {A,B,D,low:Math.min(A,B,D),high:Math.max(A,B,D)};
}
function probability(z){return fmt(z.low*100,1)+'–'+fmt(z.high*100,1)+'%';}
const states={no_series:'缺少 21–60 天的标准挂牌合约。',old:'行情不在最新有效时段，暂停选约。',missing:'价格、趋势或波动率样本不足。',
  offline:'OCC 网络连接失败，保留价格图。',busy:'已有多只标的正在核验，请稍后重试。',
  occ_timeout:'OCC 挂牌查询超时，未使用过期合约。',occ_cooldown:'OCC 暂时限制访问，外部查询暂停 15 分钟。有效缓存仍可使用。',
  occ_format:'OCC 返回的标的或合约格式未通过校验。',local_timeout:'本机研究台未能返回结果，请检查服务并重新核验。',
  changed:'行情或方案已更新，重新核验后再查看。',
  history:'日线缺失、过期或与当前行情不一致，无法核实历史分布。',conflict:'技术与公司直接研究有分歧，暂不选约。',
  bad_quote:'本地报价文件无效或已过期，暂停选约。',quote_gate:'报价时间、价差、挂量或净价未通过筛选。',
  liquidity:'合约持仓量、风险或目标区间不满足条件。',invalid:'合约数据未通过校验。',
  bad_profile:'期权筛选规则有误。请打开 Research / Configure-Options.cmd 核对。',needs_quote:'设置要求本地买卖盘，目前无可核对的报价文件。',
  profile:'本次没有同时满足方向、风险预算和所选结构的合约。'};
function conflictText(x){
  const tech=({1:'偏强',0:'中性','-1':'偏弱'})[x.technicalSide];
  const dir=x.disagreements?.company;
  if(!tech||!['偏强','偏弱'].includes(dir))return '研究版本已变化，请重新核验。';
  return '技术'+tech+'，公司研究'+dir+'。先核对公司直接证据与反证。行业分歧只影响排序。'+
    (x.occStatus==='ok'?'合约查询成功。':(states[x.occStatus]||''));
}
function relativeText(x){
  if(!x?.windows?.length)return '';
  return x.windows.map(w=>{
    const n=w.sector?.edge;
    return w.n+' 日'+(!available(n)?'样本不足':n===0?'持平':(n>0?'跑赢 ':'跑输 ')+fmt(Math.abs(n))+' 个百分点');
  }).join('　');
}
function stateText(x){
  return x?.state==='conflict'?conflictText(x):states[x?.state]||states.offline;
}
const kinds={
  CALL:'+',CDS:'+',PCS:'+',CBACK:'+',STRAP:'+',CBW:'+',CBF:'+0',CCO:'+0',
  PUT:'-',PDS:'-',CCS:'-',PBACK:'-',STRIP:'-',PBW:'-',PBF:'-0',PCO:'-0',
  IF:'0',IC:'0',RIF:'0',RIC:'0',STRADDLE:'0',STRANGLE:'0',GUTS:'0',SCBF:'0',SPBF:'0',SCCO:'0',SPCO:'0'
};
function valid(p,side){
  if(!p||!Number.isInteger(p.side)||Math.abs(p.side)>1||p.side!==side||
     !Object.hasOwn(kinds,p.kind)||!kinds[p.kind].includes(side>0?'+':side<0?'-':'0')||
     p.credit!==['PCS','CCS','IF','IC','SCCO','SPCO','SCBF','SPBF'].includes(p.kind)||
     p.simple!==['CALL','PUT','CDS','PDS','CCS','PCS','STRADDLE','STRANGLE','GUTS'].includes(p.kind)||
     (p.budget!=null&&(!available(p.budget)||p.budget<1||100*(p.limit-p.low)+p.fee>p.budget+1e-5))||
     !/^[a-f0-9]{16}$/.test(p.id)||typeof p.label!=='string'||
     !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(p.expiry)||!Number.isInteger(p.days)||p.days<21||p.days>60||
     (Date.parse(p.expiry)-Date.parse(p.asOf))/86400000!==p.days||
     ![p.low,p.premium,p.limit,p.fee,p.sd].every(available)||p.sd<=0||p.fee<0||
     p.premium>p.limit+1e-7||p.credit!==(p.limit<0)||p.credit!==(p.premium<0)||
     !Array.isArray(p.legs)||p.legs.length<1||p.legs.length>4||
     !p.legs.every(l=>['C','P'].includes(l.right)&&[1,2,-1,-2].includes(l.qty)&&
       available(l.strike)&&l.strike>0&&l.strike<1e6&&Number.isInteger(l.oi)&&l.oi>=20*Math.abs(l.qty))||
     !['B','D'].every(k=>Array.isArray(p.sample?.[k])&&p.sample[k].length>=252&&p.sample[k].length<=1260&&p.sample[k].every(v=>available(v)&&v>-1)))return false;
  const slope=p.legs.reduce((v,l)=>v+(l.right==='C'?l.qty:0),0);
  if(new Set(p.legs.map(l=>l.right+l.strike)).size!==p.legs.length)return false;
  if(p.simple){
    const [a,b]=p.legs;
    if(p.legs.some(l=>Math.abs(l.qty)!==1))return false;
    if(['CALL','PUT'].includes(p.kind)){
      if(b||a.right!==p.kind[0]||a.qty!==1)return false;
    }else if(!b)return false;
    else if(side){
      if(a.right!==p.kind[0]||b.right!==a.right||a.qty!==(p.credit?-1:1)||b.qty!==-a.qty||
        (b.strike-a.strike)*side*a.qty<=0)return false;
    }else if(a.qty!==1||b.qty!==1||a.right===b.right)return false;
    else if(Math.sign((a.strike-b.strike)*(a.right==='C'?1:-1))!==({STRADDLE:0,STRANGLE:1,GUTS:-1})[p.kind])return false;
  }
  const k=[0,...p.legs.map(l=>l.strike)].map(x=>payout(p,x));
  return slope>=0&&Math.abs(Math.min(...k)-p.low)<1e-6&&
    (slope>0?p.high===null:available(p.high)&&Math.abs(p.high-Math.max(...k))<1e-6)&&
    !!calc(p,p.premium,1,p.fee);
}
function metric(k,v,cls=''){
  const d=el('div','ct-metric');d.append(el('span','',k),el('strong',cls,v));return d;
}
// European, constant-volatility scenario at zero carry. Spot and volatility
// come from this dated board. There is no execution, quote or fitted IV here.
function ncdf(z){
  if(z<=-8)return 0;
  if(z>=8)return 1;
  const a=Math.abs(z),q=1/(1+.2316419*a);
  const small=Math.exp(-.5*a*a)*.3989422804014327*q*
    (.319381530+q*(-.356563782+q*(1.781477937+q*(-1.821255978+q*1.330274429))));
  return z>0?1-small:small;
}
function model(pair,s,days,hv){
  if(![s,hv,days].every(available)||s<0||hv<0||days<0)return NaN;
  const sd=hv*.01*Math.sqrt(days/365);
  if(sd<1e-9||s<=1e-8)return payout(pair,s);
  const v=pair.legs.reduce((value,{right,strike:k,qty})=>{
    const side=right==='C'?1:-1,d=Math.log(s/k)/sd+.5*sd;
    return value+qty*side*(s*ncdf(side*d)-k*ncdf(side*(d-sd)));
  },0);
  return Math.min(pair.high??Infinity,Math.max(pair.low,v));
}
function topography(host,pair,debit,fees,quote,hv){
  const days=pair.days;
  if(![days,quote,hv].every(x=>available(x)&&x>0))return;
  const outlay=debit+fees*.01,width=Math.max(.01,outlay-pair.low);
  const strikes=pair.legs.map(l=>l.strike),lo=Math.min(...strikes),hi=Math.max(...strikes);
  const pad=Math.max(.35*(hi-lo),Math.min(.30*quote,Math.max(.025*quote,1.15*quote*hv*.01*Math.sqrt(days/365))));

  const low=Math.max(quote*.01,Math.min(quote,lo)-pad);
  const high=Math.max(quote,hi)+pad,range=high-low;
  const left=53,top=6,W=360,H=124,end=left+W,bottom=top+H;
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const pos=v=>top+H*(high-v)/range;
  const expiry=Date.parse(pair.expiry+'T00:00:00Z');
  const day=d=>new Date(expiry-d*86400000).toISOString().slice(5,10);
  const header=el('div','ct-contour-top'), caption=el('b','','盈亏等高线'), vol=el('select','');
  vol.setAttribute('aria-label','波动率情景');
  for(const [v,name] of [[1,'HV20 基准'],[.75,'波动下降 25%'],[1.25,'波动上升 25%']]){
    const o=el('option','',name+' · '+fmt(hv*v,1)+'%');o.value=String(v);vol.append(o);
  }
  header.append(caption,vol);
  const graph=svg('svg',{viewBox:'0 0 422 151',class:'ct-topo',tabindex:0,role:'img',
    'aria-label':'标的股价与日期的每组美元净盈亏，白线为理论回本线。左右键改变日期，上下键改变股价。'});
  const readout=el('div','ct-coordinate');
  host.append(header,graph,readout);
  let d=0,s=quote,volatility=hv;
  const dot=svg('circle',{r:3.6,fill:'#ffffff',stroke:'#071613','stroke-width':1.5});
  function redraw(){
    volatility=Number(vol.value)*hv;
    graph.replaceChildren(svg('rect',{x:left,y:top,width:W,height:H,fill:'#203333'}));
    // A multi-leg payoff can cross zero more than once. Group rectangular
    // colour bands into paths and follow every crossing separately.
    const L=96,R=84,fills=new Map();
    let prior=[],line='';
    for(let j=0;j<L;j++){
      const time=days*(1-j/(L-1)),x=left+j*W/L,roots=[];
      let prev=model(pair,high,time,volatility)-outlay,band=null,start=0;
      const paint=r=>{
        const shape='M'+x.toFixed(2)+' '+(top+H*start/R).toFixed(2)+'h'+(W/L+.15).toFixed(2)+'v'+(H*(r-start)/R+.12).toFixed(2)+'h-'+(W/L+.15).toFixed(2)+'Z';
        fills.set(band,(fills.get(band)||'')+shape);
      };
      for(let r=0;r<R;r++){
        const cur=model(pair,high-range*(r+1)/R,time,volatility)-outlay;
        const value=Math.floor(10*clamp((cur+prev)/2/width,-1,1));
        if(band!==value){if(band!=null)paint(r);band=value;start=r;}
        if((cur>1e-9)!==(prev>1e-9))roots.push(top+H*(r+clamp(Math.abs(prev/(prev-cur)),0,1))/R);
        prev=cur;
      }
      paint(R);
      if(roots.length===prior.length)roots.forEach((y,i)=>{
        if(Math.abs(y-prior[i])<H/4)line+='M'+(x-W/L/2).toFixed(2)+' '+prior[i].toFixed(2)+' L'+(x+W/L/2).toFixed(2)+' '+y.toFixed(2);
      });
      prior=roots;
    }
    for(const [k,path] of fills){
      const end=k>=0?[10,165,119]:[195,56,83];
      const weight=Math.min(1,.17+Math.abs(k+.5)*.123);
      const color='rgb('+[26,43,49].map((a,i)=>Math.round(a+(end[i]-a)*weight)).join(',')+')';
      graph.append(svg('path',{d:path,fill:color}));
    }
    if(line)graph.append(svg('path',{d:line,fill:'none',stroke:'#f6fff7','stroke-width':1.65,class:'ct-break'}));
    let lastLabel=-1000;
    for(const value of [high,hi,lo,low]){
      const y=pos(value);
      if(value===hi||value===lo)graph.append(svg('path',{d:'M'+left+' '+y+' H'+end,stroke:'#d2dcd9','stroke-width':.7,'stroke-dasharray':'2 4',opacity:.65}));
      if(y-lastLabel<12)continue;
      lastLabel=y;
      graph.append(svg('text',{x:left-6,y:clamp(y+3.5,11,bottom+1),fill:'#c5dacf','font-size':10,'text-anchor':'end'},
        value>=10000?value.toPrecision(5):value>=1?fmt(value):fmt(value,3)));
    }
    const y=pos(quote);
    graph.append(svg('path',{d:'M'+left+' '+y+' H'+end,stroke:'#ffe087','stroke-width':1.2,'stroke-dasharray':'6 4'}));
    for(let j=0;j<=4;j++){
      const x=left+W*j/4,leftD=Math.round(days*(1-j/4));
      if(j&&j<4)graph.append(svg('path',{d:'M'+x+' '+top+' V'+bottom,stroke:'#d9eee5',opacity:.17}));
      graph.append(svg('text',{x,y:144,fill:'#b9d3ca','font-size':10,'text-anchor':j===0?'start':j===4?'end':'middle'},(j===4?'到期 ':'')+day(leftD)));
    }
    graph.append(dot);update();
  }
  function update(){
    const result=100*(model(pair,s,d,volatility)-debit)-fees;
    dot.setAttribute('cx',left+W*(days-d)/days);dot.setAttribute('cy',pos(s));
    readout.replaceChildren(el('span','',day(d)+' · 股价 '+price(s)),
      el('strong',result>=0?'ct-pos':'ct-neg',(d?'理论 ':'到期 ')+(result>0?'+':'')+fmt(result)+' 美元'));
    graph.setAttribute('aria-description',readout.textContent);
  }
  function pointer(e){
    const b=graph.getBoundingClientRect();
    d=Math.round(days*(1-clamp(((e.clientX-b.left)*422/b.width-left)/W,0,1)));
    s=high-range*clamp(((e.clientY-b.top)*151/b.height-top)/H,0,1);update();
  }
  graph.addEventListener('pointermove',pointer);
  graph.addEventListener('pointerdown',pointer);
  graph.addEventListener('keydown',e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();const step=width/20;
    d=clamp(d+(e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:0),0,days);
    s=clamp(s+(e.key==='ArrowUp'?step:e.key==='ArrowDown'?-step:0),low,high);
    if(e.key==='End')d=0;
    if(e.key==='Home'){d=days;s=quote;}
    update();
  });
  vol.addEventListener('change',redraw);redraw();
  const note=pair.high!=null&&outlay>=pair.high?'费用过高，未显示回本线':'白线回本';
  host.append(el('div','ct-small',note+' · 黄虚线为参考价 · 绿盈红亏 · 每组美元'),
    el('div','ct-small','到期前按欧式模型估算，利率和股息设为 0，采用历史波动情景，未计提前行权或滑点。'));
}

function sensitivity(root,p,quote,hv,onCost=()=>{}){
  const fields=el('div','ct-fields'),input=el('input',''),fee=el('input',''),notice=el('p','ct-sub');
  for(const [item,text,placeholder] of [[input,intent(p)+' / 股',Math.abs(p.premium)],[fee,'每组总费用',p.fee]]){
    const field=el('label','',text);
    item.type='text';item.inputMode='decimal';item.maxLength=10;item.autocomplete='off';
    item.setAttribute('aria-label',text);item.placeholder=String(placeholder);field.append(item);fields.append(field);
  }
  const stats=el('div','ct-numbers'),surface=el('div','ct-surface');
  stats.setAttribute('aria-live','polite');
  const read=(node,otherwise)=>node.value.trim()===''?otherwise:
    /^(?:[0-9]+(?:[.][0-9]{0,4})?|[.][0-9]{1,4})$/.test(node.value.trim())?Number(node.value):NaN;
  function render(){
    const d=read(input,Math.abs(p.premium))*(p.credit?-1:1),f=read(fee,p.fee);
    const data=calc(p,d,quote,f);
    stats.replaceChildren();surface.replaceChildren();
    const example=!input.value.trim();
    onCost({data,net:d,fee:f,example});
    notice.className='ct-sub ct-attn';
    if(!data){notice.textContent='请输入正数净价和非负费用，净价需符合组合的到期边界。';return;}
    const z=chance(p,quote,data.net);
    notice.textContent=(!data.acceptable?'成本超出门槛，先等。':example?(p.quote?'报价快照。':'按门槛试算。'):'手填价未核验。')+
      '到期盈利情景 '+probability(z)+'，真实交易胜率未知。';
    stats.append(metric('每组最多亏损',price(data.loss),'ct-neg'),
      metric('到期回本价',data.roots.length?data.roots.map(n=>fmt(n)).join(' / '):'无盈利区间'),
      metric('每组最高净盈亏',data.gain===null?'不封顶':price(data.gain),data.gain===null||data.gain>0?'ct-pos':'ct-neg'));
    topography(surface,p,d,f,quote,hv);
    const more=el('details','ct-reason'),grid=el('table','ct-table');
    more.append(el('summary','','到期情景表 · 每组美元'),grid);
    const header=el('tr','');grid.append(header);header.append(el('th','',intent(p)+' ↓'));
    const prices=[-.1,-.05,0,.05,.1].map(r=>quote*(1+r));
    for(const x of prices)header.append(el('th','',fmt(x)));
    for(const k of [.9,1,1.1]){
      const tr=el('tr',k===1?'ct-active':'');tr.append(el('th','',fmt(Math.abs(d*k),3)));
      for(const x of prices){
        const v=calc(p,d*k,x,f)?.pnl;
        tr.append(el('td',v>0?'ct-pos':v<0?'ct-neg':'',fmt(v)));
      }
      grid.append(tr);
    }
    surface.append(more);
  }
  input.addEventListener('input',render);fee.addEventListener('input',render);
  root.append(fields,notice,stats,surface);render();
}

window.CygnusTerrain=Object.freeze({trend,strengthText,adjustment,stateText,mini,calc,label,model,chart,chance,payout,breaks,planText,legText,intent,probability,valid,states,sensitivity,topography});
})();
