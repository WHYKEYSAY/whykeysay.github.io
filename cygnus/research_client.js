'use strict';
(() => {
  const BASE = 'https://truenas-scale.tail40f7e3.ts.net:10000/cygnus-research';
  const ORIGIN = 'https://whykeysay.github.io', LABEL = 'cygnus-public-research-auth.v1';
  const SESSION = 'cygnus.public-research-session.v1', API = '/api/cygnus/stock-inquiry';
  const enc = new TextEncoder(), dec = new TextDecoder('utf-8',{fatal:true});
  const $ = id => document.getElementById(id), root = $('online-research');
  if (!root) return;
  const COPY = {
    zh:{ask:'提问 Cygnus',eyebrow:'CYGNUS / 在线研究',title:'核验美股与 ETF',intro:'结合财报和新闻线索，查看支持、反证与资料缺口。',boundary:'目前支持美股；研究草稿，不执行交易。',symbols:'美股代码（每次核验 1–2 个）',question:'你想核验什么？',submit:'提交核验',retry:'重连 / 检查状态',clear:'清空',locked:'解锁后可用',auth:'正在连接研究服务…',ready:'研究服务已连接，可以提问。',offline:'研究服务暂时不可用。可重试连接；未生成投资结论。',invalid:'请输入一至两个有效美股代码及问题（最多1200字）。',queued:'已排队，正在核验公开资料…',waiting_model:'已保存，等待计算节点恢复。',collecting:'正在收集公开资料…',running:'正在生成有来源的研究草稿…',completed:'核验完成 · 未审核研究草稿',failed:'核验未完成；未推断投资结论。',interrupted:'计算中断，请重新提交。',expired:'临时请求已过期，请重新提交。',support:'支持',counter:'反证',gaps:'缺口',next:'下一步核验',sources:'来源',unknown:'未知',asof:'核验时间',published:'发布',observed:'检索',limited:'仅核验有限资料，尚非完整财报或数值审计。',nomodel:'本地模型未产出有效分析；保留已取回的来源。',nosummary:'暂无有来源的模型结论。',timeout:'请求仍在处理，可点击检查状态。',budget:'临时研究次数已达上限，请稍后再试。'},
    en:{ask:'Ask Cygnus',eyebrow:'CYGNUS / ONLINE RESEARCH',title:'Research US stocks and ETFs',intro:'Review filings and news leads for supporting evidence, counterevidence and information gaps.',boundary:'US listings only; research drafts, no trading.',symbols:'US symbols (up to two)',question:'What would you like to check?',submit:'Check evidence',retry:'Reconnect / check status',clear:'Clear',locked:'Unlock to use research',auth:'Connecting to research…',ready:'Research connected. Ask a question.',offline:'Research is unavailable. Retry the connection; no investment conclusion was inferred.',invalid:'Enter one or two valid US symbols and a question (up to 1,200 characters).',queued:'Queued. Checking public evidence…',waiting_model:'Saved, waiting for the compute node.',collecting:'Collecting public sources…',running:'Preparing a sourced research draft…',completed:'Review complete · unreviewed draft',failed:'Review incomplete; no investment conclusion was inferred.',interrupted:'Compute interrupted. Submit again.',expired:'Temporary request expired. Submit again.',support:'Support',counter:'Counterevidence',gaps:'Gaps',next:'Next checks',sources:'Sources',unknown:'Unknown',asof:'Review time',published:'Published',observed:'Retrieved',limited:'Limited source review; not a full filing or numerical audit.',nomodel:'The local model produced no valid analysis. Retrieved sources remain available.',nosummary:'No grounded model assessment is available.',timeout:'Still processing. Use check status to continue.',budget:'The temporary research limit has been reached. Try again later.'},
    fr:{ask:'Demander à Cygnus',eyebrow:'CYGNUS / RECHERCHE EN LIGNE',title:'Vérifier des actions et FNB américains',intro:'Examinez les rapports financiers et les pistes d’actualité : arguments favorables, contre-arguments et lacunes.',boundary:'Actions américaines ; brouillons de recherche, sans exécution de transactions.',symbols:'Symboles américains (deux au maximum)',question:'Que souhaitez-vous vérifier ?',submit:'Vérifier les sources',retry:'Reconnecter / vérifier l’état',clear:'Effacer',locked:'Déverrouillez pour commencer',auth:'Connexion à la recherche…',ready:'Recherche connectée. Posez une question.',offline:'Recherche indisponible. Réessayez ; aucune conclusion financière n’a été déduite.',invalid:'Saisissez un ou deux symboles valides et une question (1 200 caractères maximum).',queued:'En attente. Vérification des sources…',waiting_model:'Demande conservée, en attente du calcul.',collecting:'Collecte des sources publiques…',running:'Rédaction d’un brouillon sourcé…',completed:'Vérification terminée · brouillon non vérifié',failed:'Vérification incomplète ; aucune conclusion financière déduite.',interrupted:'Calcul interrompu. Soumettez à nouveau.',expired:'Demande temporaire expirée. Soumettez à nouveau.',support:'Arguments favorables',counter:'Contre-arguments',gaps:'Lacunes',next:'Prochaines vérifications',sources:'Sources',unknown:'Inconnu',asof:'Date de vérification',published:'Publication',observed:'Consultation',limited:'Sources limitées ; ni lecture intégrale des rapports ni audit numérique.',nomodel:'Le modèle local n’a produit aucune analyse valide. Les sources restent disponibles.',nosummary:'Aucune analyse sourcée disponible.',timeout:'Traitement en cours. Vérifiez de nouveau l’état.',budget:'Limite temporaire atteinte. Réessayez plus tard.'}
  };
  let language = 'zh', key = null, recipient = null, pageId = null, token = null, expiry = 0, epoch = 0;
  let busy = false, authPromise = null, job = null, requestId = null, pending = null, timer = null, started = 0, state = 'locked', result = null;
  const controllers = new Set();
  const text = (value, max=2400) => typeof value === 'string' ? value.slice(0,max) : '';
  const rows = (value, max=32) => Array.isArray(value) ? value.slice(0,max) : [];
  const node = (tag,value) => { const n=document.createElement(tag); if(value!==undefined)n.textContent=value; return n; };
  const tickerInput = $('research-symbols');
  const tickerKey = 'cygnus.research.symbols.v1';
  const defaultChoices = ['IWM','SPY','QQQ','DIA','NVDA','MU','AVGO','AMD','TSLA','GLD','TLT'];
  const pickerCopy = {
    zh:{clear:'清空代码',help:'点选或输入代码，用逗号分隔。仅在此浏览器记住代码。',limit:'每次可核验 1–2 个标的。请先取消多余的选择。',invalid:'请检查代码格式。',temporary:'浏览器无法保存，选择仅在当前页面有效。'},
    en:{clear:'Clear symbols',help:'Select or type symbols separated by commas. Only the symbols are saved in this browser.',limit:'Choose one or two symbols per request. Deselect extra symbols first.',invalid:'Check the symbol format.',temporary:'Storage unavailable. Selections last only on this page.'},
    fr:{clear:'Effacer les symboles',help:'Choisissez ou saisissez des symboles séparés par des virgules. Seuls les symboles sont mémorisés dans ce navigateur.',limit:'Choisissez un ou deux symboles par demande. Retirez les symboles en trop.',invalid:'Vérifiez le format des symboles.',temporary:'Stockage indisponible. La sélection ne sera conservée que sur cette page.'}
  };
  const choices = node('div'), pickerNote = node('small'), clearTickers = node('button');
  choices.className='research-tickers';
  choices.setAttribute('role','group');
  pickerNote.id='research-ticker-note';
  pickerNote.setAttribute('role','status');
  tickerInput.setAttribute('aria-describedby',pickerNote.id);
  tickerInput.after(choices,pickerNote);
  clearTickers.type='button';
  const validSymbol = s => typeof s==='string' && /^[A-Z][A-Z0-9.\-]{0,14}$/.test(s);
  const parseSymbols = () => [...new Set(tickerInput.value.toUpperCase().split(/[\s,;，；]+/).filter(Boolean))];
  let suggested=[], remembered=[], temporary=false;
  const poolKey='cygnus.research.watch.v1', initialPool=['IWM','SPY','QQQ'];
  let pool=initialPool, poolTemporary=false;
  const watch=node('details'), heading=node('summary'), poolList=node('div'), poolAdd=node('input');
  const poolRow=node('div'), addButton=node('button'), poolNote=node('small'), clearPool=node('button');
  const watchCopy={
    zh:['关注标的','勾选常用代码，或输入多个代码，用逗号分隔。','添加','清空关注','请输入有效代码，最多保存 100 个。'],
    en:['Watchlist','Select favorites or enter comma-separated symbols.','Add','Clear watchlist','Enter valid symbols, up to 100.'],
    fr:['Liste de suivi','Choisissez vos favoris ou saisissez des symboles séparés par des virgules.','Ajouter','Vider la liste','Saisissez des symboles valides, 100 au maximum.']
  };
  watch.className='research-watch';poolList.className='research-tickers';poolRow.className='watch-add';
  poolAdd.maxLength=320;poolAdd.autocomplete='off';poolAdd.spellcheck=false;poolAdd.placeholder='NVDA, MU, AVGO';
  addButton.type=clearPool.type='button';poolNote.setAttribute('role','status');
  poolRow.append(poolAdd,addButton);watch.append(heading,poolList,poolRow,poolNote);
  $('research-form').before(watch);
  function drawWatch(error=false){
    const [label,hint,add,clear,invalid]=watchCopy[language];
    heading.textContent=label+' · '+(key?pool.length:0);
    poolAdd.setAttribute('aria-label',label);
    addButton.textContent=add;clearPool.textContent=clear;
    poolNote.textContent=error?invalid:poolTemporary?pickerCopy[language].temporary:hint;
    if(!key){poolList.replaceChildren();poolAdd.value='';watch.open=false;return;}
    const all=[...new Set([...defaultChoices,...pool,...suggested,...parseSymbols().filter(validSymbol)])];
    poolList.replaceChildren(...all.map(code=>{
      const b=node('button',code); b.type='button';b.dataset.watch=code;
      b.setAttribute('aria-pressed',String(pool.includes(code)));
      b.onclick=()=>{
        saveWatch(pool.includes(code)?pool.filter(s=>s!==code):[...pool,code]);
        [...poolList.children].find(btn=>btn.dataset.watch===code)?.focus({preventScroll:true});
      };
      return b;
    }),clearPool);
  }
  function saveWatch(codes){
    if(!key)return;
    if(codes.length>100||!codes.every(validSymbol)){drawWatch(true);return;}
    pool=codes;poolAdd.value='';
    try{localStorage.setItem(poolKey,JSON.stringify(pool));poolTemporary=false;}
    catch{poolTemporary=true;}
    showChoices();
  }
  clearPool.onclick=()=>saveWatch([]);
  addButton.onclick=()=>{
    const added=poolAdd.value.toUpperCase().split(/[\s,;，；]+/).filter(Boolean);
    if(!added.length){drawWatch(true);return;}
    saveWatch([...new Set([...pool,...added])]);
  };
  poolAdd.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();addButton.click();}};
  function restoreSymbols() {
    if(!poolTemporary){
      try{
        const raw=localStorage.getItem(poolKey);
        let saved;
        try{saved=raw&&raw.length<2000?JSON.parse(raw):null;}catch{saved=null;}
        pool=Array.isArray(saved)&&saved.length<=100&&saved.every(validSymbol)?[...new Set(saved)]:initialPool;
      }catch{poolTemporary=true;}
    }
    if (!temporary) {
      try {
        const raw=localStorage.getItem(tickerKey);
        let saved;
        try { saved=raw && raw.length<64 ? JSON.parse(raw) : []; } catch { saved=[]; }
        remembered=Array.isArray(saved) && saved.length<=2 && saved.every(validSymbol) ? [...new Set(saved)] : [];
      } catch { temporary=true; }
    }
    tickerInput.value=remembered.join(', ');
  }
  function showChoices(save=false, blocked=false) {
    const copy=pickerCopy[language], selected=parseSymbols();
    window.CygnusDossier?.suggest(selected);
    const issue=!selected.every(validSymbol) ? 'invalid' : selected.length>2 ? 'limit' : '';
    if (save && key && !issue) {
      remembered=selected;
      try { localStorage.setItem(tickerKey, JSON.stringify(selected)); temporary=false; }
      catch { temporary=true; }
    }
    tickerInput.setCustomValidity(issue ? copy[issue] : '');
    pickerNote.textContent=issue ? copy[issue] : blocked ? copy.limit : temporary ? copy.temporary : copy.help;
    pickerNote.classList.toggle('warn',Boolean(issue || blocked || temporary));
    choices.setAttribute('aria-label',COPY[language].symbols);
    drawWatch();
    const buttons=[...new Set([...suggested,...(key?pool:[]),...selected.filter(validSymbol)])].map(symbol=>{
      const button=node('button',symbol);
      button.type='button';
      button.dataset.symbol=symbol;
      button.setAttribute('aria-pressed',String(selected.includes(symbol)));
      return button;
    });
    clearTickers.textContent=copy.clear;
    choices.replaceChildren(...buttons, clearTickers);
  }
  function suggestSymbols(symbols) {
    if (!key || !Array.isArray(symbols)) return;
    suggested=symbols.filter(validSymbol);
    showChoices();
  }
  choices.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || !key)return;
    const code=button.dataset.symbol, selected=parseSymbols();
    const full=selected.length>=2 && !selected.includes(code);
    if(button===clearTickers) tickerInput.value='';
    else if(!selected.every(validSymbol)) { tickerInput.focus(); return; }
    else if(selected.includes(code)) tickerInput.value=selected.filter(s=>s!==code).join(', ');
    else if(!full) tickerInput.value=[...selected,code].join(', ');
    const blocked=button!==clearTickers && full;
    showChoices(!blocked,blocked);
    const focus=button===clearTickers ? clearTickers : [...choices.children].find(b=>b.dataset.symbol===code);
    (focus || tickerInput).focus({preventScroll:true});
  });
  tickerInput.addEventListener('input',()=>showChoices(true));
  const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  function status(value) { state=value; $('research-status').dataset.state=value; $('research-status').textContent=COPY[language][value] || COPY[language].failed; }
  function controls() { $('research-submit').disabled = busy || !key; $('research-retry').disabled = busy || !key; }
  function clock(value) { const d = typeof value === 'string' ? new Date(value) : null; return d && Number.isFinite(d.getTime()) ? d.toLocaleString(language==='zh'?'zh-CN':language==='fr'?'fr-CA':'en-CA',{timeZone:'America/Toronto'})+' · Toronto' : COPY[language].unknown; }
  async function request(path, options={}, authenticated=false) {
    const controller=new AbortController(); controllers.add(controller);
    const timeout=setTimeout(()=>controller.abort(),path==='/thesis'?52000:15000);
    try {
      const response=await fetch(BASE+path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(authenticated?{Authorization:'Bearer '+token}:{}),...options.headers},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
      if(response.redirected || !response.body || !(response.headers.get('content-type')||'').includes('application/json'))throw Error('offline');
      const reader=response.body.getReader(), chunks=[]; let size=0;
      try { while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>(path==='/thesis'?480000:262144))throw Error('offline');chunks.push(part.value);} } catch(error){await reader.cancel();throw error;}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      const data=JSON.parse(dec.decode(bytes));
      if(!response.ok){if(path==='/thesis'&&response.status===429)throw Error('busy');if(response.status===401){token=null;expiry=0;}throw Error(data.error_code==='temporary_research_budget_exhausted'?'budget':data.error_code==='job_expired_or_unknown'?'expired':'offline');}
      return data;
    } finally {clearTimeout(timeout);controllers.delete(controller);}
  }
  async function authenticate() {
    if(token && Date.now()<expiry)return;
    if(authPromise)return authPromise;
    const version=epoch, privateKey=key, id=recipient, scope=pageId;
    if(!privateKey || !/^[a-f0-9]{32}$/.test(scope||''))throw Error('locked');
    status('auth');
    const work=(async()=>{
      const challenge=await request('/auth/challenge?recipient_id='+id);
      if(version!==epoch)throw Error('locked');
      if(challenge.schema_version!==SESSION || challenge.recipient_id!==id || !/^[a-f0-9]{32}$/.test(challenge.challenge_id||'') || challenge.expires_in!==60 || typeof challenge.ciphertext!=='string' || !/^[A-Za-z0-9+/]{512}$/.test(challenge.ciphertext))throw Error('offline');
      const encrypted=Uint8Array.from(atob(challenge.ciphertext),c=>c.charCodeAt(0));
      let plain=new Uint8Array(await crypto.subtle.decrypt({name:'RSA-OAEP',label:enc.encode(LABEL)},privateKey,encrypted));
      let digest;
      try {
        if(version!==epoch || plain.length>318)throw Error('locked');
        const proof=JSON.parse(dec.decode(plain));
        if(!proof || Object.keys(proof).sort().join('|')!=='challenge_id|nonce|origin|schema_version' || proof.schema_version!=='cygnus.public-research-proof.v1' || proof.challenge_id!==challenge.challenge_id || proof.origin!==ORIGIN || !/^[A-Za-z0-9_-]{43}$/.test(proof.nonce||''))throw Error('offline');
        const label=enc.encode(LABEL), scopeBytes=enc.encode(scope), material=new Uint8Array(label.length+1+plain.length+1+scopeBytes.length);material.set(label);material.set(plain,label.length+1);material.set(scopeBytes,label.length+1+plain.length+1);
        try{digest=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',material)));}finally{material.fill(0);}
      } finally {plain.fill(0);plain=null;}
      if(version!==epoch)throw Error('locked');
      const session=await request('/auth/prove',{method:'POST',body:JSON.stringify({challenge_id:challenge.challenge_id,proof:digest,page_id:scope})});
      if(version!==epoch)throw Error('locked');
      if(session.schema_version!==SESSION || session.expires_in!==1800 || !/^[A-Za-z0-9_-]{43}$/.test(session.token||''))throw Error('offline');
      token=session.token;expiry=Date.now()+1790000;
    })();
    authPromise=work;
    try{await work;}finally{if(authPromise===work)authPromise=null;}
  }
  function render(value) {
    const out=$('research-result');out.replaceChildren();if(!value)return;
    if(typeof value!=='object' || value.trade_ready!==false || value.human_reviewed!==false)throw Error('offline');
    const t=COPY[language];out.append(node('small',t.asof+': '+clock(value.as_of)));
    if(value.numeric_verification!==true || value.full_filings_read!==true)out.append(node('p',t.limited));
    if(!['completed','ready'].includes(value.model?.state))out.append(node('p',t.nomodel));
    out.append(node('p',text(value.analysis?.summary)||t.nosummary));
    const sources=rows(value.evidence), grid=node('div');grid.className='research-grid';
    for(const [field,label] of [['support','support'],['counterevidence','counter'],['gaps','gaps'],['next_checks','next']]){
      const section=node('section'),list=node('ul');section.append(node('h3',t[label]));
      for(const row of rows(value.analysis?.[field],12)){
        const li=node('li',text(typeof row==='string'?row:row?.text));
        for(const id of rows(row?.evidence_ids,8)){const index=sources.findIndex(s=>s?.id===id);if(index>=0){const link=node('a',' ['+(index+1)+']');link.href='#research-source-'+(index+1);li.append(link);}}
        list.append(li);
      }
      if(!list.children.length)list.append(node('li',t.unknown));section.append(list);grid.append(section);
    }
    out.append(grid,node('h3',t.sources));
    sources.forEach((source,index)=>{const item=node('article');item.className='research-source';item.id='research-source-'+(index+1);const title='['+(index+1)+'] '+text(source?.symbol,15)+' · '+text(source?.title,300);let url;try{url=new URL(source?.url);if(url.protocol!=='https:'||url.username||url.password)url=null;}catch(_){url=null;}
      if(url){const link=node('a',title);link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';item.append(link);}else item.append(node('strong',title));
      item.append(node('small',t.published+': '+clock(source?.published_at)+' · '+t.observed+': '+clock(source?.observed_at)),node('p',text(source?.excerpt,2000)));out.append(item);});
  }
  function check(data) {if(data?.schema_version!=='cygnus.stock-inquiry.v1'||data.executable!==false||!/^[a-f0-9]{32}$/.test(data.job_id||''))throw Error('offline');return data;}
  async function poll(version) {
    if(version!==epoch || !job)return;
    timer=null;
    busy=true;controls();
    try{
      await authenticate();if(version!==epoch)return;
      const data=check(await request(API+'?id='+encodeURIComponent(job),{},true));if(version!==epoch)return;
      if(data.job_id!==job)throw Error('offline');
      if(data.state==='completed'){if(!data.result)throw Error('offline');render(data.result);result=data.result;status('completed');return;}
      if(['failed','interrupted','expired'].includes(data.state)){if(data.result){render(data.result);result=data.result;}status(data.state);return;}
      if(!['queued','collecting','waiting_model','running'].includes(data.state))throw Error('offline');
      status(data.state);
      if(Date.now()-started>180000){status('timeout');return;}
      timer=setTimeout(()=>poll(version),3000);
    }catch(error){if(version===epoch)status(error.message==='expired'?'expired':'offline');}
    finally{if(version===epoch){busy=Boolean(timer);controls();}}
  }
  function cancel(){epoch++;clearTimeout(timer);timer=null;for(const controller of controllers)controller.abort();controllers.clear();busy=false;authPromise=null;}
  function clear(){cancel();job=null;requestId=null;pending=null;result=null;$('research-form').reset();suggested=[];showChoices(true);$('research-result').replaceChildren();status(key?'ready':'locked');controls();}
  async function send(){
    if(busy || !key)return;
    const symbols=parseSymbols(), question=$('research-question').value.trim();
    if(!symbols.length||symbols.length>2||!symbols.every(validSymbol)||!question||question.length>1200){status('invalid');return;}
    cancel();job=null;result=null;$('research-result').replaceChildren();
    const body=JSON.stringify({symbols,question,language});if(pending!==body){pending=body;requestId=crypto.randomUUID();}
    const version=epoch;busy=true;controls();
    try{await authenticate();if(version!==epoch)return;const data=check(await request(API,{method:'POST',headers:{'X-Cygnus-Request-ID':requestId},body},true));if(version!==epoch)return;job=data.job_id;started=Date.now();busy=false;status('queued');await poll(version);}
    catch(error){if(version===epoch){busy=false;status(['budget','expired'].includes(error.message)?error.message:'offline');controls();}}
  }
  function setLanguage(value){if(!COPY[value])return;language=value;for(const el of root.querySelectorAll('[data-research-copy]'))el.textContent=COPY[language][el.dataset.researchCopy];showChoices();status(state);render(result);}
  function lock(){root.open=false;const old=token;cancel();key=null;recipient=null;pageId=null;token=null;expiry=0;clear();if(old)fetch(BASE+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+old},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});}
  async function unlock(privateKey,id,lang){lock();key=privateKey;recipient=id;pageId=crypto.randomUUID().replace(/-/g,'');restoreSymbols();setLanguage(lang);const version=epoch;busy=true;controls();try{await authenticate();if(version===epoch)status('ready');}catch(_){if(version===epoch)status('offline');}finally{if(version===epoch){busy=false;controls();}}}
  $('research-form').addEventListener('submit',event=>{event.preventDefault();send();});
  $('research-clear').addEventListener('click',clear);
  $('research-retry').addEventListener('click',async()=>{if(busy||!key)return;clearTimeout(timer);timer=null;started=Date.now();if(job){poll(epoch);return;}const version=epoch;busy=true;controls();try{await authenticate();if(version===epoch)status('ready');}catch(_){if(version===epoch)status('offline');}finally{if(version===epoch){busy=false;controls();}}});
  window.addEventListener('pagehide',lock);
  async function dossier(payload) {
    const version=epoch;
    if(!key)throw Error('locked');
    await authenticate();
    if(!key||version!==epoch)throw Error('locked');
    const data=await request('/thesis',{method:'POST',body:JSON.stringify(payload)},true);
    if(!key||version!==epoch)throw Error('locked');
    return data;
  }
  window.CygnusResearch=Object.freeze({unlock,lock,setLanguage,suggestSymbols,dossier});setLanguage('zh');controls();
})();
