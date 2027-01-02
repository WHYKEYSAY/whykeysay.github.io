/* Research only. USD per standard 100-share contract. Signed basis = cash
   paid (+), credit (-). Never reads an account, stores inputs or routes orders. */
(function(root,build){
  'use strict';
  const api=Object.freeze(build());
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CygnusFunding=api;
})(typeof window==='object'?window:globalThis,function(){
'use strict';
const LOT=100,finite=Number.isFinite,nonneg=v=>finite(v)&&v>=0&&v<1e6,
      positive=v=>nonneg(v)&&v>0,integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const cash=x=>Math.sign(x)*Math.round(Math.abs(x)*100+1e-7)/100;
const split=x=>{const first=cash(x/2);return [first,cash(x-first)];};
const contracts=p=>p.legs.reduce((n,l)=>n+Math.abs(l.qty),0);
const validLeg=l=>l&&['C','P'].includes(l.right)&&positive(l.strike)&&integer(Math.abs(l.qty),1,8);
function bounds(legs){
  if(!Array.isArray(legs)||!legs.length||legs.length>4||!legs.every(validLeg))return null;
  const value=s=>legs.reduce((n,l)=>n+l.qty*Math.max(0,(s-l.strike)*(l.right==='C'?1:-1)),0);
  const slope=legs.reduce((n,l)=>n+(l.right==='C'?l.qty:0),0);
  const nodes=[value(0),...legs.map(l=>value(l.strike))];
  return slope<0?null:{low:Math.min(...nodes),high:slope>0?null:Math.max(...nodes)};
}
function risk(p,q,basis){
  const floor=cash(p.low*LOT*q-basis),ceiling=p.high==null?null:cash(p.high*LOT*q-basis);
  return {floor,ceiling,loss:Math.max(0,-floor)};
}
function opening(p,q,net,fees){
  if(!p||!integer(q,1,999)||!nonneg(fees)||!finite(net)||!positive(Math.abs(net))||p.credit!==(net<0)||
     !finite(p.low)||net<=p.low+1e-9||!(p.high===null||(finite(p.high)&&net<p.high-1e-9))||
     !Array.isArray(p.legs)||!p.legs.length||p.legs.length>4||!p.legs.every(validLeg)||
     (p.management?.multiplier!=null&&p.management.multiplier!==LOT))return null;
  const gross=cash(q*LOT*net),[enter,leave]=split(cash(q*fees));
  const out=cash(gross+enter),basis=cash(out+leave);
  return {q,net,fees,gross,enter,leave,out,basis,...risk(p,q,basis)};
}
function stock(p,q,s,held=0){
  if(!integer(q,1,999)||!nonneg(s)||!integer(held,0,1e8)||!p.legs.every(validLeg))return null;
  let buy=0,sell=0,paid=0,received=0;
  const legs=p.legs.map(l=>{
    const take=(l.qty>0)===(l.right==='C'),units=LOT*q*Math.abs(l.qty);
    const money=cash(units*l.strike);
    if(take){buy+=units;paid+=money;}else{sell+=units;received+=money;}
    const itm=(l.right==='C'?s-l.strike:l.strike-s);
    return {...l,take,units,money,itm};
  });
  const shortage=Math.max(0,sell-held);
  return {legs,buy,sell,paid:cash(paid),received:cash(received),lot:cash(LOT*s),
          shortage,cover:cash(shortage*s),all:cash(s*sell)};
}
function closeShort(p,open,index,ask){
  const l=p.legs[index];
  if(!open||!l||l.qty>=0||!positive(ask))return null;
  const n=open.q*Math.abs(l.qty),gross=cash(LOT*n*ask);
  const fee=cash(open.leave*Math.abs(l.qty)/contracts(p));
  return {n,gross,fee,out:cash(gross+fee)};
}
// Old value is proceeds if positive. New net is a debit if positive.
// Credit structures conventionally have negative values for both numbers.
function roll(p,open,oldValue,newNet,newFee){
  if(!open||!finite(oldValue)||!finite(newNet)||!nonneg(Math.abs(oldValue))||!nonneg(Math.abs(newNet))||!nonneg(newFee))return null;
  const q=open.q,oldGross=cash(LOT*q*oldValue),newGross=cash(LOT*q*newNet);
  const [enter,leave]=split(cash(q*newFee));
  const oldOut=cash(open.leave-oldGross),newOut=cash(newGross+enter);
  const extra=cash(oldOut+newOut),realized=cash(oldGross-open.basis);
  const basis=cash(open.out+extra+leave),newBasis=cash(newOut+leave);
  return {q,oldGross,newGross,enter,leave,oldOut,newOut,extra,realized,newBasis,basis,
          grossNeed:cash(Math.max(0,oldOut)+Math.max(0,newOut)),
          fresh:risk(p,q,newBasis),...risk(p,q,basis)};
}
function single(p){
  const l=p.legs[0];
  return p.legs.length===1&&l.qty===1&&((p.kind==='CALL'&&l.right==='C')||(p.kind==='PUT'&&l.right==='P'));
}
function direction(p,k){
  return single(p)&&positive(k)&&(p.kind==='CALL'?k>p.legs[0].strike:k<p.legs[0].strike);
}
function addShort(p,open,k,bid,fees,ask=null){
  if(!open||!direction(p,k)||!positive(bid)||!nonneg(fees)||p.management?.canAdd===false)return null;
  const q=open.q,a=p.legs[0].strike,sign=p.kind==='CALL'?1:-1;
  const gross=cash(LOT*q*bid),[enter,leave]=split(cash(q*fees));
  const received=cash(gross-enter),basis=cash(open.basis-received+leave);
  const cap=cash(LOT*q*Math.abs(k-a)),floor=cash(-basis),ceiling=cash(cap-basis);
  const be=basis>=0&&basis<=cap?a+sign*basis/(LOT*q):null;
  const offset=(open.basis+enter+leave)/(LOT*q);
  const repurchase=positive(ask)?cash(LOT*q*ask+leave):null;
  return {gross,enter,leave,received,basis,cap,be,offset,floor,ceiling,
          loss:Math.max(0,-floor),repurchase,remaining:repurchase==null?null:cash(open.basis-received+repurchase)};
}
const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2});
const money=n=>finite(n)?fmt.format(cash(n)||0):'待填价';
const flow=n=>finite(n)?(n>0?'需付 ':n<0?'净收 ':'收支持平 ')+money(Math.abs(n)):'待填价';
const signed=n=>finite(n)?(n>0?'+':'')+money(n):'待填价';
const unit=n=>finite(n)?String(Number(n.toFixed(4))):'—';
function read(str,alt=null,whole=false){
  const t=String(str).trim();
  if(!t)return alt;
  if(!(whole?/^[0-9]+$/:/^(?:\d+\.?\d{0,4}|\.\d{1,4})$/).test(t))return NaN;
  return Number(t);
}
const tag=(name,css,text)=>{
  const n=document.createElement(name);if(css)n.className=css;if(text!=null)n.textContent=text;return n;
};
function block(css,...items){const n=tag('div',css);n.append(...items);return n;}
const note=(text,css='')=>tag('p','cf-note '+css,text);
const labelLeg=l=>unit(l.strike)+(l.right==='C'?' Call':' Put');
const card=(k,v,c='')=>block('cf-stat',tag('small','',k),tag('b',c,v));
const grid=(...items)=>block('cf-grid',...items);
function pair(k,v,c=''){
  return block('cf-pair',tag('span','',k),tag('b',c,v));
}
function action(text,fn){
  const b=tag('button','cf-btn',text);b.type='button';b.addEventListener('click',fn);return b;
}
function field(parent,id,text,defaultValue='',type='decimal'){
  const wrap=tag('label','cf-field',text),n=tag('input','');
  n.dataset.cf=id;n.type='text';n.inputMode=type;n.autocomplete='off';n.maxLength=14;
  n.setAttribute('aria-label',text);n.placeholder=String(defaultValue);wrap.append(n);parent.append(wrap);return n;
}
function select(parent,id,text,values){
  const wrap=tag('label','cf-field',text),sel=tag('select','');sel.dataset.cf=id;
  for(const [value,title] of values){const n=tag('option','',title);n.value=value;sel.append(n);}
  wrap.append(sel);parent.append(wrap);return sel;
}
function fold(root,title,mark,expanded=false){
  const d=tag('details','cf-fold'),summary=tag('summary','');
  summary.append(tag('span','',title),mark);
  d.append(summary);d.open=expanded;root.append(d);return d;
}
function ref(text,href){
  const a=tag('a','',text+' ↗');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function day(t){
  if(typeof t!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(t))return null;
  const a=Date.parse(t+'T00:00:00Z');
  return finite(a)&&new Date(a).toISOString().slice(0,10)===t?a/86400000:null;
}
function usable(s,q){
  return !!s&&integer(s.size,q,1e9)&&finite(s.at)&&finite(s.last)&&s.last>=s.at&&s.last-s.at<=60&&
    finite(s.open)&&finite(s.close)&&s.close<=s.open+1e-8;
}
function shownAt(at){
  return new Date(at*1000).toLocaleString('sv-SE',{timeZone:'America/New_York',hour12:false}).slice(0,19)+' ET';
}
function inline(p,spot,values){
  const o=values?.data&&opening(p,1,values.net,values.fee);
  return !o?'净价或费用待核对。':'开仓 '+flow(o.out)+' · 100 股市值 '+money(spot*LOT)+' · 核验页可算移仓'+(single(p)?'和加腿':'与交割');
}

function mount(root,p,spot,opt={}){
  root.replaceChildren();root.hidden=!p;
  if(!p)return;
  const m=p.management||{},archive=!!opt.archive,T=opt.terrain||window.CygnusTerrain;
  const range=bounds(p.legs);
  if(!range||!positive(spot)||day(p.expiry)==null||Math.abs(p.low-range.low)>1e-6||
     (p.high==null?range.high!==null:range.high==null||Math.abs(range.high-p.high)>1e-6)||
     (m.multiplier!=null&&m.multiplier!==LOT)){
    root.append(note('合约乘数或损益边界待核对，暂停资金试算。','cf-warn'));return;
  }
  const box=block('cf-box'),quote=tag('span','cf-badge'),head=block('cf-head',tag('h2','','资金与后续操作'),quote);
  const chips=block('cf-legs',tag('b','',p.expiry+' · '+p.kind));
  for(const l of p.legs)chips.append(tag('span',l.qty>0?'cf-buy':'cf-sell',(l.qty>0?'买 ': '卖 ')+Math.abs(l.qty)+' × '+labelLeg(l)));
  const fields=block('cf-fields cf-top');
  const qty=field(fields,'quantity','组合数量（组）','1','numeric');qty.value='1';
  const px=field(fields,'price',(p.credit?'开仓净收':'开仓净付')+' / 股',unit(Math.abs(p.premium)));
  const fee=field(fields,'fee','来回费用 / 组',unit(p.fee));
  const top=block('cf-overview');top.setAttribute('aria-live','polite');
  const feesNote=note('美元试算，每张标准合约按 100 股。来回费用各半计入开仓和平仓。仅改本页测算，不改委托数量或复盘记录。');
  if(archive)feesNote.textContent='历史情景 · 美元，每张按 100 股。来回费用各半计入开仓和平仓。输入只用于试算，不改原始记录。';
  const what=block('cf-fields cf-what');
  const sInput=field(what,'spot','情景股价 / 股',unit(spot));
  const held=field(what,'shares','已有可交付股数','0','numeric');
  const duration=integer(p.days,1,3660)?p.days:null;
  const canEstimate=duration!=null&&positive(opt.hv)&&typeof T?.model==='function';
  const advance=canEstimate?field(what,'wait','几天后操作（0–'+(duration-1)+'）','0','numeric'):null;
  const hint=note(''),notice=note('','cf-warn');notice.hidden=true;
  const notes=block('cf-notes',note('各项是不同时间和情景的现金需求，请勿直接相加。实际购买力、保证金、借股和交割费用须由券商核实。'),
     note('短腿可能提前被指派。长腿不保证自动抵消，资金不足时券商可能提前平仓或不予行权。'),
     block('cf-refs',ref('OIC 指派说明','https://www.optionseducation.org/news/trading-options-understanding-assignment'),
        ref('IBKR 到期风险','https://www.interactivebrokers.com/support/faq/content/happens-if-am-unable-meet-37138025')));
  root.append(box);box.append(head,chips,fields,top,feesNote,notice,what,hint);
  const stages=block('cf-stages');box.append(stages,notes);
  let linked=null;
  // Keep the chart's two original inputs and the cash view synchronized.
  // Input events do not rebuild the planner, reset focus or touch broker drafts.
  function update(v){
    linked=v;
    if(opt.surface){
      const [x,y]=opt.surface.querySelectorAll('.ct-fields input');
      if(x&&y){if(px.value!==x.value)px.value=x.value;if(fee.value!==y.value)fee.value=y.value;}
    }
    paint();
  }
  function numbers(){
    if(opt.surface&&linked)return linked;
    const net=read(px.value,Math.abs(p.premium))*(p.credit?-1:1);
    return {data:true,net,fee:read(fee.value,p.fee),example:!px.value.trim()};
  }
  function propagate(e){
    if(!opt.surface||(e.target!==px&&e.target!==fee))return false;
    const f=opt.surface.querySelectorAll('.ct-fields input')[e.target===px?0:1];
    if(!f)return false;
    f.value=e.target.value;f.dispatchEvent(new Event('input'));return true;
  }
  const tasks=[];
  const paint=()=>{
    const v=numbers(),q=read(qty.value,1,true),s=read(sInput.value,spot),h=read(held.value,0,true);
    const o=v.data&&opening(p,q,v.net,v.fee),st=stock(p,q,s,h),dt=advance?read(advance.value,0,true):0;
    const remaining=canEstimate&&integer(dt,0,duration-1)?duration-dt:null;
    quote.textContent=(archive?'历史 · ':'')+(v.example?(p.quote?'报价快照':'按门槛试算'):'手填净价')+' · USD';
    top.replaceChildren();
    if(!o)top.append(note('请填 1–999 个整数组、符合合约边界的正数净价和非负费用。','cf-warn'));
    else{
      const out=grid(card(o.out<0?'开仓净收':'开仓需付',money(Math.abs(o.out)),o.out<0?'cf-good':'cf-cash'),
         card('整组到期最多亏',money(o.loss),'cf-loss'),card('按情景价买 100 股',nonneg(s)?money(LOT*s):'待核价',''));
      top.append(out,note(q+' 组 × '+contracts(p)+' 张 × 100 股。'+(o.gross<0?'权利金收入 ':'权利金支出 ')+money(Math.abs(o.gross))+
           '，开仓费 '+money(o.enter)+'，另留平仓费 '+money(o.leave)+'。'+(p.credit?'卖出收款仍可能占用保证金。':'')));
      if(o.ceiling!=null&&o.ceiling<=0)top.append(note('扣除费用后已没有到期盈利区间。','cf-warn'));
      if(positive(p.budget)&&o.loss>p.budget+1e-6)top.append(note('总风险高于筛选时的单组上限 '+money(p.budget)+'，请核对数量。','cf-warn'));
      const snapshot=m.current;
      if(v.example&&p.quote&&snapshot&&!usable(snapshot,q))top.append(note('报价数量不足或时点待核，此处仅按原价倍数试算。','cf-warn'));
    }
    hint.textContent=!st?'股价需为非负数字，持股需为非负整数。':(canEstimate&&!remaining?'操作天数须在旧合约到期前。':
      '参考股价 '+money(spot)+'。'+(canEstimate?'未填后续报价时，用 HV20 '+unit(Math.round(opt.hv*10)/10)+'% 试算，假设波动率不变、零利率、无分红、欧式行权。':'未提供后续报价的项目需手填。'));
    hint.className='cf-note'+(!st||canEstimate&&!remaining?' cf-warn':'');
    const estimate=(pair,extra=0)=>{
      if(!st||!remaining)return null;
      const value=T.model(pair,s,remaining+extra,opt.hv);
      return finite(value)?Math.round(value*100)/100:null;
    };
    const snapshot=x=>!archive&&dt===0&&!sInput.value.trim()&&usable(x,q)&&!notice.textContent?x:null;
    for(const run of tasks)run({o,q,st,s,h,remaining,dt,estimate,snapshot});
  };
  const mark=()=>tag('b','cf-sum');
  function planStock(){
    const m1=mark(),d=fold(stages,'行权、指派与买回股票',m1),rows=block('cf-result');
    d.append(rows,note('按每条腿分别发生列出，未假设另一条同时交割。交付不足可能形成空股，按情景价补足的成本会随股价变化。仅平仓期权无需先买股票。'));
    tasks.push(({st,s,h})=>{
      rows.replaceChildren();m1.textContent='';
      if(!st){rows.append(note('请先核对数量、股价和可交付股数。'));return;}
      if(st.buy&&st.sell)m1.textContent='接股 '+money(st.paid)+' · 补股 '+money(st.cover);
      else m1.textContent=st.buy?'买入 '+st.buy+' 股 '+money(st.paid):'补 '+st.shortage+' 股 '+money(st.cover);
      for(const l of st.legs){
        const action=(l.qty>0?'行权':'被指派')+(l.take?'买入':'交付');
        const state=Math.abs(l.itm)<.005?'贴近行权价':l.itm>0?'价内':'价外';
        rows.append(pair(labelLeg(l)+' · '+state+' · '+action+' '+l.units+' 股',(l.take?'支付 ':'收到 ')+money(l.money),l.take?'cf-cash':''));
      }
      if(st.sell){
        rows.append(pair('需交付 '+st.sell+' 股，已有 '+h+' 股，缺 '+st.shortage+' 股','补足需 '+money(st.cover),'cf-cash'));
        if(st.sell!==LOT||h)rows.append(pair('若从零买回全部 '+st.sell+' 股',money(st.all)));
      }
      rows.append(note('按 '+money(s)+' / 股估算补股。接股按行权价付款，备款单列。价内状态仅反映这个股价情景。'));
    });
  }
  function planClose(){
    const shorts=p.legs.map((l,i)=>[l,i]).filter(([l])=>l.qty<0);if(!shorts.length)return;
    const label=mark(),d=fold(stages,'单独买回卖出的期权',label);
    d.append(note('先核对整组挂单和剩余敞口。这里仅算买回空头期权的花费，实际成交价需核对 Ask。'));
    const inputs=shorts.map(([l,i])=>{
      const a=block('cf-fields'),r=block('cf-result'),x=field(a,'ask'+i,labelLeg(l)+' · 买回 Ask / 股','手填或试算');
      const source=(m.buybacks||[]).find(n=>n.right===l.right&&n.strike===l.strike)?.snapshot;
      d.append(a,r);return {l,i,x,r,source};
    });
    d.append(note('费用按原平仓预留按张数分摊。拆腿可能改变保证金，原有组合止盈单也需要重新核对。'));
    tasks.push(({o,estimate,snapshot})=>{
      let total=0,missing=false,trial=false;
      for(const {l,i,x,r,source} of inputs){
        const snap=snapshot(source),model=estimate({legs:[{...l,qty:1}],low:0,high:l.right==='C'?null:l.strike});
        const ask=read(x.value,snap?.open??model);
        const a=closeShort(p,o,i,ask);r.replaceChildren();
        if(!a){missing=true;r.append(note('需要正数 Ask、可用数量和开仓价。'));continue;}
        total+=a.out;
        const why=x.value.trim()?'手填':snap?'快照 '+shownAt(snap.at):'理论估值';
        trial||=why==='理论估值';
        r.append(pair(why+' · '+a.n+' 张 × 100 × '+money(ask)+' ＋ 费 '+money(a.fee),'需付 '+money(a.out),'cf-cash'));
      }
      label.textContent=missing?'待核价':(trial?'估算 ':'合计 ')+money(total);
    });
  }

  function planRoll(){
    const sum=mark(),d=fold(stages,'整组移仓 · Roll',sum),a=block('cf-fields'),b=block('cf-fields');
    const oldDay=day(p.expiry);
    const dates=(m.roll||[]).filter(x=>day(x.expiry)!=null&&day(x.expiry)>oldDay&&x.oi>0);
    const list=dates.map(x=>[x.expiry,x.expiry+' · OI '+x.oi]);
    list.push(['other','手动日期 · 未核验']);
    const sel=select(a,'later','新到期日',list),custom=field(a,'date','手填到期日','YYYY-MM-DD');
    custom.type='date';custom.removeAttribute('inputmode');custom.min=new Date((oldDay+1)*86400000).toISOString().slice(0,10);
    const newFee=field(a,'nextFee','新组来回费用 / 组',unit(p.fee));
    const oldPrice=field(b,'old','平旧净价 / 股','手填或试算');
    const ways=positive(-p.low)&&p.high!==0; // some debit ratios can change sign
    const signs=(credit,close)=>[credit,-credit].map(sign=>[String(sign),(sign===1)===close?'收款':'付款']);
    const oldSign=ways?select(b,'oldSign','平旧方向',signs(p.credit?-1:1,true)):null;
    const nextPrice=field(b,'new','开新净价 / 股','手填或试算');
    const newSign=ways?select(b,'newSign','开新方向',signs(p.credit?-1:1,false)):null;
    const memo=note(''),r=block('cf-result');
    d.append(note('保留行权价、张数比例和方向，平掉旧组再开更晚的同组。原判断仍成立，但剩余时间不足时才比较。'),a,b,memo,r,
      note('平旧与开新若无法同时成交，请核对各自所需现金和购买力。累计风险按新组持有到期，包含已结算的旧组盈亏。'));
    // Changing contracts must never silently reuse a price for another expiry.
    function reset(){nextPrice.value='';if(newSign)newSign.value=p.credit?'-1':'1';}
    sel.addEventListener('change',reset);custom.addEventListener('input',reset);
    function price(x,sign,model,snap,qVal,close){
      const typed=!!x.value.trim(),value=typed?read(x.value):snap?Math.abs(qVal):Math.abs(model??NaN);
      const dir=sign?Number(sign.value):(p.credit?-1:1);
      const signed=typed?value*dir:snap?qVal:model;
      if(!typed&&sign&&finite(signed)&&signed!==0)sign.value=String(Math.sign(signed));
      const source=typed?'手填':snap?'快照 '+shownAt(snap.at):'理论价';
      const hint=signed==null?'待核价':source+' · '+flow(close?-signed:signed)+'/股';
      return {signed,hint,typed,model:!typed&&!snap&&finite(model)};
    }
    tasks.push(({o,estimate,snapshot})=>{
      sum.textContent='';r.replaceChildren();
      const manual=sel.value==='other',x=dates.find(z=>z.expiry===sel.value),later=manual?custom.value:sel.value,next=day(later);
      custom.parentNode.hidden=!manual;newFee.placeholder=unit(o?.fees??p.fee);
      const explanation=manual?'手填日期仅作假设，请核对挂牌和交易日。':'列出的远月均有同组挂牌记录。OI 为各腿按比例折算的最小未平仓量。';
      if(!o){memo.textContent='请先核对开仓输入。';return;}
      const current=snapshot(m.current),far=snapshot(x?.snapshot);
      const both=current&&far&&Math.max(current.last,far.last)-Math.min(current.at,far.at)<=60;
      const fee=read(newFee.value,o.fees),extra=next!=null&&next>oldDay&&next-oldDay<=1096?next-oldDay:null;
      const old=price(oldPrice,oldSign,estimate(p),both,current?.close,true);
      const newer=price(nextPrice,newSign,extra?estimate(p,extra):null,both,far?.open,false);
      memo.textContent=explanation;
      if(!oldSign)oldPrice.parentNode.firstChild.nodeValue=(p.credit?'平旧净付':'平旧净收')+' / 股';
      if(!newSign)nextPrice.parentNode.firstChild.nodeValue=(p.credit?'开新净收':'开新净付')+' / 股';
      if(!extra){
        sum.textContent='待填到期日';
        r.append(note((dates.length?'':'当前查到的合约中没有符合条件的更远月份。')+'填入晚于 '+p.expiry+' 且延长不超过三年的日期，或核对券商期权链。','cf-warn'));
        if(finite(old.signed))r.append(pair('仅平旧组 · '+old.hint,flow(cash(o.leave-LOT*o.q*old.signed))));
        return;
      }
      const z=roll(p,o,old.signed,newer.signed,fee);
      if(!z){
        sum.textContent='待核价';r.append(note('请核对两笔净价与新组费用。未填并且缺少估值时不会按零元计算。','cf-warn'));return;
      }
      const trial=old.model||newer.model||manual;
      sum.textContent=(trial?'试算 ':'')+flow(z.extra);
      r.append(pair('平旧 · '+old.hint,flow(z.oldOut)),pair('开新 · '+newer.hint,flow(z.newOut)),
        grid(card('本次移仓补款或回款',flow(z.extra),'cf-cash'),card('平旧盈亏试算',signed(z.realized),z.realized<0?'cf-loss':'cf-good'),
        card('累计最多亏',money(z.loss),'cf-loss')),
        pair('不抵扣当次收款，支出合计',money(z.grossNeed)),pair('新组自身最多亏',money(z.fresh.loss)),
        pair('含旧组，最终最高净盈亏',z.ceiling==null?'不封顶':signed(z.ceiling)),
        note('本次含平旧费 '+money(o.leave)+'、开新费 '+money(z.enter)+'。新组另留平仓费 '+money(z.leave)+'。'));
      if(trial)r.append(note('试算含假设日期或模型价。开仓门槛与模型价的差额不能计作实际盈利，未来成交金额未知。','cf-warn'));
      if(z.ceiling!=null&&z.ceiling<=0)r.append(note('即使新组合达到到期上限，累计也无法盈利。','cf-warn'));
      if([old.signed,newer.signed].some(v=>v<p.low-1e-8||p.high!=null&&v>p.high+1e-8)||newer.signed===0)
        r.append(note('存在零净价或超出到期边界的报价。请核对方向、流动性和能否成交。','cf-warn'));
    });
  }
  function planAdd(){
    if(!single(p))return;
    const call=p.kind==='CALL',shortType=call?'Call':'Put',long=p.legs[0],transform=call?'看涨价差 CDS':'看跌价差 PDS';
    const sum=mark(),d=fold(stages,'单腿加卖腿 → '+transform,sum);
    if(m.canAdd===false){
      sum.textContent='筛选范围外';
      d.append(note('当前仅查看所选结构。该价差不在筛选范围内。'));return;
    }
    const choices=(m.short||[]).filter(x=>x.expiry===p.expiry&&direction(p,x.strike)&&x.oi>0);
    const a=block('cf-fields'),b=block('cf-fields');
    const sel=select(a,'strike','同日卖出 '+shortType,[
      ...choices.map(x=>[String(x.strike),unit(x.strike)+' · OI '+x.oi]),['other','手动行权价 · 未核验']]);
    const custom=field(a,'manualStrike','卖腿行权价',(call?'高于 ':'低于 ')+unit(long.strike));
    const fees=field(a,'addFee','卖腿来回费用 / 组',unit(p.fee));
    const bid=field(b,'bid','加卖腿 Bid / 股','手填或试算');
    const ask=field(b,'laterAsk','日后买回 Ask / 股','选填，不沿用今天的价');
    const r=block('cf-result');
    d.append(note('已经买入 '+labelLeg(long)+' 后，若走势接近目标、愿意放弃更远的收益，可卖出同到期、等量的'+(call?'更高行权价 Call':'更低行权价 Put')+' 收回部分成本。'),
      a,b,r,note('只在原买腿仍完整持有时试算。若先卖掉原买腿，会留下未保护的卖腿。先核对已有挂单和价差权限。'),
      block('cf-refs',ref('OIC · '+transform,'https://www.optionseducation.org/strategies/all-strategies/'+(call?'bull-call-spread-debit-call-spread':'bear-put-spread'))));
    function reset(){bid.value='';ask.value='';}
    sel.addEventListener('change',reset);custom.addEventListener('input',reset);
    tasks.push(({o,s,h,st,estimate,snapshot})=>{
      r.replaceChildren();sum.textContent='';
      const manual=sel.value==='other',row=choices.find(x=>String(x.strike)===sel.value);
      custom.parentNode.hidden=!manual;fees.placeholder=unit(o?.fees??p.fee);
      const k=manual?read(custom.value):row?.strike;
      if(!o||!direction(p,k)){
        sum.textContent=!o?'先核对开仓款':'待填行权价';
        r.append(note(!o?'请核对开仓净价和组数。':(choices.length?'':'暂无同到期且符合条件的卖腿。')+'只允许'+(call?'高于 ':'低于 ')+unit(long.strike)+' 的同到期日 '+shortType+'。手填合约未核验。','cf-warn'));return;
      }
      const leg={right:long.right,qty:1,strike:k},snap=snapshot(row?.snapshot);
      const estimated=estimate({legs:[leg],low:0,high:call?null:k});
      const sell=read(bid.value,snap?.close??estimated),buy=read(ask.value),f=read(fees.value,o.fees);
      const z=addShort(p,o,k,sell,f,buy);
      r.append(pair('保留 '+o.q+' 张 '+labelLeg(long),'加卖 '+o.q+' 张 '+labelLeg(leg)),
        note(p.expiry+' 同日到期。'+(manual?'手填行权价尚未核实挂牌。':'卖腿按接近原目标价排序。OI 不能保证成交。')));
      if(!z){
        sum.textContent='待核价';r.append(note('请填正数卖价和非负费用。缺买价或理论价约为零时不估算收款。','cf-warn'));return;
      }
      const source=bid.value.trim()?'手填价':snap?'快照 '+shownAt(snap.at):'理论估值';
      sum.textContent=(bid.value.trim()||snap?'':'估算 ')+flow(-z.received);
      r.append(pair(source+' · '+unit(sell)+' / 股，开卖腿费 '+money(z.enter),flow(-z.received)),
        grid(card(z.basis<0?'全程净收入':'剩余总成本',money(Math.abs(z.basis)),'cf-cash'),
             card('到期最多亏',money(z.loss),'cf-loss'),card('到期最高净盈亏',signed(z.ceiling),z.ceiling>0?'cf-good':'cf-loss')),
        pair('到期回本价',z.be==null?'无单一回本点':money(z.be)),
        pair('覆盖原成本和全部费用的卖价','约 '+unit(Math.ceil(z.offset*10000-1e-7)/10000)+' / 股'),
        note('到期股价'+(call?'达到或超过 ':'达到或低于 ')+money(k)+' 后收益封顶。费用已包含卖腿平仓预留 '+money(z.leave)+'。'));
      if(z.floor>=0)r.append(note('按两笔输入价，到期最低净盈亏 '+signed(z.floor)+'。需先实际成交，两次价格可能来自不同时点。','cf-warn'));
      if(z.ceiling<=0)r.append(note('收益上限不足以覆盖累计成本。','cf-warn'));
      if(st){
        const n=LOT*o.q,delivery=call?Math.max(0,n-h):n;
        r.append(pair('卖腿被指派时'+(call?'需交付 ':'需买入 ')+n+' 股',call?'补 '+delivery+' 股需 '+money(delivery*s):'接股需 '+money(n*k)));
      }
      if(z.repurchase!=null){
        r.append(pair('仅买回这条卖腿，含费','需付 '+money(z.repurchase),'cf-cash'),
          pair('恢复单买 '+shortType+' 后累计收支',flow(z.remaining)));
      }else r.append(note(ask.value.trim()?'买回 Ask 须为正数。':'想解除收益上限，可填未来 Ask 查看买回卖腿和恢复单腿的成本。'));
    });
  }
  planAdd();planRoll();planStock();planClose();
  const refresh=e=>{if(!propagate(e))paint();};
  box.addEventListener('input',refresh);box.addEventListener('change',e=>{if(e.target.tagName==='SELECT')paint();});
  paint();
  return {update,expire(){
    notice.textContent='保留上次测算，资料已到复核时间，不能按当前报价使用。';notice.hidden=false;paint();
  }};
}
function archive(host,row){
  if(!row||!Array.isArray(row.legs))return;
  const legs=row.legs.map(([right,strike,qty])=>({right,strike,qty})),limits=bounds(legs);if(!limits)return;
  const p={...limits,legs,kind:row.kind,expiry:row.expiry,days:row.days,premium:row.basis,fee:row.fee,
    credit:row.basis<0,quote:row.pricing==='model'?null:{},management:row.management};
  const o=opening(p,1,p.premium,p.fee);if(!o)return;
  const details=tag('details','cf-archive'),area=block('cf-archive-wrap');
  details.append(tag('summary','','历史资金试算 · 开仓 '+flow(o.out)+' · 100 股 '+money(row.spot*LOT)),area);
  details.addEventListener('toggle',()=>{if(details.open&&!area.childElementCount)mount(area,p,row.spot,{archive:true,hv:row.hv});});
  host.append(details);
}
return {bounds,opening,stock,closeShort,roll,addShort,mount,inline,archive,day};
});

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
function chart(root,t,currency='USD'){
  const quotePrice=n=>currency==='CAD'&&available(n)?'C'+price(n):price(n);
  if(!finiteHistory(t)){
    root.append(el('p','ct-sub','价格历史不足，暂不画推演图。'));return;
  }
  const values=t.tail, l=7,r=359,top=9,bt=109,n=values.length;
  const all=values.concat([t.low,t.high]).filter(available);
  const lo=Math.min(...all),hi=Math.max(...all), pad=Math.max((hi-lo)*.12,hi*.001);
  const x=i=>l+(r-l)*i/(n-1), y=v=>top+(bt-top)*(hi+pad-v)/(hi-lo+2*pad);
  const figure=svg('svg',{class:'ct-plot',viewBox:'0 0 434 128',role:'img',
     'aria-label':'最近 '+n+' 个交易日价格，最后价格 '+quotePrice(values[n-1])+'，前20日收盘区间 '+quotePrice(t.low)+' 至 '+quotePrice(t.high)});
  const legend=el('div','ct-legend');
  const readout=el('span','ct-readout','近 '+n+' 日 · '+quotePrice(values[n-1]));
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
    readout.textContent=(n-i<=1?'近 '+n+' 日':(n-1-i)+' 日前')+' · '+quotePrice(values[i]);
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
