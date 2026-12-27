/*
 * VW Bridge Card for Home Assistant
 * Adapted from Twan Jaarsveld's MIT-licensed Tesla Card v1.9.
 * Uses Home Assistant services only; no direct VW API or MQTT credentials.
 */
const BASE = new URL('.', import.meta.url).pathname;
const MODELS = Object.freeze({
  id3:'Volkswagen ID.3', id4:'Volkswagen ID.4', id5:'Volkswagen ID.5',
  id7:'Volkswagen ID.7', idbuzz:'Volkswagen ID. Buzz'
});
const COLORS = Object.freeze({
  blue:['Blue','#174da7'], white:['White','#eeeeee'], silver:['Silver','#a9afb8'],
  grey:['Grey','#646b75'], black:['Black','#242729'], red:['Red','#bd2433'],
  green:['Green','#28744f'], orange:['Orange','#da752a'], yellow:['Yellow','#e5bd39'],
  custom:['Custom color','#174da7']
});
const modelOf = c => Object.hasOwn(MODELS,c?.model)?c.model:'id4';
const colorOf = c => Object.hasOwn(COLORS,c?.color)?c.color:'blue';
const customColorOf = c => /^#[0-9a-f]{6}$/i.test(c?.custom_color||'')?c.custom_color:COLORS.blue[1];
const hasOwnImage = c => typeof c?.image==='string' && c.image.trim()!=='';
const carCache = new Map();
const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x));
function rgbHsl(r,g,b){
  r/=255;g/=255;b/=255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
  if(!d)return [0,0,l];
  let h=max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4;
  return [h*60,d/(1-Math.abs(2*l-1)),l];
}
function hslRgb(h,s,l){
  const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;
  const parts=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return parts.map(v=>(v+m)*255);
}
// Tint the blue bodywork, rather than filtering the whole picture.
// Neutral wheels, black trim, glass and transparency retain their original colors.
function paintPixel(r,g,b,target){
  const [h,s,l]=rgbHsl(r,g,b);
  if(h<185||h>270||s<.15||b<r+10)return [r,g,b];
  const [th,ts,tl]=target;
  const weight=clamp((s-.15)/.25)*clamp((h-185)/15)*clamp((270-h)/15)*clamp((b-r-10)/22);
  const shaded=clamp(l+(tl-.38)*(.72+Math.min(1,l)*.42),.015,.98);
  const out=hslRgb(th,ts*clamp(.65+s*.45),shaded);
  return [r,g,b].map((v,i)=>Math.round(v+(out[i]-v)*weight));
}
function paintCar(src,hex){
  const key=src+'|'+hex;
  if(carCache.has(key))return carCache.get(key);
  const promise=new Promise((resolve,reject)=>{
    const source=new Image();
    source.onload=()=>{
      try{
        const canvas=document.createElement('canvas'),scale=Math.min(1,800/source.naturalWidth);
        canvas.width=Math.round(source.naturalWidth*scale);canvas.height=Math.round(source.naturalHeight*scale);
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(source,0,0,canvas.width,canvas.height);
        const data=ctx.getImageData(0,0,canvas.width,canvas.height),p=data.data;
        const target=rgbHsl(...hex.slice(1).match(/../g).map(x=>parseInt(x,16)));
        for(let i=0;i<p.length;i+=4){
          if(!p[i+3])continue;
          const [r,g,b]=paintPixel(p[i],p[i+1],p[i+2],target);
          p[i]=r;p[i+1]=g;p[i+2]=b;
        }
        ctx.putImageData(data,0,0);
        resolve(canvas.toDataURL('image/png'));
      }catch(e){reject(e)}
    };
    source.onerror=reject;source.src=src;
  });
  carCache.set(key,promise);
  if(carCache.size>12)carCache.delete(carCache.keys().next().value);
  promise.catch(()=>carCache.delete(key));
  return promise;
}
function showCar(img,config){
  const model=modelOf(config),color=colorOf(config),custom=hasOwnImage(config);
  const original=custom?config.image.trim():BASE+'images/vw-'+model+'.png';
  const hex=color==='custom'?customColorOf(config):COLORS[color][1];
  const key=original+'|'+(custom?'original':hex);
  if(img._vwCarKey===key)return;
  img._vwCarKey=key;img.alt=custom?'Custom vehicle image':MODELS[model]+' – '+COLORS[color][0];
  if(img._vwOriginal!==original){
    img._vwOriginal=original;img.src=original;
  }
  if(custom||color==='blue'){img.src=original;return}
  paintCar(original,hex).then(url=>{if(img._vwCarKey===key)img.src=url})
    .catch(()=>{if(img._vwCarKey===key)img.src=original});
}

