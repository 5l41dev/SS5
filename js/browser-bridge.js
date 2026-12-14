// Browser-only adapter. Upstream source notices are in docs/third-party-notices.md.
// No native transport, executable launching, system services or remote APIs.
(() => {
  'use strict';
  const listeners=new Map(), storageKey='ps5-browser-port.v1';
  const emit=(name,value)=>{for(const cb of listeners.get(name)||[])cb(structuredClone(value));};
  const nativeKeys=new Set('folders emulators sgdbKey captureDir scanSteam scanEpic scanXbox scanUbisoft rescanOnStartup steamAutoUpdate steamOwned epicOwned autoUpdateCheck overlay overlayHotkey pauseGames controllerPassthrough captureEnabled steamAchievements debugMode debugHud debugTrace themeMusic padRateUsb padRateBt hardwareAcceleration preferDirect onLaunch restoreOnExit'.split(' '));
  let settings={},games=[],defaults={},savedGames={};
  const info={version:'1.0.3',platform:'Local · Steam library',electron:'Not used',chrome:navigator.userAgent.includes('Firefox/')?'Firefox':navigator.userAgent.match(/Chrom(?:e|ium)\/([\d.]+)/)?.[1]||'Browser',webview:'Browser',autostart:false,sgdb:false,sgdbKey:false,browser:true};
  const win=()=>({fullscreen:!!document.fullscreenElement,focused:!window.browserGameSession?.active&&document.hasFocus()});
  const imageData=value=>typeof value==='string'&&value.length<3*1024*1024&&/^data:image\/(png|jpeg|webp);base64,/.test(value);
  const artKinds=['hero','logo','capsule','banner','icon'];
  const browserGames=new Set(['browser-the-last-of-us-part-ii-remastered','browser-marvels-spider-man-2','browser-elden-ring','browser-hogwarts-legacy','browser-grand-theft-auto-v','browser-god-of-war-ragnarok','browser-forza-horizon-6','browser-forza-horizon-5','browser-cyberpunk-2077','browser-black-myth-wukong','browser-battlefield-6','browser-ea-sports-fc-27','browser-grand-theft-auto-vi','browser-red-dead-redemption-2']);
  function localGamePatch(patch={}) {
    const result={};
    for(const key of ['favorite','hidden','removed'])if(typeof patch[key]==='boolean')result[key]=patch[key];
    if(typeof patch.name==='string'&&patch.name.trim())result.name=patch.name.trim().slice(0,160);
    if(['game','media'].includes(patch.category))result.category=patch.category;
    if(Number.isInteger(patch.rating)&&patch.rating>=0&&patch.rating<=5)result.rating=patch.rating;
    if(typeof patch.notes==='string')result.notes=patch.notes.slice(0,1000);
    if(patch.browserArt&&typeof patch.browserArt==='object')result.browserArt=Object.fromEntries(Object.entries(patch.browserArt).filter(([key,value])=>artKinds.includes(key)&&imageData(value)));
    return result;
  }
  function notify(body,feature){emit('notify',{title:'Browser version',body,feature,icon:'info',kind:'system'});}
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify({settings,games:savedGames}));}catch{notify('Browser storage is unavailable. Changes last for this visit.');}}
  function unavailable(method){const error=new Error('This feature requires the Windows launcher and is unavailable in this browser.');error.name='BrowserUnsupportedError';error.feature=method;notify(error.message,method);throw error;}
  function offline(){throw new Error('Live services are disabled in this local browser version.');}
  // Steam: the signed-in account and its games come from the local server (server.js).
  let steamAccount=null,steamAccounts=[],autostart={available:false,on:false};
  const steamLibrary=()=>fetch('/api/steam/games').then(r=>r.ok?r.json():{games:[]}).then(r=>Array.isArray(r.games)?r.games:[]).catch(()=>[]);
  const steamMe=fetch('/api/steam/me').then(r=>r.ok?r.json():{}).then(r=>{steamAccounts=Array.isArray(r.accounts)?r.accounts:[];return (steamAccount=r.account||null);}).catch(()=>null);
  const autostartReady=fetch('/api/system/autostart').then(r=>r.ok?r.json():null).then(r=>{if(r)autostart=r;}).catch(()=>{});
  const steamPic=a=>typeof a.avatar==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(a.avatar)?a.avatar:null;
  const profileOvr=()=>{try{return JSON.parse(localStorage.getItem('ss5-profile-overrides')||'{}');}catch{return {};}};
  const steamProfiles=()=>{const o=profileOvr();return steamAccounts.map(a=>{const x=o[`steam-${a.steamid}`]||{};return {id:`steam-${a.steamid}`,name:x.name||a.name,avatar:0,image:x.image||steamPic(a),steam:true};});};
  const steamAppId=id=>(/^steam-(\d+)$/.exec(String(id))||[])[1]||null;
  const steamPost=url=>fetch(url,{method:'POST'}).then(r=>{if(!r.ok)throw new Error('The local server refused the request.');return r.json();});
  const ready=Promise.all([fetch('config/browser-defaults.json').then(r=>r.json()),steamLibrary(),steamMe,autostartReady]).then(([d,g])=>{
    defaults=d;let stored={};try{stored=JSON.parse(localStorage.getItem(storageKey)||'{}');}catch{}
    // Upgrade the former default once, without resetting other preferences.
    // A later explicit choice of 12 remains available after this migration.
    const homeMigration=storageKey+'.home-count-30.v1';let homeMigrated=false;
    try{homeMigrated=localStorage.getItem(homeMigration)==='1';}catch{}
    if(!homeMigrated){
      const legacyTwelve=stored.settings?.homeCount===12;
      if(legacyTwelve)stored.settings.homeCount=30;
      try{if(legacyTwelve)localStorage.setItem(storageKey,JSON.stringify(stored));localStorage.setItem(homeMigration,'1');}catch{}
    }
    settings={...d,fullscreen:!!document.fullscreenElement};
    for(const [key,value] of Object.entries(stored.settings||{}))if(Object.hasOwn(d,key)&&!nativeKeys.has(key)&&(typeof value===typeof d[key]||(d[key]===null&&typeof value==='string')))settings[key]=value;
    settings.fullscreen=!!document.fullscreenElement;
    savedGames=stored.games||{};
    games=g.map(item=>({...item,...localGamePatch(savedGames[item.id])})).filter(item=>!item.removed);
    // Each Steam account signed in to SS5 is one of the console's users, with its name
    // and picture as on Steam (refreshed by the server). The active one is the server's.
    if(steamAccount){
      settings.profiles=steamProfiles();
      const me=settings.profiles.find(p=>p.id===`steam-${steamAccount.steamid}`);
      settings.profileId=me.id;settings.profileName=me.name;settings.avatarImage=me.image;settings.avatar=0;
    }
    settings.launchAtStartup=!!autostart.on;settings.startInsteadOfSteam=!!autostart.replaceSteam;settings.steamBackground=!!autostart.steamBackground;settings.psButtonOnly=!!autostart.psButtonOnly;settings.phoneCompanion=!!autostart.phoneCompanion;settings.phoneUrl=autostart.phoneUrl||'';
    pollDownloads();pollRunning();
    info.steam=!!steamAccount;info.autostart=!!autostart.available;
  });
  // Installs and updates: Steam does them; the server reads how far along they are.
  let dlState={items:[],available:false},dlTimer=null;
  async function pollDownloads(){
    clearTimeout(dlTimer);
    try{
      const next=await fetch('/api/steam/downloads').then(r=>r.json());
      const before=new Set(dlState.items.map(d=>d.appid));
      const now=new Set(next.items.map(d=>d.appid));
      dlState=next;emit('downloads:state',dlState);
      // One finished (gone from the list): read the library again, so it is installed now.
      if([...before].some(a=>!now.has(a))){
        const fresh=(await steamLibrary()).map(item=>({...item,...localGamePatch(savedGames[item.id])})).filter(item=>!item.removed);
        for(const a of before)if(!now.has(a)){const g=fresh.find(x=>x.steamAppId===a);if(g&&g.installed)emit('notify',{title:'Installed',body:g.name,icon:'download',kind:'downloads',gameId:g.id});}
        games=fresh;emit('library:changed',games);
      }
    }catch{}
    dlTimer=setTimeout(pollDownloads,dlState.items.length?1500:5000);
  }
  // The game Steam has running (its RunningAppID), every 2 s: "playing" in SS5,
  // and SS5 back in front when the game closes.
  // Play: SS5 fades slowly to black, then steps aside for the game (the server
  // minimises the window); it fades back in when it has the focus again.
  function fadeToGame(){
    let veil=document.getElementById('game-veil');
    if(!veil){veil=document.createElement('div');veil.id='game-veil';veil.style.cssText='position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:2147483647;transition:opacity 1.4s ease';document.body.append(veil);
      window.addEventListener('focus',()=>{veil.style.transition='opacity .8s ease';veil.style.opacity='0';});}
    veil.style.transition='opacity 1.4s ease';requestAnimationFrame(()=>{veil.style.opacity='1';});
    // The game never took over (it failed to start): SS5 comes back.
    setTimeout(()=>{if(document.hasFocus()&&!runningApp){veil.style.transition='opacity .8s ease';veil.style.opacity='0';}},12000);
  }
  // Friends every minute (with a Web API key): the UI's list, and a
  // notification when a friend comes online or starts a game (idea 47).
  let friendsNow=null;
  async function loadFriendsNow(){
    const prev=friendsNow;
    try{friendsNow=await fetch('/api/steam/friends').then(r=>r.json());}catch{return friendsNow;}
    emit('steamfriends:state',friendsNow);
    if(prev&&prev.configured&&friendsNow.configured&&settings.friendAlerts!==false){
      const was=new Map(prev.friends.map(f=>[f.id,f]));
      for(const f of friendsNow.friends){
        const o=was.get(f.id);if(!o)continue;
        if(o.state==='offline'&&f.state!=='offline')emit('notify',{title:f.name,body:'is online',icon:'friends',kind:'friends'});
        else if(f.game&&f.game!==o.game)emit('notify',{title:f.name,body:`is playing ${f.game}`,icon:'gamepad',kind:'friends'});
      }
    }
    return friendsNow;
  }
  setTimeout(function friendsLoop(){loadFriendsNow().finally(()=>setTimeout(friendsLoop,60000));},5000);
  let runningApp=0,runningSince=0;
  async function pollRunning(){
    try{
      const {appid}=await fetch('/api/steam/running').then(r=>r.json());
      if(appid!==runningApp){
        const was=runningApp;runningApp=appid;
        if(appid){runningSince=Date.now();emit('game:running',[{id:`steam-${appid}`,since:runningSince}]);emit('game:started',{id:`steam-${appid}`});}
        else{emit('game:running',[]);if(was){emit('game:exited',{id:`steam-${was}`});fetch('/api/window/show',{method:'POST'}).catch(()=>{});}}
      }
    }catch{}
    setTimeout(pollRunning,2000);
  }
  const api={
    on(name,cb){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(cb);return()=>listeners.get(name).delete(cb);},
    pathForFile(){return null;},
    async getState(){await ready;return structuredClone({settings,games,info,running:[],window:win()});},
    async getInfo(){return {...info};},
    async setSettings(patch){await ready;let refused=false;for(const [key,value] of Object.entries(patch||{})){
      if(nativeKeys.has(key)){if(JSON.stringify(value)!==JSON.stringify(defaults[key]))refused=true;continue;}
      if(key==='phoneCompanion'){try{const r=await fetch('/api/system/phone',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on:!!value})}).then(r=>r.json());settings.phoneCompanion=!!r.on;settings.phoneUrl=r.url||'';if(value&&!r.on)emit('notify',{title:'Phone Companion',body:'Port 5590 is in use by another app.',icon:'info',kind:'system'});}catch{}continue;}
      if(key==='offTimerMinutes'){try{await api.offTimer(Number(value)||0);}catch{}}
      if(key==='steamStatus'&&['online','busy','away','invisible','offline'].includes(value)){
        try{await steamPost(`/api/steam/status/${value}`);}catch{}
      }
      if(key==='steamBackground'||key==='psButtonOnly'){
        try{const t=await fetch('/api/system/tweaks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({[key]:!!value})}).then(r=>r.json());settings.steamBackground=!!t.steamBackground;settings.psButtonOnly=!!t.psButtonOnly;}catch{}
        continue;
      }
      if(key==='startInsteadOfSteam'){
        try{autostart=await fetch('/api/system/autostart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on:!!settings.launchAtStartup,replaceSteam:!!value})}).then(r=>r.json());}catch{}
        settings.startInsteadOfSteam=!!autostart.replaceSteam;continue;
      }
      if(key==='launchAtStartup'){
        try{autostart=await fetch('/api/system/autostart',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on:!!value})}).then(r=>r.json());}catch{}
        settings.launchAtStartup=!!autostart.on;settings.startInsteadOfSteam=!!autostart.replaceSteam;if(!autostart.available&&value)notify('Start with Windows needs SS5.exe or start.bat.');continue;
      }
      if(key==='profileId'&&typeof value==='string'&&/^steam-\d{17}$/.test(value)&&value!==`steam-${steamAccount?.steamid}`){
        // Another Steam account: the server switches to it, then its games come in.
        const sid=value.slice(6);
        try{await steamPost(`/api/steam/use/${sid}`);steamAccount=steamAccounts.find(a=>a.steamid===sid)||steamAccount;
          games=(await steamLibrary()).map(item=>({...item,...localGamePatch(savedGames[item.id])})).filter(item=>!item.removed);emit('library:changed',games);}catch{}
        settings.profileId=value;continue;
      }
      if(!Object.hasOwn(defaults,key)&&!['introSeen','notesSeen','setupStep','setupStepDone'].includes(key))continue;
      if(key==='avatarImage'&&value!==null&&!/^data:image\/(png|jpeg|webp);base64,/.test(value))continue;
      if(key==='profiles'){
        if(!Array.isArray(value))continue;
        settings.profiles=value.slice(0,16).map(p=>({id:String(p.id).slice(0,100),name:String(p.name||'Player').slice(0,60),avatar:Number(p.avatar)||0,image:typeof p.image==='string'&&/^data:image\/(png|jpeg|webp);base64,/.test(p.image)?p.image:null,...(/^steam-\d{17}$/.test(String(p.id))?{steam:true}:{})}));
      }else if (key==='fullscreen') {
        try { if(value&&!document.fullscreenElement) await document.documentElement.requestFullscreen(); else if(!value&&document.fullscreenElement) await document.exitFullscreen(); } catch { notify('Use the browser fullscreen command to enter fullscreen.'); }
        settings.fullscreen=!!document.fullscreenElement;
        emit('window:state',win());
      }else if (key==='uiScale') settings[key]=Math.max(75,Math.min(150,Number(value)||100));
      else settings[key]=value;
    }persist();emit('settings:changed',settings);if(refused)notify('This Windows setting is unavailable in the browser.');return structuredClone(settings);},
    async updateGame(id,patch){await ready;const g=games.find(g=>g.id===id);if(!g)return null;const clean=localGamePatch(patch);if(!Object.keys(clean).length)return unavailable('native game settings');Object.assign(g,clean);savedGames[id]={...savedGames[id],...clean};persist();emit('library:changed',games);return structuredClone(g);},
    async removeGame(id){await ready;savedGames[id]={...savedGames[id],removed:true};games=games.filter(g=>g.id!==id);persist();emit('library:changed',games);return true;},
    async customArt(id,kind,image){if(!artKinds.includes(kind)||!imageData(image))throw new Error('Choose a PNG, JPEG or WebP image smaller than 2 MB.');await ready;const g=games.find(g=>g.id===id);if(!g)return null;return api.updateGame(id,{browserArt:{...g.browserArt,[kind]:image}});},
    async gamesRunning(){return runningApp?[{id:`steam-${runningApp}`,since:runningSince}]:(window.browserGameSession?.running()||[]);},
    async launch(id){const appid=steamAppId(id);if(appid){fadeToGame();await steamPost(`/api/steam/launch/${appid}`);
      // Steam takes it from here: the Starting… screen ends when the game (or Steam) takes the focus, or after a few seconds.
      const started=()=>{window.removeEventListener('blur',started);clearTimeout(timer);emit('game:started',{id});};
      const timer=setTimeout(started,6000);window.addEventListener('blur',started);
      const g=games.find(x=>x.id===id);if(g){g.lastPlayed=Date.now();emit('library:changed',games);}
      return true;}
      if(!browserGames.has(id))return unavailable('launch');const host=await import('./browser-games.js');return host.launchBrowserGame(id,emit);},
    async continueGame(id){if(steamAppId(id)){fadeToGame();await fetch('/api/window/minimize',{method:'POST'}).catch(()=>{});return true;}if(!browserGames.has(id))return unavailable('continueGame');const host=await import('./browser-games.js');return host.resumeBrowserGame(id);},
    async closeGame(id){if(steamAppId(id)){notify('Close the game from its own menu. SS5 comes back when it closes.','closeGame');return false;}if(!browserGames.has(id))return unavailable('closeGame');const host=await import('./browser-games.js');return host.closeBrowserGame(id);},
    async gameFrame(id){if(browserGames.has(id))return null;return unavailable('gameFrame');},
    async media(){return {active:false,sessions:[],available:false};},async mediaPlaying(){return false;},
    async getVolume(){return {volume:null,muted:false,available:false};},async audioOutputs(){return [];},async audioInputs(){return [];},
    async getBrightness(){return [];},async getHdr(){return [];},async getNightLight(){return null;},async btState(){return {available:false,on:false,devices:[]};},
    async dualsenseInfo(){return [];},async passthroughStatus(){return {available:false,enabled:false,active:false};},async padFallback(){return false;},
    async padHaptic(effect){const pad=[...(navigator.getGamepads?.()||[])].find(p=>p?.vibrationActuator);if(pad)try{return await pad.vibrationActuator.playEffect('dual-rumble',{duration:100,strongMagnitude:.2,weakMagnitude:.1,...effect});}catch{}return false;},
    async captureState(){return {available:false,enabled:false,recording:false,error:'Windows capture is unavailable in the browser.'};},async captureEncoders(){return {available:false,encoders:[],settings:{}};},async captureList(){return [];},async captureLast(){return null;},
    async downloadsState(){await ready;return structuredClone(dlState);},
    async downloadsInstallInfo(){return {libraries:[]};},
    async downloadsInstall(id){const appid=steamAppId(id);if(!appid)return unavailable('downloadsInstall');const r=await steamPost(`/api/steam/install/${appid}`);pollDownloads();return r;},
    async downloadsUpdate(id){const appid=steamAppId(id);if(!appid)return unavailable('downloadsUpdate');location.href=`steam://open/downloads`;return true;},
    async downloadsOpenSteam(){location.href='steam://open/downloads';return true;},
    async steamAccounts(){await ready;return structuredClone(steamAccounts);},
    async steamRemoveAccount(sid){const r=await steamPost(`/api/steam/remove/${sid}`);steamAccounts=steamAccounts.filter(a=>a.steamid!==sid);return r;},
    async scan(){
      // Asked for by the user (Refresh Library, Scan for Games): say so, and say when it's done.
      emit('notify',{title:'Refreshing Library',body:'Reading your games from Steam…',icon:'refresh',kind:'library'});
      const before=games.length;
      games=(await steamLibrary()).map(item=>({...item,...localGamePatch(savedGames[item.id])})).filter(item=>!item.removed);emit('library:changed',games);
      const diff=games.length-before;
      emit('notify',{title:'Library Updated',body:`${games.length} games${diff>0?` · ${diff} new`:''}`,icon:'check',kind:'library'});
      return games.length;},
    async refreshAll(){return api.scan();},async storageInfo(){try{return await fetch('/api/system/storage').then(r=>r.json());}catch{return {drives:[],games:[],available:false};}},
    async storageDelete(ids){const list=(Array.isArray(ids)?ids:[ids]).map(steamAppId).filter(Boolean);for(const a of list)await steamPost(`/api/steam/uninstall/${a}`);return {deleted:[],handedToSteam:list.length};},
    async pcUsage(){return fetch('/api/system/usage').then(r=>r.json()).catch(()=>null);},
    async storeInfo(id){const appid=steamAppId(id);if(!appid)return null;const cc=(navigator.language.split('-')[1]||'pt').toLowerCase();return fetch(`/api/steam/store/${appid}?cc=${cc}`).then(r=>r.json()).catch(()=>null);},
    async backupSettings(){const games=Object.fromEntries(Object.entries(savedGames).map(([k,v])=>{const {browserArt,...rest}=v||{};return [k,rest];}));return fetch('/api/system/backup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{settings,games}})}).then(r=>r.json());},
    async restoreSettings(){const r=await fetch('/api/system/backup').then(r=>r.json());if(!r.data)throw new Error(r.error||'No backup found.');const d=r.data;for(const [k,v] of Object.entries(d.games||{}))savedGames[k]={...savedGames[k],...v};Object.assign(settings,d.settings||{});persist();return r.savedAt;},
    async soundPacks(){return [];},async browseSoundPacks(){return {items:[],total:0,available:false};},async achievements(appid,{lang='en',refresh=false}={}){const L={pt:'portuguese','pt-BR':'brazilian',es:'spanish',fr:'french',de:'german',it:'italian',ja:'japanese',ko:'koreana',ru:'russian',pl:'polish',tr:'turkish',zh:'schinese'};const l=L[lang]||L[String(lang).slice(0,2)]||'english';try{return await fetch(`/api/steam/achievements/${appid}?lang=${l}${refresh?'&refresh=1':''}`).then(r=>r.ok?r.json():null);}catch{return null;}},
    async openGameFolder(id){const appid=steamAppId(id);if(!appid)return false;const r=await fetch(`/api/steam/folder/${appid}`,{method:'POST'}).then(r=>r.json()).catch(()=>({error:'The local server did not answer.'}));if(r.error)notify(r.error);return !r.error;},
    async discordState(){return {status:'disconnected',configured:false,available:false,user:null,conversations:[],error:'Desktop Discord integration is unavailable in the browser.'};},
    async steamFriends(){return friendsNow||await loadFriendsNow();},
    async steamFriendsSetKey(data){const key=String((data&&data.key)||'').trim();if(!key)throw new Error('Paste your Steam Web API key first.');const r=await fetch('/api/steam/key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});if(!r.ok)throw new Error('Steam refused that key.');return loadFriendsNow();},
    async steamFriendsForget(){await fetch('/api/steam/key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:''})}).catch(()=>{});friendsNow=null;return loadFriendsNow();},
    async steamFriendsOpen(kind,id){if(kind==='friends'){location.href='steam://open/friends';return true;}if(!/^\d{17}$/.test(String(id)))return false;await steamPost(`/api/steam/friend/${kind==='profile'?'profile':'chat'}/${id}`);return true;},
    async power(action){if(!['sleep','shutdown','restart'].includes(action))return false;await steamPost(`/api/system/power/${action}`);return true;},
    async offTimer(minutes){return fetch('/api/system/off-timer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({minutes})}).then(r=>r.json());},
    async gameNews(id){const appid=steamAppId(id);if(!appid)return [];return fetch(`/api/steam/news/${appid}`).then(r=>r.json()).then(r=>r.news||[]).catch(()=>[]);},
    async uninstallGame(id){const appid=steamAppId(id);if(!appid)return false;await steamPost(`/api/steam/uninstall/${appid}`);return true;},
    async verifyGame(id){const appid=steamAppId(id);if(!appid)return false;await steamPost(`/api/steam/validate/${appid}`);emit('notify',{title:'Verifying files',body:'Steam is checking the game’s files and fixes anything missing.',icon:'download',kind:'downloads'});return true;},
    async updateState(){return {status:'error',error:'Executable updates are unavailable in the browser.'};},async ytdlpState(){return {installed:false,available:false};},
    async themeFetchState(){return {running:false,done:0,total:0};},async themeCacheSize(){return 0;},async themeAudio(){return null;},async themeCandidates(){return [];},async themeFind(){return null;},async themeTrackAudio(){return null;},
    async cacheSize(){return 0;},async emulatorsInfo(){return {switch:null,switch2:null};},async emulatorsPads(){return [];},async getGpuPreference(){return {available:false,supported:false,preference:'auto'};},
    async fsPlaces(){return [];},async fsList(){return {path:'',parent:null,entries:[],error:'Windows folders are unavailable in this browser.'};},async fsIcon(){return null;},async fsKind(){return null;},
    async storeFeatured(){return offline();},async storeQuery(){return offline();},async storeItems(){return offline();},async storeSearch(){return offline();},async storeTags(){return [];},async storeApp(){return offline();},async searchSteam(){return [];},async sgdbSearch(){return [];},async sgdbList(){return [];},
    async clipboardText(){return navigator.clipboard.readText();},
    async windowAction(action){if(['toggleFullscreen','fullscreen'].includes(action)){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{notify('Use the browser fullscreen command to enter fullscreen.');}emit('window:state',win());return win();}return unavailable(action);},
    async pickProfileImage(){
      return new Promise(resolve=>{
        const el=document.createElement('input');
        el.type='file';el.accept='image/png,image/jpeg,image/webp';el.hidden=true;
        let cancelTimer;
        const finish=value=>{clearTimeout(cancelTimer);el.remove();resolve(value);};
        // Gecko may deliver cancel immediately before the chooser's change.
        el.oncancel=()=>{cancelTimer=setTimeout(()=>finish(null),250);};
        el.onchange=async()=>{
          clearTimeout(cancelTimer);
          try {
            const f=el.files[0];
            if(!f||f.size>2*1024*1024)return finish(null);
            const bytes=new Uint8Array(await f.arrayBuffer());
            const png=[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
            const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
            const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
            const type=png?'image/png':jpeg?'image/jpeg':webp?'image/webp':null;
            if(!type)return finish(null);
            const reader=new FileReader();
            reader.onload=()=>finish(reader.result);reader.onerror=()=>finish(null);
            reader.readAsDataURL(new Blob([bytes],{type}));
          }catch{finish(null);}
        };
        // Firefox requires the chooser input to remain connected while open.
        document.body.append(el);el.click();
      });
    },
    async removeProfileImage(){return true;},async launcherDrawn(){},async overlayClosed(){},async overlayCovered(){},async overlayLeft(){},async launchCancel(){},async perfHitch(){},async debugRecord(){},async sysAvailable(){return false;},
    async captureDir(){return '';},
  };
  const blocked='setGpuPreference scan refreshAll addFolder removeFolder addFiles importPaths restoreExcluded resetLibrary refreshArt setMatch themeClearCache themeFetchAll themeStopFetch ytdlpInstall ytdlpRemove sgdbApply gameLocation launch closeGame continueGame overlayNavigate gameFrame overlayToggle popupInGame storageDelete downloadsUpdate downloadsInstall downloadsInstallInfo downloadsOpenSteam downloadsOpenEpic captureAction captureDelete captureFavorite capturePickDir captureOpen downloadSoundPack removeSoundPack installSoundPack updateCheck updateDownload updateInstall steamFriendsSetKey steamFriendsForget steamFriendsOpen discordSetup discordConnect discordDisconnect discordForget discordCmd discordGuilds discordVoiceChannels discordDirectChats discordOpenChat discordCloseChat discordOpenInDiscord mediaCommand setVolume setMute setAudioOutput setAudioInput setBrightness setNightLight setHdr btRadio btConnect btPair btUnpair btScan dataDir fsMkdir fsShowInExplorer fsOpen emulatorsSet emulatorsRemove openExternal power debugReport debugState debugOpenFolder';
  for(const method of blocked.split(' '))if(!Object.hasOwn(api,method))api[method]=async()=>unavailable(method);
  window.api=Object.freeze(api);
  window.browserCapabilities=Object.freeze({native:false,blockedSetting:key=>nativeKeys.has(key),unsupported:()=>unavailable('interface')});
  window.appUrl=url=>{
    if(typeof url!=='string'||!url.startsWith('app://art/'))return url;
    const m=/^app:\/\/art\/steam-(\d+)\/([a-z]+)/.exec(url);
    return m?`/api/steam/art/${m[1]}/${m[2]}`:url.replace('app://art/','assets/library/');
  };
  // Legacy call sites lacking a catch still show the original notification UI.
  // All other rejected promises remain visible for diagnosis.
  window.addEventListener('unhandledrejection',event=>{if(event.reason?.name==='BrowserUnsupportedError')event.preventDefault();});
  for(const type of ['focus','blur','fullscreenchange'])window.addEventListener(type,()=>{settings.fullscreen=!!document.fullscreenElement;emit('window:state',win());if(type==='fullscreenchange')emit('settings:changed',settings);});
  window.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();if(!e.repeat)api.windowAction('toggleFullscreen');}},true);
})();
