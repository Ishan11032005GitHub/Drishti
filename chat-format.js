/* Safe mini-formatter for chat replies: headings, bullets, numbered lists, tables, bold and "Pushback:" notes. No innerHTML. */
(function(root){
  'use strict';
  const RICH=/(^|\n)\s*(#{1,4}\s|[-•*]\s|\d+[.)]\s|\|.+\||\*\*[^*\n]+\*\*\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]{1,512}\]\(https?:\/\/[^\s)]+\)/;
  // Older saved replies used one dot-separated reference paragraph. Normalize only
  // this heading, leaving the surrounding consultation and already-bulleted replies alone.
  const referenceList=text=>String(text||'').replace(/^[ \t]*(?:\*\*Traditional references:\*\*|Traditional references:)[ \t]+([^\n]+)$/gim,(_,body)=>
    '**Traditional references:**\n'+body.split(/\s+·\s+/).map(item=>'- '+item.trim()).join('\n'));
  const isRich=text=>RICH.test(referenceList(text));
  const SAFE_HOST=/(^|\.)jeevaniti\.(com|onrender\.com)$/i;
  // External citation links are allowed only if they exactly match a curated book
  // URL from our shared evidence module; never trust arbitrary model-generated URLs.
  const safeLink=url=>url&&url.protocol==='https:'&&(SAFE_HOST.test(url.hostname)||Object.values(root.DrishtiPrediction?.SOURCES||{}).some(source=>source.url===url.href));
  function inline(parent,text){
    const parts=String(text).split(/(\*\*[^*\n]+\*\*|\[[^\]\n]{1,512}\]\(https?:\/\/[^\s)]+\))/g);
    for(const part of parts){
      if(!part)continue;
      let link;
      if(/^\*\*[^*\n]+\*\*$/.test(part)){const strong=document.createElement('strong');strong.textContent=part.slice(2,-2);parent.appendChild(strong)}
      else if((link=/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part))){
        let url=null;try{url=new URL(link[2])}catch{}
        if(safeLink(url)){const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=link[1];parent.appendChild(a)}
        else parent.appendChild(document.createTextNode(link[1]));
      }
      else parent.appendChild(document.createTextNode(part));
    }
  }
  function render(text){
    const fragment=document.createDocumentFragment(),lines=referenceList(text).replace(/\r/g,'').split('\n');
    let list=null,listType='',table=null,paragraph=null;
    const closeList=()=>{list=null;listType=''},closeTable=()=>{table=null},closeParagraph=()=>{paragraph=null};
    const closeAll=()=>{closeList();closeTable();closeParagraph()};
    for(const raw of lines){
      const line=raw.trimEnd(),trimmed=line.trim();
      if(!trimmed){closeAll();continue}
      let m;
      if((m=/^#{1,4}\s+(.+)$/.exec(trimmed))||(m=/^\*\*([^*\n]+)\*\*:?$/.exec(trimmed))){closeAll();const h=document.createElement('div');h.className='msg-heading';inline(h,m[1].replace(/:$/,''));fragment.appendChild(h);continue}
      if(/^\|.*\|$/.test(trimmed)){
        closeList();closeParagraph();
        if(/^\|[\s:|-]+\|$/.test(trimmed))continue;
        const cells=trimmed.slice(1,-1).split('|').map(cell=>cell.trim());
        if(!table){const wrap=document.createElement('div');wrap.className='msg-table-wrap';table=document.createElement('table');table.className='msg-table';wrap.appendChild(table);fragment.appendChild(wrap);const row=document.createElement('tr');for(const cell of cells){const th=document.createElement('th');inline(th,cell);row.appendChild(th)}const head=document.createElement('thead');head.appendChild(row);table.appendChild(head);table.appendChild(document.createElement('tbody'))}
        else{const row=document.createElement('tr');for(const cell of cells){const td=document.createElement('td');inline(td,cell);row.appendChild(td)}table.tBodies[0].appendChild(row)}
        continue;
      }
      closeTable();
      if((m=/^[-•*]\s+(.+)$/.exec(trimmed))){closeParagraph();if(listType!=='ul'){list=document.createElement('ul');list.className='msg-list';fragment.appendChild(list);listType='ul'}const li=document.createElement('li');inline(li,m[1]);list.appendChild(li);continue}
      if((m=/^\d+[.)]\s+(.+)$/.exec(trimmed))){closeParagraph();if(listType!=='ol'){list=document.createElement('ol');list.className='msg-list';fragment.appendChild(list);listType='ol'}const li=document.createElement('li');inline(li,m[1]);list.appendChild(li);continue}
      closeList();
      const p=document.createElement('p');p.className=/^(?:Pushback|Caveat|Note|Caution)\s*:/i.test(trimmed)?'msg-note':'msg-para';inline(p,trimmed);fragment.appendChild(p);
    }
    return fragment;
  }
  root.DrishtiFormat={isRich,render};
})(typeof window!=='undefined'?window:globalThis);