const FIELDS = {
  battery: ['sensor', 'battery_percent', 'battery', 'battery_level'],
  range: ['sensor', 'range_km', 'range', 'battery_range'],
  odometer: ['sensor', 'odometer_km', 'odometer'],
  climate: ['climate', 'climate', 'air_conditioning'],
  charge_limit: ['number', 'charge_limit', 'charging_limit'],
  charging: ['binary_sensor', 'charging_active', 'charging'],
  charging_status: ['sensor', 'charging_status'],
  charge_start: ['button', 'charging_start', 'start_charging'],
  charge_stop: ['button', 'charging_stop', 'stop_charging'],
  charge_power: ['sensor', 'charging_power_kw', 'charging_power'],
  charge_speed: ['sensor', 'charging_speed_kmh', 'charging_speed'],
  charge_time: ['sensor', 'charging_remaining_min', 'remaining_charging_time'],
  busy: ['binary_sensor', 'busy', 'bridge_busy'],
  ready: ['binary_sensor', 'ready', 'ready_for_commands'],
  connection: ['binary_sensor', 'connection'],
  result: ['sensor', 'last_result', 'last_command_result'],
  refresh: ['button', 'vehicle_data', 'refresh_vehicle_data'],
};
const norm = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
const valid = st => !!st && !['unknown','unavailable','none','null',''].includes(String(st.state).toLowerCase());
const num = st => valid(st) && String(st.state).trim() !== '' && Number.isFinite(Number(st.state)) ? Number(st.state) : null;
const fmt = (v,unit='') => v == null ? '—' : `${Math.round(v)}${unit}`;
const temperature = v => v == null || !Number.isFinite(Number(v)) ? '—' : `${Number(v)}°C`;
const duration = v => v == null || v < 0 ? '—' : `${Math.floor(v/60)}h ${String(Math.round(v)%60).padStart(2,'0')}m`;
function devices(hass) {
  return Object.values(hass?.devices || {}).filter(d =>
    /vw.?bridge/i.test([d.name,d.name_by_user,d.model].join(' ')) ||
    (d.identifiers || []).some(x => /vwbridge/i.test(x.join(' '))));
}
function resolveEntities(hass, config, registry) {
  const states = hass?.states || {};
  const entries = Array.isArray(registry) ? registry : Object.entries(hass?.entities || {}).map(([entity_id,e])=>({entity_id,...e}));
  const candidates = devices(hass);
  const deviceId = config.device_id || (!config.prefix && candidates.length===1 ? candidates[0].id : '');
  const result = {};
  for (const [field,[domain,unique,...aliases]] of Object.entries(FIELDS)) {
    const manual = config.entities?.[field];
    if (manual) {
      // Only accept the supported entity domain for the intended action.
      if (typeof manual==='string' && manual.startsWith(domain+'.')) result[field]=manual;
      continue;
    }
    const names = [unique,...aliases];
    if (deviceId) {
      const pool = entries.filter(e=>e.device_id===deviceId && e.entity_id?.startsWith(domain+'.') && !e.disabled_by);
      const exact = pool.filter(e=>String(e.unique_id||'').endsWith('_'+unique));
      const match = pool.filter(e=>names.some(n=>[norm(e.original_name),norm(e.name),norm(e.entity_id.split('.')[1])].some(x=>x===n||x.endsWith('_'+n))));
      const selected=exact.length===1?exact[0]:exact.length===0&&match.length===1?match[0]:null;
      if(selected)result[field]=selected.entity_id;
    } else if(config.prefix) {
      const matching = names.map(n=>domain+'.'+config.prefix+'_'+n).filter(id=>id in states);
      if(matching.length===1)result[field]=matching[0];
    }
  }
  return result;
}
const css = `
:host { --tesla-text: var(--primary-text-color, white); --tesla-accent: var(--secondary-text-color, #888); display:block; }
.container { padding:20px; display:flex; flex-direction:column; align-items:center; color:var(--tesla-text);
 background:var(--ha-card-background,rgba(255,255,255,.05)); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px);
 border-radius:var(--ha-card-border-radius,15px); border:1px solid rgba(255,255,255,.1); font-family:sans-serif; }
.header{text-align:center}.battery-main{font-size:4rem;font-weight:900;line-height:1}.range-sub{color:var(--tesla-accent);font-size:.9rem;margin-top:5px}
.car-wrapper{width:100%;display:flex;justify-content:center;align-items:center;margin:10px 0;position:relative;min-height:120px}
.car-img{width:90%;max-width:400px;filter:drop-shadow(0 10px 15px rgba(0,0,0,.5));position:relative;z-index:1;object-fit:contain;aspect-ratio:3/2}
.car-wrapper::before{content:'';position:absolute;inset:30% 15% 15%;border-radius:50%;filter:blur(26px);opacity:0;transition:opacity .3s}
.car-wrapper.climate::before{background:#3498db;opacity:.35}.car-wrapper.charging::before{background:#1db954;opacity:.35}
.car-badge{display:flex;align-items:center;gap:4px;position:absolute;bottom:5%;right:5%;z-index:2;background:var(--ha-card-background,#1c1c1c);border-radius:20px;padding:5px 9px;color:#1db954;box-shadow:0 2px 8px #0003;font-size:.72rem;font-weight:bold}
.car-badge[hidden], [hidden]{display:none!important}.car-badge ha-icon{--mdc-icon-size:16px}
.dynamic-area{width:100%;min-height:80px;display:flex;align-items:center;justify-content:center;margin-bottom:10px;flex-direction:column}
.stats-row{width:100%;display:flex;justify-content:space-around;gap:8px;border-top:1px solid rgba(255,255,255,.1);padding-top:15px}
.stat-item{text-align:center;flex:1;min-width:0}.label{display:block;font-size:.65rem;color:var(--tesla-accent);font-weight:bold;text-transform:uppercase;line-height:1.3}
.value{font-size:1.1rem;font-weight:bold;white-space:nowrap;line-height:1.5}.charging-row{margin-top:7px;padding-top:7px}
.settings-grid{position:relative;width:100%;box-sizing:border-box;display:flex;gap:10px;background:rgba(0,0,0,.2);padding:12px;border-radius:12px;align-items:center}
.setting-col{flex:1;min-width:0}.row-label{font-size:.75rem;color:var(--tesla-accent);display:block}.row-label strong{color:var(--tesla-text)}
.close-btn{position:absolute;top:-12px;right:-5px;cursor:pointer;color:#ff5252;border:0;background:transparent;padding:0;--mdc-icon-size:22px;z-index:5}
input[type=range]{width:100%;margin-top:8px;accent-color:#1db954;cursor:pointer}
.actions{width:100%;display:flex;gap:8px}.btn{flex:1;padding:12px 5px;border-radius:12px;border:none;background:rgba(255,255,255,.1);color:var(--tesla-text);font-weight:bold;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;cursor:pointer;transition:.2s;font-size:.8rem;overflow:hidden;position:relative;min-width:0;touch-action:manipulation;user-select:none;-webkit-touch-callout:none}
.btn:disabled,input:disabled{opacity:.5;cursor:not-allowed}.charging-flow{background:#1db954!important;color:white!important}
.charging-flow::after{content:'';position:absolute;top:0;left:-100%;width:200%;height:100%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.3),transparent);animation:flow 1.5s infinite linear;pointer-events:none}
@keyframes flow{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}.cool-active{background:#3498db!important;color:white!important}
.note{font-size:.72rem;color:var(--tesla-accent);text-align:center;line-height:1.4;margin-top:9px;overflow-wrap:anywhere}
button:focus-visible,input:focus-visible{outline:2px solid var(--primary-color,#3498db);outline-offset:3px}
@media(prefers-reduced-motion:reduce){.charging-flow::after{animation:none}}
@media(max-width:350px){.container{padding:14px}.value{font-size:.95rem}.battery-main{font-size:3.5rem}}
`;
const STAT = (id,label)=>`<div class="stat-item"><span class="label">${label}</span><span id="${id}" class="value">—</span></div>`;
class VWBridgeCard extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:'open'}); this.mode='stats'; this._registry=null; this._pending=null;
    this.shadowRoot.innerHTML=`<style>${css}</style><ha-card><div class="container">
      <div class="header"><div id="battery" class="battery-main">—%</div><div id="range" class="range-sub">— km range</div></div>
      <div id="car" class="car-wrapper"><img id="carImg" class="car-img" alt="Volkswagen ID.4" src="${BASE}images/vw-id4.png"><span id="badge" class="car-badge" hidden><ha-icon id="badgeIcon"></ha-icon><span id="badgeText"></span></span></div>
      <div class="dynamic-area">
        <div id="stats" class="stats-row">${STAT('odo','ODOMETER')}${STAT('target','TARGET')}</div>
        <div id="chargingStats" class="stats-row charging-row" hidden>${STAT('power','POWER')}${STAT('speed','SPEED')}${STAT('remaining','REMAINING')}</div>
        <div id="settings" class="settings-grid" hidden><div class="setting-col"><label class="row-label" for="slider"><span id="settingName"></span> <strong id="settingValue"></strong></label><input id="slider" type="range"></div><button id="close" class="close-btn" aria-label="Close settings"><ha-icon icon="mdi:close-circle"></ha-icon></button></div>
      </div>
      <div class="actions"><button id="ac" class="btn" aria-label="Toggle climate; hold for temperature" title="Press to toggle; hold for target temperature"><ha-icon icon="mdi:fan"></ha-icon><span id="acText">AC</span></button>
      <button id="charge" class="btn" aria-label="Toggle charging; hold for charge limit" title="Press to toggle; hold for charge limit"><ha-icon id="chargeIcon" icon="mdi:ev-station"></ha-icon><span id="chargeText">Charge</span></button></div>
      <div id="note" class="note" role="status" hidden></div></div></ha-card>`;
    this.$('close').onclick=()=>this._setMode('stats');
    this.$('slider').oninput=e=>{this._dragging=true;this.$('settingValue').textContent=this.mode==='charge'?e.target.value+'%':temperature(e.target.value)};
    this.$('slider').onchange=e=>{this._dragging=false;this._setValue(Number(e.target.value))};
    this.$('slider').onblur=()=>{this._dragging=false;this._update()};
    this._bindPress('ac','climate');this._bindPress('charge','charge');
  }
  $(id){return this.shadowRoot.getElementById(id)}
  static getConfigElement(){return document.createElement('vw-bridge-card-editor')}
  static getStubConfig(){return {type:'custom:vw-bridge-card',device_id:'',model:'id4',color:'blue'}}
  getCardSize(){return 5}
  setConfig(config){
    if (!config || typeof config!=='object') throw new Error('Invalid VW Bridge card configuration');
    this.config={...config};this._pending=null;this._setMode('stats');
    showCar(this.$('carImg'),config);
    this._update();
  }
  set hass(hass){
    this._hass=hass;
    this._update();
    if(!this._registryRequested && hass?.callWS){
      this._registryRequested=true;
      hass.callWS({type:'config/entity_registry/list'}).then(r=>{if(Array.isArray(r)){this._registry=r;this._update()}}).catch(()=>{});
    }
  }
  get hass(){return this._hass}
  _state(key){return this._hass?.states?.[this._entities?.[key]]}
  _text(id,value){this.$(id).textContent=value}
  _setMode(mode){this.mode=mode;this._dragging=false;this._update()}
  _bindPress(id, mode){
    const button=this.$(id); let timer=null, long=false, start=null;
    const cancel=()=>{clearTimeout(timer);timer=null;start=null};
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0||button.disabled)return;
      long=false;start=[e.clientX,e.clientY];
      timer=setTimeout(()=>{long=true;this._setMode(mode)},600);
    });
    button.addEventListener('pointermove',e=>{if(start&&Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>12)cancel()});
    ['pointerup','pointercancel','pointerleave'].forEach(event=>button.addEventListener(event,cancel));
    button.addEventListener('contextmenu',e=>{e.preventDefault();cancel();long=true;this._setMode(mode)});
    button.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||(e.key==='Enter'&&e.shiftKey)){e.preventDefault();this._setMode(mode)}});
    button.addEventListener('click',()=>{if(long){long=false;return}if(this.mode!=='stats'){this._setMode('stats');return}this._toggle(mode)});
  }
  _canCommand(){
    const busy=this._state('busy'),ready=this._state('ready'),connection=this._state('connection');
    return (!busy||busy.state==='off')&&(!ready||ready.state==='on')&&(!connection||connection.state==='on')&&!this._pending;
  }
  _chargingState(){
    const st=this._state('charging');
    return valid(st)&&['on','off'].includes(st.state)?st.state==='on':null;
  }
  _climateState(){
    const st=this._state('climate');
    return valid(st)&&['off','heat_cool','auto','heat','cool'].includes(st.state)?st.state!=='off':null;
  }
  _target(){
    const st=this._state('climate'),v=st?.attributes?.temperature;
    return valid(st)&&v!=null&&Number.isFinite(Number(v))?Number(v):null;
  }
  _update(){
    if(!this.config||!this._hass)return;
    this._entities=resolveEntities(this._hass,this.config,this._registry);
    const battery=num(this._state('battery')), range=num(this._state('range')), limit=num(this._state('charge_limit'));
    const charging=this._chargingState(),climate=this._climateState(),target=this._target();
    if(this._pending){
      const p=this._pending;const current=p.kind==='charge'?charging:p.kind==='climate'?climate:p.kind==='limit'?limit:target;
      if(current===p.expected || Date.now()>p.until){
        if(current!==p.expected)this._error='Volkswagen has not confirmed the change. Check the bridge activity log.';
        this._pending=null;
      }
    }
    const commandReady=this._canCommand();
    this._text('battery',battery==null?'—%':fmt(battery,'%'));
    this._text('range',fmt(range,' km')+' range'+(limit!=null?' (Limit: '+fmt(limit,'%')+')':''));
    this._text('odo',fmt(num(this._state('odometer')),' km'));
    this._text('target',temperature(target));
    this._text('power',fmt(num(this._state('charge_power')),' kW'));
    this._text('speed',fmt(num(this._state('charge_speed')),' km/h'));
    this._text('remaining',duration(num(this._state('charge_time'))));
    this.$('car').classList.toggle('climate',climate===true);
    this.$('car').classList.toggle('charging',charging===true);
    this.$('badge').hidden=!(climate||charging);
    this.$('badgeIcon').setAttribute('icon',climate?'mdi:fan':'mdi:ev-station');
    this._text('badgeText',climate?'Climate on':'Charging');
    this.$('badge').style.color=climate?'#3498db':'#1db954';
    this.$('ac').classList.toggle('cool-active',climate===true);
    this.$('charge').classList.toggle('charging-flow',charging===true);
    this._text('acText',climate===true?'AC on':'AC');
    this._text('chargeText',charging===true?'Stop':'Charge');
    const batteryRound=battery==null?0:Math.min(100,Math.max(0,Math.round(battery/10)*10));
    this.$('chargeIcon').setAttribute('icon',charging?'mdi:battery-charging-'+(batteryRound===0?'outline':batteryRound):'mdi:ev-station');
    // Keep buttons accessible for read-only settings even when a command is pending.
    this.$('ac').disabled=climate==null;
    this.$('charge').disabled=charging==null && !valid(this._state('charge_limit'));
    this.$('ac').setAttribute('aria-pressed',String(climate===true));
    this.$('charge').setAttribute('aria-pressed',String(charging===true));
    this.$('stats').hidden=this.mode!=='stats';
    this.$('chargingStats').hidden=this.mode!=='stats'||charging!==true;
    this.$('settings').hidden=this.mode==='stats';
    if(this.mode!=='stats'){
      const slider=this.$('slider'),isCharge=this.mode==='charge',s=this._state(isCharge?'charge_limit':'climate'),a=s?.attributes||{};
      const current=isCharge?limit:target;
      const min=isCharge?Number(a.min??50):Number(a.min_temp),max=isCharge?Number(a.max??100):Number(a.max_temp);
      const step=isCharge?Number(a.step??10):Number(a.target_temp_step??.5);
      const bounded=Number.isFinite(min)&&Number.isFinite(max)&&max>min&&Number.isFinite(step)&&step>0;
      this._text('settingName',isCharge?'Limit:':'Target temperature:');
      slider.min=bounded?min:0;slider.max=bounded?max:1;slider.step=bounded?step:1;
      slider.disabled=!commandReady||!valid(s)||current==null||!bounded;
      if(!this._dragging){slider.value=current??slider.min;this._text('settingValue',isCharge?fmt(current,'%'):temperature(current))}
    }
    const pending=this._pending,connected=this._state('connection');
    let note=this._error||'';
    if(pending) note='Waiting for Volkswagen confirmation…';
    else if(connected&&connected.state!=='on')note='VW Bridge disconnected';
    else if(!this._entities.battery)note='Select your VW Bridge device in the card editor.';
    else if(this._state('busy')?.state==='on')note='VW Bridge busy…';
    else if(this._state('ready')?.state==='off')note='VW Bridge not ready';
    else if(this.mode==='stats'&&!note&&charging!==true&&valid(this._state('charging_status')))note=this._state('charging_status').state;
    this._text('note',note);this.$('note').hidden=!note;
  }
  _toggle(mode){
    if(!this._canCommand())return;
    if(mode==='climate'){
      const active=this._climateState(),s=this._state('climate');
      if(active==null||!valid(s))return;
      const hvac_mode=active?'off':(s.attributes?.hvac_modes||[]).includes('heat_cool')?'heat_cool':(s.attributes?.hvac_modes||[]).includes('auto')?'auto':null;
      if(!hvac_mode){this._error='Climate mode not supported by this entity';this._update();return}
      this._call('climate','set_hvac_mode','climate',{hvac_mode},'climate',!active);
    }else{
      const current=this._chargingState();
      if(current==null){this._error='Charging status is not known yet';this._update();return}
      this._call('button','press',current?'charge_stop':'charge_start',{},'charge',!current);
    }
  }
  _setValue(value){
    const slider=this.$('slider');if(!this._canCommand()||slider.disabled||!Number.isFinite(value)||value<Number(slider.min)||value>Number(slider.max))return;
    if(this.mode==='charge')this._call('number','set_value','charge_limit',{value},'limit',value);
    else if(this.mode==='climate')this._call('climate','set_temperature','climate',{temperature:value},'temperature',value);
  }
  async _call(domain,service,field,data,kind,expected){
    const entity_id=this._entities[field];
    if(!entity_id||!(domain==='button'?this._state(field)&&this._state(field).state!=='unavailable':valid(this._state(field)))){this._error='Required VW Bridge control is unavailable';this._update();return}
    if(!this._canCommand())return;
    this._error='';const pending={kind,expected,until:Date.now()+120000};this._pending=pending;this._update();
    clearTimeout(this._confirmTimer);this._confirmTimer=setTimeout(()=>this._update(),120100);
    try{await this._hass.callService(domain,service,{entity_id,...data})}
    catch(e){if(this._pending===pending){this._pending=null;this._error='Home Assistant could not send the command';this._update()}}
  }
  disconnectedCallback(){clearTimeout(this._confirmTimer)}
}
class VWBridgeCardEditor extends HTMLElement {
  constructor(){
    super();this.attachShadow({mode:'open'});
    this.shadowRoot.innerHTML=`<style>
    :host{display:block;color:var(--primary-text-color);font-family:inherit}
    label{display:block;color:var(--secondary-text-color);font-size:.85rem;margin:10px 0 5px}
    select,input{font:inherit;width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--divider-color,#8886);color:var(--primary-text-color);background:var(--secondary-background-color,transparent);border-radius:8px}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .preview{width:100%;height:160px;object-fit:contain;display:block;margin:10px auto 0}
    .swatch{height:44px;padding:4px 8px;cursor:pointer}
    p{font-size:.85rem;color:var(--secondary-text-color)}[hidden]{display:none!important}
    </style>
    <label for="device">VW Bridge device</label><select id="device"></select>
    <div class="row"><div><label for="model">Car model</label><select id="model">${Object.entries(MODELS).map(([v,n])=>`<option value="${v}">${n}</option>`).join('')}</select></div>
    <div><label for="color">Car color</label><select id="color">${Object.entries(COLORS).map(([v,[n]])=>`<option value="${v}">${n}</option>`).join('')}</select></div></div>
    <div id="customWrap" hidden><label for="customColor">Custom paint color</label><input id="customColor" class="swatch" type="color"></div>
    <img id="preview" class="preview" alt="Vehicle preview">
    <label for="image">Car image (optional URL)</label><input id="image" placeholder="/local/my-vw.png">
    <p id="overrideNote" hidden>Your custom image overrides the model and color.</p>
    <p>Short press to toggle climate or charging. Hold for temperature or charge limit.</p>`;
    this.shadowRoot.getElementById('device').onchange=e=>this._change({device_id:e.target.value,prefix:undefined});
    this.shadowRoot.getElementById('model').onchange=e=>this._change({model:e.target.value});
    this.shadowRoot.getElementById('color').onchange=e=>this._change({color:e.target.value});
    this.shadowRoot.getElementById('customColor').onchange=e=>this._change({custom_color:e.target.value});
    this.shadowRoot.getElementById('image').onchange=e=>this._change({image:e.target.value.trim()||undefined});
  }
  setConfig(config){this.config={...config};this._render()}
  set hass(v){this._hass=v;this._render()}
  _change(patch){this.config={...this.config,...patch};Object.keys(this.config).forEach(k=>{if(this.config[k]===undefined)delete this.config[k]});this._render();this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:this.config},bubbles:true,composed:true}));}
  _render(){
    if(!this.config)return;
    const $=id=>this.shadowRoot.getElementById(id);
    const d=$('device'),image=$('image'),custom=hasOwnImage(this.config);
    $('model').value=modelOf(this.config);$('model').disabled=custom;
    $('color').value=colorOf(this.config);$('color').disabled=custom;
    $('customWrap').hidden=custom||colorOf(this.config)!=='custom';
    if(this.shadowRoot.activeElement!==$('customColor'))$('customColor').value=customColorOf(this.config);
    $('overrideNote').hidden=!custom;
    showCar($('preview'),this.config);
    if(!this._hass)return;
    const list=devices(this._hass);
    const all=Object.values(this._hass.devices||{});
    if(this.config.device_id&&!list.some(x=>x.id===this.config.device_id)){
      const selected=all.find(x=>x.id===this.config.device_id);if(selected)list.push(selected)
    }
    const signature=JSON.stringify(list.map(x=>[x.id,x.name_by_user||x.name]));
    if(signature!==this._signature){
      this._signature=signature;d.replaceChildren(new Option('Automatic (single VW Bridge)',''));
      for(const x of list)d.add(new Option(x.name_by_user||x.name||'VW Bridge',x.id));
    }
    d.value=this.config.device_id||'';
    if(this.shadowRoot.activeElement!==image)image.value=this.config.image||'';
  }
}
if(!customElements.get('vw-bridge-card'))customElements.define('vw-bridge-card',VWBridgeCard);
if(!customElements.get('vw-bridge-card-editor'))customElements.define('vw-bridge-card-editor',VWBridgeCardEditor);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='vw-bridge-card'))window.customCards.push({type:'vw-bridge-card',name:'VW Bridge Card',description:'Monitor and control your Volkswagen through VW Bridge',preview:true});
