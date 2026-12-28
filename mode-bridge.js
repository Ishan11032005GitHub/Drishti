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
  let navigate;
  function wireTabs(getAuth,activate){
    const current=document.querySelector('.mode-tab.active');
    const other=document.querySelector('.mode-tab:not(.active)');
    if(!current||!other)return;
    const mode=current.textContent.trim().toLowerCase();
    const peer=other.textContent.trim().toLowerCase();
    const origin=new URL(SITES[peer]).origin;
    const embedded=window.parent!==window;
    const trusted=location.origin===new URL(SITES[mode]).origin;
    const child=embedded&&trusted&&document.referrer.startsWith(origin+'/');
    const shell=document.querySelector('.shell');
    const title=document.querySelector('.jv-title span');
    const localTitle=title?.textContent;
    let frame,ready=false,pending=null,visible=false;
    const send=(target,data)=>target.postMessage({channel:'futurifly-mode',...data},origin);
    const state=id=>({auth:getAuth()||{},id,deviceKey:root.DrishtiVault?.ready?root.DrishtiVault.key():null,theme:document.documentElement.dataset.theme||'light'});
    function select(active,inactive){
      inactive.classList.remove('active');inactive.removeAttribute('aria-current');
      active.classList.add('active');active.setAttribute('aria-current','page');
      if(title)title.textContent=active===current?localTitle:active.textContent.trim();
    }
    function showRemote(){
      if(!ready||!pending)return;
      send(frame.contentWindow,{type:'activate',...state(pending.id)});
      pending=null;visible=true;
      shell.removeAttribute('aria-busy');
      frame.classList.add('visible');
      shell.inert=true;
      frame.focus();
    }
    function showLocal(data){
      visible=false;
      frame.classList.remove('visible');
      shell.inert=false;
      select(current,other);
      activate(data);
      current.focus({preventScroll:true});
    }
    if(trusted&&(!embedded||child)){
      window.addEventListener('message',event=>{
        const data=event.data;
        if(event.origin!==origin||event.source!==(child?window.parent:frame?.contentWindow)||(!data?.channel&&data?.type!=='drishti-open')||(data.channel&&data.channel!=='futurifly-mode'))return;
        if(child&&data.type==='activate'){
          select(current,other);
          activate(data);
          return;
        }
        if(!child&&data.type==='ready'){
          ready=true;
          showRemote();
        }else if(!child&&visible&&data.type==='return'){
          showLocal(data);
        }else if(!child&&visible&&data.type==='drishti-open'){
          if(typeof data.url!=='string'||!/^https:\/\/(www\.)?jeevaniti\.com\//.test(data.url))return;
          const url=new URL(data.url);
          if(url.origin==='https://jeevaniti.com'||url.origin==='https://www.jeevaniti.com')location.assign(url.href);
        }
      });
      if(child){
        send(window.parent,{type:'ready'});
      }else{
        frame=document.createElement('iframe');
        frame.className='mode-view';
        frame.title=other.textContent.trim()+' astrology';
        frame.setAttribute('allow','microphone '+origin);
        frame.referrerPolicy='origin';
        frame.src=SITES[peer];
        document.body.append(frame);
      }
    }
    navigate=(philosophy,id)=>{
      if(philosophy!==peer||(!child&&!frame)){
        location.href=link(philosophy,getAuth(),id);
        return;
      }
      if(child){
        send(window.parent,{type:'return',...state(id)});
        return;
      }
      if(visible||pending)return;
      select(other,current);
      pending={id};
      showRemote();
      if(pending){
        shell.setAttribute('aria-busy','true');
        setTimeout(()=>{
          if(!pending)return;
          pending=null;
          shell.removeAttribute('aria-busy');
          select(current,other);
          other.title='The other mode is still loading. Try again.';
        },15000);
      }
    };
    [current,other].forEach(tab=>tab.addEventListener('click',event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.button)return;
      event.preventDefault();
      if(tab===other)navigate(peer);
    }));
  }
  function openMode(philosophy,id){navigate(philosophy,id)}
  function badge(philosophy){
    const span=document.createElement('span');span.className=`mode-badge ${philosophy==='western'?'western':'vedic'}`;
    span.textContent=philosophy==='western'?'Western':'Vedic';return span;
  }
  root.DrishtiBridge={adopt,openMode,link,wireTabs,badge,siteUrl};
})(typeof window!=='undefined'?window:globalThis);
