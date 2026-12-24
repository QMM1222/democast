import type { Page } from 'playwright';
import type { StepType } from './schema.js';
import type { TabbitSession } from './tabbit.js';

export type VisualCandidate={css:string;text:string;top:number;bottom:number;viewport:number};
export type ScheduledVisual={at:number;target:NonNullable<StepType['target']>;source:'plan'|'automatic'};

/** Serialized into either browser backend. Collect only the current page's content. */
export function collectVisualCandidates():VisualCandidate[]{
  const root=document.querySelector('main,[role="main"]')||document.body;
  const cssPath=(el:Element)=>{
    const parts:string[]=[];
    for(let node:Element|null=el;node&&node!==document.documentElement;node=node.parentElement){
      if(node.id&&document.querySelectorAll('#'+CSS.escape(node.id)).length===1){parts.unshift('#'+CSS.escape(node.id));break;}
      const tag=node.tagName.toLowerCase();
      const peers=node.parentElement?Array.from(node.parentElement.children).filter(e=>e.tagName===node!.tagName):[node];
      parts.unshift(`${tag}:nth-of-type(${peers.indexOf(node)+1})`);
    }
    return parts.join(' > ');
  };
  return Array.from(root.querySelectorAll('h1,h2,h3,h4,[role="heading"],p,label,button,a,dt,dd,select,[role="button"],[role="option"],[role="tab"],span,div')).slice(0,500).flatMap(el=>{
    const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
    if(!rect.width||!rect.height||style.visibility==='hidden'||style.display==='none'||el.closest('nav,header,footer,[role="dialog"],dialog'))return [];
    // Custom controls often put their short labels in otherwise unsemantic leaves.
    if(el.matches('span,div')&&!el.hasAttribute('role')&&(el.children.length>0||(el.textContent||'').length>100))return [];
    const text=(el.getAttribute('aria-label')||(el.matches('select')?Array.from(el.querySelectorAll('option')).map(o=>o.textContent).join(' '):(el as HTMLElement).innerText||el.textContent)||'').replace(/\s+/g,' ').trim().slice(0,400);
    return text?[{css:cssPath(el),text,top:rect.top,bottom:rect.bottom,viewport:innerHeight}]:[];
  });
}

const stop=new Set('the a an and or to of in on with your you can for is are this that it as be by from we our will use into its at then also'.split(' '));
function tokens(text:string){
  const values=text.toLowerCase().match(/[a-z0-9]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu)||[];
  return new Set(values.flatMap(v=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v)?Array.from(v).slice(0,-1).map((c,i)=>c+Array.from(v)[i+1]):v.length>2&&!stop.has(v)?[v]:[]));
}

const genericLabels=new Set('continue next back previous submit cancel close open select choose start done yes no click here button option'.split(' '));

/** Schedule relevant read-only focus changes using actual speech duration. */
export function inferVisuals(text:string,duration:number,candidates:VisualCandidate[],interval=4,stepTarget?:StepType['target']):ScheduledVisual[]{
  if(duration<6)return [];
  const chunks=text.split(/[.!?。！？;；]|,\s+/u).map(s=>s.trim()).filter(Boolean);
  const used=new Set<string>(),result:ScheduledVisual[]=[];
  const all=tokens(text),context=tokens([stepTarget?.name,stepTarget?.text,stepTarget?.placeholder].filter(Boolean).join(' '));
  const count=Math.min(6,Math.floor((duration-1.5)/interval));
  for(let i=1;i<=count;i++){
    const seconds=i*Math.max(interval,(duration-1.5)/(count+1)),at=seconds/duration;
    const total=chunks.reduce((sum,c)=>sum+c.length,0);let cursor=0;
    const chunk=chunks.find(c=>{cursor+=c.length;return cursor>=at*total;})||text;
    const wanted=tokens(chunk);
    const ranked=candidates.filter(c=>!used.has(c.css)).map(c=>{
      const words=tokens(c.text);const matches=[...wanted].filter(t=>words.has(t)).length;
      const extra=[...all].filter(t=>words.has(t)).length;
      // A whole, distinctive short label is a useful anchor even if it occurs in
      // another clause. Generic navigation words never qualify on their own.
      const shortAnchor=words.size>0&&words.size<=3&&[...words].every(t=>all.has(t)&&!genericLabels.has(t));
      const contextual=[...context].filter(t=>words.has(t)&&all.has(t)&&!genericLabels.has(t)).length;
      const score=matches/Math.max(1,wanted.size)+extra/Math.max(1,all.size)*0.2
        +(shortAnchor?0.3:0)+(contextual?0.25:0);
      return {c,score,relevant:(matches>=2&&score>=0.25)||shortAnchor||(contextual>0&&words.size<=4&&extra/words.size>=0.5)};
    }).filter(x=>x.relevant).sort((a,b)=>b.score-a.score||a.c.text.length-b.c.text.length);
    const chosen=ranked[0]?.c;
    if(chosen){used.add(chosen.css);result.push({at,target:{css:chosen.css},source:'automatic'});}
  }
  return result;
}

