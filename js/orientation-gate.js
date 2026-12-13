// Mobile-only presentation/input gate. Original game state and media stay mounted.
(()=>{
 if(window.GameSimuOrientation)return;
 const mobile=!!navigator.userAgentData?.mobile||/Android|iPhone|iPad|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 if(!mobile)return;
 const script=new URL(document.currentScript.src),art=new URL('../assets/orientation/large.jpg',script);
 if(script.searchParams.has('gs_v'))art.searchParams.set('gs_v',script.searchParams.get('gs_v'));
 let parentGate=null;try{if(top!==window)parentGate=top.GameSimuOrientation||null;}catch{}
 const change='gamesimu-orientation-change',pending=new Set(),known=new Set(),seen=new WeakSet(),inert=new Map();
 const play=HTMLMediaElement.prototype.play,pause=HTMLMediaElement.prototype.pause;
 let blocked=false,dialog=null,bodyObserver=null,releasePad=false;
 function portrait(){const type=screen.orientation?.type;if(type)return type.startsWith('portrait');if(typeof window.orientation==='number')return Math.abs(window.orientation)!==90;return matchMedia('(orientation: portrait)').matches;}
 const isBlocked=()=>parentGate?parentGate.blocked:blocked;
 function remember(el){if(!seen.has(el)){seen.add(el);known.add(new WeakRef(el));}}
 HTMLMediaElement.prototype.play=function(...args){remember(this);if(isBlocked()){pending.add(this);return Promise.resolve();}pending.delete(this);return play.apply(this,args);};
 HTMLMediaElement.prototype.pause=function(...args){pending.delete(this);return pause.apply(this,args);};
 document.addEventListener('play',e=>{const el=e.target;if(!(el instanceof HTMLMediaElement))return;remember(el);if(isBlocked()){pending.add(el);pause.call(el);}},true);
 const rawPads=navigator.getGamepads?.bind(navigator);
 if(rawPads)try{Object.defineProperty(navigator,'getGamepads',{configurable:true,value(){const pads=rawPads();if(isBlocked()){releasePad=true;return [];}if(releasePad){if([...pads].some(p=>p&&(p.buttons.some(b=>b.pressed)||p.axes.some(a=>Math.abs(a)>.25))))return [];releasePad=false;}return pads;}});}catch{}
 const block=e=>{if(!isBlocked())return;e.preventDefault();e.stopImmediatePropagation();};
 for(const name of ['keydown','keyup','click','dblclick','pointerdown','pointerup','touchstart','touchmove','touchend','wheel'])window.addEventListener(name,block,{capture:true,passive:false});
 function pauseMedia(){for(const el of document.querySelectorAll('video,audio'))remember(el);for(const ref of known){const el=ref.deref();if(!el){known.delete(ref);continue;}if(!el.paused&&!el.ended){pending.add(el);pause.call(el);}}}
 function resumeMedia(){const queued=[...pending];pending.clear();for(const el of queued)if(!el.ended&&(el.currentSrc||el.src||el.srcObject))el.play().catch(()=>{});}
 function isolate(){if(!document.body||!dialog)return;for(const el of document.body.children){if(el===dialog||el.contains(dialog)||el===document.fullscreenElement||['SCRIPT','STYLE','LINK'].includes(el.tagName)){if(inert.has(el)){el.inert=inert.get(el);inert.delete(el);}continue;}if(!inert.has(el))inert.set(el,el.inert);el.inert=true;}}
 function restore(){for(const[el,value]of inert)el.inert=value;inert.clear();}
 const style=document.createElement('style');style.textContent=`
 html[data-gamesimu-portrait]:not([data-gamesimu-orientation-mounted]) body{visibility:hidden!important}
 #gamesimu-orientation-gate{visibility:visible!important;position:fixed;inset:0;margin:0;border:0;outline:0;padding:0;width:100vw;height:100vh;width:100dvw;height:100dvh;max-width:none;max-height:none;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;z-index:2147483647;touch-action:none;overscroll-behavior:none;box-shadow:none}
 #gamesimu-orientation-gate:not([open]){display:none!important}
 #gamesimu-orientation-gate::backdrop{background:#000}
 #gamesimu-orientation-gate .rotate-art{position:relative;flex:none;width:min(740px,190vw);aspect-ratio:740/416;pointer-events:none;user-select:none}
 #gamesimu-orientation-gate img{position:absolute;display:block;max-width:none;pointer-events:none;user-select:none}
 #gamesimu-orientation-gate .rotate-arc{position:absolute;left:0;width:100%;height:35%;overflow:hidden;z-index:2;mix-blend-mode:screen}
 #gamesimu-orientation-gate .rotate-arc img{left:0;width:100%;height:auto}
 #gamesimu-orientation-gate .rotate-top{top:0}#gamesimu-orientation-gate .rotate-top img{top:0}
 #gamesimu-orientation-gate .rotate-bottom{bottom:0}#gamesimu-orientation-gate .rotate-bottom img{bottom:0}
 #gamesimu-orientation-gate .rotate-phone{position:absolute;left:36.351351%;top:36.057692%;width:27.297297%;height:27.884615%;overflow:hidden;mix-blend-mode:screen;transform-origin:center;animation:gamesimu-phone-turn 2.8s ease-in-out infinite}
 #gamesimu-orientation-gate .rotate-phone img{width:366.336634%;height:358.62069%;left:-133.168317%;top:-129.310345%}
 @keyframes gamesimu-phone-turn{0%,10%{transform:rotate(-90deg)}45%,85%{transform:rotate(0deg)}100%{transform:rotate(-90deg)}}
 `;document.head.append(style);
 function render(){document.documentElement.toggleAttribute('data-gamesimu-portrait',blocked);if(!dialog)return;
  const full=document.fullscreenElement;let delegated=false;try{delegated=full?.tagName==='IFRAME'&&!!full.contentWindow.GameSimuOrientation;}catch{}
  if(full&&full.tagName!=='IFRAME'&&!full.contains(dialog)){if(dialog.open)dialog.close();full.append(dialog);}else if(!full&&dialog.parentElement!==document.body){if(dialog.open)dialog.close();document.body.append(dialog);}
  if(blocked){isolate();if(delegated){if(dialog.open)dialog.close();}else if(!dialog.open)dialog.showModal();}else{restore();if(dialog.open)dialog.close();}
 }
 function update(){const next=parentGate?parentGate.blocked:portrait();if(next===blocked){render();return;}blocked=next;render();window.dispatchEvent(new Event(change));if(blocked)pauseMedia();else resumeMedia();}
 function mount(){if(!document.body||dialog)return;dialog=document.createElement('dialog');dialog.id='gamesimu-orientation-gate';dialog.setAttribute('aria-label','Rotate your phone to landscape');dialog.setAttribute('aria-modal','true');dialog.setAttribute('closedby','none');dialog.tabIndex=-1;
  dialog.innerHTML='<div class="rotate-art" aria-hidden="true"><div class="rotate-arc rotate-top"><img alt=""></div><div class="rotate-phone"><img alt=""></div><div class="rotate-arc rotate-bottom"><img alt=""></div></div>';
  for(const im of dialog.querySelectorAll('img')){im.src=art.href;im.draggable=false;}
  dialog.addEventListener('cancel',e=>e.preventDefault());dialog.addEventListener('close',()=>{if(blocked)queueMicrotask(render);});document.body.append(dialog);
  bodyObserver=new MutationObserver(()=>{if(blocked)isolate();});bodyObserver.observe(document.body,{childList:true});render();document.documentElement.setAttribute('data-gamesimu-orientation-mounted','');
 }
 const refresh=()=>{parentGate?.refresh();update();};
 window.GameSimuOrientation=Object.freeze({get blocked(){return isBlocked();},refresh});
 if(parentGate)top.addEventListener(change,update);
 for(const name of ['resize','orientationchange','pageshow'])window.addEventListener(name,refresh);
 screen.orientation?.addEventListener?.('change',refresh);
 document.addEventListener('fullscreenchange',render);
 window.addEventListener('pagehide',e=>{if(e.persisted)return;if(parentGate)top.removeEventListener(change,update);bodyObserver?.disconnect();pending.clear();known.clear();inert.clear();});
 update();if(document.body)mount();else{const boot=new MutationObserver(()=>{if(document.body){boot.disconnect();mount();}});boot.observe(document.documentElement,{childList:true});}
})();
