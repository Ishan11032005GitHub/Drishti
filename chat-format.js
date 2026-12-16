/* Safe mini-formatter for chat replies: headings, bullets, numbered lists, tables, bold and "Pushback:" notes. No innerHTML. */
(function(root){
  'use strict';
  const RICH=/(^|\n)\s*(#{1,4}\s|[-•*]\s|\d+[.)]\s|\|.+\||\*\*[^*\n]+\*\*\s*$)|\*\*[^*\n]+\*\*|\[[^\]\n]{1,120}\]\(https?:\/\/[^\s)]+\)/;
  const isRich=text=>RICH.test(String(text||''));
  const SAFE_HOST=/(^|\.)jeevaniti\.(com|onrender\.com)$/i;
  function inline(parent,text){
    const parts=String(text).split(/(\*\*[^*\n]+\*\*|\[[^\]\n]{1,120}\]\(https?:\/\/[^\s)]+\))/g);
    for(const part of parts){
      if(!part)continue;
      let link;
      if(/^\*\*[^*\n]+\*\*$/.test(part)){const strong=document.createElement('strong');strong.textContent=part.slice(2,-2);parent.appendChild(strong)}
      else if((link=/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part))){
        let url=null;try{url=new URL(link[2])}catch{}
        if(url&&SAFE_HOST.test(url.hostname)){const a=document.createElement('a');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=link[1];parent.appendChild(a)}
        else parent.appendChild(document.createTextNode(link[1]));
      }
      else parent.appendChild(document.createTextNode(part));
    }
  }
  function render(text){
    const fragment=document.createDocumentFragment(),lines=String(text||'').replace(/\r/g,'').split('\n');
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
