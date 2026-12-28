/* Shared by Vedic and Western: hands a signed-in account (and an optional chat to open) to the other mode's site. */
(function(root){
  'use strict';
  const SITES={vedic:'https://drishti-2oe9.onrender.com/',western:'https://drishti-western.onrender.com/'};
  function siteUrl(philosophy){
    const tabs=[...document.querySelectorAll('.mode-tab')];
    const tab=tabs.find(item=>item.textContent.trim().toLowerCase()===philosophy);
    return (tab&&tab.getAttribute('href'))||SITES[philosophy];
  }
  function adopt(tokenKey,emailKey){
    const out={open:''};
    try{
      const hash=String(location.hash||'').replace(/^#/,'');
      if(!hash||!/(^|&)(t|open|from|dk)=/.test(hash))return out;
      const params=new URLSearchParams(hash),token=params.get('t'),email=params.get('e');
      if(token&&/^[\w.-]+$/.test(token)){sessionStorage.setItem(tokenKey,token);if(email)sessionStorage.setItem(emailKey,email)}
      const from=params.get('from');if(from==='vedic'||from==='western')document.documentElement.dataset.modeFrom=from;
      const dk=params.get('dk');if(dk&&root.DrishtiVault)out.keyChanged=root.DrishtiVault.adopt(dk);
      const open=params.get('open');if(open&&/^[0-9a-f-]{36}$/i.test(open))out.open=open;
      window.history.replaceState(null,'',location.pathname+location.search);
    }catch{}
    return out;
  }
  function link(philosophy,auth,id){
    const base=new URL(siteUrl(philosophy),location.href),params=new URLSearchParams();
    params.set('from',philosophy==='western'?'vedic':'western');
    if(auth&&auth.token){params.set('t',auth.token);if(auth.email)params.set('e',auth.email)}
    if(id)params.set('open',id);
    if(root.DrishtiVault&&root.DrishtiVault.ready)params.set('dk',root.DrishtiVault.key());
    const text=params.toString();return text?`${base.origin}${base.pathname}${base.search}#${text}`:base.href;
  }
  function wireTabs(getAuth){
    document.querySelectorAll('.mode-tab:not(.active)').forEach(tab=>tab.addEventListener('click',event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.button)return;
      event.preventDefault();const target=link(tab.textContent.trim().toLowerCase(),getAuth()||{});
      const root=document.documentElement;
      if(root.classList.contains('mode-leaving'))return;
      const previous=document.querySelector('.mode-tab.active');
      const title=document.querySelector('.jv-title span');
      const chart=document.querySelector('.chat-kundli-button');
      const input=document.querySelector('#messageInput');
      const oldTitle=title?.textContent,oldChart=chart?.textContent,oldHint=input?.placeholder;
      const western=tab.textContent.trim()==='Western';
      function select(active,inactive){
        inactive.classList.remove('active');inactive.removeAttribute('aria-current');
        active.classList.add('active');active.setAttribute('aria-current','page');
      }
      root.classList.add('mode-leaving');
      select(tab,previous);
      if(title)title.textContent=tab.textContent.trim();
      if(chart)chart.textContent=western?'View chart':'View Kundli';
      if(input)input.placeholder=western?'Birth details or a question…':'Message Futurifly…';
      window.addEventListener('pageshow',()=>{
        root.classList.remove('mode-leaving');
        select(previous,tab);
        if(title)title.textContent=oldTitle;
        if(chart)chart.textContent=oldChart;
        if(input)input.placeholder=oldHint;
      },{once:true});
      location.href=target;
    }));
  }
  function badge(philosophy){
    const span=document.createElement('span');span.className=`mode-badge ${philosophy==='western'?'western':'vedic'}`;
    span.textContent=philosophy==='western'?'Western':'Vedic';return span;
  }
  root.DrishtiBridge={adopt,link,wireTabs,badge,siteUrl};
})(typeof window!=='undefined'?window:globalThis);
