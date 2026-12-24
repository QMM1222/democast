import type { Page, Locator, CDPSession } from 'playwright';
import type { StepType } from './schema.js';

// Self-contained so Tabbit can run the same implementation in its Node session.
export async function gesture(page: Page, s: StepType) {
  const deadline = Date.now() + (s.timeoutMs ?? 15000);
  function remaining() {
    const ms = deadline - Date.now();
    if (ms <= 0) throw Error('Gesture timed out');
    return ms;
  }
  type Point = NonNullable<StepType['from']>;
  function locate(p: Point) {
    if (p.unit === 'px') return;
    const t = p.target ?? s.target;
    if (t?.role) return page.getByRole(t.role as Parameters<Page['getByRole']>[0], {name:t.name, exact:true});
    if (t?.placeholder) return page.getByPlaceholder(t.placeholder,{exact:true});
    if (t?.text) return page.getByText(t.text,{exact:true});
    if (t?.css) return page.locator(t.css);
    throw Error('Missing gesture target');
  }
  async function resolve(p: Point, loc?: Locator) {
    const el = await loc?.elementHandle({timeout:remaining()});
    return page.evaluate(({el,x,y})=>{
      let left=x??0, top=y??0;
      if (el) {
        const box=el.getBoundingClientRect();
        if (!box.width || !box.height) throw Error('Empty gesture target');
        left=box.left+Math.min(box.width-1, (x??0.5)*box.width);
        top=box.top+Math.min(box.height-1, (y??0.5)*box.height);
      }
      if(left<0 || top<0 || left>=innerWidth || top>=innerHeight) throw Error('Gesture outside viewport');
      const hit=document.elementFromPoint(left,top);
      if(!hit || (el && !el.contains(hit))) throw Error('Gesture target obscured at '+left+','+top);
      if(hit.closest(':disabled')) throw Error('Gesture target disabled');
      return {x:left,y:top};
    },{el,x:p.x,y:p.y}).finally(()=>el?.dispose());
  }
  const drag=s.action==='drag', touch=s.input==='touch';
  const source=drag?s.from!:s.position??{}, dest=drag?s.to!:undefined;
  const first=locate(source), last=dest && locate(dest);
  for(const loc of [last,first]){
    if(!loc) continue;
    await loc.waitFor({state:'visible',timeout:remaining()});
    await loc.scrollIntoViewIfNeeded({timeout:remaining()});
  }
  // Measure only after scrolling both targets, in viewport CSS pixels.
  const a=await resolve(source,first), b=dest?await resolve(dest,last):a;
  const distance=Math.hypot(b.x-a.x,b.y-a.y);
  if(drag && distance<1) throw Error('Drag endpoints coincide');
  const duration=s.speedPxPerSec?Math.max(1,Math.round(1000*distance/s.speedPxPerSec)):(s.durationMs??850);
  if(duration>120000) throw Error('Drag exceeds 120 seconds at the requested speed');
  if(drag && remaining()<duration) throw Error('Gesture timeout shorter than duration');
  const emulate=touch && await page.evaluate(()=>navigator.maxTouchPoints===0);
  const marker=await page.evaluateHandle(({a,touch,show})=>{
    const node=document.createElement('div');
    node.setAttribute('aria-hidden','true');
    node.style.cssText='all:initial;position:fixed;pointer-events:none;z-index:2147483647;width:26px;height:26px;left:0;top:0;border-radius:50%;box-sizing:border-box;filter:drop-shadow(0 1px 2px #0008)';
    if(touch) node.style.border='2px solid white';
    else {
      const arrow=document.createElement('div');
      arrow.style.cssText='position:absolute;left:50%;top:50%;width:18px;height:23px;background:white;clip-path:polygon(0 0,100% 65%,58% 65%,78% 94%,56% 100%,38% 72%,0 100%)';
      node.append(arrow);
    }
    const {paint}={paint(x:number,y:number,down:boolean){
      node.style.transform='translate('+(x-13)+'px,'+(y-13)+'px)';
      node.style.background=down?'rgba(48,168,255,.55)':touch?'#ffffff66':'transparent';
      node.style.boxShadow=down?'0 0 0 3px #ffffffaa':'none';
    }};
    paint(a.x,a.y,false);
    if(show) document.documentElement.append(node);
    const controller=new AbortController();
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'] as const)
      window.addEventListener(type,e=>paint(e.clientX,e.clientY,!!e.buttons),{capture:true,signal:controller.signal});
    // Native HTML drag and browser scrolling may cancel the pointer stream.
    window.addEventListener('dragover',e=>paint(e.clientX,e.clientY,true),{capture:true,signal:controller.signal});
    window.addEventListener('touchmove',e=>{
      const finger=e.touches[0];
      if(finger) paint(finger.clientX,finger.clientY,true);
    },{capture:true,passive:true,signal:controller.signal});
    return {remove(){controller.abort();node.remove()}};
  },{a,touch,show:s.pointer!==false});
  let cdp:CDPSession|undefined, pressed=false, navigated=false;
  function onFrame(frame:ReturnType<Page['mainFrame']>){if(frame===page.mainFrame()) navigated=true}
  page.on('framenavigated',onFrame);
  try {
    if(touch) {
      cdp=await page.context().newCDPSession(page);
      if(emulate) await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true});
    } else await page.mouse.move(a.x,a.y);
    if(s.pointer!==false) await page.waitForTimeout(90);
    const ready=await resolve(source,first);
    if(Math.hypot(ready.x-a.x,ready.y-a.y)>1) throw Error('Gesture target moved before press');
    if(dest){
      const end=await resolve(dest,last);
      if(Math.hypot(end.x-b.x,end.y-b.y)>1) throw Error('Drop target moved before press');
    }
    if(remaining()<(drag?duration:85)) throw Error('Insufficient gesture timeout');
    if(navigated) throw Error('Navigation before gesture');
    pressed=true;
    if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
    else await page.mouse.down();
    if(drag){
      // Schedule against elapsed time, so slow browser round trips don't accumulate.
      const start=Date.now();
      for(let i=1;;i++){
        const wait=Math.min(duration,i*1000/60)-(Date.now()-start);
        if(wait>0) await page.waitForTimeout(wait);
        remaining();
        if(navigated) throw Error('Navigation during drag');
        const t=Math.min(1,(Date.now()-start)/duration);
        const u=s.easing==='linear'?t:s.easing==='ease-in'?t*t:s.easing==='ease-out'?t*(2-t):t*t*(3-2*t);
        const x=a.x+(b.x-a.x)*u, y=a.y+(b.y-a.y)*u;
        if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
        else await page.mouse.move(x,y);
        if(t===1) break;
      }
      if(last && !(await last.isVisible())) throw Error('Drop target disappeared');
      if(navigated) throw Error('Navigation during drag');
    } else await page.waitForTimeout(85);
    if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.mouse.up();
    pressed=false;
    if(s.pointer!==false) await page.waitForTimeout(110);
  } finally {
    page.off('framenavigated',onFrame);
    if(pressed){
      if(cdp) await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}).catch(()=>{});
      else await page.mouse.up().catch(()=>{});
    }
    if(cdp){
      if(emulate) await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false}).catch(()=>{});
      await cdp.detach().catch(()=>{});
    }
    await marker.evaluate(m=>m.remove()).catch(()=>{});
    await marker.dispose().catch(()=>{});
  }
}
