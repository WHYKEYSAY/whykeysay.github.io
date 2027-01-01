/* Read-only. Only a ticker leaves the search box. Session proof stays in the parent. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), F=window.CygnusFinder;
  const dialog=$('dossier'), slot=$('dossier-content'), actions=$('dossier-selected');
  const i18n={
    zh:['个股核验','核验逻辑','股票代码或 ETF','关闭','复制链接','已复制','重新核验','在线核验仅使用公开资料，不含本机私有研究。','请复制地址栏链接','正在准备核验页…','核验页无法载入，请重新核验。'],
    en:['Stock review','Review','Ticker or ETF','Close','Copy link','Copied','Refresh','Public sources only. The report is in Chinese.','Copy the address bar link','Opening the report…','Unable to load this report. Try again.'],
    fr:['Analyse','Vérifier','Symbole ou FNB','Fermer','Copier le lien','Copié','Actualiser','Sources publiques uniquement. Rapport en chinois.','Copiez le lien de la barre d’adresse','Ouverture du rapport…','Chargement impossible. Réessayez.']
  };
  let unlocked=false, lang=i18n.zh, current='', target='', previous='', engaged=false;
  let serial=0,port=null,watchdog=0,feedback=0,chosen=[];
  const catalog=()=>window.CygnusResearch.dossier({mode:'catalog'});
  const search=F.mount($('dossier-search'),{catalog,onOpen:open});
  const switcher=F.mount($('dossier-switch'),{catalog,onOpen:open,quick:false});
  function translate(language){
    lang=i18n[language]||i18n.zh;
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
    frame.src='./report.html?v=3e501c40886ffedc#'+s+'/'+target;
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
  function lock(){unlocked=false;hide();previous='';search.reset();switcher.reset();suggest([]);}
  window.addEventListener('hashchange',route);
  window.addEventListener('pagehide',lock);
  window.CygnusDossier=Object.freeze({suggest,translate,lock,unlock(language){translate(language);unlocked=true;route();}});
})();

