/* Display-only favourites, separate from the research queue. All reads,
   writes and navigation are supplied by the caller. */
(() => {
'use strict';
const valid=s=>typeof s==='string'&&s.length<=11&&/^[A-Z][A-Z0-9]{0,7}(?:\.[A-Z0-9]{1,3})?$/.test(s);
const node=(type,style,txt)=>{const n=document.createElement(type);n.className=style;if(txt!==undefined)n.textContent=txt;return n;};
function button(css,label,fn){
  const b=node('button',css,label);b.type='button';b.addEventListener('click',fn);return b;
}
const cap=12;
function clean(items){
  return Array.isArray(items)&&items.length<=cap&&items.every(x=>Array.isArray(x)&&x.length===2&&valid(x[0])&&Number.isInteger(x[1])&&x[1]>=0&&x[1]<13)
         &&new Set(items.map(v=>v[0])).size===items.length;
}
function move(items,v,to){
  const src=items.findIndex(x=>x[0]===v[0]),copy=items.slice();
  if(src<0&&copy.length>=cap)return null;
  if(src>=0){v=copy.splice(src,1)[0];if(src<to)to--;}
  copy.splice(to,0,v);return copy;
}
const locale={
  zh:['自选','移除','拖动排序','当前浏览器保存','添加','在上方输入代码，再点 ＋','不能超过 12 个标的','保存失败，请重试','拖入股票或 ETF，或点预览中的 ☆','已更新，请再试一次','当日涨跌'],
  en:['Starred','Remove','Drag to reorder','Saved in this browser','Add','Enter a symbol above, then tap +','12 symbols maximum','Could not save. Try again.','Drag a stock or ETF here or tap ☆ in preview','List changed. Try again.','Day change'],
  fr:['Favoris','Retirer','Faire glisser pour trier','Enregistré dans ce navigateur','Ajouter','Entrez un symbole puis appuyez sur +','12 symboles maximum','Enregistrement impossible. Réessayez.','Glissez une action ou un FNB ici, ou touchez ☆','Liste modifiée. Réessayez.','Variation du jour']
};
function mount(host,options){
  const {read,write,open,locate,scope,chart,shortcuts,browser}=options;
  let items=[],prices={},drag=null,alive=true,pending=false,version=0,last='',mute=null,lang=locale.zh;
  const label=node('b','cs-label'),plus=button('cs-plus','＋',async()=>{
    let code;
    try{code=await locate?.();}catch{message(lang[7]);return;}
    if(!alive||index(code)>=0)return;
    if(!valid(code)){message(lang[5]);return;}
    change([code,scope(code)],items.length);
  });
  const tray=node('div','cs-tray'),caption=node('div','cs-intro'),hint=node('span','cs-hint'),status=node('span','cs-status');
  status.setAttribute('role','status');status.hidden=true;
  let timer;
  const message=s=>{clearTimeout(timer);status.textContent=s;status.hidden=!s;if(s)timer=setTimeout(()=>{status.hidden=true;},4300);};
  const index=s=>items.findIndex(v=>v[0]===s);
  caption.append(label,plus);
  host.classList.add('cs-shelf');host.replaceChildren(caption,tray,hint,status);
  function refreshMarks(){
    if(chart)for(const n of chart.querySelectorAll('[data-symbol]'))n.classList.toggle('cs-mark',index(n.dataset.symbol)>=0);
    if(shortcuts)for(const n of shortcuts.querySelectorAll('button'))n.dataset.star=n.textContent.trim();
    for(const b of document.querySelectorAll('[data-cs-toggle]')){
      const yes=index(b.dataset.csToggle)>=0;
      b.textContent=yes?'★':'☆';b.setAttribute('aria-pressed',String(yes));b.title=(yes?lang[1]:lang[4])+' '+b.dataset.csToggle;
      b.setAttribute('aria-label',b.title+(browser?' · '+lang[3]:''));
    }
  }
  function draw(){
    if(!alive)return;
    label.textContent='★ '+lang[0]+' '+items.length;
    plus.setAttribute('aria-label',lang[4]+' · '+lang[0]);plus.title=lang[5];
    hint.textContent=[browser?lang[3]:items.length?lang[10]:lang[8],items.length?lang[2]:''].filter(Boolean).join(' · ');
    const content=JSON.stringify([items,prices,lang[0],options.time?.()]);
    if(content===last)return;
    const focus=tray.contains(document.activeElement)?document.activeElement.closest('[data-cs]')?.dataset.cs:null;
    last=content;
    const body=[];
    for(const [i,[s,k]] of items.entries()){
      const price=prices[s],b=button('cs-name','',()=>open(s,k));
      b.setAttribute('aria-label',s+' · '+lang[0]);b.append(node('b','',s));
      const x=button('cs-remove','×',()=>remove(s));x.setAttribute('aria-label',lang[1]+' '+s);
      const cell=node('div','cs-card');cell.dataset.cs=s;cell.dataset.i=i;
      const grip=node('span','cs-grip','⠿');grip.setAttribute('aria-hidden','true');grip.title=lang[2];
      if(price&&Number.isFinite(price.price)){
        const same=options.time?.(),old=same&&Math.abs(same-price.at)>900;
        const stamp=new Date(price.at*1000).toLocaleString('sv-SE',{timeZone:'America/New_York',hour12:false}).slice(0,16);
        const text=Number.isFinite(price.pct)?(price.pct>0?'+':'')+price.pct.toFixed(2)+'%':'—';
        const n=node('span',price.pct<0?'cs-fall':price.pct>0?'cs-rise':'',text);
        b.append(n,node('small','','$'+price.price.toFixed(2)),node('small',old?'cs-old':'',old?stamp.slice(5,16):k===12?'ETF':stamp.slice(11,16)));
        b.title=s+' · '+stamp+' ET';
      }else if(!browser)b.append(node('span','',k===12?'ETF':'—'));
      b.addEventListener('keydown',e=>{
        if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();change([s,k],e.key==='ArrowLeft'?Math.max(0,i-1):Math.min(items.length,i+2));
      });
      cell.append(grip,b,x);body.push(cell);
    }
    tray.replaceChildren(...body);refreshMarks();
    if(focus)Array.from(tray.children).find(n=>n.dataset.cs===focus)?.querySelector('button')?.focus({preventScroll:true});
  }
  function take(data){
    if(!clean(data?.items))throw Error('list');
    items=data.items;prices=data.prices||{};draw();
  }
  async function reload(){
    if(!alive||pending||drag||document.hidden)return;
    const id=++version;
    try{
      const data=await read();
      if(alive&&id===version&&!drag)take(data);
    }catch{if(alive&&id===version)message(lang[7]);}
  }
  async function save(next){
    if(!alive||pending)return;
    if(!next){message(lang[6]);return;}
    if(!clean(next)){message(lang[7]);return;}
    if(JSON.stringify(next)===JSON.stringify(items))return;
    pending=true;version++;
    try{const data=await write(items,next);if(alive){take(data);message('');}}
    catch(e){pending=false;await reload();if(alive)message(e?.message==='conflict'?lang[9]:lang[7]);}
    finally{pending=false;}
  }
  function change(v,to){return save(move(items,v,to));}
  function remove(s){return save(items.filter(v=>v[0]!==s));}
  function toggle(s){if(valid(s))return index(s)>=0?remove(s):change([s,scope(s)],items.length);}
  function bind(b,s){
    b.dataset.csToggle=s;b.addEventListener('click',()=>toggle(s));refreshMarks();
    if(!b.isConnected){
      b.textContent=index(s)>=0?'★':'☆';b.title=(index(s)>=0?lang[1]:lang[4])+' '+s;
      b.setAttribute('aria-pressed',String(index(s)>=0));b.setAttribute('aria-label',b.title);
    }
  }
  function target(e){
    if(e.target.closest('.cs-remove'))return;
    const c=e.target.closest('[data-cs]'),q=e.target.closest('[data-symbol],[data-star]');
    const cell=host.contains(c)?c:(chart?.contains(q)||shortcuts?.contains(q))?q:null;
    if(!cell)return;
    const s=cell.dataset.cs||cell.dataset.symbol||cell.dataset.star;if(!valid(s))return;
    if(e.pointerType==='touch'&&!e.target.closest('.cs-grip'))return;
    return {s,cell};
  }
  function begin(e){
    if(drag||pending||e.button!==0||e.isPrimary===false)return;
    mute=null;
    const hit=target(e);if(!hit)return;
    drag={...hit,x:e.clientX,y:e.clientY,id:e.pointerId,moving:false,to:-1};
  }
  function during(e){
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.moving&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
    if(!drag.moving){
      drag.moving=true;options.deselect?.();
      try{host.setPointerCapture?.(drag.id);}catch{}
      host.classList.add('cs-drag');
    }
    if(e.cancelable)e.preventDefault();e.stopPropagation();
    const r=host.getBoundingClientRect(),inside=e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
    host.classList.toggle('cs-drop',inside);
    let to=inside?items.length:-1;
    for(const [i,n] of Array.from(tray.children).entries()){
      const b=n.getBoundingClientRect();
      if(inside&&to===items.length&&(e.clientY<b.top||(e.clientY<=b.bottom&&e.clientX<b.left+b.width/2)))to=i;
      n.classList.toggle('cs-here',i===to);
    }
    drag.to=to;
    hint.textContent='★ '+drag.s+' · '+lang[2];
  }
  function stop(e){
    if(!drag||e?.pointerId!=null&&drag.id!==e.pointerId)return;
    if(e?.type==='pointerup'&&drag.moving)during(e);
    const d=drag;drag=null;
    if(!d.moving)return;
    if(host.hasPointerCapture?.(d.id))host.releasePointerCapture(d.id);
    host.classList.remove('cs-drag','cs-drop');
    tray.querySelector('.cs-here')?.classList.remove('cs-here');
    mute={until:performance.now()+280,s:d.s};
    if(e?.type==='pointerup'&&d.to>=0)change([d.s,scope(d.s)],d.to);
    draw();
  }
  function silence(e){
    if(mute&&performance.now()<mute.until&&(host.contains(e.target)||chart?.contains(e.target)||shortcuts?.contains(e.target))){
      e.preventDefault();e.stopImmediatePropagation();mute=null;
    }
  }
  const ac=new AbortController(),on=(el,k,fn)=>el?.addEventListener(k,fn,{capture:true,signal:ac.signal});
  on(host,'pointerdown',begin);on(chart,'pointerdown',begin);on(shortcuts,'pointerdown',begin);
  on(document,'pointermove',during);on(document,'pointerup',stop);on(document,'pointercancel',stop);
  on(document,'click',silence);on(window,'blur',e=>{if(e.target===window)stop(e);});
  on(window,'focus',e=>{if(e.target===window)reload();});
  on(document,'visibilitychange',reload);
  // Touch starts with implicit capture on the grip. Transferring it to the
  // shelf emits a loss on that child. Only losing the shelf cancels a drag.
  on(host,'lostpointercapture',e=>{if(e.target===host)stop(e);});
  on(document,'keydown',e=>{if(e.key==='Escape')stop(e);});
  host.addEventListener('selectstart',e=>e.preventDefault(),{signal:ac.signal});
  draw();reload();
  return {reload,refreshMarks,bind,toggle,language(key){lang=locale[key]||locale.zh;draw();},
    destroy(){stop();alive=false;version++;ac.abort();clearTimeout(timer);host.replaceChildren();}};
}
window.CygnusStars=Object.freeze({mount,clean});
})();