export type FocusResult={status:'already_visible'|'scrolled'|'unable_to_reveal';before:number;after:number;top:number};

/** Self-contained so both browser backends execute identical visibility rules. */
async function revealVisual(el:Element):Promise<FocusResult>{
  const available=()=>{const r=el.getBoundingClientRect(),style=getComputedStyle(el);return r.width>0&&r.height>0&&style.visibility!=='hidden'&&style.display!=='none'&&!el.closest('dialog,[role="dialog"]');};
  if(!available())throw Error('Visual target unavailable');
  const visible=()=>{
    const r=el.getBoundingClientRect();
    let top=0,left=0,bottom=innerHeight,right=innerWidth;
    for(let parent=el.parentElement;parent;parent=parent.parentElement){
      const s=getComputedStyle(parent),p=parent.getBoundingClientRect();
      if(/auto|scroll|hidden|clip/.test(s.overflowY)){top=Math.max(top,p.top);bottom=Math.min(bottom,p.bottom);}
      if(/auto|scroll|hidden|clip/.test(s.overflowX)){left=Math.max(left,p.left);right=Math.min(right,p.right);}
    }
    if(r.top<top||r.bottom>bottom||r.left<left||r.right>right)return false;
    // Check edge/centre points as well, so a fixed header is not considered visible content.
    return [r.top+Math.min(2,r.height/2),(r.top+r.bottom)/2,r.bottom-Math.min(2,r.height/2)].every(y=>{
      const hit=document.elementFromPoint((r.left+r.right)/2,y);return hit===el||!!(hit&&el.contains(hit));
    });
  };
  const before=window.scrollY,top=el.getBoundingClientRect().top;
  if(visible())return {status:'already_visible',before,after:before,top};
  el.scrollIntoView({behavior:'smooth',block:'center',inline:'nearest'});
  // Includes nested scrolling containers; scrollY alone cannot detect their motion.
  let previous=top,stable=0;
  for(let i=0;i<20;i++){
    await new Promise(r=>setTimeout(r,40));
    const current=el.getBoundingClientRect().top;
    stable=Math.abs(current-previous)<0.5?stable+1:0;previous=current;
    if(i>=3&&stable>=3)break;
  }
  return {status:visible()?'scrolled':'unable_to_reveal',before,after:window.scrollY,top};
}

/** Scroll only; never click, fill, submit, navigate or call another model. */
export async function focusVisual(page:Page|undefined,tabbit:TabbitSession|undefined,target:ScheduledVisual['target']):Promise<FocusResult>{
  const script=`const t=${JSON.stringify(target)};let loc;if(t.role)loc=page.getByRole(t.role,{name:t.name,exact:true});else if(t.placeholder)loc=page.getByPlaceholder(t.placeholder,{exact:true});else if(t.text)loc=page.getByText(t.text,{exact:true});else if(t.css)loc=page.locator(t.css);else throw Error('Visual cue has no target');if(await loc.count()!==1)throw Error('Visual cue must identify exactly one element');return await loc.evaluate(${revealVisual.toString()},{},{timeout:2000});`;
  if(tabbit)return tabbit.node(script,5000);
  const t=target;
  const loc=t.role?page!.getByRole(t.role as any,{name:t.name,exact:true}):t.placeholder?page!.getByPlaceholder(t.placeholder,{exact:true}):t.text?page!.getByText(t.text,{exact:true}):page!.locator(t.css!);
  if(await loc.count()!==1)throw Error('Visual cue must identify exactly one element');
  return loc.evaluate(revealVisual,{},{timeout:2000});
}

export async function visualCandidates(page:Page|undefined,tabbit:TabbitSession|undefined):Promise<VisualCandidate[]>{
  return tabbit?tabbit.node(`return await page.evaluate(${collectVisualCandidates.toString()});`):page!.evaluate(collectVisualCandidates);
}
