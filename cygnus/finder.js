/* Same lookup on home, single-symbol review and the unlocked mobile reader.
   The directory contains public symbols and scope ids only. */
(() => {
'use strict';
let directory=null;
const normal=value=>String(value??'').trim().toUpperCase().replace(/^\$/,'').replace(/\.US$/,'').replace(/^([A-Z]+)-([A-Z])$/,'$1.$2');
const valid=s=>s.length<=11&&/^[A-Z][A-Z0-9]{0,7}(?:\.[A-Z0-9]{1,3})?$/.test(s);
const read=()=>window.CygnusResearch.dossier({mode:'catalog'});
function route(source=read){
  if(!directory)directory=source().then(raw=>{
    const map=new Map();
    for(const [s,k] of Object.entries(raw||{})){
      if(valid(s)&&Number.isInteger(k)&&k>=0&&k<=12)map.set(s,k);
    }
    if(!map.size)throw Error('directory');
    return map;
  }).catch(err=>{directory=null;throw err;});
  return directory;
}
function visit(s){location.hash='thesis/'+s;}
function mount(host,{catalog=read,onOpen=visit,quick=true}={}){
  if(!host)return;
  const el=(tag,cls,text)=>{
    const v=document.createElement(tag);if(cls)v.className=cls;if(text)v.textContent=text;return v;
  };
  const form=el('form','cy-finder'),label=el('label','cy-search-title','个股核验');
  const field=el('input','cy-search-field'),submit=el('button','cy-search-submit','核验逻辑');
  const labelId=host.id+'-code';
  label.htmlFor=field.id=labelId;field.type='search';field.autocapitalize='characters';field.spellcheck=false;
  field.autocomplete='off';field.maxLength=19;field.placeholder='美股或 ETF 代码，如 CSCO';field.enterKeyHint='search';
  const chips=el('div','cy-chips'),status=el('p','cy-search-status'),results=el('div','cy-replies');
  status.setAttribute('role','status');status.id=host.id+'-status';field.setAttribute('aria-describedby',status.id);
  results.hidden=true;status.hidden=true;results.id=host.id+'-items';field.setAttribute('aria-controls',results.id);
  function notify(msg){status.textContent=msg;status.hidden=!msg;}
  function close(){results.hidden=true;results.replaceChildren();field.setAttribute('aria-expanded','false');}
  function chip(s,name){
    const b=el('button','cy-chip',name||s);b.type='button';b.setAttribute('aria-label','核验 '+s);
    b.onclick=()=>{field.value=s;go(s);};
    return b;
  }
  let seq=0;
  async function go(value){
    const s=normal(value),id=++seq;
    close();notify('');
    if(!valid(s)){notify('请输入一个完整美股或 ETF 代码。');field.focus();return;}
    try{
      const map=await route(catalog);
      if(id!==seq)return;
      if(!map.has(s))notify('按单股核对美股上市信息…');
      field.value=s;
      await onOpen(s,map.get(s)??13);
    }catch{if(id===seq)notify('暂时连不上研究服务，请稍后重试。');}
  }
  async function suggest(){
    const id=++seq,s=normal(field.value);close();notify('');
    if(!s)return;
    try{
      const map=await route(catalog);
      if(id!==seq||document.activeElement!==field)return;
      const found=Array.from(map.keys()).filter(v=>v.startsWith(s)).sort((a,b)=>a.length-b.length||a.localeCompare(b)).slice(0,6);
      for(const v of found)results.append(chip(v,v+(map.get(v)===12?' · ETF':'')));
      results.hidden=!found.length;field.setAttribute('aria-expanded',String(!!found.length));
    }catch{}
  }
  form.setAttribute('role','search');
  form.addEventListener('submit',e=>{e.preventDefault();go(field.value);});
  field.addEventListener('input',suggest);
  form.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'&&!results.hidden){e.preventDefault();e.stopPropagation();close();field.focus();}
    if(results.hidden||!['ArrowDown','ArrowUp'].includes(e.key))return;
    const all=[field,...results.children];const pos=all.indexOf(document.activeElement);
    if(pos>=0){e.preventDefault();all[(pos+(e.key==='ArrowDown'?1:all.length-1))%all.length].focus();}
  });
  form.addEventListener('focusout',()=>setTimeout(()=>{if(!form.contains(document.activeElement))close();},140));
  submit.type='submit';form.append(label,field,submit);
  if(quick){for(const s of ['SPY','QQQ','IWM','CSCO','PLTR'])chips.append(chip(s));form.append(chips);}
  form.append(results,status);host.replaceChildren(form);
  return {go,reset(){++seq;directory=null;field.value='';close();notify('');},focus(){field.focus();}};
}
window.CygnusFinder=Object.freeze({mount,normal,valid,route,visit});
})();
