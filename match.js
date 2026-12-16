(function(){
  const $=s=>document.querySelector(s),f=$('#f'),out=$('#out'),err=$('#err'),go=$('#go');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  f.addEventListener('submit',async event=>{
    event.preventDefault();err.textContent='';out.replaceChildren();go.disabled=true;go.textContent='Matching…';
    const v=n=>f.elements[n].value.trim();
    try{
      const response=await fetch('/api/matching',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({boy:{name:v('bn'),dob:v('bd'),time:v('bt'),place:v('bp')},girl:{name:v('gn'),dob:v('gd'),time:v('gt'),place:v('gp')}})});
      const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'Could not match these charts.');
      render(data)
    }catch(error){err.textContent=error.message}finally{go.disabled=false;go.textContent='Match kundlis'}
  });
  function render({result:r,boy,girl}){
    const card=el('div','card'),top=el('div','score'),ring=el('div','ring'),inner=el('span','',`${r.total}`);ring.style.setProperty('--pct',String(Math.round(r.total/r.max*100)));ring.append(inner);
    const info=el('div');info.append(el('div','verdict',r.verdict),el('div','',`${r.total} of ${r.max} gunas · ${boy.name} (${r.boy.moonSign}, ${r.boy.nakshatra}) & ${girl.name} (${r.girl.moonSign}, ${r.girl.nakshatra})`));top.append(ring,info);card.append(top);
    const table=el('table'),head=el('tr');['Koota','Score','','What it shows'].forEach(t=>head.append(el('th','',t)));table.append(head);
    r.kootas.forEach(k=>{const row=el('tr');const bar=el('div','bar'),fill=el('i');fill.style.width=`${k.score/k.max*100}%`;bar.append(fill);const c=el('td');c.append(bar);row.append(el('td','',k.name),el('td','',`${k.score} / ${k.max}`),c,el('td','',k.detail));table.append(row)});card.append(table);
    r.notes.forEach(n=>card.append(el('div','note',n)));out.append(card);out.scrollIntoView({behavior:'smooth'});
  }
})();