/* Read-only. Only a ticker leaves the search box. Session proof stays in the parent. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), F=window.CygnusFinder;
  const dialog=$('dossier'), slot=$('dossier-content'), actions=$('dossier-selected');
  const i18n={
    zh:['个股核验','核验逻辑','美加股票或 ETF，如 XIU.TO','关闭','复制链接','已复制','重新核验','在线核验仅使用公开资料，不含本机私有研究。','请复制地址栏链接','正在准备核验页…','核验页无法载入，请重新核验。'],
    en:['Stock review','Review','US or Canadian ticker, e.g. XIU.TO','Close','Copy link','Copied','Refresh','Public sources only. The report is in Chinese.','Copy the address bar link','Opening the report…','Unable to load this report. Try again.'],
    fr:['Analyse','Vérifier','Symbole ou FNB, p. ex. XIU.TO','Fermer','Copier le lien','Copié','Actualiser','Sources publiques uniquement. Rapport en chinois.','Copiez le lien de la barre d’adresse','Ouverture du rapport…','Chargement impossible. Réessayez.']
  };
  let unlocked=false, lang=i18n.zh, current='', target='', previous='', engaged=false;
  let serial=0,port=null,watchdog=0,feedback=0,chosen=[];
  const catalog=()=>window.CygnusResearch.dossier({mode:'catalog'});
  const search=F.mount($('dossier-search'),{catalog,onOpen:open});
  const switcher=F.mount($('dossier-switch'),{catalog,onOpen:open,quick:false});
  // Only public symbols are stored locally. No account, credentials, group, plan or price.
  let shelf=null,stars=null;
  const starKey='cygnus.public.stars.v1';
  const mark=document.createElement('button');mark.type='button';mark.className='cs-toggle';
  $('dossier-copy').before(mark);mark.onclick=()=>{if(unlocked)stars?.toggle(current);};
  function loadStars(){
    if(!unlocked)throw Error('locked');
    const raw=localStorage.getItem(starKey);
    if(!raw)return {items:[]};
    if(raw.length>640)throw Error('size');
    const items=JSON.parse(raw);
    if(!window.CygnusStars.clean(items))throw Error('list');
    return {items};
  }
  function pinboard(language){
    if(stars)return;
    shelf=document.createElement('div');shelf.id='dossier-shelf';$('dossier-search').append(shelf);
    stars=window.CygnusStars.mount(shelf,{
      browser:true,read:loadStars,scope:()=>0,open,
      locate:async()=>{
        const raw=$('dossier-search').querySelector('input').value;
        if(!F.valid(F.normal(raw)))return '';
        const map=await F.route(catalog);
        const code=F.resolve(raw,map);
        if(code.endsWith('.TO')&&!map.has(code))throw Error('unknown listing');
        return code;
      },
      shortcuts:$('dossier-search').querySelector('.cy-chips'),
      write:(before,next)=>{
        if(JSON.stringify(loadStars().items)!==JSON.stringify(before))throw Error('conflict');
        if(next.length)localStorage.setItem(starKey,JSON.stringify(next));else localStorage.removeItem(starKey);
        return {items:next};
      }
    });
    stars.language(language);
  }
  window.addEventListener('storage',e=>{if(e.key===starKey||e.key===null)stars?.reload();});
  function translate(language){
    lang=i18n[language]||i18n.zh;
    stars?.language(language);stars?.refreshMarks();
    for(const parent of [$('dossier-search'),$('dossier-switch')]){
      parent.querySelector('label').textContent=lang[0];
      parent.querySelector('button').textContent=lang[1];
      parent.querySelector('input').placeholder=lang[2];
    }
    $('dossier-close').setAttribute('aria-label',lang[3]);
    $('dossier-copy').textContent=lang[4];$('dossier-refresh').textContent=lang[6];
    $('dossier-boundary').textContent=lang[7];dialog.setAttribute('aria-label',lang[0]);
    suggest(chosen);
  }
  function suggest(list){
    chosen=[...new Set(list.map(F.normal).filter(F.valid))].slice(0,2);
    actions.replaceChildren();
    for(const s of chosen){
      const b=document.createElement('button');b.type='button';b.textContent=lang[1]+' · '+s+' ↗';
      b.addEventListener('click',()=>open(s));actions.append(b);
    }
    actions.hidden=!chosen.length;
  }
  function clear(){
    serial++;clearTimeout(watchdog);clearTimeout(feedback);
    port?.close();port=null;slot.replaceChildren();$('dossier-copy').textContent=lang[4];
  }
  function hide(){
    clear();current=target='';engaged=false;
    if(dialog.open)dialog.close();
    document.documentElement.classList.remove('reviewing');
  }
  const hashCode=()=>{
    const m=/^#thesis\/([A-Za-z][A-Za-z0-9.-]{0,10})$/.exec(location.hash);
    const s=m?F.normal(m[1]):'';return F.valid(s)?s:'';
  };
  function dismiss(){
    if(hashCode())history.replaceState(history.state,'',location.pathname+location.search+previous);
    hide();
  }
  function route(){
    if(!unlocked)return;
    const s=hashCode();
    if(!s){previous=location.hash;hide();return;}
    if(s!==current||!dialog.open)render(s);
  }
  function open(s){
    if(!unlocked||!F.valid(s))return;
    if(!hashCode()){
      previous=location.hash;history.pushState(null,'','#thesis/'+s);
    }else history.replaceState(null,'','#thesis/'+s);
    render(s);
  }
  function render(s){
    clear();current=s;engaged=false;
    mark.dataset.csToggle=s;stars?.refreshMarks();
    target=crypto.randomUUID().replace(/-/g,'');
    const version=serial;
    $('dossier-switch').querySelector('input').value=s;
    if(!dialog.open)dialog.showModal();
    $('dossier-close').focus({preventScroll:true});
    document.documentElement.classList.add('reviewing');
    const loader=document.createElement('p');loader.textContent=lang[9];loader.setAttribute('role','status');
    const frame=document.createElement('iframe');
    frame.title=s+' · '+lang[0];
    frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
    frame.referrerPolicy='no-referrer';
    frame.src='./report.html?v=ba78bae68ad47f7c#'+s+'/'+target;
    slot.replaceChildren(loader,frame);
    watchdog=setTimeout(()=>{if(version===serial&&!engaged)loader.textContent=lang[10];},10000);
  }
  window.addEventListener('message',async e=>{
    if(!unlocked||!dialog.open||e.origin!=='null'||engaged||!target||!current||
       e.source!==slot.querySelector('iframe')?.contentWindow||e.data?.type!=='cygnus-dossier'||
       e.data.id!==target||e.ports.length!==1)return;
    const version=serial,symbol=current;
    engaged=true;clearTimeout(watchdog);
    slot.querySelector('p')?.remove();
    port=e.ports[0];
    port.onmessage=event=>{if(event.data==='close'&&version===serial)dismiss();};
    try{
      const value=await window.CygnusResearch.dossier({mode:'report',symbol});
      if(value?.report?.symbol!==symbol||value.source!=='nas-public'||value.executable!==false)throw Error('invalid');
      if(unlocked&&serial===version)port.postMessage({value});
    }catch(error){
      if(unlocked&&serial===version)port.postMessage({error:error.message==='busy'?'busy':'offline'});
    }
  });
  $('dossier-close').onclick=dismiss;
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
  $('dossier-refresh').onclick=()=>{if(unlocked&&current)render(current);};
  $('dossier-copy').onclick=async()=>{
    const v=serial;
    try{
      const u=new URL(location.href);u.search='';u.hash='thesis/'+current;
      await navigator.clipboard.writeText(u.href);
      if(v===serial)$('dossier-copy').textContent=lang[5];
    }catch{if(v===serial)$('dossier-copy').textContent=lang[8];}
    if(v===serial)feedback=setTimeout(()=>{$('dossier-copy').textContent=lang[4];},2200);
  };
  function lock(){
    unlocked=false;hide();previous='';search.reset();switcher.reset();suggest([]);
    stars?.destroy();stars=null;shelf?.remove();shelf=null;
    for(const a of ['data-cs-toggle','aria-pressed','aria-label','title'])mark.removeAttribute(a);
    mark.textContent='';
  }
  window.addEventListener('hashchange',route);
  window.addEventListener('pagehide',lock);
  window.CygnusDossier=Object.freeze({suggest,translate,lock,unlock(language){translate(language);unlocked=true;pinboard(language);route();}});
})();

