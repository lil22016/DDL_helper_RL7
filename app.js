const DB_NAME='deadline-garden-db', DB_VERSION=1, STORE='tasks';
let db, currentMonth=new Date(), tasks=[], lastEmergencyTaskId=null, modalCloseTimer=null;
const $=s=>document.querySelector(s);
const pad=n=>String(n).padStart(2,'0');
const fmtDateInput=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const THEME_KEY='deadline-garden-theme-v1';
const THEMES=['red','orange','yellow','green','blue','indigo','purple','glass','liquid'];
const CAL_DISPLAY_KEY='deadline-garden-calendar-display-v1';
const CAL_VIEW_KEY='deadline-garden-calendar-view-v1';
const CUSTOMIZE_KEY='deadline-garden-customize-v1';
const HOLIDAY_KEY='deadline-garden-holidays-v1';
const CHECKLIST_COLLAPSE_KEY='deadline-garden-checklist-collapsed-v1';
const VAPID_PUBLIC_KEY='BKks6hnXtY3MnQG30NzV4tI5Hh19UR4nDXy8YyhyJPgmdphmbTvxSUbYjANODABclv1q3MDBUg9y56KtStBgh0w';
const NOTIFICATION_ENABLED_KEY='deadline-garden-notifications-v1';
const REMINDER_RULES_KEY='deadline-garden-reminder-rules-v1';
const DEFAULT_REMINDER_RULES=[{type:'time',time:'08:00'},{type:'before',minutes:300},{type:'before',minutes:120},{type:'before',minutes:60},{type:'before',minutes:15}];
const LANGUAGE_KEY='deadline-garden-language-v1';
let uiLanguage='en';
try{uiLanguage=localStorage.getItem(LANGUAGE_KEY)==='zh'?'zh':'en'}catch{}
const uiLocale=()=>uiLanguage==='zh'?'zh-CN':'en-US';
const COURSE_HISTORY_KEY='deadline-garden-course-history-v1';
const COURSE_ICON_PREFS_KEY='deadline-garden-course-icon-prefs-v1';
let courseIconPrefs={};
try{courseIconPrefs=JSON.parse(localStorage.getItem(COURSE_ICON_PREFS_KEY)||'{}')||{}}catch{courseIconPrefs={}}
let customize={flowerSize:'medium',flowerOpacity:'medium',rainDropSize:50,rainDensity:50,effectSize:50,effectDensity:50,liquidBlur:50,confetti:'medium',checklistColor:'postit',checklistShape:'postit',todoCount:'today',mobileLayout:'auto'};
const EVENT_PROMPT_SNOOZE_KEY='deadline-garden-event-prompt-snooze-v1';
let eventCompletionPromptOpen=false,eventCompletionPromptTaskId=null;
let holidays=[];
let reminderRules=loadReminderRules();
const REMINDER_RULES_AT_KEY='deadline-garden-reminder-rules-at-v1';
let reminderRulesAt=0;try{reminderRulesAt=Number(localStorage.getItem(REMINDER_RULES_AT_KEY))||0}catch{}
try{Object.assign(customize,JSON.parse(localStorage.getItem(CUSTOMIZE_KEY)||'{}')||{})}catch{}
if(customize.effectSize==null)customize.effectSize=Number(customize.rainDropSize??50);
if(customize.effectDensity==null)customize.effectDensity=Number(customize.rainDensity??50);
try{const h=JSON.parse(localStorage.getItem(HOLIDAY_KEY)||'[]');if(Array.isArray(h))holidays=h}catch{}
let calendarDisplay={time:true,course:false,title:true,description:false};
let calendarView='month';
try{
  const savedView=localStorage.getItem(CAL_VIEW_KEY);
  if(['month','week','day'].includes(savedView))calendarView=savedView;
}catch{}
try{
  const savedDisplay=JSON.parse(localStorage.getItem(CAL_DISPLAY_KEY)||'{}');
  for(const key of Object.keys(calendarDisplay))if(typeof savedDisplay[key]==='boolean')calendarDisplay[key]=savedDisplay[key];
}catch{}



function normalizeReminderRules(value){
  const src=Array.isArray(value)?value:DEFAULT_REMINDER_RULES;
  const out=[];
  for(const r of src){
    if(r?.type==='time'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time||''))out.push({type:'time',time:r.time});
    else if(r?.type==='before'&&Number.isFinite(Number(r.minutes))&&Number(r.minutes)>0)out.push({type:'before',minutes:Math.round(Number(r.minutes))});
  }
  return out.length?out:DEFAULT_REMINDER_RULES.map(r=>({...r}));
}
function loadReminderRules(){try{return normalizeReminderRules(JSON.parse(localStorage.getItem(REMINDER_RULES_KEY)||'null'))}catch{return DEFAULT_REMINDER_RULES.map(r=>({...r}))}}
function saveReminderRules(rules){reminderRules=normalizeReminderRules(rules);reminderRulesAt=Date.now();try{localStorage.setItem(REMINDER_RULES_KEY,JSON.stringify(reminderRules));localStorage.setItem(REMINDER_RULES_AT_KEY,String(reminderRulesAt))}catch{}queueCloudSync();return reminderRules}
function reminderRuleLabel(r){
  if(r.type==='time')return `Every day at ${new Date(`2000-01-01T${r.time}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'})}`;
  const m=Number(r.minutes)||0;if(m%1440===0)return `${m/1440} day${m===1440?'':'s'} before deadline`;if(m%60===0)return `${m/60} hour${m===60?'':'s'} before deadline`;return `${m} minutes before deadline`;
}
function renderReminderSettings(){
  const list=$('#reminderRulesList');if(!list)return;
  list.innerHTML=reminderRules.map((r,i)=>`<div class="reminder-rule-row" data-reminder-row="${i}"><select class="reminder-type" aria-label="Reminder type"><option value="time" ${r.type==='time'?'selected':''}>At a specific time</option><option value="before" ${r.type==='before'?'selected':''}>Before deadline</option></select><div class="reminder-value">${r.type==='time'?`<input class="reminder-time" type="time" value="${r.time}">`:`<input class="reminder-amount" type="number" min="1" step="1" value="${r.minutes%60===0?r.minutes/60:r.minutes}"><select class="reminder-unit"><option value="minutes" ${r.minutes%60?'selected':''}>minutes</option><option value="hours" ${r.minutes%60===0?'selected':''}>hours</option></select>`}</div><button class="reminder-delete" type="button" aria-label="Delete reminder" ${reminderRules.length<=1?'disabled':''}>×</button></div>`).join('');
  list.querySelectorAll('.reminder-type').forEach((el,i)=>el.onchange=()=>{reminderRules=readReminderSettings();const old=reminderRules[i];reminderRules[i]=el.value==='time'?{type:'time',time:old.type==='time'?old.time:'08:00'}:{type:'before',minutes:old.type==='before'?old.minutes:60};renderReminderSettings()});
  list.querySelectorAll('.reminder-delete').forEach((el,i)=>el.onclick=()=>{reminderRules=readReminderSettings();if(reminderRules.length<=1)return;reminderRules.splice(i,1);renderReminderSettings()});
}
function readReminderSettings(){
  const rows=[...document.querySelectorAll('[data-reminder-row]')];const rules=[];
  for(const row of rows){const type=row.querySelector('.reminder-type')?.value;if(type==='time'){const time=row.querySelector('.reminder-time')?.value;if(time)rules.push({type:'time',time})}else{const amount=Math.max(1,Number(row.querySelector('.reminder-amount')?.value)||1),unit=row.querySelector('.reminder-unit')?.value;rules.push({type:'before',minutes:Math.round(amount*(unit==='hours'?60:1))})}}
  return normalizeReminderRules(rules);
}
function bindReminderSettings(){
  renderReminderSettings();
  const add=$('#addReminderRule'),save=$('#saveReminderRules');
  if(add)add.onclick=()=>{reminderRules=readReminderSettings();reminderRules.push({type:'before',minutes:60});renderReminderSettings()};
  if(save)save.onclick=async()=>{const edited=readReminderSettings();saveReminderRules(edited);await uploadGardenState();renderReminderSettings();authNotice('Reminder schedule saved.','success')};
}

// ---- Optional Supabase account + cloud sync ----
// Put your Supabase project URL and public anon key here to activate login/sync.
const SUPABASE_URL='https://lgjacbbdysmarqmvejzi.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_aNka9UBED7hc5JF-Ugw4KA_E5saENef';
let supabaseClient=null,currentCloudUser=null,cloudApplying=false,cloudSyncTimer=null,cloudPollTimer=null,lastCloudUpdatedAt=0,authMode='signin';
const REMEMBER_LOGIN_KEY='deadline-garden-remember-login-v1';

function authNotice(message,type='info'){
  let n=$('#authNotice');
  if(!n){n=document.createElement('div');n.id='authNotice';n.className='auth-notice';document.body.appendChild(n)}
  n.textContent=message;n.dataset.type=type;n.classList.remove('show');
  requestAnimationFrame(()=>requestAnimationFrame(()=>n.classList.add('show')));
  clearTimeout(authNotice._timer);authNotice._timer=setTimeout(()=>n.classList.remove('show'),5200);
}
function supabaseConfigured(){return !SUPABASE_URL.startsWith('PASTE_')&&!SUPABASE_ANON_KEY.startsWith('PASTE_')}
function createSupabaseClient(remember=true){
  if(!supabaseConfigured()||!window.supabase)return null;
  return window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:remember?window.localStorage:window.sessionStorage}})
}
function updateAccountButton(user){
  const b=$('#accountBtn');if(!b)return;
  b.textContent=user?(user.email?.split('@')[0]||'Account'):'Sign in';
  b.dataset.signedIn=user?'1':'0';
}
async function idbReplaceAll(items){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),s=tx.objectStore(STORE);s.clear();
    for(const item of (items||[]))s.put(item);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
async function collectGardenState(){
  return {version:1,tasks:await idbGetAll(),holidays:[...holidays],reminderRules:reminderRules.map(r=>({...r})),reminderRulesAt,customize:{...customize},courseIconPrefs:{...courseIconPrefs},theme:document.documentElement.dataset.theme||'green',calendarDisplay:{...calendarDisplay},calendarView,checklistCollapsed:localStorage.getItem(CHECKLIST_COLLAPSE_KEY)==='1',loki:{url:lokiCfg.url,token:lokiCfg.token,color:lokiCfg.color,emoji:lokiCfg.emoji},deletedTasks:{...deletedTasks},updatedAt:new Date().toISOString()};
}
/* ---- task sync: merge per task instead of "whoever saved last wins" ----
   Each task carries updatedAt (stamped on every local write); deletions leave a tombstone.
   A device that opens with an old copy can no longer wipe out a change made elsewhere. */
const DELETED_TASKS_KEY='deadline-garden-deleted-tasks-v1',TOMBSTONE_DAYS=90;
let deletedTasks={};try{deletedTasks=JSON.parse(localStorage.getItem(DELETED_TASKS_KEY)||'{}')||{}}catch{deletedTasks={}}
function saveDeletedTasks(){const cut=Date.now()-TOMBSTONE_DAYS*864e5;for(const k in deletedTasks)if(!(deletedTasks[k]>cut))delete deletedTasks[k];try{localStorage.setItem(DELETED_TASKS_KEY,JSON.stringify(deletedTasks))}catch{}}
function markTaskDeleted(id){deletedTasks[String(id)]=Date.now();saveDeletedTasks()}
const taskStamp=t=>Number(t&&(t.updatedAt||t.createdAt))||0;
function mergeTaskLists(local,remote,remoteDeleted){
  const tomb={...deletedTasks};for(const [k,v] of Object.entries(remoteDeleted||{}))if(Number(v)>(tomb[k]||0))tomb[k]=Number(v);
  const byId=new Map();
  for(const t of remote||[])if(t&&t.id!=null)byId.set(String(t.id),t);
  for(const t of local||[]){if(!t||t.id==null)continue;const k=String(t.id),r=byId.get(k);if(!r||taskStamp(t)>taskStamp(r))byId.set(k,t)}
  for(const [k,t] of byId)if(tomb[k]&&tomb[k]>=taskStamp(t))byId.delete(k);
  deletedTasks=tomb;saveDeletedTasks();
  return [...byId.values()];
}
const taskSig=list=>JSON.stringify((list||[]).map(t=>[String(t.id),taskStamp(t),!!t.done]).sort((a,b)=>a[0]<b[0]?-1:1));
let cloudUploading=null;
async function uploadGardenState(){
  if(!supabaseClient||!currentCloudUser||cloudApplying)return;
  if(cloudUploading)return cloudUploading.then(()=>uploadGardenState());
  cloudUploading=(async()=>{
    // read before write: if another device saved since we last looked, merge that in first
    const {data,error}=await fetchCloudIfNewer();
    if(error){console.error('Cloud read before save failed:',error);return}
    const remoteAt=data?Date.parse(data.updated_at||data.state?.updatedAt||'')||0:0;
    if(data?.state&&remoteAt>lastCloudUpdatedAt){lastCloudUpdatedAt=remoteAt;await applyCloudState(data.state,{noPush:true})}
    await uploadGardenStateNow();
  })().finally(()=>{cloudUploading=null});
  return cloudUploading;
}
async function uploadGardenStateNow(){
  if(!supabaseClient||!currentCloudUser)return;
  const state=await collectGardenState();
  const updatedAt=new Date().toISOString();
  const {error}=await supabaseClient.from('garden_state').upsert({user_id:currentCloudUser.id,state,updated_at:updatedAt},{onConflict:'user_id'});
  if(error)console.error('Cloud sync failed:',error);
  else lastCloudUpdatedAt=Math.max(lastCloudUpdatedAt,Date.parse(updatedAt)||0);
}
function queueCloudSync(){
  if(!supabaseClient||!currentCloudUser||cloudApplying)return;
  clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(()=>{cloudSyncTimer=null;uploadGardenState().catch(console.error)},500);
}
function flushCloudSync(){if(cloudSyncTimer){clearTimeout(cloudSyncTimer);cloudSyncTimer=null;uploadGardenState().catch(console.error)}}
async function applyCloudState(state){
  if(!state||!Array.isArray(state.tasks))return;
  cloudApplying=true;let pushTasks=false;
  try{
    const merged=mergeTaskLists(await idbGetAll(),state.tasks,state.deletedTasks);
    pushTasks=taskSig(merged)!==taskSig(state.tasks);
    await idbReplaceAll(merged);
    if(Array.isArray(state.holidays)){holidays=state.holidays;try{localStorage.setItem(HOLIDAY_KEY,JSON.stringify(holidays))}catch{}}
    /* reminder rules: whichever device edited them last wins (not whichever saved last) — the push server reads the cloud copy */
    if(Array.isArray(state.reminderRules)){const at=Number(state.reminderRulesAt)||0;if(at>=reminderRulesAt){reminderRules=normalizeReminderRules(state.reminderRules);reminderRulesAt=at;try{localStorage.setItem(REMINDER_RULES_KEY,JSON.stringify(reminderRules));localStorage.setItem(REMINDER_RULES_AT_KEY,String(at))}catch{}}else pushTasks=true}
    else if(reminderRulesAt)pushTasks=true;
    if(state.customize&&typeof state.customize==='object'){Object.assign(customize,state.customize);try{localStorage.setItem(CUSTOMIZE_KEY,JSON.stringify(customize))}catch{}}
    if(state.courseIconPrefs&&typeof state.courseIconPrefs==='object'){courseIconPrefs={...state.courseIconPrefs};try{localStorage.setItem(COURSE_ICON_PREFS_KEY,JSON.stringify(courseIconPrefs))}catch{}}
    if(state.calendarDisplay&&typeof state.calendarDisplay==='object'){calendarDisplay={...calendarDisplay,...state.calendarDisplay};try{localStorage.setItem(CAL_DISPLAY_KEY,JSON.stringify(calendarDisplay))}catch{}}
    if(['month','week','day'].includes(state.calendarView)){calendarView=state.calendarView;try{localStorage.setItem(CAL_VIEW_KEY,calendarView)}catch{}}
    if(typeof state.checklistCollapsed==='boolean')try{localStorage.setItem(CHECKLIST_COLLAPSE_KEY,state.checklistCollapsed?'1':'0')}catch{}
    if(state.loki&&typeof state.loki==='object'){
      const l=state.loki,changed=l.url!==lokiCfg.url||l.token!==lokiCfg.token;
      lokiCfg={...lokiCfg,url:String(l.url||''),token:String(l.token||''),color:/^#[0-9a-f]{6}$/i.test(l.color||'')?l.color:lokiCfg.color,emoji:typeof l.emoji==='string'?l.emoji.slice(0,8):lokiCfg.emoji};
      saveLokiCfg();applyLokiAppearance();if(changed)setTimeout(()=>fetchLoki().catch(()=>{}),0);else renderLoki();
    }
    if(THEMES.includes(state.theme))applyTheme(state.theme);else applyCustomize();
    await refresh();
    if(eventCompletionPromptTaskId){
      const latest=(state.tasks||[]).find(t=>String(t.id)===String(eventCompletionPromptTaskId));
      if(!latest||latest.done){eventCompletionPromptOpen=false;eventCompletionPromptTaskId=null;closeModal()}
    }
  }finally{cloudApplying=false}
  if(pushTasks&&!(arguments[1]&&arguments[1].noPush))setTimeout(()=>uploadGardenState().catch(console.error),300);
}
/* Egress saver: ask only for updated_at (a few bytes); download the full state only when another device saved since. */
async function fetchCloudIfNewer(){
  const {data:meta,error:e1}=await supabaseClient.from('garden_state').select('updated_at').eq('user_id',currentCloudUser.id).maybeSingle();
  if(e1)return {error:e1};
  const at=Date.parse(meta?.updated_at||'')||0;
  if(!meta||at<=lastCloudUpdatedAt)return {data:null};
  const {data,error}=await supabaseClient.from('garden_state').select('state,updated_at').eq('user_id',currentCloudUser.id).maybeSingle();
  return {data,error};
}
let lastPollAt=0;
async function pollCloudState(force=false){
  if(!supabaseClient||!currentCloudUser||cloudApplying||cloudUploading||document.hidden)return;
  if(!force&&Date.now()-lastPollAt<4000)return; // focus + visibilitychange often fire together
  lastPollAt=Date.now();
  const {data,error}=await fetchCloudIfNewer();
  if(error||!data?.state)return;
  const remoteAt=Date.parse(data.updated_at||data.state?.updatedAt||'')||0;
  if(remoteAt>lastCloudUpdatedAt){
    lastCloudUpdatedAt=remoteAt;
    await applyCloudState(data.state);
  }
}
/* No timed polling (saves Supabase egress): the app checks the cloud when it opens, when you come back to it
   (visibility / focus), before every save, and from ☰ → Sync now. */
function startCloudPolling(){
  clearInterval(cloudPollTimer);cloudPollTimer=null;
}
function stopCloudPolling(){clearInterval(cloudPollTimer);cloudPollTimer=null}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushCloudSync();else pollCloudState().catch(console.error)});
window.addEventListener('pagehide',flushCloudSync);
window.addEventListener('focus',()=>pollCloudState().catch(console.error));
async function syncAccountState(user){
  currentCloudUser=user||null;updateAccountButton(currentCloudUser);
  if(!currentCloudUser){stopCloudPolling();return}
  const {data,error}=await supabaseClient.from('garden_state').select('state,updated_at').eq('user_id',currentCloudUser.id).maybeSingle();
  if(error){console.error('Could not read cloud garden:',error);return}
  if(data?.state){
    lastCloudUpdatedAt=Date.parse(data.updated_at||data.state?.updatedAt||'')||0;
    await applyCloudState(data.state);toast('Garden synced from your account.');
  }else{
    await uploadGardenState();toast('Your current garden is now linked to this account.');
  }
  startCloudPolling();
}
async function initSupabaseAuth(){
  if(!supabaseConfigured()||!window.supabase){updateAccountButton(null);return}
  let remember=true;try{remember=localStorage.getItem(REMEMBER_LOGIN_KEY)!=='0'}catch{}
  supabaseClient=createSupabaseClient(remember);if(!supabaseClient)return;
  const {data}=await supabaseClient.auth.getSession();
  if(data?.session?.user)await syncAccountState(data.session.user);else updateAccountButton(null);
  supabaseClient.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){currentCloudUser=null;updateAccountButton(null);stopCloudPolling()}
    else if(event==='SIGNED_IN'&&session?.user&&session.user.id!==currentCloudUser?.id)setTimeout(()=>syncAccountState(session.user).catch(console.error),0);
  });
}
function renderAuthForm(){
  const card=$('#authRoot .auth-card');if(!card)return;
  const signup=authMode==='signup';
  card.innerHTML=`<button id="authClose" class="auth-close" type="button" aria-label="Close">×</button><div class="section-label">DEADLINE GARDEN</div><h2 id="authTitle">${signup?'Create your account':'Welcome back'}</h2><p id="authSubtitle">${signup?'One account, the same garden everywhere.':'Sign in to open the same garden on every device.'}</p><div class="auth-field"><label>Email</label><input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com"></div><div class="auth-field"><label>Password</label><input id="authPassword" type="password" autocomplete="${signup?'new-password':'current-password'}" placeholder="Password"></div><label class="remember-row"><input id="authRemember" type="checkbox" checked><span>Keep me signed in on this device</span></label><div id="authMessage" class="auth-message"></div><button id="authSubmit" class="primary-btn auth-submit" type="button">${signup?'Create account':'Sign in'}</button><button id="authModeToggle" class="auth-mode-toggle" type="button">${signup?'Already have an account? Sign in':'Create an account instead'}</button><div id="authSetupNote" class="auth-setup-note ${supabaseConfigured()?'hidden':''}">${supabaseConfigured()?'':'Cloud login needs the Supabase project URL and anon key first.'}</div>`;
  $('#authClose').onclick=closeAuth;$('#authModeToggle').onclick=()=>{authMode=signup?'signin':'signup';renderAuthForm()};$('#authSubmit').onclick=submitAuth;
}
function openReminderSettings(){
  const card=$('#authRoot .auth-card');if(!card)return;
  card.classList.add('reminder-settings-card');
  card.innerHTML=`<button id="reminderSettingsClose" class="auth-close" type="button" aria-label="Back to account">×</button><div class="section-label">REMINDERS</div><h2>Reminder settings</h2><p>Choose when Deadline Garden should remind you about unfinished tasks.</p><div class="account-reminders reminder-settings-panel"><div class="account-reminders-head"><div><strong>Reminder schedule</strong><span>Add daily check-ins or countdown reminders before each deadline.</span></div><button id="addReminderRule" class="soft-btn reminder-add" type="button">+ Add reminder</button></div><div id="reminderRulesList" class="reminder-rules-list"></div><div class="account-reminder-note">Specific-time reminders summarize unfinished tasks due that day. Before-deadline reminders apply to each unfinished due-date task.</div><button id="saveReminderRules" class="primary-btn reminder-save" type="button">Save reminders</button></div>`;
  $('#reminderSettingsClose').onclick=()=>{card.classList.remove('reminder-settings-card');closeAuth()};
  bindReminderSettings();
}

function openAuth(){
  const root=$('#authRoot');if(!root)return;root.classList.remove('hidden');root.setAttribute('aria-hidden','false');
  if(currentCloudUser){
    const card=$('#authRoot .auth-card');card.innerHTML=`<button id="authClose" class="auth-close" type="button">×</button><div class="section-label">ACCOUNT</div><h2>Signed in</h2><p class="account-email">${escapeHtml(currentCloudUser.email||'')}</p><p>Your tasks and settings sync through this account. Reminder settings now live in the ☰ menu.</p><button id="authSignOut" class="soft-btn auth-submit">Sign out</button>`;$('#authClose').onclick=closeAuth;$('#authSignOut').onclick=async()=>{if(supabaseClient)await supabaseClient.auth.signOut();currentCloudUser=null;updateAccountButton(null);closeAuth()};
  }else{authMode='signin';renderAuthForm()}
}
function closeAuth(){const r=$('#authRoot');if(r){const cd=r.querySelector('.auth-card');if(cd)cd.classList.remove('reminder-settings-card');r.classList.add('hidden');r.setAttribute('aria-hidden','true')}}
async function submitAuth(){
  if(!supabaseConfigured()||!window.supabase){$('#authMessage').textContent='Supabase is not configured yet.';return}
  const email=$('#authEmail').value.trim(),password=$('#authPassword').value,remember=$('#authRemember').checked;
  if(!email||!password){$('#authMessage').textContent='Enter your email and password.';return}
  try{localStorage.setItem(REMEMBER_LOGIN_KEY,remember?'1':'0')}catch{}
  supabaseClient=createSupabaseClient(remember);$('#authSubmit').disabled=true;$('#authMessage').textContent=authMode==='signup'?'Creating account…':'Signing in…';
  try{
    const result=authMode==='signup'?await supabaseClient.auth.signUp({email,password}):await supabaseClient.auth.signInWithPassword({email,password});
    if(result.error)throw result.error;
    if(result.data?.session?.user){await syncAccountState(result.data.session.user);closeAuth()}
    else $('#authMessage').textContent='Account created. Check your email if confirmation is required.';
  }catch(err){$('#authMessage').textContent=err?.message||'Could not sign in.'}finally{$('#authSubmit').disabled=false}
}

function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:'id'});};r.onsuccess=()=>{db=r.result;resolve(db)};r.onerror=()=>reject(r.error)})}
function idbGetAll(){return new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error)})}
function idbPut(t){if(t&&typeof t==='object')t.updatedAt=Math.max(Date.now(),(t.updatedAt||0)+1);return new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readwrite').objectStore(STORE).put(t);r.onsuccess=()=>{resolve();queueCloudSync()};r.onerror=()=>reject(r.error)})}
function idbDelete(id){markTaskDeleted(id);return new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readwrite').objectStore(STORE).delete(id);r.onsuccess=()=>{resolve();queueCloudSync()};r.onerror=()=>reject(r.error)})}

function isDurationEvent(t){return t?.eventType==='duration'}
function eventStartMs(t){if(!t.date)return Infinity;return new Date(`${t.date}T${isDurationEvent(t)?(t.startTime||'00:00'):(t.time||'23:59')}:00`).getTime()}
function dueMs(t){if(!t.date)return Infinity;return new Date(`${t.date}T${isDurationEvent(t)?(t.endTime||t.startTime||'23:59'):(t.time||'23:59')}:00`).getTime()}
function sortMs(t){return isDurationEvent(t)?eventStartMs(t):dueMs(t)}
function visualUrgency(t){
  if(t.done)return 0;

  if(isDurationEvent(t)){
    const diff=eventStartMs(t)-Date.now();
    if(diff<=0)return 0;                 // ended/started events stay out of "past due"
    if(diff<=15*60e3)return 5;           // red
    if(diff<=2*3600e3)return 4;          // orange
    return 0;                            // default blue
  }

  const diff=dueMs(t)-Date.now();
  if(diff<0)return 5;                    // overdue deadline = red
  if(diff<=2*3600e3)return 5;            // red
  if(diff<=24*3600e3)return 4;           // orange
  if(diff<=3*86400e3)return 3;           // yellow
  if(diff<=7*86400e3)return 2;           // green
  return 0;                              // normal
}
function urgency(t){if(t.done||isDurationEvent(t))return 0;const diff=dueMs(t)-Date.now();if(diff<0||diff<=15*60e3)return 5;if(diff<=2*3600e3)return 4;if(diff<=24*3600e3)return 3;if(diff<=3*86400e3)return 2;if(diff<=7*86400e3)return 1;return 0}
function formatDue(t){const date=new Date(`${t.date}T12:00:00`).toLocaleDateString(uiLocale(),{month:'short',day:'numeric'});if(isDurationEvent(t)){const s=t.startTime?new Date(`${t.date}T${t.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'Start';const e=t.endTime?new Date(`${t.date}T${t.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'End';return `${date} · ${s}–${e}`}return `${date}${t.time?` · ${new Date(`${t.date}T${t.time}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'})}`:' · No specific time'}`}
function countdown(ms){const neg=ms<0;ms=Math.abs(ms);const h=Math.floor(ms/3600000),m=Math.floor(ms%3600000/60000),s=Math.floor(ms%60000/1000);if(h>=24){const d=Math.floor(h/24);return `${neg?'Overdue ':'Due in '}${d}d ${h%24}h`;}return `${neg?'Overdue by ':'Due in '}${pad(h)}:${pad(m)}:${pad(s)}`}
function escapeHtml(s=''){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function dateFromInput(s){return new Date(`${s}T12:00:00`)}
function addDays(date,n){const d=new Date(date);d.setDate(d.getDate()+n);return d}
function addMonthsSafe(date,n,desiredDay){const d=new Date(date.getFullYear(),date.getMonth()+n,1);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(desiredDay,last));return d}
function deadlineTasks(){return tasks.filter(t=>!t.quick)}
function actualDueTasks(){return deadlineTasks().filter(t=>!isDurationEvent(t))}
function quickTasks(){return tasks.filter(t=>t.quick)}
const ICON_COLORS={red:'#c95f68',orange:'#d88a4f',yellow:'#c5aa47',green:'#5f9c71',blue:'#5f8fb5',indigo:'#6d73b8',purple:'#9870b4'};
function taskIconHtml(t){const e=(t.emoji||'').trim();if(e)return `<span class="task-icon emoji">${escapeHtml(e)}</span>`;if(t.iconColor&&ICON_COLORS[t.iconColor])return `<span class="task-icon color" style="--task-icon-color:${ICON_COLORS[t.iconColor]}"></span>`;return''}
function holidayForDate(ds){return holidays.find(h=>ds>=h.start&&ds<=h.end)||null}
function saveCustomize(){try{localStorage.setItem(CUSTOMIZE_KEY,JSON.stringify(customize))}catch{}applyCustomize();queueCloudSync()}
function saveHolidays(){try{localStorage.setItem(HOLIDAY_KEY,JSON.stringify(holidays))}catch{}queueCloudSync()}


async function refresh(){tasks=await idbGetAll();tasks.sort((a,b)=>sortMs(a)-sortMs(b));todoSignature='';renderAll()}
function renderAll(){renderHeader();renderCalendar();renderTodo();renderQuickTodo();renderWarnings()}

function getTodoBadgeCount(pending){const g=getTodoGroups(pending);if(customize.todoCount==='all')return pending.length;if(customize.todoCount==='week')return g.today.length+g.week.length;return g.today.length}
function renderHeader(){
  const accountBtn=$('#accountBtn');
  if(accountBtn){const raw=(accountBtn.textContent||'A').trim();accountBtn.dataset.initial=(raw&&raw.toLowerCase()!=='sign in'&&raw.toLowerCase()!=='登录')?raw.charAt(0).toUpperCase():'A'}
  const now=new Date();$('#todayHeading').textContent=now.toLocaleDateString(uiLocale(),{weekday:'long',month:'long',day:'numeric'});
  const pending=deadlineTasks().filter(t=>!t.done),focus=getTodoGroups(pending).today.length,badge=getTodoBadgeCount(pending);
  $('#summaryLine').textContent=focus?`${focus} task${focus===1?'':'s'} to focus on today`:'Nothing due today';$('#todoCount').textContent=badge;
  const duePending=actualDueTasks().filter(t=>!t.done).sort((a,b)=>dueMs(a)-dueMs(b)),next=duePending[0],ce=$('#nextCountdown');
  ce.textContent='';delete ce.dataset.finishTask;ce.classList.remove('clickable-countdown');
  if(!next){$('#nextTitle').textContent='Nothing due soon';$('#nextMeta').textContent='Your deadline calendar is clear.';return}
  $('#nextTitle').textContent=`${next.course?next.course+' · ':''}${next.title}`;$('#nextMeta').textContent=formatDue(next);
  const diff=dueMs(next)-Date.now();if(diff<=2*3600e3){ce.textContent=countdown(diff);ce.dataset.finishTask=next.id;ce.classList.add('clickable-countdown')}
  setTimeout(maybePromptEndedEvent,180);
}

function calendarChipContent(t){
  const parts=[];
  if(calendarDisplay.title&&t.title)parts.push(t.title);
  if(calendarDisplay.time){if(isDurationEvent(t)&&t.startTime){const s=new Date(`${t.date}T${t.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}),e=t.endTime?new Date(`${t.date}T${t.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'';parts.push(e?`${s}–${e}`:s)}else if(t.time){const d=new Date(`${t.date}T${t.time}:00`);parts.push(d.toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}))}}
  if(calendarDisplay.course&&t.course)parts.push(t.course);
  if(calendarDisplay.description&&t.notes)parts.push(t.notes.replace(/\s+/g,' ').trim());
  if(!parts.length)parts.push(t.title||t.course||formatDue(t));
  return parts.join(' · ');
}
function calendarChipHtml(t){
  const meta=[];
  if(calendarDisplay.time){if(isDurationEvent(t)&&t.startTime){const s=new Date(`${t.date}T${t.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}),e=t.endTime?new Date(`${t.date}T${t.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'';meta.push(e?`${s}–${e}`:s)}else if(t.time){const d=new Date(`${t.date}T${t.time}:00`);meta.push(d.toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}))}}
  if(calendarDisplay.course&&t.course)meta.push(t.course);
  const title=calendarDisplay.title&&t.title?t.title:'';
  const desc=calendarDisplay.description&&t.notes?t.notes.replace(/\s+/g,' ').trim():'';
  if(title){
    return `<span class="event-main-line">${taskIconHtml(t)}<span>${escapeHtml(title)}</span></span>${meta.length?`<span class="event-meta-line">${escapeHtml(meta.join(' · '))}</span>`:''}${desc?`<span class="event-desc-line">${escapeHtml(desc)}</span>`:''}`;
  }
  const fallback=meta.length?meta.join(' · '):(desc||t.title||t.course||formatDue(t));
  return `<span class="event-main-line">${taskIconHtml(t)}<span>${escapeHtml(fallback)}</span></span>${desc&&fallback!==desc?`<span class="event-desc-line">${escapeHtml(desc)}</span>`:''}`;
}

function setCalendarView(view){
  if(!['month','week','day'].includes(view))return;
  calendarView=view;
  try{localStorage.setItem(CAL_VIEW_KEY,view)}catch{}
  document.querySelectorAll('[data-cal-view]').forEach(b=>b.classList.toggle('active',b.dataset.calView===view));
  renderCalendar();
}

function weekStartFor(date){
  const d=new Date(date.getFullYear(),date.getMonth(),date.getDate());
  const mondayOffset=(d.getDay()+6)%7;
  d.setDate(d.getDate()-mondayOffset);
  return d;
}

function renderCalendar(){
  const all=deadlineTasks(),grid=$('#calendarGrid'),weekdays=$('.weekday-row');grid.className='calendar-grid';weekdays.classList.remove('hidden');document.querySelectorAll('[data-cal-view]').forEach(b=>b.classList.toggle('active',b.dataset.calView===calendarView));
  const chip=(t,extra='')=>`<button class="event-chip ${extra} ${isDurationEvent(t)?'duration-event':''} size-${t.calendarSize||'medium'} ${t.done?'done':''} urgent${visualUrgency(t)}" data-id="${t.id}" title="${escapeHtml([t.course,t.title,formatDue(t),t.notes].filter(Boolean).join(' · '))}">${calendarChipHtml(t)}</button>`;
  const monthMarker=t=>{const emoji=(t.emoji||'').trim(),color=t.iconColor&&ICON_COLORS[t.iconColor]?ICON_COLORS[t.iconColor]:'';return `<button class="month-task-marker ${emoji?'has-emoji':color?'has-color':'plain'} ${t.done?'done':''}" data-id="${t.id}" ${color?`style="--marker-color:${color}"`:''} title="${escapeHtml([t.course,t.title,formatDue(t),t.notes].filter(Boolean).join(' · '))}">${emoji?`<span class="month-marker-emoji">${escapeHtml(emoji)}</span>`:`<span class="month-marker-dot"></span>`}</button>`};
  const monthMarkers=(dayTasks,limit,mobile=false,lk=[])=>{const marks=[...dayTasks.map(monthMarker),...lk.map(lokiMarkerHtml)],shown=marks.slice(0,limit).join(''),extra=marks.length-limit;return marks.length?`<div class="month-marker-row ${mobile?'mobile-month-markers':''}" aria-label="${marks.length} items">${shown}${extra>0?`<span class="month-marker-more">+${extra}</span>`:''}</div>`:''};
  const holidayTag=h=>h?`<button class="holiday-mini holiday-edit-tag" data-holiday-id="${h.id}" title="Edit holiday">✦ ${escapeHtml(h.name||'Holiday')}</button>`:'';
  if(calendarView==='month'){
    const y=currentMonth.getFullYear(),m=currentMonth.getMonth();$('#monthLabel').textContent=currentMonth.toLocaleDateString(uiLocale(),{month:'long',year:'numeric'});const first=new Date(y,m,1),offset=(first.getDay()+6)%7,start=new Date(y,m,1-offset);let html='';
    for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const ds=fmtDateInput(d),dayTasks=all.filter(t=>t.date===ds),outside=d.getMonth()!==m,today=ds===fmtDateInput(new Date()),holiday=holidayForDate(ds);html+=`<div class="day-cell ${outside?'outside':''} ${today?'today':''} ${holiday?'holiday-day':''}" data-date="${ds}"><div class="day-number"><span>${d.getDate()}</span>${holidayTag(holiday)}</div>${document.body.classList.contains('mobile-layout')?monthMarkers(dayTasks,4,true,lokiOn(ds)):monthMarkers(dayTasks,12,false,lokiOn(ds))}</div>`}
    grid.innerHTML=html;
  }else if(calendarView==='week'){
    const start=weekStartFor(currentMonth),end=addDays(start,6);$('#monthLabel').textContent=`${start.toLocaleDateString(uiLocale(),{month:'short',day:'numeric'})} – ${end.toLocaleDateString(uiLocale(),{month:'short',day:'numeric',year:'numeric'})}`;grid.classList.add('calendar-grid-week');let html='';
    for(let i=0;i<7;i++){const d=addDays(start,i),ds=fmtDateInput(d),dayTasks=all.filter(t=>t.date===ds),today=ds===fmtDateInput(new Date()),holiday=holidayForDate(ds);html+=`<div class="week-day ${today?'today':''} ${holiday?'holiday-day':''}" data-date="${ds}"><div class="week-date"><strong>${d.getDate()}</strong><span>${d.toLocaleDateString(uiLocale(),{month:'short'})}</span>${holidayTag(holiday)}</div><div class="week-events">${(dayTasks.length||lokiOn(ds).length)?dayTasks.map(t=>chip(t,'week-event')).join('')+lokiOn(ds).map(lokiChipHtml).join(''):'<div class="calendar-empty">No tasks</div>'}</div></div>`}
    grid.innerHTML=html;
  }else{
    weekdays.classList.add('hidden');const d=new Date(currentMonth.getFullYear(),currentMonth.getMonth(),currentMonth.getDate()),ds=fmtDateInput(d),dayTasks=all.filter(t=>t.date===ds),holiday=holidayForDate(ds);$('#monthLabel').textContent=d.toLocaleDateString(uiLocale(),{weekday:'long',month:'long',day:'numeric',year:'numeric'});grid.classList.add('calendar-grid-day');grid.innerHTML=`<div class="daily-view ${holiday?'holiday-day':''}" data-date="${ds}"><div class="daily-date"><div>${d.toLocaleDateString(uiLocale(),{weekday:'long'})}</div><strong>${d.getDate()}</strong><span>${d.toLocaleDateString(uiLocale(),{month:'long',year:'numeric'})}</span>${holidayTag(holiday)}</div><div class="daily-events">${(dayTasks.length||lokiOn(ds).length)?dayTasks.map(t=>`<button class="daily-task-card ${isDurationEvent(t)?'duration-event':''} size-${t.calendarSize||'medium'} ${t.done?'done':''} urgent${visualUrgency(t)}" data-id="${t.id}"><span class="daily-task-time">${isDurationEvent(t)?`${new Date(`${t.date}T${t.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'})}${t.endTime?`–${new Date(`${t.date}T${t.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'})}`:''}`:(t.time?new Date(`${t.date}T${t.time}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'Any time')}</span><span class="daily-task-main">${calendarChipHtml(t)}</span></button>`).join('')+lokiOn(ds).map(lokiDayHtml).join(''):'<div class="daily-empty">Nothing scheduled for this day.<button class="soft-btn small" id="dailyAdd">+ Add task</button></div>'}</div></div>`;if($('#dailyAdd'))$('#dailyAdd').onclick=e=>{e.stopPropagation();openTaskModal(null,ds)};
  }
  document.querySelectorAll('.event-chip,.month-task-marker,[data-id].daily-task-card').forEach(el=>el.onclick=e=>{e.stopPropagation();openTaskDetails(tasks.find(t=>t.id===el.dataset.id))});
  document.querySelectorAll('[data-holiday-id]').forEach(el=>el.onclick=e=>{e.stopPropagation();openHolidayModal(holidays.find(h=>h.id===el.dataset.holidayId))});
  document.querySelectorAll('.day-cell,.week-day,.daily-view').forEach(el=>el.onclick=()=>{el.classList.remove('calendar-click');void el.offsetWidth;el.classList.add('calendar-click');if(document.body.classList.contains('mobile-layout')&&calendarView==='month'&&el.classList.contains('day-cell')){const d=new Date(`${el.dataset.date}T12:00:00`);currentMonth=new Date(d.getFullYear(),d.getMonth(),d.getDate());setTimeout(()=>setCalendarView('day'),90);return}setTimeout(()=>openTaskModal(null,el.dataset.date),90)})
}

function openHolidayModal(existing=null,prefillDate=''){
  if(!existing||!existing.id||!holidays.includes(existing))existing=null;if(typeof prefillDate!=='string')prefillDate=''; // guard: a click event passed in by mistake must not count as 'edit'
  const today=prefillDate||fmtDateInput(new Date()),h=existing||{name:'',start:today,end:today};
  showModal(`<div class="section-label">HOLIDAY</div><h3>${existing?'Edit holiday':'Add time off'}</h3><div class="form-grid"><div class="field full"><label>Name</label><input id="holidayName" value="${escapeHtml(h.name||'')}" placeholder="Fall Break"></div><div class="field"><label>Starts</label><input id="holidayStart" type="date" value="${h.start}"></div><div class="field"><label>Ends</label><input id="holidayEnd" type="date" value="${h.end}"></div></div><div class="next-meta" style="margin-top:10px">Holiday dates stay visible and softly highlighted. Existing tasks are kept unless you choose to clear them.</div><div class="modal-actions">${existing?'<button id="holidayDelete" class="danger-btn">Delete holiday</button>':''}<button id="holidayCancel" class="soft-btn">Cancel</button><button id="holidaySave" class="primary-btn">${existing?'Save changes':'Save holiday'}</button></div>`);
  $('#holidayCancel').onclick=closeModal;
  if(existing)$('#holidayDelete').onclick=()=>{holidays=holidays.filter(x=>x.id!==existing.id);saveHolidays();closeModal();renderCalendar();toast('Holiday deleted.')};
  $('#holidaySave').onclick=()=>{
    const name=$('#holidayName').value.trim()||'Holiday',start=$('#holidayStart').value,end=$('#holidayEnd').value;if(!start||!end||end<start)return toast('Choose a valid holiday date range.');
    if(existing){Object.assign(existing,{name,start,end});saveHolidays();closeModal();renderCalendar();toast('Holiday updated.');return}
    const created={id:crypto.randomUUID(),name,start,end};holidays.push(created);saveHolidays();closeModal();renderCalendar();holidayCelebration();setTimeout(()=>askHolidayClear(created),1950)
  }
}
function askHolidayClear(h){const inRange=deadlineTasks().filter(t=>t.date>=h.start&&t.date<=h.end);showModal(`<div class="holiday-celebrate-mark">✦</div><div class="section-label">HOLIDAY SAVED</div><h3>${escapeHtml(h.name)} is on the calendar!</h3><div class="next-meta">${inRange.length?`${inRange.length} task${inRange.length===1?'':'s'} currently fall inside this break.`:'No tasks currently fall inside this break.'}</div>${inRange.length?'<div class="holiday-question">Clear tasks during this holiday?</div>':''}<div class="modal-actions">${inRange.length?'<button id="holidayClearTasks" class="danger-btn">Clear holiday tasks</button>':''}<button id="holidayKeepTasks" class="primary-btn">${inRange.length?'Keep tasks':'Nice!'}</button></div>`);$('#holidayKeepTasks').onclick=closeModal;if(inRange.length)$('#holidayClearTasks').onclick=async()=>{for(const t of inRange)await idbDelete(t.id);closeModal();await refresh();toast(`Cleared ${inRange.length} holiday task${inRange.length===1?'':'s'}.`)}}
function holidayCelebration(){confetti(true);document.body.classList.remove('holiday-party');void document.body.offsetWidth;document.body.classList.add('holiday-party');setTimeout(()=>document.body.classList.remove('holiday-party'),1800)}

function openCalendarDisplay(){
  showModal(`<div class="section-label">CALENDAR</div><h3>Choose what task labels show</h3>
    <div class="display-choice-list">
      <label class="display-choice"><input id="displayTime" type="checkbox" ${calendarDisplay.time?'checked':''}><span><strong>Deadline time</strong><small>Example: 2:30 PM</small></span></label>
      <label class="display-choice"><input id="displayCourse" type="checkbox" ${calendarDisplay.course?'checked':''}><span><strong>Course</strong><small>Example: HDFS 2300</small></span></label>
      <label class="display-choice"><input id="displayTitle" type="checkbox" ${calendarDisplay.title?'checked':''}><span><strong>Task name</strong><small>Example: Chapter 1 Reading Quiz</small></span></label>
      <label class="display-choice"><input id="displayDescription" type="checkbox" ${calendarDisplay.description?'checked':''}><span><strong>Description</strong><small>Show the task description in calendar labels</small></span></label>
    </div>
    <div class="display-preview"><span>Preview</span><strong id="displayPreviewText"></strong></div>
    <div class="modal-actions"><button id="displayCancel" class="soft-btn">Cancel</button><button id="displaySave" class="primary-btn">Save display</button></div>`);
  const updatePreview=()=>{
    const demo={date:fmtDateInput(new Date()),time:'14:30',course:'HDFS 2300',title:'Reading Quiz',notes:'Complete Chapter 1 questions'};
    const draft={time:$('#displayTime').checked,course:$('#displayCourse').checked,title:$('#displayTitle').checked,description:$('#displayDescription').checked};
    const old=calendarDisplay;calendarDisplay=draft;$('#displayPreviewText').textContent=calendarChipContent(demo);calendarDisplay=old;
  };
  ['#displayTime','#displayCourse','#displayTitle','#displayDescription'].forEach(s=>$(s).onchange=updatePreview);updatePreview();
  $('#displayCancel').onclick=closeModal;
  $('#displaySave').onclick=()=>{
    const next={time:$('#displayTime').checked,course:$('#displayCourse').checked,title:$('#displayTitle').checked,description:$('#displayDescription').checked};
    if(!next.time&&!next.course&&!next.title&&!next.description)return toast('Choose at least one label item.');
    calendarDisplay=next;
    try{localStorage.setItem(CAL_DISPLAY_KEY,JSON.stringify(calendarDisplay))}catch{}
    closeModal();renderCalendar();toast('Calendar display updated.');
  };
}

function getTodoGroups(pending,now=new Date()){
  const today=fmtDateInput(now),monday=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  monday.setDate(monday.getDate()-((now.getDay()+6)%7));
  const nextMonday=new Date(monday);nextMonday.setDate(monday.getDate()+7);
  const followingMonday=new Date(nextMonday);followingMonday.setDate(nextMonday.getDate()+7);
  const next=fmtDateInput(nextMonday),following=fmtDateInput(followingMonday),weekend=now.getDay()===6||now.getDay()===0;
  const groups={today:[],week:[],next:[],later:[],weekend};
  for(const t of [...pending].filter(t=>!t.done).sort((a,b)=>dueMs(a)-dueMs(b))){
    if(t.date<=today)groups.today.push(t);
    else if(t.date<next)groups.week.push(t);
    else if(weekend&&t.date<following)groups.next.push(t);
    else groups.later.push(t)
  }
  return groups
}

const TODO_PREF_KEY='deadline-garden-todo-sections-v2';
let todoOpen={today:true,week:true,next:true,later:false,completed:false},todoSignature='';
try{const saved=JSON.parse(localStorage.getItem(TODO_PREF_KEY)||'{}');for(const k of Object.keys(todoOpen))if(typeof saved[k]==='boolean')todoOpen[k]=saved[k]}catch{}

function renderTodo(){
  const deadlines=deadlineTasks(),pending=deadlines.filter(t=>!t.done),groups=getTodoGroups(pending),today=fmtDateInput(new Date());
  const overdue=groups.today.filter(t=>t.date<today).length;
  $('#todoSubtitle').textContent=groups.today.length?`${groups.today.length} for today${overdue?' · includes overdue':''}`:'Nothing due today';
  document.querySelectorAll('[data-todo-badge]').forEach(r=>r.checked=r.value===customize.todoCount);
  const signature=JSON.stringify([today,pending,customize.todoCount]);
  if(signature!==todoSignature){
    todoSignature=signature;
    const sections=[['today','Today',groups.today],['week','This week',groups.week]];
    if(groups.weekend)sections.push(['next','Next week',groups.next]);
    sections.push(['later','All later deadlines',groups.later]);
    $('#todoList').innerHTML=sections.map(([key,label,items])=>`<details class="todo-section" data-section="${key}" ${todoOpen[key]?'open':''}><summary><span class="todo-arrow">›</span><span class="todo-section-label">${label}</span><span class="todo-section-count">${items.length}</span></summary><div class="todo-section-items">${items.length?items.map(t=>`<div class="todo-item"><label class="todo-check"><input type="checkbox" data-check="${escapeHtml(t.id)}" aria-label="Mark ${escapeHtml(t.title)} as done"></label><button class="todo-content todo-content-button" data-view-task="${escapeHtml(t.id)}"><div class="todo-title">${escapeHtml(t.title)}</div>${t.course?`<div class="todo-course">${escapeHtml(t.course)}</div>`:''}<div class="todo-meta">${escapeHtml(formatDue(t))}</div><div class="todo-timer" data-timer="${escapeHtml(t.id)}"></div></button></div>`).join(''):`<div class="todo-empty">${key==='today'?'All clear for today.':key==='week'?'No other tasks due this week.':key==='next'?'Nothing due next week.':'No later deadlines.'}</div>`}</div></details>`).join('');
    document.querySelectorAll('[data-check]').forEach(c=>c.onchange=()=>completeTask(c.dataset.check));
    document.querySelectorAll('[data-view-task]').forEach(b=>b.onclick=()=>openTaskDetails(tasks.find(t=>t.id===b.dataset.viewTask)));
    document.querySelectorAll('[data-section]').forEach(el=>el.ontoggle=()=>{todoOpen[el.dataset.section]=el.open;try{localStorage.setItem(TODO_PREF_KEY,JSON.stringify(todoOpen))}catch{}})
  }
  const byId=new Map(pending.map(t=>[t.id,t]));document.querySelectorAll('[data-timer]').forEach(el=>{const t=byId.get(el.dataset.timer);if(!t)return;const diff=dueMs(t)-Date.now();el.textContent=diff<=2*3600e3?countdown(diff):'';el.hidden=!el.textContent})
}

async function addQuickTodo(){
  const input=$('#quickTodoInput'),title=input.value.trim();
  if(!title)return;
  await idbPut({id:crypto.randomUUID(),quick:true,title,done:false,createdAt:Date.now()});
  input.value='';await refresh();
}
async function toggleQuickTodo(id,done){
  const t=tasks.find(x=>x.id===id&&x.quick);if(!t)return;
  t.done=done;t.updatedAt=Date.now();
  await idbPut(t);await refresh();if(done)confetti();
}
async function deleteQuickTodo(id){
  await idbDelete(id);await refresh();toast('Quick to-do deleted.');
}
function renderQuickTodo(){
  const root=$('#quickTodoList');if(!root)return;
  const items=quickTasks().sort((a,b)=>(a.done-b.done)||((a.createdAt||0)-(b.createdAt||0)));
  $('#quickTodoCount').textContent=items.filter(t=>!t.done).length;
  root.innerHTML=items.length?items.map(t=>`<div class="quick-todo-item ${t.done?'done':''}">
    <input type="checkbox" data-quick-check="${escapeHtml(t.id)}" ${t.done?'checked':''} aria-label="Toggle ${escapeHtml(t.title)}">
    <span>${escapeHtml(t.title)}</span>
    <button class="quick-delete" data-quick-delete="${escapeHtml(t.id)}" aria-label="Delete ${escapeHtml(t.title)}" title="Delete">⌫</button>
  </div>`).join(''):'<div class="quick-empty">Tiny things live here.</div>';
  document.querySelectorAll('[data-quick-check]').forEach(c=>c.onchange=()=>toggleQuickTodo(c.dataset.quickCheck,c.checked));
  document.querySelectorAll('[data-quick-delete]').forEach(b=>b.onclick=()=>deleteQuickTodo(b.dataset.quickDelete));
}


function getEventPromptSnoozes(){
  try{return JSON.parse(localStorage.getItem(EVENT_PROMPT_SNOOZE_KEY)||'{}')||{}}catch{return {}}
}
function setEventPromptSnooze(id,until){
  const s=getEventPromptSnoozes();s[id]=until;
  try{localStorage.setItem(EVENT_PROMPT_SNOOZE_KEY,JSON.stringify(s))}catch{}
}
function clearEventPromptSnooze(id){
  const s=getEventPromptSnoozes();delete s[id];
  try{localStorage.setItem(EVENT_PROMPT_SNOOZE_KEY,JSON.stringify(s))}catch{}
}
function endedUnfinishedEvents(){
  const now=Date.now(),snoozes=getEventPromptSnoozes();
  return deadlineTasks()
    .filter(t=>isDurationEvent(t)&&!t.done&&t.date&&t.endTime)
    .filter(t=>new Date(`${t.date}T${t.endTime}:00`).getTime()<=now)
    .filter(t=>!snoozes[t.id]||Number(snoozes[t.id])<=now)
    .sort((a,b)=>new Date(`${a.date}T${a.endTime}:00`)-new Date(`${b.date}T${b.endTime}:00`));
}
function maybePromptEndedEvent(){
  if(eventCompletionPromptOpen)return;
  if(!$('#modalRoot')?.classList.contains('hidden'))return;
  const t=endedUnfinishedEvents()[0];if(!t)return;

  eventCompletionPromptOpen=true;eventCompletionPromptTaskId=t.id;
  const start=t.startTime?new Date(`${t.date}T${t.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'';
  const end=t.endTime?new Date(`${t.date}T${t.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'';
  showModal(`
    <div class="section-label">EVENT CHECK-IN</div>
    <h3>${escapeHtml(t.title||'This event')}</h3>
    <div class="event-finished-question">Did you finish this event?</div>
    <div class="next-meta">${escapeHtml([t.course,start&&end?`${start}–${end}`:''].filter(Boolean).join(' · '))}</div>
    <div class="modal-actions event-finished-actions">
      <button id="eventLater" class="soft-btn">Ask me later</button>
      <button id="eventDone" class="primary-btn">Yes, completed</button>
    </div>
  `);

  $('#eventDone').onclick=async()=>{
    clearEventPromptSnooze(t.id);
    await idbPut({...t,done:true,updatedAt:Date.now()});
    eventCompletionPromptOpen=false;eventCompletionPromptTaskId=null;
    closeModal();
    await refresh();
    toast('Event marked as completed.');
  };
  $('#eventLater').onclick=()=>{
    setEventPromptSnooze(t.id,Date.now()+60*60e3);
    eventCompletionPromptOpen=false;eventCompletionPromptTaskId=null;
    closeModal();
  };
}

function renderWarnings(){
  const active=actualDueTasks().filter(t=>!t.done).sort((a,b)=>dueMs(a)-dueMs(b))[0],wb=$('#warningBackdrop');
  wb.className='warning-backdrop';
  document.body.classList.remove('urgent-global','urgent-global-critical');
  $('#warningKicker').textContent='';$('#warningText').textContent='';
  if(!active)return;
  const diff=dueMs(active)-Date.now();
  if(diff>0&&diff<=30*60e3){
    const level=diff<=15*60e3?2:1;
    wb.classList.add(`level${level}`);
    document.body.classList.add('urgent-global');
    if(level===2)document.body.classList.add('urgent-global-critical');
    $('#warningKicker').textContent=level===2?'URGENT DEADLINE':'DEADLINE APPROACHING';
    $('#warningText').textContent=`${active.title} · ${countdown(diff)}`;
    if(level===2&&lastEmergencyTaskId!==active.id){
      lastEmergencyTaskId=active.id;
      openEmergency(active,diff)
    }
  }
}

function showModal(html){
  if(modalCloseTimer){clearTimeout(modalCloseTimer);modalCloseTimer=null}
  const root=$('#modalRoot'),card=$('#modalCard');if(!root||!card)return;
  card.innerHTML=html;
  root.scrollTop=0;
  root.classList.toggle('detail-modal-open',!!card.querySelector('.task-detail'));
  root.classList.remove('hidden');
  document.body.classList.add('modal-open');
  requestAnimationFrame(()=>root.classList.add('visible'))
}
function closeModal(){
  eventCompletionPromptOpen=false;eventCompletionPromptTaskId=null;
  const root=$('#modalRoot');if(!root)return;
  root.classList.remove('detail-modal-open');
  $('#courseIconPromptOverlay')?.remove();
  document.body.classList.remove('modal-open');
  $('#courseSuggestionPortal')?.remove();
  root.classList.remove('visible');
  if(modalCloseTimer)clearTimeout(modalCloseTimer);
  modalCloseTimer=setTimeout(()=>{root.classList.add('hidden');modalCloseTimer=null},190)
}
$('#modalRoot').onclick=e=>{if(e.target===$('#modalRoot'))closeModal()}

function openTaskSizePicker(task){const current=task.calendarSize||'medium';showModal(`<div class="section-label">CALENDAR APPEARANCE</div><h3>Task display size</h3><div class="size-picker">${['small','medium','large'].map(s=>`<button class="size-choice ${current===s?'active':''}" data-size-choice="${s}"><span class="size-demo ${s}">${taskIconHtml(task)}${escapeHtml(task.title)}</span><strong>${s[0].toUpperCase()+s.slice(1)}</strong></button>`).join('')}</div><div class="modal-actions"><button id="sizeBack" class="soft-btn">Back</button></div>`);$('#sizeBack').onclick=()=>openTaskDetails(task);document.querySelectorAll('[data-size-choice]').forEach(b=>b.onclick=async()=>{task.calendarSize=b.dataset.sizeChoice;await idbPut(task);await refresh();openTaskDetails(task);toast('Calendar size updated.')})}

function normalizeTaskLink(value){
  let s=(value||'').trim();if(!s)return'';
  if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(s))s='https://'+s;
  try{const u=new URL(s);return /^https?:$/.test(u.protocol)?u.href:''}catch{return''}
}
function descriptionHtml(text){
  return escapeHtml(text||'').replace(/\n/g,'<br>');
}
function openTaskDetails(task){
  if(!task)return;
  const link=normalizeTaskLink(task.link);
  const repeatText=task.repeat?.enabled
    ? repeatDescription(task.date,task.repeat)+(task.repeat.until?` Ends ${dateFromInput(task.repeat.until).toLocaleDateString(uiLocale(),{month:'short',day:'numeric',year:'numeric'})}.`:'')
    :'';
  showModal(`<div class="task-detail">
    <div class="task-detail-top">
      <div>
        <div class="section-label">${task.done?'COMPLETED TASK':'TASK DETAILS'}</div>
        <h3>${taskIconHtml(task)}${escapeHtml(task.title)}</h3>
      </div>
      <div class="task-detail-top-actions">
        ${task.done?'<span class="completed-badge">Completed</span>':''}
        <button id="detailEdit" class="detail-edit-btn top-edit-btn">Edit</button>
      </div>
    </div>

    <div class="task-detail-grid">
      ${task.course?`<div class="detail-block"><span>Course</span><strong>${escapeHtml(task.course)}</strong></div>`:''}
      <div class="detail-block"><span>Date</span><strong>${escapeHtml(dateFromInput(task.date).toLocaleDateString(uiLocale(),{weekday:'short',month:'long',day:'numeric',year:'numeric'}))}</strong></div>
      <div class="detail-block"><span>${isDurationEvent(task)?'Time':'Due time'}</span><strong>${isDurationEvent(task)?`${task.startTime?new Date(`${task.date}T${task.startTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'—'} – ${task.endTime?new Date(`${task.date}T${task.endTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'—'}`:(task.time?new Date(`${task.date}T${task.time}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'No specific time')}</strong></div>
      ${repeatText?`<div class="detail-block full"><span>Repeat</span><strong>${escapeHtml(repeatText)}</strong></div>`:''}
    </div>

    <div class="detail-description">
      <span>Description</span>
      <div>${task.notes?descriptionHtml(task.notes):'<em>No description added.</em>'}</div>
    </div>

    ${link?`<a class="task-link-card" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">
      <span class="link-icon">↗</span><span><strong>Open task link</strong><small>${escapeHtml(link.replace(/^https?:\/\//,'').replace(/\/$/,''))}</small></span>
    </a>`:''}

    <div class="task-detail-actions detail-actions-split">
      <div class="detail-actions-left">
        <button id="detailClose" class="soft-btn">Close</button>
      </div>
      <div class="detail-actions-right">
        <button id="detailSize" class="soft-btn">Size: ${(task.calendarSize||'medium')[0].toUpperCase()+(task.calendarSize||'medium').slice(1)}</button>
        ${task.done
          ?`<button id="detailRestore" class="primary-btn">↶ Return to To-do</button>`
          :`<button id="detailDone" class="primary-btn">✓ Mark as done</button>`
        }
      </div>
    </div>
  </div>`);
  $('#detailClose').onclick=closeModal;
  $('#detailEdit').onclick=(e)=>{e.preventDefault();e.stopPropagation();openTaskModal(task)};$('#detailSize').onclick=()=>openTaskSizePicker(task);
  if(task.done)$('#detailRestore').onclick=async()=>{closeModal();await restoreTask(task.id)}
  else $('#detailDone').onclick=async()=>{closeModal();await completeTask(task.id)}
}

function recurrenceDates(startDate,repeat){
  if(!repeat?.enabled)return[startDate];
  const start=dateFromInput(startDate),end=dateFromInput(repeat.until),out=[],interval=Math.max(1,Number(repeat.interval)||1),limit=1200;
  if(isNaN(end)||end<start)return[];
  if(repeat.unit==='day'){
    for(let d=new Date(start);d<=end&&out.length<limit;d=addDays(d,interval))out.push(fmtDateInput(d))
  }else if(repeat.unit==='week'){
    for(let d=new Date(start);d<=end&&out.length<limit;d=addDays(d,interval*7))out.push(fmtDateInput(d))
  }else{
    const desired=start.getDate();
    for(let n=0;out.length<limit;n+=interval){const d=addMonthsSafe(start,n,desired);if(d>end)break;out.push(fmtDateInput(d))}
  }
  return out
}
function repeatDescription(date,repeat){
  if(!repeat?.enabled)return'';
  const d=dateFromInput(date),interval=Math.max(1,Number(repeat.interval)||1);
  if(repeat.unit==='day')return interval===1?'Repeats every day.':`Repeats every ${interval} days.`;
  if(repeat.unit==='week'){const day=d.toLocaleDateString(uiLocale(),{weekday:'long'});return interval===1?`Repeats every ${day}.`:`Repeats every ${interval} weeks on ${day}.`}
  const day=d.getDate(),suffix=(day%10===1&&day%100!==11)?'st':(day%10===2&&day%100!==12)?'nd':(day%10===3&&day%100!==13)?'rd':'th';
  return interval===1?`Repeats monthly on the ${day}${suffix}.`:`Repeats every ${interval} months on the ${day}${suffix}.`
}
function isSeriesTask(task){return !!task?.seriesId && tasks.filter(t=>t.seriesId===task.seriesId).length>1}
function readTaskForm(){
  const title=$('#fTitle').value.trim(),date=$('#fDate').value,eventType=$('#fEventType')?.value||'due';if(!title||!date){toast('Task name and date are required.');return null}
  let time='',startTime='',endTime='';if(eventType==='duration'){startTime=$('#fStartTime').value;endTime=$('#fEndTime').value;if(!startTime||!endTime){toast('Choose both a start and end time.');return null}if(endTime<=startTime){toast('End time must be after start time.');return null}}else time=$('#fTime').value||'23:59';
  const enabled=$('#fRepeat').checked,repeat=enabled?{enabled:true,unit:$('#fRepeatUnit').value,interval:Math.max(1,Number($('#fRepeatInterval').value)||1),until:$('#fRepeatUntil').value}:null;if(enabled&&!repeat.until){toast('Choose a Repeat until date.');return null}if(enabled&&dateFromInput(repeat.until)<dateFromInput(date)){toast('Repeat until must be on or after the start date.');return null}
  const rawLink=$('#fLink').value.trim(),link=normalizeTaskLink(rawLink);if(rawLink&&!link){toast('Enter a valid http(s) link.');return null}
  const course=$('#fCourse').value.trim();
  let emoji=$('#fEmoji').value.trim(),iconColor=$('#fIconColor').value;
  const pref=courseIconPrefs[normalizedCourse(course)];
  if(!emoji&&!iconColor&&pref){emoji=pref.emoji||'';iconColor=emoji?'':(pref.iconColor||'')}
  return{title,course,date,eventType,time,startTime,endTime,emoji,iconColor,link,notes:$('#fNotes').value.trim(),repeat}
}

function bindRepeatPreview(){
  const update=()=>{
    const enabled=$('#fRepeat').checked;
    $('#repeatOptions').classList.toggle('hidden',!enabled);
    if(enabled){
      const repeat={enabled:true,unit:$('#fRepeatUnit').value,interval:Math.max(1,Number($('#fRepeatInterval').value)||1),until:$('#fRepeatUntil').value};
      $('#repeatSummary').textContent=repeatDescription($('#fDate').value,repeat)+(repeat.until?` Until ${dateFromInput(repeat.until).toLocaleDateString(uiLocale(),{month:'short',day:'numeric',year:'numeric'})}.`:'')
    }
  };
  ['#fRepeat','#fRepeatUnit','#fRepeatInterval','#fRepeatUntil','#fDate'].forEach(sel=>{const el=$(sel);if(el)el.addEventListener('change',update)});
  update()
}


function getCourseSuggestions(){
  const values=new Set();
  deadlineTasks().forEach(t=>{const c=(t.course||'').trim();if(c)values.add(c)});
  try{const saved=JSON.parse(localStorage.getItem(COURSE_HISTORY_KEY)||'[]');if(Array.isArray(saved))saved.forEach(c=>{c=(c||'').trim();if(c)values.add(c)})}catch{}
  return [...values].sort((a,b)=>a.localeCompare(b));
}
function rememberCourse(course){
  const c=(course||'').trim();if(!c)return;
  const values=getCourseSuggestions().filter(x=>x.toLowerCase()!==c.toLowerCase());
  values.unshift(c);
  try{localStorage.setItem(COURSE_HISTORY_KEY,JSON.stringify(values.slice(0,100)))}catch{}
}

function saveCourseIconPrefs(){
  try{localStorage.setItem(COURSE_ICON_PREFS_KEY,JSON.stringify(courseIconPrefs))}catch{}
  queueCloudSync();
}
function courseIconCandidate(course){
  const key=normalizedCourse(course);
  if(!key)return null;
  const saved=courseIconPrefs[key];
  if(saved&&(saved.emoji||saved.iconColor))return {...saved,saved:true};
  const source=sameCourseTasks(course).find(t=>(t.emoji||'').trim()||t.iconColor);
  if(!source)return null;
  return {emoji:(source.emoji||'').trim(),iconColor:source.iconColor||'',saved:false};
}
function applyCourseIconToForm(icon){
  if(!icon)return;
  const emoji=$('#fEmoji'),color=$('#fIconColor');
  if(icon.emoji){
    if(emoji)emoji.value=icon.emoji;
    if(color)color.value='';
  }else if(icon.iconColor){
    if(color)color.value=icon.iconColor;
    if(emoji)emoji.value='';
  }
}
function offerCourseIconForForm(course){
  const icon=courseIconCandidate(course);
  if(!icon)return;
  if(icon.saved){
    applyCourseIconToForm(icon);
    toast(uiLanguage==='zh'?'已自动使用该课程保存的图标。':'Saved course icon applied.');
    return;
  }
  $('#courseIconPromptOverlay')?.remove();
  const overlay=document.createElement('div');
  overlay.id='courseIconPromptOverlay';
  overlay.className='course-icon-prompt-overlay';
  const preview=icon.emoji
    ? `<span class="task-icon emoji">${escapeHtml(icon.emoji)}</span>`
    : `<span class="task-icon color" style="--task-icon-color:${ICON_COLORS[icon.iconColor]}"></span>`;
  const zh=uiLanguage==='zh';
  overlay.innerHTML=`<div class="course-icon-prompt glass">
    <div class="section-label">${zh?'课程图标':'COURSE ICON'}</div>
    <h3>${zh?'使用该课程已有的图标吗？':'Use the same icon as this course?'}</h3>
    <div class="course-icon-prompt-preview">${preview}<strong>${escapeHtml(course)}</strong></div>
    <label class="course-icon-remember"><input id="rememberCourseIcon" type="checkbox"><span>${zh?'以后此课程的新任务都自动使用这个图标':'Always use this icon for future tasks in this course'}</span></label>
    <div class="modal-actions">
      <button id="courseIconSkip" class="soft-btn">${zh?'暂不使用':'Not now'}</button>
      <button id="courseIconUse" class="primary-btn">${zh?'使用课程图标':'Use course icon'}</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  $('#courseIconSkip').onclick=()=>overlay.remove();
  $('#courseIconUse').onclick=()=>{
    applyCourseIconToForm(icon);
    if($('#rememberCourseIcon')?.checked){
      courseIconPrefs[normalizedCourse(course)]={emoji:icon.emoji||'',iconColor:icon.emoji?'':icon.iconColor||''};
      saveCourseIconPrefs();
    }
    overlay.remove();
    toast(zh?'已使用课程图标。':'Course icon applied.');
  };
  overlay.onclick=e=>{if(e.target===overlay)overlay.remove()};
}
function bindCourseAutocomplete(){
  const input=$('#fCourse');if(!input)return;

  $('#courseSuggestionPortal')?.remove();
  const list=document.createElement('div');
  list.id='courseSuggestionPortal';
  list.className='course-suggestion-portal hidden';
  document.body.appendChild(list);

  const place=()=>{
    if(!document.body.contains(input))return;
    const r=input.getBoundingClientRect();
    list.style.left=`${Math.max(10,r.left)}px`;
    list.style.width=`${Math.max(180,r.width)}px`;

    const roomBelow=window.innerHeight-r.bottom-18;
    const roomAbove=r.top-18;
    if(roomBelow<150&&roomAbove>roomBelow){
      list.style.top='auto';
      list.style.bottom=`${window.innerHeight-r.top+7}px`;
      list.dataset.placement='above';
    }else{
      list.style.bottom='auto';
      list.style.top=`${r.bottom+7}px`;
      list.dataset.placement='below';
    }
  };

  const hide=()=>{
    list.classList.add('hidden');
    list.innerHTML='';
  };

  const render=()=>{
    const q=input.value.trim().toLowerCase();
    const matches=getCourseSuggestions()
      .filter(c=>!q||c.toLowerCase().includes(q))
      .slice(0,8);

    if(!q||!matches.length){hide();return}

    list.innerHTML=matches.map(c=>
      `<button type="button" data-course-suggestion="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    ).join('');

    place();
    list.classList.remove('hidden');

    list.querySelectorAll('[data-course-suggestion]').forEach(b=>{
      b.onmousedown=e=>e.preventDefault();
      b.onclick=()=>{
        input.value=b.dataset.courseSuggestion;
        hide();
        input.focus();
        offerCourseIconForForm(input.value);
      };
    });
  };

  input.addEventListener('input',render);
  input.addEventListener('focus',render);
  input.addEventListener('blur',()=>setTimeout(hide,120));

  const reposition=()=>{
    if(!list.classList.contains('hidden'))place();
  };
  $('#modalRoot')?.addEventListener('scroll',reposition,{passive:true});
  window.addEventListener('resize',reposition,{passive:true});
}

function normalizedCourse(s){return (s||'').trim().toLowerCase()}
function sameCourseTasks(course){
  const c=normalizedCourse(course);
  return c?deadlineTasks().filter(t=>normalizedCourse(t.course)===c):[];
}

function courseIconChanged(previous,updated){
  if(!previous)return true;
  const a=(previous.emoji||'').trim(),b=(updated.emoji||'').trim();
  return a!==b || (previous.iconColor||'')!==(updated.iconColor||'');
}

function askApplyCourseIcon(task){
  const matching=sameCourseTasks(task.course);
  const emoji=(task.emoji||'').trim(),color=task.iconColor||'';
  if(!task.course||matching.length<2||(!emoji&&!color))return false;
  const iconPreview=emoji
    ? `<span class="task-icon emoji">${escapeHtml(emoji)}</span>`
    : `<span class="task-icon color" style="--task-icon-color:${ICON_COLORS[color]}"></span>`;
  const label=emoji?`emoji ${escapeHtml(emoji)}`:`${escapeHtml(color)} color`;
  showModal(`<div class="section-label">COURSE ICON</div><h3>Use this ${label} for all ${escapeHtml(task.course)} tasks?</h3>
    <div class="course-color-preview">${iconPreview}<span>${matching.length} ${escapeHtml(task.course)} task${matching.length===1?'':'s'} found.</span></div>
    <div class="next-meta" style="margin-top:10px">This will give every task in this course the same calendar icon. Emoji and color are mutually exclusive so the course stays visually consistent.</div>
    <div class="modal-actions">
      <button id="courseColorNo" class="soft-btn">Only this task</button>
      <button id="courseColorYes" class="primary-btn">Apply to all ${escapeHtml(task.course)}</button>
    </div>`);
  $('#courseColorNo').onclick=()=>{closeModal();toast('Icon kept for this task only.')};
  $('#courseColorYes').onclick=async()=>{
    for(const t of matching){
      if(emoji){t.emoji=emoji;t.iconColor=''}
      else{t.iconColor=color;t.emoji=''}
      t.updatedAt=Date.now();
      await idbPut(t);
    }
    closeModal();await refresh();toast(`Applied course icon to all ${task.course} tasks.`);
  };
  return true;
}

function bindEventTypeSwitch(){
  const h=$('#fEventType');if(!h)return;
  const start=$('#fStartTime'),end=$('#fEndTime');
  let endTouched=!!(end&&end.value);

  const addOneHour=time=>{
    if(!time)return'';
    const [hh,mm]=time.split(':').map(Number);
    const total=(hh*60+mm+60)%(24*60);
    return `${pad(Math.floor(total/60))}:${pad(total%60)}`;
  };

  const set=t=>{
    h.value=t;
    document.querySelectorAll('[data-event-type]').forEach(b=>b.classList.toggle('active',b.dataset.eventType===t));
    document.querySelectorAll('.due-time-field').forEach(x=>x.classList.toggle('hidden',t!=='due'));
    document.querySelectorAll('.duration-time-field').forEach(x=>x.classList.toggle('hidden',t!=='duration'));
    if(t==='duration'&&start&&start.value&&end&&!end.value){
      end.value=addOneHour(start.value);
      endTouched=false;
    }
  };

  document.querySelectorAll('[data-event-type]').forEach(b=>b.onclick=()=>set(b.dataset.eventType));

  if(end){
    end.addEventListener('input',()=>{endTouched=true});
    end.addEventListener('change',()=>{endTouched=true});
  }

  if(start){
    const syncEnd=()=>{
      if(!start.value||!end)return;
      if(!endTouched||!end.value){
        end.value=addOneHour(start.value);
        endTouched=false;
      }
    };
    start.addEventListener('input',syncEnd);
    start.addEventListener('change',syncEnd);
  }

  set(h.value||'due');
}


function openTaskModal(task=null,prefillDate=''){
  const now=new Date();
  const t=task||{
    title:'',
    course:'',
    date:prefillDate||fmtDateInput(now),
    eventType:'due',
    time:'23:59',
    startTime:'',
    endTime:'',
    emoji:'',
    iconColor:'',
    link:'',
    notes:'',
    done:false
  };
  const existingRepeat=t.repeat?.enabled
    ? t.repeat
    : {enabled:false,unit:'week',interval:1,until:''};

  const dayAddSwitch=(!task&&prefillDate)?`
  <div class="day-add-switch" role="tablist" aria-label="Add to this day">
    <button id="dayAddTaskTab" class="day-add-tab active" type="button">Add Task</button>
    <button id="dayAddHolidayTab" class="day-add-tab" type="button">Add Holiday</button>
  </div>`:'';

  showModal(`${dayAddSwitch}<h3>${task?'Edit task':'Add task'}</h3>
  <div class="form-grid">
    <div class="field full">
      <label>Task name</label>
      <input id="fTitle" value="${escapeHtml(t.title||'')}" placeholder="Your task name">
    </div>

    <div class="field full course-autocomplete-field">
      <label>Course (optional)</label>
      <input id="fCourse" value="${escapeHtml(t.course||'')}" placeholder="e.g. CHIN 1122" autocomplete="off">
      <div id="courseSuggestions" class="course-suggestions hidden"></div>
    </div>

    <div class="field full">
      <label>Event type</label>
      <div class="event-type-switch">
        <button type="button" data-event-type="due" class="event-type-btn ${(t.eventType||'due')==='due'?'active':''}">Due date</button>
        <button type="button" data-event-type="duration" class="event-type-btn ${t.eventType==='duration'?'active':''}">Time block / event</button>
      </div>
    </div>
    <input id="fEventType" type="hidden" value="${t.eventType||'due'}">

    <div class="field full">
      <label>Date</label>
      <input id="fDate" type="date" value="${t.date||fmtDateInput(now)}">
    </div>

    <div class="field full due-time-field ${t.eventType==='duration'?'hidden':''}">
      <label>Exact due time (optional)</label>
      <input id="fTime" type="time" value="${t.time||''}">
    </div>

    <div class="field duration-time-field ${t.eventType==='duration'?'':'hidden'}">
      <label>Starts</label>
      <input id="fStartTime" type="time" value="${t.startTime||''}">
    </div>

    <div class="field duration-time-field ${t.eventType==='duration'?'':'hidden'}">
      <label>Ends</label>
      <input id="fEndTime" type="time" value="${t.endTime||''}">
    </div>

    <div class="field">
      <label>Emoji icon (optional)</label>
      <input id="fEmoji" maxlength="8" value="${escapeHtml(t.emoji||'')}" placeholder="📘">
    </div>

    <div class="field">
      <label>Icon color (if no emoji)</label>
      <select id="fIconColor">
        <option value="">None</option>
        ${['red','orange','yellow','green','blue','indigo','purple']
          .map(c=>`<option value="${c}" ${t.iconColor===c?'selected':''}>${c[0].toUpperCase()+c.slice(1)}</option>`)
          .join('')}
      </select>
    </div>

    <div class="field full repeat-field">
      <label class="repeat-toggle">
        <input id="fRepeat" type="checkbox" ${existingRepeat.enabled?'checked':''}>
        <span>Repeat</span>
      </label>

      <div id="repeatOptions" class="repeat-options ${existingRepeat.enabled?'':'hidden'}">
        <div class="repeat-row">
          <span>Repeat every</span>
          <input id="fRepeatInterval" type="number" min="1" max="99" value="${existingRepeat.interval||1}">
          <select id="fRepeatUnit">
            <option value="day" ${existingRepeat.unit==='day'?'selected':''}>day(s)</option>
            <option value="week" ${existingRepeat.unit==='week'?'selected':''}>week(s)</option>
            <option value="month" ${existingRepeat.unit==='month'?'selected':''}>month(s)</option>
          </select>
        </div>
        <div id="repeatSummary" class="repeat-summary"></div>
        <div class="repeat-until">
          <label>Repeat until</label>
          <input id="fRepeatUntil" type="date" value="${existingRepeat.until||''}">
          <div class="field-hint">The last occurrence will be on or before this date.</div>
        </div>
      </div>
    </div>

    <div class="field full">
      <label>Link (optional)</label>
      <input id="fLink" type="url" value="${escapeHtml(t.link||'')}" placeholder="https://…">
    </div>

    <div class="field full">
      <label>Description</label>
      <textarea id="fNotes" placeholder="Add instructions, details, or anything useful…">${escapeHtml(t.notes||'')}</textarea>
    </div>
  </div>

  <div class="modal-actions task-edit-actions ${task?'task-edit-existing':'task-edit-new'}">
    ${task?'<button id="deleteTask" class="danger-btn">Delete</button>':''}
    <button id="cancelModal" class="soft-btn">Cancel</button>
    <button id="saveTask" class="primary-btn">Save</button>
  </div>`);

  if($('#dayAddHolidayTab')){
    $('#dayAddHolidayTab').onclick=()=>openHolidayModal(null,prefillDate);
  }
  if($('#dayAddTaskTab')){
    $('#dayAddTaskTab').onclick=()=>{};
  }
  $('#cancelModal').onclick=closeModal;
  bindRepeatPreview();
  bindEventTypeSwitch();
  bindCourseAutocomplete();

  $('#saveTask').onclick=async()=>{
    const form=readTaskForm();
    if(!form)return;

    if(task&&isSeriesTask(task)){
      return chooseSeriesSaveScope(task,form);
    }

    if(task){
      const updated={...t,...form,repeat:form.repeat||null,updatedAt:Date.now()};
      rememberCourse(form.course);
      await idbPut(updated);
      closeModal();
      await refresh();

      if(!courseIconChanged(task,updated)||!askApplyCourseIcon(updated)){
        toast('Task updated.');
      }
      return;
    }

    await createFromForm(form);
    closeModal();
    await refresh();
  };

  if(task){
    $('#deleteTask').onclick=()=>{
      if(isSeriesTask(task))chooseSeriesDeleteScope(task);
      else deleteSingle(task);
    };
  }
}

async function createFromForm(form,seriesId=null){
  rememberCourse(form.course);
  const dates=recurrenceDates(form.date,form.repeat);
  if(!dates.length){toast('Could not create repeated dates.');return}
  const sid=form.repeat?.enabled?(seriesId||crypto.randomUUID()):null,now=Date.now();
  for(const occurrenceDate of dates)await idbPut({id:crypto.randomUUID(),seriesId:sid,title:form.title,course:form.course,date:occurrenceDate,eventType:form.eventType,time:form.time,startTime:form.startTime,endTime:form.endTime,emoji:form.emoji,iconColor:form.iconColor,calendarSize:'medium',link:form.link,notes:form.notes,repeat:form.repeat||null,done:false,createdAt:now});
  toast(form.repeat?.enabled?`Added ${dates.length} repeated tasks.`:'Task added.')
}

function chooseSeriesSaveScope(task,form){
  showModal(`<div class="section-label">REPEATING TASK</div><h3>Apply this change to…</h3>
    <div class="scope-list">
      <button id="scopeOne" class="scope-btn"><strong>This occurrence only</strong><span>Only ${escapeHtml(formatDue(task))} changes. The rest of the series stays where it is.</span></button>
      <button id="scopeFuture" class="scope-btn"><strong>This and all following occurrences</strong><span>Use the edited date as the new pattern from this occurrence forward.</span></button>
    </div>
    <div class="modal-actions"><button id="scopeCancel" class="soft-btn">Cancel</button></div>`);
  $('#scopeCancel').onclick=()=>openTaskModal(task);
  $('#scopeOne').onclick=async()=>{
    const updated={...task,title:form.title,course:form.course,date:form.date,eventType:form.eventType,time:form.time,startTime:form.startTime,endTime:form.endTime,emoji:form.emoji,iconColor:form.iconColor,link:form.link,notes:form.notes,updatedAt:Date.now()};
    await idbPut(updated);
    closeModal();await refresh();
    if(!courseIconChanged(task,updated)||!askApplyCourseIcon(updated))toast('Only this occurrence was updated.')
  };
  $('#scopeFuture').onclick=async()=>applySeriesFromHere(task,form)
}

async function applySeriesFromHere(task,form){
  const series=tasks.filter(t=>t.seriesId===task.seriesId);
  const future=series.filter(t=>t.date>=task.date);
  for(const t of future)await idbDelete(t.id);
  if(form.repeat?.enabled){
    await createFromForm(form,task.seriesId)
  }else{
    await idbPut({id:crypto.randomUUID(),seriesId:null,title:form.title,course:form.course,date:form.date,eventType:form.eventType,time:form.time,startTime:form.startTime,endTime:form.endTime,emoji:form.emoji,iconColor:form.iconColor,calendarSize:'medium',link:form.link,notes:form.notes,repeat:null,done:false,createdAt:Date.now()});
    toast('Future repeats removed; this occurrence is now one-time.')
  }
  closeModal();await refresh()
}

function chooseSeriesDeleteScope(task){
  showModal(`<div class="section-label">REPEATING TASK</div><h3>Delete which events?</h3>
    <div class="scope-list">
      <button id="deleteOne" class="scope-btn"><strong>This occurrence only</strong><span>Cancel only this one. Other weeks remain unchanged.</span></button>
      <button id="deleteFuture" class="scope-btn"><strong>This and all following occurrences</strong><span>Delete this occurrence and every later one in this series.</span></button>
    </div>
    <div class="modal-actions"><button id="deleteCancel" class="soft-btn">Cancel</button></div>`);
  $('#deleteCancel').onclick=()=>openTaskModal(task);
  $('#deleteOne').onclick=async()=>{await idbDelete(task.id);closeModal();await refresh();toast('This occurrence was deleted.')};
  $('#deleteFuture').onclick=async()=>{for(const t of tasks.filter(t=>t.seriesId===task.seriesId&&t.date>=task.date))await idbDelete(t.id);closeModal();await refresh();toast('This and following occurrences were deleted.')}
}
async function deleteSingle(task){await idbDelete(task.id);closeModal();await refresh();toast('Task deleted.')}

function askAlreadyFinished(task){if(!task||task.done)return;showModal(`<div class="section-label">DEADLINE</div><h3>Already finished?</h3><div class="finish-prompt-task"><strong>${escapeHtml(task.title)}</strong><small>${escapeHtml(formatDue(task))}</small></div><div class="next-meta" style="margin-top:10px">If you finished it but forgot to mark it done, mark it here.</div><div class="modal-actions"><button id="finishNo" class="soft-btn">Not yet</button><button id="finishYes" class="primary-btn">✓ Yes, it's done</button></div>`);$('#finishNo').onclick=closeModal;$('#finishYes').onclick=async()=>{closeModal();await completeTask(task.id)}}

function openEmergency(task,diff){
  showModal(`<div class="section-label">URGENT DEADLINE</div><h3 style="font-size:30px;margin-top:6px">${escapeHtml(countdown(diff))}</h3><div style="font-size:18px;font-weight:800">${escapeHtml(task.course?task.course+' · ':'')}${escapeHtml(task.title)}</div><div class="next-meta" style="margin-top:7px">${escapeHtml(formatDue(task))}</div><div class="modal-actions"><button id="emClose" class="soft-btn">Keep working</button><button id="emDone" class="primary-btn">Mark as done</button></div>`);
  $('#emClose').onclick=closeModal;$('#emDone').onclick=()=>{closeModal();completeTask(task.id)}
}
async function restoreTask(id){
  const t=tasks.find(x=>x.id===id);if(!t)return;
  t.done=false;delete t.completedAt;
  await idbPut(t);await refresh();toast('Returned to To-do.');
}
function celebrationOverlay({kicker,title,subtitle='',className='achievement-celebration',duration=2100}){
  document.querySelectorAll('.achievement-celebration,.mega-early-celebration').forEach(el=>el.remove());
  const el=document.createElement('div');
  el.className=className;
  el.innerHTML=`<div class="celebration-card">
    <div class="celebration-kicker">${escapeHtml(kicker)}</div>
    <div class="celebration-title">${escapeHtml(title)}</div>
    ${subtitle?`<div class="celebration-subtitle">${escapeHtml(subtitle)}</div>`:''}
  </div>`;
  document.body.appendChild(el);
  requestAnimationFrame(()=>el.classList.add('show'));
  setTimeout(()=>el.classList.add('leaving'),Math.max(900,duration-450));
  setTimeout(()=>el.remove(),duration);
}

function celebrateAheadOfSchedule(task){
  confetti();
  celebrationOverlay({
    kicker:'AHEAD OF SCHEDULE',
    title:'Look at you go ✨',
    subtitle:`${task.title} is already done.`,
    className:'achievement-celebration early-task-celebration',
    duration:2200
  });
}

function celebrateFutureDayCleared(date,count){
  const d=dateFromInput(date);
  const dayName=d.toLocaleDateString(uiLocale(),{weekday:'long'});
  const pretty=d.toLocaleDateString(uiLocale(),{month:'long',day:'numeric'});
  megaConfettiCannons();
  celebrationOverlay({
    kicker:'WAY AHEAD OF SCHEDULE',
    title:`YOU CLEARED A WHOLE DAY EARLY!`,
    subtitle:`${count} task${count===1?'':'s'} for ${pretty} — already finished ahead of schedule. Seriously impressive.`,
    className:'mega-early-celebration',
    duration:3400
  });
}

function megaConfettiCannons(){
  confetti();

  const layer=document.createElement('div');
  layer.className='confetti-cannon-layer';
  layer.innerHTML=`
    <div class="confetti-cannon left"><div class="cannon-body">🎉</div></div>
    <div class="confetti-cannon right"><div class="cannon-body">🎉</div></div>
    <div class="cannon-burst left-burst">${Array.from({length:24},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>
    <div class="cannon-burst right-burst">${Array.from({length:24},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>`;
  document.body.appendChild(layer);
  setTimeout(()=>layer.remove(),3600);
}

function currentWeekRange(now=new Date()){
  const start=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  start.setDate(start.getDate()-((start.getDay()+6)%7));
  const end=addDays(start,6);
  return {start:fmtDateInput(start),end:fmtDateInput(end)};
}

function celebrateAllDoneThisWeek(count){
  // Weekly completion is deliberately a tier above "All done for today":
  // full-screen achievement card + both confetti cannons.
  megaConfettiCannons();
  const zh=uiLanguage==='zh';
  celebrationOverlay({
    kicker:zh?'本周全部完成':'WEEK COMPLETE',
    title:zh?'这一周全部搞定了！':'YOU FINISHED THE WHOLE WEEK!',
    subtitle:zh
      ?`${count} 个任务全部完成。终于可以好好休息一下了 ✨`
      :`${count} task${count===1?'':'s'} complete. You cleared the whole week — time to actually rest. ✨`,
    className:'mega-week-celebration',
    duration:4200
  });
}

async function completeTask(id){
  const t=tasks.find(x=>x.id===id);if(!t)return;
  const previous=JSON.parse(JSON.stringify(t));
  const today=fmtDateInput(new Date());
  const isFutureDay=!!t.date&&t.date>today;

  const sameDayBefore=deadlineTasks().filter(x=>x.date===t.date);
  const unfinishedOthers=sameDayBefore.filter(x=>!x.done&&x.id!==t.id);
  const completesWholeDay=sameDayBefore.length>0&&unfinishedOthers.length===0;

  const week=currentWeekRange(new Date());
  const taskIsThisWeek=!!t.date&&t.date>=week.start&&t.date<=week.end;
  const sameWeekBefore=deadlineTasks().filter(x=>x.date>=week.start&&x.date<=week.end);
  const unfinishedWeekOthers=sameWeekBefore.filter(x=>!x.done&&x.id!==t.id);
  const completesWholeWeek=taskIsThisWeek&&sameWeekBefore.length>0&&unfinishedWeekOthers.length===0;

  t.done=true;
  t.completedAt=Date.now();
  await idbPut(t);
  await refresh();

  // Exactly ONE celebration tier per completion.
  // Weekly completion is the highest tier for the current week.
  if(completesWholeWeek){
    celebrateAllDoneThisWeek(sameWeekBefore.length);
  }else if(isFutureDay&&completesWholeDay){
    celebrateFutureDayCleared(t.date,sameDayBefore.length);
  }else if(isFutureDay){
    celebrateAheadOfSchedule(t);
  }else if(t.date===today&&completesWholeDay){
    celebrateAllDoneToday(sameDayBefore.length);
  }else{
    confetti();
  }

  toastAction('Marked as done.','Undo',async()=>{
    const restored={...previous,done:false};
    delete restored.completedAt;
    await idbPut(restored);
    await refresh();
    toast('Task restored.');
  },6500);
}
function normalizeBatchLine(line){
  return line.replace(/[，]/g,',').replace(/[；]/g,';').replace(/[｜]/g,'|').replace(/\s+/g,' ').trim();
}
function parseDateLoose(s){
  if(!s)return'';
  s=s.trim();
  let m=s.match(/\b(20\d{2})[-\/](\d{1,2})[-\/](\d{1,2})\b/);
  if(m)return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m=s.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
  if(m){let y=+m[3];if(y<100)y+=2000;return `${y}-${pad(+m[1])}-${pad(+m[2])}`}
  const mm=s.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,\s*|\s+)?(20\d{2})?\b/i);
  if(mm){
    const names={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
    const mon=names[mm[1].slice(0,4).toLowerCase()]||names[mm[1].slice(0,3).toLowerCase()];
    const year=+(mm[3]||new Date().getFullYear());
    return `${year}-${pad(mon)}-${pad(+mm[2])}`;
  }
  return'';
}
function dateTokenMatch(line){
  return line.match(/\b20\d{2}[-\/]\d{1,2}[-\/]\d{1,2}\b|\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*|\s+)?20\d{2}\b/i)
    || line.match(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?\b/i);
}
function parseTimeLoose(s){
  if(!s)return'';
  s=s.trim();
  let m=s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if(m){let h=+m[1],min=+m[2],ap=(m[3]||'').toLowerCase();if(ap==='pm'&&h<12)h+=12;if(ap==='am'&&h===12)h=0;if(h<=23&&min<=59)return `${pad(h)}:${pad(min)}`}
  m=s.match(/^(\d{1,2})\s*(am|pm)$/i);
  if(m){let h=+m[1];if(m[2].toLowerCase()==='pm'&&h<12)h+=12;if(m[2].toLowerCase()==='am'&&h===12)h=0;return `${pad(h)}:00`}
  return'';
}
function timeTokenMatch(line){
  return line.match(/\b\d{1,2}:\d{2}\s*(?:AM|PM)\b/i)||line.match(/\b\d{1,2}\s*(?:AM|PM)\b/i)||line.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/);
}
function courseTokenMatch(line){
  return line.match(/\b[A-Z]{2,6}\s*[- ]?\s*\d{3,4}[A-Z]?\b/i);
}
function cleanBatchTitle(s){
  return s.replace(/\b(?:due|deadline|at|on|by)\b/gi,' ')
    .replace(/^[\s|,;:—–\-]+|[\s|,;:—–\-]+$/g,'')
    .replace(/[\s|,;:—–\-]{2,}/g,' ')
    .replace(/\s+/g,' ').trim();
}
function parseFlexibleLine(raw){
  const line=normalizeBatchLine(raw);
  const dm=dateTokenMatch(line),tm=timeTokenMatch(line),cm=courseTokenMatch(line);
  const date=dm?parseDateLoose(dm[0]):'',time=tm?parseTimeLoose(tm[0]):'',course=cm?cm[0].replace(/\s*-\s*/,' ').replace(/\s+/g,' ').toUpperCase():'';
  let title=line;
  for(const token of [dm?.[0],tm?.[0],cm?.[0]])if(token)title=title.replace(token,' ');
  title=cleanBatchTitle(title);
  return{course,date,time,title,raw,ok:!!(date&&title)};
}
function parseBatch(text){
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),out=[];
  for(const raw of lines){
    if(raw.startsWith('#'))continue;
    const line=normalizeBatchLine(raw);
    // Explicit separators are welcome, but no longer required.
    // Flexible extraction still handles commas inside dates such as "Sep 8, 2026".
    out.push(parseFlexibleLine(line));
  }
  return out;
}
function searchableTaskText(t){return [t.title,t.course,t.notes,t.link,t.emoji,t.iconColor].filter(Boolean).join(' ').toLowerCase()}
function openBulkEdit(){
  showModal(`<div class="section-label">BULK EDIT</div><h3>Find and delete tasks</h3><div class="field"><label>Keyword</label><input id="bulkKeyword" placeholder="e.g. HDFS"></div><div class="bulk-toolbar"><label><input id="bulkSelectAll" type="checkbox"> Select all matches</label><span id="bulkMatchCount">Type a keyword.</span></div><div id="bulkResults" class="bulk-results"></div><div class="modal-actions"><button id="bulkCancel" class="soft-btn">Cancel</button><button id="bulkDelete" class="danger-btn" disabled>Delete selected</button></div>`);
  const q=$('#bulkKeyword'),r=$('#bulkResults'),all=$('#bulkSelectAll'),del=$('#bulkDelete');const ids=()=>[...document.querySelectorAll('[data-bulk-task]:checked')].map(x=>x.dataset.bulkTask);const upd=()=>{const n=ids().length;del.disabled=!n;del.textContent=n?`Delete selected (${n})`:'Delete selected'};
  q.oninput=()=>{const k=q.value.trim().toLowerCase(),m=k?deadlineTasks().filter(t=>searchableTaskText(t).includes(k)):[];$('#bulkMatchCount').textContent=k?`${m.length} match${m.length===1?'':'es'}`:'Type a keyword.';r.innerHTML=m.map(t=>`<label class="bulk-row"><input type="checkbox" data-bulk-task="${t.id}"><span><strong>${escapeHtml(t.title)}</strong><small>${escapeHtml([t.course,formatDue(t)].filter(Boolean).join(' · '))}</small></span></label>`).join('')||'<div class="bulk-empty">No matches.</div>';document.querySelectorAll('[data-bulk-task]').forEach(x=>x.onchange=upd);all.checked=false;upd()};
  all.onchange=()=>{document.querySelectorAll('[data-bulk-task]').forEach(x=>x.checked=all.checked);upd()};$('#bulkCancel').onclick=closeModal;del.onclick=()=>{const chosen=ids().map(id=>tasks.find(t=>t.id===id)).filter(Boolean);showModal(`<div class="section-label">CONFIRM DELETE</div><h3>Delete ${chosen.length} task${chosen.length===1?'':'s'}?</h3><div class="modal-actions"><button id="bulkBack" class="soft-btn">Back</button><button id="bulkConfirm" class="danger-btn">Delete</button></div>`);$('#bulkBack').onclick=openBulkEdit;$('#bulkConfirm').onclick=async()=>{for(const t of chosen)await idbDelete(t.id);closeModal();await refresh();toast(`Deleted ${chosen.length} tasks.`)}};q.focus()
}

function openBatch(){
  const example=`PSYC 3500 | Sep 8, 2026 | 11:59 PM | Reflection Paper
HDFS 2300, Sep 18 2026, 2:30 PM, Chapter 1 Reading Quiz
Final Paper due Dec 16, 2026 at 11:59 PM PSYC 3105`;
  showModal(`<h3>Batch Paste</h3>
    <div class="batch-example">
      <div class="batch-example-head"><div><strong>Format example</strong><span>You can use |, commas, semicolons, tabs, or natural wording.</span></div><button id="copyBatchExample" class="soft-btn small">Copy example</button></div>
      <pre>${escapeHtml(example)}</pre>
    </div>
    <div class="field"><label>Paste or type your deadlines</label><textarea id="batchText" placeholder="Type one task per line…"></textarea></div>
    <div class="next-meta batch-help">The parser looks for a date, optional time, optional course code, and the remaining text as the task name. You will always review the results before import.</div>
    <div class="modal-actions"><button id="backupBtn" class="soft-btn" style="margin-right:auto">Backup / Restore</button><button id="cancelModal" class="soft-btn">Cancel</button><button id="previewBatch" class="primary-btn">Preview</button></div>`);
  $('#cancelModal').onclick=closeModal;
  $('#previewBatch').onclick=()=>previewBatch($('#batchText').value);
  $('#backupBtn').onclick=openBackup;
  $('#copyBatchExample').onclick=async()=>{
    try{await navigator.clipboard.writeText(example);toast('Example copied.')}
    catch{$('#batchText').value=example;$('#batchText').focus();toast('Example placed in the text box.')}
  };
}
function previewBatch(text){
  const parsed=parseBatch(text);if(!parsed.length)return toast('Paste at least one line.');
  const existingKey=new Set(tasks.map(t=>`${(t.course||'').toLowerCase()}|${t.date}|${t.time||''}|${t.title.toLowerCase()}`));
  parsed.forEach((p,i)=>{p.duplicate=existingKey.has(`${(p.course||'').toLowerCase()}|${p.date}|${p.time||''}|${p.title.toLowerCase()}`);p.idx=i});
  showModal(`<h3>${parsed.length} line${parsed.length===1?'':'s'} detected</h3><div class="batch-icon-options"><div><strong>Optional calendar icon for this import</strong><span>Emoji takes priority over color.</span></div><input id="batchEmoji" maxlength="8" placeholder="📚"><select id="batchIconColor"><option value="">No color</option>${['red','orange','yellow','green','blue','indigo','purple'].map(c=>`<option value="${c}">${c[0].toUpperCase()+c.slice(1)}</option>`).join('')}</select></div><div class="preview-list">${parsed.map(p=>`<label class="preview-row ${!p.ok||p.duplicate?'bad':''}"><input type="checkbox" data-import="${p.idx}" ${p.ok&&!p.duplicate?'checked':''} ${!p.ok?'disabled':''}><div><strong>${escapeHtml(p.title||'Could not identify task')}</strong><div class="tiny">${escapeHtml(p.course||'No course')} · ${escapeHtml(p.date||'Date not recognized')} · ${escapeHtml(p.time||'No specific time')}${p.duplicate?' · Possible duplicate':''}</div><div class="preview-raw">${escapeHtml(p.raw)}</div></div></label>`).join('')}</div><div class="modal-actions"><button id="backBatch" class="soft-btn">Back</button><button id="doImport" class="primary-btn">Import selected</button></div>`);
  $('#backBatch').onclick=openBatch;
  $('#doImport').onclick=async()=>{const selected=[...document.querySelectorAll('[data-import]:checked')].map(x=>parsed[+x.dataset.import]);const batchEmoji=$('#batchEmoji')?.value.trim()||'',batchIconColor=$('#batchIconColor')?.value||'';for(const p of selected)await idbPut({id:crypto.randomUUID(),title:p.title,course:p.course,date:p.date,time:p.time,emoji:batchEmoji,iconColor:batchEmoji?'':batchIconColor,calendarSize:'medium',notes:'',done:false,createdAt:Date.now()});closeModal();await refresh();toast(`Imported ${selected.length} task${selected.length===1?'':'s'}.`)}
}
function openBackup(){
  showModal(`<h3>Backup / Restore</h3><div class="next-meta">Export creates a JSON backup of every task, repeat series, and completion state. Restore merges the backup and keeps task IDs intact.</div><div class="modal-actions" style="justify-content:flex-start;flex-wrap:wrap"><button id="exportJson" class="primary-btn">Export JSON</button><label class="soft-btn" style="cursor:pointer">Restore JSON<input id="restoreFile" type="file" accept="application/json" hidden></label><button id="cancelModal" class="soft-btn">Close</button></div>`);
  $('#cancelModal').onclick=closeModal;
  $('#exportJson').onclick=()=>{const blob=new Blob([JSON.stringify({version:2,exportedAt:new Date().toISOString(),tasks},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`deadline-garden-backup-${fmtDateInput(new Date())}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  $('#restoreFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text()),arr=Array.isArray(data)?data:data.tasks;if(!Array.isArray(arr))throw Error();for(const t of arr)if(t.id&&t.title&&t.date)await idbPut(t);closeModal();await refresh();toast(`Restored ${arr.length} tasks.`)}catch{toast('That backup file could not be read.')}}
}
function hideToast(){const t=$('#toast');t.classList.remove('show','actionable');t.innerHTML=''}
/* open a character panel; if js/character.js never loaded on this device (window.Char missing), load it again instead of failing silently */
function withChar(fn){
  const zh=typeof uiLanguage!=='undefined'&&uiLanguage==='zh';
  const run=()=>{try{fn(window.Char)}catch(e){console.error(e);toast((zh?'角色设置打不开：':'Couldn’t open character settings: ')+(e&&e.message||e),5000)}};
  if(window.Char)return run();
  if(window.__charLoading)return;window.__charLoading=true;
  toast(zh?'正在加载角色模块…':'Loading characters…');
  const sc=document.createElement('script');sc.src='js/character.js?v=15&r='+Date.now();
  sc.onload=()=>{window.__charLoading=false;if(!window.Char){toast(zh?'角色模块加载失败，请刷新页面。':'Couldn’t load characters — please refresh.',5000);return}try{renderAll()}catch{}try{window.Feed?.refresh()}catch{}run()};
  sc.onerror=()=>{window.__charLoading=false;toast(zh?'角色模块没加载成功，请检查网络后刷新页面。':'Couldn’t load characters — check your connection and refresh.',5000)};
  document.head.appendChild(sc);
}
function toast(msg,duration=2300){
  const t=$('#toast');t.classList.remove('actionable');t.innerHTML=`<span>${escapeHtml(msg)}</span>`;t.classList.add('show');
  clearTimeout(toast._t);toast._t=setTimeout(hideToast,duration);
}
function toastAction(msg,label,action,duration=6500){
  const t=$('#toast');t.classList.add('actionable');t.innerHTML=`<span>${escapeHtml(msg)}</span><button id="toastActionBtn">${escapeHtml(label)}</button>`;t.classList.add('show');
  clearTimeout(toast._t);toast._t=setTimeout(hideToast,duration);
  $('#toastActionBtn').onclick=async()=>{clearTimeout(toast._t);hideToast();await action()}
}
function confetti(forceBig=false){const c=$('#confettiCanvas'),ctx=c.getContext('2d'),dpr=devicePixelRatio||1;c.width=innerWidth*dpr;c.height=innerHeight*dpr;ctx.scale(dpr,dpr);const amount=forceBig?150:(customize.confetti==='low'?28:customize.confetti==='high'?100:60);let ps=Array.from({length:amount},()=>({x:innerWidth/2,y:innerHeight*.3,vx:(Math.random()-.5)*8,vy:Math.random()*-7-3,g:.18,s:Math.random()*5+3,a:1}));let frame=0;(function anim(){ctx.clearRect(0,0,innerWidth,innerHeight);ps.forEach((p,i)=>{p.x+=p.vx;p.y+=p.vy;p.vy+=p.g;p.a-=.012;ctx.globalAlpha=Math.max(0,p.a);ctx.fillStyle=['#5f9c71','#9bc3a5','#d5b85a','#f0c7c7'][i%4];ctx.fillRect(p.x,p.y,p.s,p.s)});ctx.globalAlpha=1;if(frame++<90)requestAnimationFrame(anim);else ctx.clearRect(0,0,innerWidth,innerHeight)})()}

function celebrateAllDoneToday(count){
  confetti(true);
  const old=document.querySelector('.all-done-overlay');if(old)old.remove();
  const el=document.createElement('div');el.className='all-done-overlay';el.innerHTML=`<div><span>✦</span><strong>All done for today!</strong><small>${count} task${count===1?'':'s'} complete · enjoy the rest of your day</small></div>`;el.classList.add('all-done-today-celebration');document.body.appendChild(el);setTimeout(()=>el.remove(),2600)
}

function applyCustomize(){
  document.body.dataset.flowerSize=customize.flowerSize||'medium';
  document.body.dataset.flowerOpacity=customize.flowerOpacity||'medium';
  document.body.dataset.confetti=customize.confetti||'medium';
  const note=$('.quick-note');
  if(note){
    note.dataset.color=customize.checklistColor||'postit';
    note.dataset.shape=customize.checklistShape||'postit';
  }
  renderHeader();
  renderAmbientEffect();
  const mobileMode=(customize.mobileLayout===true?'on':customize.mobileLayout===false?'off':(customize.mobileLayout||'auto'));
  const autoPhone=window.matchMedia('(max-width: 700px)').matches;
  const mobileEnabled=mobileMode==='on'||(mobileMode==='auto'&&autoPhone);
  document.body.classList.toggle('mobile-layout',mobileEnabled);
  document.body.dataset.mobileMode=mobileMode;
  const mobileBtn=$('#mobileLayoutBtn');
  if(mobileBtn){
    mobileBtn.textContent=`Mobile layout: ${mobileMode==='auto'?'Auto':mobileMode==='on'?'On':'Off'}`;
    mobileBtn.dataset.mode=mobileMode;
  }
}
function setCustomizeField(key,value){
  customize[key]=value;
  saveCustomize();
  document.querySelectorAll(`[data-customize-key="${key}"]`).forEach(
    b=>b.classList.toggle('active',b.dataset.customizeValue===value)
  );
}

function positionWardrobe(){
  const menu=$('#themeMenu'),btn=$('#themeBtn');if(!menu||!btn)return;
  const r=btn.getBoundingClientRect(),mobile=document.body.classList.contains('mobile-layout');
  if(mobile){
    menu.style.left='12px';
    menu.style.right='12px';
    menu.style.top=`${Math.max(62,r.bottom+8)}px`;
    menu.style.width='auto';
  }else{
    menu.style.left=`${Math.max(12,Math.min(r.left,window.innerWidth-286))}px`;
    menu.style.right='auto';
    menu.style.top=`${Math.max(12,r.bottom+8)}px`;
    menu.style.width='260px';
  }
}
function openWardrobe(){
  const menu=$('#themeMenu');if(!menu)return;
  if(menu.parentElement!==document.body)document.body.appendChild(menu);
  positionWardrobe();
  menu.classList.remove('hidden');
  document.querySelectorAll('[data-customize-key]').forEach(
    b=>b.classList.toggle('active',customize[b.dataset.customizeKey]===b.dataset.customizeValue)
  );
  updateWardrobeEffectLabels();
}

const bindWardrobeRange=(selector,key,valueSelector)=>{
  const el=$(selector);if(!el)return;
  const sync=()=>{
    customize[key]=Number(el.value);
    const out=$(valueSelector);if(out)out.textContent=el.value;
    saveCustomize();
  };
  el.addEventListener('input',sync);
  el.addEventListener('change',sync);
};
bindWardrobeRange('#effectSizeSlider','effectSize','#effectSizeValue');
bindWardrobeRange('#effectDensitySlider','effectDensity','#effectDensityValue');
bindWardrobeRange('#liquidBlurSlider','liquidBlur','#liquidBlurValue');
$('#liquidBlurSlider')?.addEventListener('input',()=>applyLiquidReadability());

;
const LIQUID_BG_KEY='deadline-garden-liquid-background-v1';
let liquidGlassWatcher=null;
function getLiquidBackground(){try{return localStorage.getItem(LIQUID_BG_KEY)||''}catch{return ''}}
function applyLiquidBackground(){
  const bg=getLiquidBackground();
  const liquid=document.documentElement.dataset.theme==='liquid';
  const layer=document.getElementById('liquidWallpaperLayer');
  // v16.32: wallpaper is a real fixed viewport element. Its cover calculation
  // never depends on Month/Week/Day document height.
  document.documentElement.style.removeProperty('--liquid-wallpaper');
  document.body.classList.remove('has-liquid-wallpaper');
  document.body.style.removeProperty('background-image');
  document.body.style.removeProperty('background-size');
  document.body.style.removeProperty('background-position');
  document.body.style.removeProperty('background-repeat');
  document.body.style.removeProperty('background-attachment');
  if(layer){
    if(liquid&&bg){
      layer.style.backgroundImage=`url("${bg.replace(/"/g,'\\"')}")`;
      layer.classList.add('visible');
    }else{
      layer.style.backgroundImage='none';
      layer.classList.remove('visible');
    }
  }
}
function setLiquidGlassEngine(on){
  // v16.23: use the same lightweight liquid-glass rendering path as Todo.
  // Dynamic SVG backdrop filters caused black/white artifacts on Wardrobe and
  // inconsistent tinting on modals, so they are intentionally not attached here.
  try{liquidGlassWatcher?.stop?.()}catch{}
  try{window.Hyalite?.unwatch?.()}catch{}
  liquidGlassWatcher=null;
}
function initLiquidBackgroundControls(){
  const input=$('#liquidBackgroundInput'),reset=$('#liquidBackgroundReset');
  if(input)input.onchange=()=>{
    const file=input.files?.[0];if(!file)return;
    if(!file.type.startsWith('image/'))return toast(uiLanguage==='zh'?'请选择图片文件。':'Please choose an image file.');
    if(file.size>12*1024*1024)return toast(uiLanguage==='zh'?'图片请控制在 12 MB 以内。':'Please keep the image under 12 MB.');
    const r=new FileReader();
    r.onload=()=>{try{localStorage.setItem(LIQUID_BG_KEY,String(r.result));applyLiquidBackground();toast(uiLanguage==='zh'?'背景已更换。':'Background updated.')}catch{toast(uiLanguage==='zh'?'图片太大，无法保存。':'Image is too large to save.')}};
    r.readAsDataURL(file);
  };
  if(reset)reset.onclick=e=>{e.stopPropagation();try{localStorage.removeItem(LIQUID_BG_KEY)}catch{};applyLiquidBackground();if(input)input.value='';toast(uiLanguage==='zh'?'已恢复默认背景。':'Default background restored.')};
  applyLiquidBackground();
}
function applyLiquidReadability(){
  const v=Math.max(0,Math.min(100,Number(customize.liquidBlur ?? 50)));
  // 0 = very transparent/clear; 100 = stronger blur + slightly denser neutral veil.
  const blur=(3 + v*.17).toFixed(1);
  const alpha=(.055 + v*.00155).toFixed(3);
  document.documentElement.style.setProperty('--liquid-panel-blur',`${blur}px`);
  document.documentElement.style.setProperty('--liquid-panel-alpha',alpha);
}
function updateWardrobeEffectLabels(){
  const theme=document.documentElement.dataset.theme;
  const glass=theme==='glass';
  const liquid=theme==='liquid';
  const flower=!glass&&!liquid;
  const sizeControl=$('#effectSizeControl'),densityControl=$('#effectDensityControl');
  if(sizeControl)sizeControl.classList.toggle('hidden',liquid);
  if(densityControl)densityControl.classList.toggle('hidden',liquid);
  const blurControl=$('#liquidBlurControl');if(blurControl)blurControl.classList.toggle('hidden',!liquid);
  const bgControl=$('#liquidBackgroundControl');if(bgControl)bgControl.classList.toggle('hidden',!liquid);
  if($('#effectSizeLabel'))$('#effectSizeLabel').textContent=glass?'Rain drop size':'Flower size';
  if($('#effectDensityLabel'))$('#effectDensityLabel').textContent=glass?'Rain density':'Flower density';
  if($('#liquidBlurSlider'))$('#liquidBlurSlider').value=String(Number(customize.liquidBlur ?? 50));
  if($('#liquidBlurValue'))$('#liquidBlurValue').textContent=String(Number(customize.liquidBlur ?? 50));
  applyLiquidReadability();

  const s=Number(customize.effectSize ?? 50);
  const d=Number(customize.effectDensity ?? 50);
  if($('#effectSizeSlider'))$('#effectSizeSlider').value=String(s);
  if($('#effectDensitySlider'))$('#effectDensitySlider').value=String(d);
  if($('#effectSizeValue'))$('#effectSizeValue').textContent=String(s);
  if($('#effectDensityValue'))$('#effectDensityValue').textContent=String(d);

  const leftDensity=$('#effectDensityControl .range-ends span:first-child');
  const rightDensity=$('#effectDensityControl .range-ends span:last-child');
  if(leftDensity)leftDensity.textContent='Sparse';
  if(rightDensity)rightDensity.textContent=glass?'Stormy':'Dense';
}
function applyTheme(theme){
  if(!THEMES.includes(theme))theme='green';
  document.documentElement.dataset.theme=theme;
  try{localStorage.setItem(THEME_KEY,theme)}catch{}
  document.querySelectorAll('[data-theme-choice]').forEach(
    b=>b.classList.toggle('active',b.dataset.themeChoice===theme)
  );
  updateWardrobeEffectLabels();
  renderAmbientEffect();
  applyLiquidReadability();
  setLiquidGlassEngine(theme==='liquid');
  queueCloudSync();

  applyLiquidBackground();
}

function initTheme(){
  let saved='green';
  try{saved=localStorage.getItem(THEME_KEY)||'green'}catch{}
  applyTheme(saved);
  applyCustomize();

  const themeBtn=$('#themeBtn');
  if(themeBtn){
    themeBtn.onclick=e=>{
      e.stopPropagation();
      const menu=$('#themeMenu');
      if(!menu)return;
      if(menu.classList.contains('hidden'))openWardrobe();
      else menu.classList.add('hidden');
    };
  }

  document.querySelectorAll('[data-theme-choice]').forEach(b=>{
    b.onclick=e=>{
      e.stopPropagation();
      applyTheme(b.dataset.themeChoice);
    };
  });

  document.querySelectorAll('[data-customize-key]').forEach(b=>{
    b.onclick=e=>{
      e.stopPropagation();
      setCustomizeField(b.dataset.customizeKey,b.dataset.customizeValue);
    };
  });

  const mobileBtn=$('#mobileLayoutBtn');
  if(mobileBtn){
    mobileBtn.onclick=e=>{
      e.stopPropagation();
      const current=(customize.mobileLayout===true?'on':customize.mobileLayout===false?'off':(customize.mobileLayout||'auto'));
      const next=current==='auto'?'on':current==='on'?'off':'auto';
      customize.mobileLayout=next;
      applyCustomize();      // immediate visual change first
      try{localStorage.setItem(CUSTOMIZE_KEY,JSON.stringify(customize))}catch{}
      queueCloudSync();      // save after UI has already changed
    };
  }

  document.addEventListener('click',e=>{
    if(!e.target.closest('#themeMenu')&&!e.target.closest('#themeBtn'))$('#themeMenu')?.classList.add('hidden');
  });

  updateWardrobeEffectLabels();
  initLiquidBackgroundControls();
}

const mobileLayoutMedia=window.matchMedia('(max-width: 700px)');
try{mobileLayoutMedia.addEventListener('change',()=>{if((customize.mobileLayout||'auto')==='auto')applyCustomize()})}catch{}
window.addEventListener('resize',()=>{const m=$('#themeMenu');if(m&&!m.classList.contains('hidden'))positionWardrobe()},{passive:true});


function urlBase64ToUint8Array(base64String){
  const padding='='.repeat((4-base64String.length%4)%4);
  const base64=(base64String+padding).replace(/-/g,'+').replace(/_/g,'/');
  const raw=atob(base64);
  return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
}
function setNotificationButton(state,message=''){
  const b=$('#notificationBtn'),test=$('#testNotificationBtn');
  if(!b)return;
  b.dataset.state=state;
  if(state==='on')b.textContent='Notifications: On';
  else if(state==='starting')b.textContent='Notifications: Enabling…';
  else if(state==='denied')b.textContent='Notifications: Blocked';
  else if(state==='unsupported')b.textContent='Notifications: Unsupported';
  else b.textContent='Notifications: Off';
  b.title=message||'';
  if(test)test.classList.toggle('hidden',state!=='on');
}
function notificationWanted(){
  try{return localStorage.getItem(NOTIFICATION_ENABLED_KEY)==='1'}catch{return false}
}
function saveNotificationWanted(on){
  try{localStorage.setItem(NOTIFICATION_ENABLED_KEY,on?'1':'0')}catch{}
}
function isIOSLike(){
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
}
function isStandaloneWebApp(){
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone===true;
}
async function signedInUser(){
  if(!supabaseClient)return null;
  try{
    const {data}=await supabaseClient.auth.getUser();
    return data?.user||null;
  }catch{return null}
}
async function showNotificationPrimer(){
  return new Promise(resolve=>{
    showModal(`
      <div class="section-label">NOTIFICATIONS</div>
      <h3>Stay ahead of your deadlines</h3>
      <p class="notification-primer-copy">Deadline Garden can send the reminder schedule you choose in Account settings. The default is a daily 8:00 AM summary plus reminders 5 hours, 2 hours, 1 hour, and 15 minutes before unfinished due dates.</p>
      <p class="notification-primer-copy">Your device will ask for notification permission next.</p>
      <div class="modal-actions">
        <button id="notificationPrimerCancel" class="soft-btn">Not now</button>
        <button id="notificationPrimerContinue" class="primary-btn">Continue</button>
      </div>`);
    $('#notificationPrimerCancel').onclick=()=>{closeModal();resolve(false)};
    $('#notificationPrimerContinue').onclick=()=>{closeModal();resolve(true)};
  });
}
async function storePushSubscription(subscription){
  const user=await signedInUser();
  if(!user)throw new Error('Sign in before enabling notifications.');
  const j=subscription.toJSON();
  const {error}=await supabaseClient.from('push_subscriptions').upsert({
    user_id:user.id,
    endpoint:j.endpoint,
    p256dh:j.keys?.p256dh||'',
    auth:j.keys?.auth||'',
    user_agent:navigator.userAgent,
    timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
    enabled:true,
    updated_at:new Date().toISOString()
  },{onConflict:'user_id,endpoint'});
  if(error)throw error;
}
async function enableNotifications(){
  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){
    setNotificationButton('unsupported','Web Push is not supported here.');
    authNotice('This browser does not support Web Push.','error');
    return;
  }
  if(isIOSLike()&&!isStandaloneWebApp()){
    authNotice('On iPhone/iPad, add Deadline Garden to your Home Screen first, then enable notifications from the app.','error');
    return;
  }
  const user=await signedInUser();
  if(!user){
    authNotice('Sign in first, then enable notifications.','error');
    return;
  }
  if(Notification.permission==='default'){
    const proceed=await showNotificationPrimer();
    if(!proceed)return;
  }
  setNotificationButton('starting');
  let permission=Notification.permission;
  if(permission!=='granted')permission=await Notification.requestPermission();
  if(permission!=='granted'){
    saveNotificationWanted(false);
    setNotificationButton(permission==='denied'?'denied':'off');
    authNotice(permission==='denied'?'Notifications were blocked. You can change this in device settings.':'Notifications were not enabled.','error');
    return;
  }
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub){
    sub=await reg.pushManager.subscribe({
      userVisibleOnly:true,
      applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    });
  }
  await storePushSubscription(sub);
  saveNotificationWanted(true);
  setNotificationButton('on');
  authNotice('Notifications enabled.','success');
}
async function disableNotifications(){
  try{
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.getSubscription();
    const user=await signedInUser();
    if(sub && user && supabaseClient){
      await supabaseClient.from('push_subscriptions')
        .update({enabled:false,updated_at:new Date().toISOString()})
        .eq('user_id',user.id).eq('endpoint',sub.endpoint);
    }
    if(sub)await sub.unsubscribe();
  }catch(err){console.warn('Could not disable push subscription',err)}
  saveNotificationWanted(false);
  setNotificationButton('off');
  authNotice('Notifications turned off.','success');
}
async function testBackgroundNotification(){
  const b=$('#testNotificationBtn');if(!b||!supabaseClient)return;
  b.disabled=true;b.textContent='Sending test…';
  try{
    const {data,error}=await supabaseClient.functions.invoke('test-push',{body:{}});
    if(error)throw error;
    authNotice('Test sent. Put the app in the background or lock your phone and wait a few seconds.','success');
  }catch(err){
    console.error(err);
    authNotice('Test push could not be sent. The Supabase push function may not be deployed yet.','error');
  }finally{
    setTimeout(()=>{b.disabled=false;b.textContent='Test background notification'},900);
  }
}
function initNotifications(){
  const b=$('#notificationBtn'),test=$('#testNotificationBtn');if(!b)return;
  if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window)){
    setNotificationButton('unsupported');b.disabled=true;return;
  }
  if(Notification.permission==='denied')setNotificationButton('denied');
  else if(notificationWanted()&&Notification.permission==='granted')setNotificationButton('on');
  else setNotificationButton('off');

  b.onclick=async e=>{
    e.stopPropagation();
    try{
      if(notificationWanted()&&Notification.permission==='granted')await disableNotifications();
      else await enableNotifications();
    }catch(err){
      console.error(err);
      setNotificationButton('off');
      authNotice(err?.message||'Could not enable notifications.','error');
    }
  };
  if(test)test.onclick=async e=>{e.stopPropagation();await testBackgroundNotification()};
}

function renderAmbientEffect(){
  const root=$('#petalRain');if(!root)return;
  root.innerHTML='';
  const theme=document.documentElement.dataset.theme||'green';
  const sizeValue=Math.max(0,Math.min(100,Number(customize.effectSize ?? 50)));
  const densityValue=Math.max(0,Math.min(100,Number(customize.effectDensity ?? 50)));

  if(theme==='liquid'){root.classList.remove('rain-mode');return;}

  if(theme==='glass'){
    root.classList.add('rain-mode');

    // Extreme range is intentional: 4 sparse drops -> 120 stormy drops.
    const density=Math.round(4 + (densityValue/100)*116);
    // 0.14x tiny -> 5.2x huge.
    const scale=0.14 + (sizeValue/100)*5.06;

    for(let i=0;i<density;i++){
      const d=document.createElement('span');
      d.className='rain-drop';
      d.style.left=`${Math.random()*100}%`;
      d.style.top=`${-20-Math.random()*100}%`;
      d.style.animationDuration=`${5+Math.random()*8}s`;
      d.style.animationDelay=`${-Math.random()*13}s`;
      d.style.setProperty('--drop-scale',scale);
      d.style.opacity=`${.26+Math.random()*.42}`;
      root.appendChild(d);
    }

    const trailCount=Math.round(2 + (densityValue/100)*24);
    for(let i=0;i<trailCount;i++){
      const t=document.createElement('span');
      t.className='rain-trail';
      t.style.left=`${3+Math.random()*94}%`;
      t.style.top=`${-20+Math.random()*65}%`;
      t.style.animationDuration=`${10+Math.random()*11}s`;
      t.style.animationDelay=`${-Math.random()*15}s`;
      t.style.opacity=`${.08+Math.random()*.22}`;
      t.style.setProperty('--trail-scale',Math.max(.35,scale*.58));
      root.appendChild(t);
    }
    return;
  }

  root.classList.remove('rain-mode');

  // Shared sliders control flowers in color themes.
  const flowerCount=Math.round(5 + (densityValue/100)*60);
  const flowerScale=0.38 + (sizeValue/100)*2.45;
  const glyphs=['✿','❀','✾','·'];

  for(let i=0;i<flowerCount;i++){
    const p=document.createElement('span');
    p.className='petal';
    p.textContent=glyphs[i%glyphs.length];
    p.style.left=`${Math.random()*100}%`;
    p.style.animationDuration=`${13+Math.random()*18}s`;
    p.style.animationDelay=`${-Math.random()*28}s`;
    p.style.fontSize=`${(8+Math.random()*8)*flowerScale}px`;
    p.style.opacity=`${.10+Math.random()*.24}`;
    root.appendChild(p);
  }
}
function initPetalRain(){renderAmbientEffect()}

const UI_ZH={
  'Wardrobe':'衣橱','Garden color':'花园颜色','Flower size':'花朵大小','Flower density':'花朵密度',
  'Liquid background':'液态玻璃背景','Choose image':'选择图片','Use default':'使用默认背景','Choose the image visible through the liquid glass. Stored only on this device.':'选择透过液态玻璃显示的背景图片。图片仅保存在此设备。',
  'Rain drop size':'雨滴大小','Rain density':'雨滴密度','Glass blur':'玻璃模糊度','Clear':'清晰','Blurred':'更模糊','Tiny':'极小','Huge':'超大','Sparse':'稀疏','Dense':'密集','Stormy':'暴雨',
  'Layout':'布局','Mobile layout: Auto':'手机布局：自动','Mobile layout: On':'手机布局：开启','Mobile layout: Off':'手机布局：关闭',
  'Background protection: Unavailable':'后台保护：不可用','Notifications':'通知','Notifications: Off':'通知：关闭','Notifications: On':'通知：开启',
  'Notifications: Enabling…':'通知：开启中…','Notifications: Blocked':'通知：已被阻止','Notifications: Unsupported':'通知：不支持',
  'Test background notification':'测试后台通知','Confetti':'庆祝彩纸','Checklist color':'清单颜色','Checklist shape':'清单形状',
  'Post-it':'便利贴','White':'白色','Theme':'跟随主题','Tall':'竖长方形','Wide':'横长方形','Circle':'圆形',
  'Low':'低','Medium':'中','High':'高','DEADLINE GARDEN':'DEADLINE GARDEN','Today':'今天','Batch Paste':'批量粘贴','Bulk Edit':'批量编辑',
  '+ Add task':'+ 添加任务','Todo':'待办','NEXT DEADLINE':'下一个截止日期','Nothing due soon':'近期没有截止任务','Your calendar is clear.':'日历目前很轻松。',
  '+ Holiday':'+ 假期','Month':'月','Week':'周','Day':'日','Display':'显示','TO DO':'待办','Nothing pending':'暂无待办',
  'Todo badge shows':'待办数字显示','This week':'本周','All':'全部','CHECKLIST':'清单','Checklist':'清单',
  'Welcome back':'欢迎回来','Create your account':'创建账号','Email':'邮箱','Password':'密码','Keep me signed in on this device':'在此设备保持登录',
  'Sign in':'登录','Create account':'创建账号','Create an account instead':'改为创建账号','Already have an account? Sign in':'已有账号？登录',
  'TASK DETAILS':'任务详情','COMPLETED TASK':'已完成任务','Completed':'已完成','Edit':'编辑','Course':'课程','Date':'日期','Time':'时间','Due time':'截止时间',
  'Repeat':'重复','Description':'描述','No description added.':'尚未添加描述。','Open task link':'打开任务链接','Close':'关闭','Mark as done':'标记为完成',
  'Return to To-do':'重新加入待办','CALENDAR APPEARANCE':'日历外观','Task display size':'任务显示大小','Small':'小','Large':'大','Back':'返回',
  'EVENT CHECK-IN':'事件确认','Did you finish this event?':'这个事件完成了吗？','Ask me later':'稍后再问','Yes, completed':'是，已完成',
  'DEADLINE':'截止日期','Already finished?':'已经完成了吗？','If you finished it but forgot to mark it done, mark it here.':'如果已经完成但忘了勾选，可以在这里标记。',
  'Not yet':'还没有','✓ Yes, it\'s done':'✓ 是，已经完成','URGENT DEADLINE':'紧急截止日期','Keep working':'继续努力','DEADLINE APPROACHING':'截止时间临近',
  'BULK EDIT':'批量编辑','Find and delete tasks':'查找并删除任务','Keyword':'关键词','Select all matches':'全选匹配项','Type a keyword.':'请输入关键词。',
  'Cancel':'取消','Delete selected':'删除已选','CONFIRM DELETE':'确认删除','Delete':'删除','No matches.':'没有匹配项。',
  'Batch Paste':'批量粘贴','Format example':'格式示例','You can use |, commas, semicolons, tabs, or natural wording.':'可以使用 |、逗号、分号、Tab 或自然语言。',
  'Copy example':'复制示例','Paste or type your deadlines':'粘贴或输入截止日期','Backup / Restore':'备份 / 恢复','Preview':'预览',
  'Optional calendar icon for this import':'此批次可选日历图标','Emoji takes priority over color.':'Emoji 优先于颜色。','No color':'无颜色','Import selected':'导入已选',
  'Export JSON':'导出 JSON','Restore JSON':'恢复 JSON','Task name':'任务名称','Course (optional)':'课程（可选）','Event type':'事件类型','Due date':'截止日期',
  'Time block / event':'时间段 / 事件','Exact due time (optional)':'精确截止时间（可选）','Starts':'开始','Ends':'结束','Emoji icon (optional)':'Emoji 图标（可选）',
  'Icon color (if no emoji)':'图标颜色（无 Emoji 时）','Link (optional)':'链接（可选）','Notes':'备注','Save':'保存','Update':'更新','Add task':'添加任务',
  'No specific time':'无具体时间','No course':'无课程','Date not recognized':'未识别日期','Possible duplicate':'可能重复','Could not identify task':'无法识别任务',
  'All clear for today.':'今天已经全部完成。','No other tasks due this week.':'本周没有其他任务。','Nothing due next week.':'下周没有截止任务。','No later deadlines.':'之后没有截止任务。',
  'Nothing scheduled for this day.':'这一天没有安排。','Any time':'任意时间','Holiday':'假期','Edit holiday':'编辑假期',
  'Task name and date are required.':'任务名称和日期为必填项。','Choose both a start and end time.':'请选择开始和结束时间。','End time must be after start time.':'结束时间必须晚于开始时间。',
  'Calendar size updated.':'日历显示大小已更新。','Event marked as completed.':'事件已标记为完成。','Notifications enabled.':'通知已开启。','Notifications turned off.':'通知已关闭。',
  'Sign in first, then enable notifications.':'请先登录，再开启通知。','Not now':'暂不开启','Continue':'继续','Stay ahead of your deadlines':'提前掌握你的截止日期',
  'Your device will ask for notification permission next.':'接下来设备会询问通知权限。','All done for today!':'今天全部完成！','enjoy the rest of your day':'享受今天剩下的时间吧',
  'Nothing due today':'今天没有截止任务','No tasks':'没有任务','All later deadlines':'之后的所有截止任务',
  'CALENDAR':'日历','Choose what task labels show':'选择日历任务标签显示内容','Deadline time':'截止时间',
  'Example: 2:30 PM':'示例：2:30 PM','Example: HDFS 2300':'示例：HDFS 2300','Example: Chapter 1 Reading Quiz':'示例：Chapter 1 Reading Quiz',
  'Show the task description in calendar labels':'在日历标签中显示任务描述','Preview':'预览','Save display':'保存显示设置',
  'Choose at least one label item.':'请至少选择一项显示内容。','Calendar display updated.':'日历显示设置已更新。',
  '✓ Mark as done':'✓ 标记为完成','Size: Small':'大小：小','Size: Medium':'大小：中','Size: Large':'大小：大',
  'Add to this day':'添加到这一天','Edit task':'编辑任务','Save changes':'保存更改','Save holiday':'保存假期','Keep tasks':'保留任务',
  'Add time off':'添加假期','This event':'这个事件','Marked as done.':'已标记为完成。','Task restored.':'任务已重新加入待办。',
  'Task updated.':'任务已更新。','Task added.':'任务已添加。','Task deleted.':'任务已删除。',
  'Icon kept for this task only.':'图标仅应用于此任务。','Only this occurrence was updated.':'仅更新了本次事件。',
  'Repeats every day.':'每天重复。','Choose a Repeat until date.':'请选择重复结束日期。','Repeat until must be on or after the start date.':'重复结束日期不能早于开始日期。',
  'Example copied.':'示例已复制。','Example placed in the text box.':'示例已放入输入框。','Could not create repeated dates.':'无法创建重复日期。',
  'Could not load tasks. Your saved data has not been cleared.':'无法加载任务，但已保存的数据没有被清除。',
  'ACCOUNT':'账号','Signed in':'已登录','Your tasks and settings sync through this account.':'你的任务和设置会通过此账号同步。','Sign out':'退出登录',
  'One account, the same garden everywhere.':'一个账号，在所有设备上使用同一个 Deadline Garden。','Sign in to open the same garden on every device.':'登录后可在所有设备打开同一个 Deadline Garden。',
  'Cloud login needs the Supabase project URL and anon key first.':'云端登录需要先配置 Supabase 项目 URL 和公开密钥。',
  'Enter your email and password.':'请输入邮箱和密码。','Creating account…':'正在创建账号…','Signing in…':'正在登录…',
  'Account created. Check your email if confirmation is required.':'账号已创建。如需验证，请检查邮箱。','Could not sign in.':'无法登录。',
  'COURSE ICON':'课程图标','Use course icon':'使用课程图标','Always use this icon for future tasks in this course':'以后此课程的新任务都自动使用这个图标',
  'Use the same icon as this course?':'使用该课程已有的图标吗？','Course icon applied.':'已使用课程图标。',
};
const UI_SKIP_SELECTOR='.event-main-line,.event-desc-line,.todo-title,.todo-course,.quick-todo-item,.preview-raw,.bulk-row strong,.bulk-row small,.task-detail h3,.detail-block strong,.detail-description>div,.task-link-card small,.finish-prompt-task strong';
function translateUiText(raw){
  if(uiLanguage!=='zh')return raw;
  const lead=raw.match(/^\s*/)?.[0]||'',trail=raw.match(/\s*$/)?.[0]||'',s=raw.trim();
  if(!s)return raw;
  if(UI_ZH[s])return lead+UI_ZH[s]+trail;
  let m;
  if((m=s.match(/^(\d+) tasks? to focus on today$/)))return `${m[1]} 项任务需要在今天完成`;
  if((m=s.match(/^(\d+) for today(?: · includes overdue)?$/)))return `今天 ${m[1]} 项待办${s.includes('overdue')?' · 包含逾期':''}`;
  if((m=s.match(/^Due in (.+)$/)))return `还剩 ${m[1]}`;
  if((m=s.match(/^Overdue by (.+)$/)))return `已逾期 ${m[1]}`;
  if((m=s.match(/^Size: (Small|Medium|Large)$/)))return `大小：${{Small:'小',Medium:'中',Large:'大'}[m[1]]}`;
  if((m=s.match(/^(\d+) tasks? complete · enjoy the rest of your day$/)))return `${m[1]} 项任务已完成 · 好好享受今天剩下的时间`;
  if((m=s.match(/^Delete selected \((\d+)\)$/)))return `删除已选（${m[1]}）`;
  if((m=s.match(/^(\d+) matches?$/)))return `${m[1]} 个匹配项`;
  if((m=s.match(/^Delete (\d+) tasks?\?$/)))return `删除 ${m[1]} 项任务？`;
  if((m=s.match(/^(\d+) lines? detected$/)))return `检测到 ${m[1]} 行`;
  const weekdays={Monday:'星期一',Tuesday:'星期二',Wednesday:'星期三',Thursday:'星期四',Friday:'星期五',Saturday:'星期六',Sunday:'星期日'};
  const months={January:'1月',February:'2月',March:'3月',April:'4月',May:'5月',June:'6月',July:'7月',August:'8月',September:'9月',October:'10月',November:'11月',December:'12月'};
  if((m=s.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})(?:, (\d{4}))?$/))){
    return `${m[4]?m[4]+'年':''}${months[m[2]]}${m[3]}日 ${weekdays[m[1]]}`;
  }
  if((m=s.match(/^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/)))return `${m[2]}年${months[m[1]]}`;
  return raw;
}
function localizeUi(root=document.body){
  if(uiLanguage!=='zh'||!root)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const n of nodes){
    const p=n.parentElement;if(!p||p.closest(UI_SKIP_SELECTOR)||['SCRIPT','STYLE','TEXTAREA'].includes(p.tagName))continue;
    const next=translateUiText(n.nodeValue);if(next!==n.nodeValue)n.nodeValue=next;
  }
  const attrMap={
    'Your task name':'你的任务名称','Your course name (if applicable)':'你的课程名称（如适用）','e.g. CHIN 1122':'例如 CHIN 1122',
    'Add instructions, details, or anything useful...':'添加说明、细节或其他有用信息…','Add instructions, details, or anything useful…':'添加说明、细节或其他有用信息…','Type one task per line…':'每行输入一项任务…','e.g. HDFS':'例如 HDFS',
    'you@example.com':'you@example.com','Password':'密码','https://...':'https://...','e.g. Tidy the room':'例如：收拾房间'
  };
  root.querySelectorAll?.('input[placeholder],textarea[placeholder]').forEach(el=>{if(attrMap[el.placeholder])el.placeholder=attrMap[el.placeholder]});
  root.querySelectorAll?.('[aria-label]').forEach(el=>{const a=el.getAttribute('aria-label');if(UI_ZH[a])el.setAttribute('aria-label',UI_ZH[a])});
  root.querySelectorAll?.('[title]').forEach(el=>{const a=el.getAttribute('title');if(UI_ZH[a])el.setAttribute('title',UI_ZH[a])});
  root.querySelectorAll?.('.detail-description>div').forEach(el=>{if(el.textContent.trim()==='No description added.')el.innerHTML='<em>尚未添加描述。</em>'});
}
function initLanguage(){
  document.documentElement.lang=uiLanguage==='zh'?'zh-CN':'en';
  const b=$('#languageBtn');if(b){
    b.textContent=uiLanguage==='en'?'简':'EN';
    b.setAttribute('aria-label',uiLanguage==='en'?'切换到简体中文':'Switch to English');
    b.title=uiLanguage==='en'?'切换到简体中文':'Switch to English';
    b.onclick=e=>{e.preventDefault();e.stopPropagation();const next=uiLanguage==='en'?'zh':'en';try{localStorage.setItem(LANGUAGE_KEY,next)}catch{};location.reload()};
  }
  if(uiLanguage==='zh'){
    localizeUi(document.body);
    const observer=new MutationObserver(mutations=>{for(const m of mutations){for(const n of m.addedNodes){if(n.nodeType===Node.ELEMENT_NODE)localizeUi(n);else if(n.nodeType===Node.TEXT_NODE)localizeUi(n.parentElement)}}});
    observer.observe(document.body,{childList:true,subtree:true});
  }
}

$('#addBtn').onclick=(e)=>{e.preventDefault();e.stopPropagation();openTaskModal()};
$('#accountBtn').onclick=openAuth;
$('#authRoot').onclick=e=>{if(e.target===$('#authRoot'))closeAuth()};
$('#bulkEditBtn').onclick=openBulkEdit;
$('#importBtn').onclick=openBatch;
$('#todoToggle').onclick=()=>{$('#todoPanel').classList.toggle('open');$('#todoPanel').setAttribute('aria-hidden',!$('#todoPanel').classList.contains('open'));document.querySelectorAll('[data-todo-badge]').forEach(r=>r.checked=r.value===customize.todoCount)};
$('#closeTodo').onclick=()=>{$('#todoPanel').classList.remove('open');$('#todoPanel').setAttribute('aria-hidden','true')};document.querySelectorAll('[data-todo-badge]').forEach(r=>r.onchange=()=>{if(r.checked){customize.todoCount=r.value;saveCustomize();renderHeader()}});
$('#prevMonth').onclick=()=>{
  if(calendarView==='month')currentMonth=new Date(currentMonth.getFullYear(),currentMonth.getMonth()-1,1);
  else if(calendarView==='week')currentMonth=addDays(currentMonth,-7);
  else currentMonth=addDays(currentMonth,-1);
  renderCalendar();
};
$('#nextMonth').onclick=()=>{
  if(calendarView==='month')currentMonth=new Date(currentMonth.getFullYear(),currentMonth.getMonth()+1,1);
  else if(calendarView==='week')currentMonth=addDays(currentMonth,7);
  else currentMonth=addDays(currentMonth,1);
  renderCalendar();
};
$('#todayBtn').onclick=()=>{currentMonth=new Date();renderCalendar()};
$('#displayBtn').onclick=openCalendarDisplay;
$('#nextCountdown').onclick=()=>{const id=$('#nextCountdown').dataset.finishTask;if(id)askAlreadyFinished(tasks.find(t=>t.id===id))};$('#holidayBtn').onclick=()=>openHolidayModal();
document.querySelectorAll('[data-cal-view]').forEach(b=>b.onclick=()=>setCalendarView(b.dataset.calView));
$('#quickTodoAdd').onclick=addQuickTodo;
$('#quickTodoInput').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addQuickTodo()}};$('#quickCollapse').onclick=()=>{$('.quick-note').classList.add('collapsed-away');$('#quickBubble').classList.remove('hidden')};$('#quickBubble').onclick=()=>{const note=$('.quick-note');$('#quickBubble').classList.add('hidden');note.classList.remove('collapsed-away');note.classList.remove('quick-note-pop');void note.offsetWidth;note.classList.add('quick-note-pop');setTimeout(()=>note.classList.remove('quick-note-pop'),420)};
function setChecklistCollapsed(collapsed){
  const note=$('.quick-note'),bubble=$('#quickBubble');if(!note||!bubble)return;
  note.classList.toggle('collapsed-away',collapsed);bubble.classList.toggle('hidden',!collapsed);
  try{localStorage.setItem(CHECKLIST_COLLAPSE_KEY,collapsed?'1':'0')}catch{}
}
$('#quickCollapse').onclick=()=>setChecklistCollapsed(true);
$('#quickBubble').onclick=()=>setChecklistCollapsed(false);
try{const savedChecklistState=localStorage.getItem(CHECKLIST_COLLAPSE_KEY);setChecklistCollapsed(savedChecklistState===null?true:savedChecklistState==='1')}catch{setChecklistCollapsed(true)};

// ---- Loki mirror: read-only activities pulled from Companion (kept OUT of `tasks`) ----
const LOKI_CFG_KEY='deadline-garden-loki-cfg-v1',LOKI_CACHE_KEY='deadline-garden-loki-cache-v1';
let lokiCfg={url:'',token:'',color:'#8b7bd8',emoji:'✨'},lokiData={name:'',items:[],fetchedAt:0,error:''},lokiSig='';
try{Object.assign(lokiCfg,JSON.parse(localStorage.getItem(LOKI_CFG_KEY)||'{}'))}catch{}
try{const c=JSON.parse(localStorage.getItem(LOKI_CACHE_KEY)||'null');if(c&&Array.isArray(c.items))lokiData={...lokiData,...c,error:''}}catch{}
function saveLokiCfg(){try{localStorage.setItem(LOKI_CFG_KEY,JSON.stringify(lokiCfg))}catch{}}
function lokiName(){return (window.Char&&Char.cfg.name.trim())||lokiData.name||(uiLanguage==='zh'?'角色':'Character')}
function lokiApiMode(){return !!(window.Char&&Char.mode()==='api')}
function lokiActive(){return lokiApiMode()?lokiData.items.length>0:!!(lokiCfg.url&&lokiCfg.token&&lokiData.items.length)}
function lokiParseLink(raw){
  const text=String(raw||'').trim();if(!text)return null;
  try{const u=new URL(text);return {url:u.origin,token:u.searchParams.get('t')||''}}catch{return null}
}
function lokiDueMs(it){return new Date(`${it.date}T${it.time||'23:59'}:00`).getTime()}
/* Display-layer only. Untimed + still "planned" after 23:59 shows as Complete; this never writes back to Companion,
   and the moment Companion reports done/failed/changed/cancelled that real status wins. */
function lokiEffective(it){
  const st=it.status||'planned';
  if(st==='planned'){
    const edge=it.end||it.time;
    const t=edge?new Date(`${it.date}T${edge}:00`).getTime():new Date(`${it.date}T23:59:59`).getTime();
    if(Date.now()>t)return {status:'done',auto:true};
  }
  return {status:st,auto:false};
}
/* Title = text before the first punctuation mark (client-side safety net; Companion does the same server-side). */
function lokiFirstClause(text){
  text=String(text||'').trim();if(text.length<=24)return text;
  const m=/[,，。！？!?；;、\n—–]|[.:：](?=\s|$)/g;let x;
  while((x=m.exec(text))){if(x.index>=3){return text.slice(0,x.index).trim()}}
  return text.length>40?text.slice(0,32).trim()+'…':text;
}
function lokiT(it){return lokiFirstClause(it.title)}
function lokiD(it){const t=String(it.title||'').trim(),short=lokiT(it);const d=String(it.desc||'').trim();return short!==t&&!d.includes(t)?(t+(d?'\n'+d:'')):d}
const LOKI_LABEL={done:'Complete',failed:'Not completed',changed:'Changed plan',cancelled:'Cancelled',planned:''};
function lokiOn(ds){return lokiData.items.filter(i=>i.date===ds&&!i.hidden).sort((a,b)=>String(a.time||'99:99').localeCompare(String(b.time||'99:99')))}
function lokiTimeText(it){
  const f=v=>new Date(`${it.date}T${v}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'});
  return it.time?(it.end?`${f(it.time)}–${f(it.end)}`:f(it.time)):'';
}
function lokiClasses(it){const e=lokiEffective(it);return `loki-item loki-${e.status}${e.status==='done'?' done':''}${['failed','changed','cancelled'].includes(e.status)?' loki-struck':''}`}
/* several characters can share the calendar: extras carry a cid and their own name / emoji / colour */
function lokiWho(it){const p=it&&it.cid&&window.Char?Char.profileById(it.cid):null;return p&&!p.main?p:null}
function lokiItemName(it){return lokiWho(it)?.name||lokiName()}
function lokiEmoji(it){return lokiWho(it)?.emoji||lokiCfg.emoji||'✨'}
function lokiStyle(it){const p=lokiWho(it);if(!p)return '';const v=lokiColorVars(p.color);return ` style="--loki:${v.loki};--loki-bg:${v.bg};--loki-ink:${v.ink};--loki-glass:${v.glass};--loki-on:${v.on}"`}
function lokiBadge(it){const n=lokiItemName(it);return `<span class="loki-badge" title="${escapeHtml(n)}">${escapeHtml(n)}</span>`}
function lokiChipHtml(it){
  const e=lokiEffective(it),label=e.status==='done'?'':LOKI_LABEL[e.status],time=calendarDisplay.time?lokiTimeText(it):'',desc=calendarDisplay.description&&e.status!=='changed'&&lokiD(it)?lokiD(it).replace(/\s+/g,' ').trim():'';
  return `<button class="event-chip loki-chip ${lokiClasses(it)}"${lokiStyle(it)} data-loki="${escapeHtml(it.id)}" title="${escapeHtml(`${lokiItemName(it)} · ${lokiT(it)}${label?' · '+label:''}`)}">${lokiBadge(it)}<span class="event-main-line"><span class="task-icon emoji">${escapeHtml(lokiEmoji(it))}</span><span class="loki-title">${escapeHtml(lokiT(it))}</span></span>${time?`<span class="event-meta-line">${escapeHtml(time)}</span>`:''}${desc?`<span class="event-desc-line">${escapeHtml(desc)}</span>`:''}${label?`<span class="event-meta-line loki-status">${e.status==='done'?'✓ ':''}${label}</span>`:''}</button>`;
}
function lokiDayHtml(it){
  const e=lokiEffective(it),label=e.status==='done'?'':LOKI_LABEL[e.status],desc=calendarDisplay.description&&e.status!=='changed'&&lokiD(it)?lokiD(it).replace(/\s+/g,' ').trim():'';
  return `<button class="daily-task-card loki-chip ${lokiClasses(it)}"${lokiStyle(it)} data-loki="${escapeHtml(it.id)}">${lokiBadge(it)}<span class="daily-task-time">${escapeHtml(lokiTimeText(it)||'Any time')}</span><span class="daily-task-main"><span class="event-main-line"><span class="task-icon emoji">${escapeHtml(lokiEmoji(it))}</span><span class="loki-title">${escapeHtml(lokiT(it))}</span></span>${desc?`<span class="event-desc-line">${escapeHtml(desc)}</span>`:''}${label?`<span class="event-meta-line loki-status">${e.status==='done'?'✓ ':''}${label}</span>`:''}</span></button>`;
}
function lokiMarkerHtml(it){
  const e=lokiEffective(it);
  return `<button class="month-task-marker has-emoji loki-marker ${lokiClasses(it)}"${lokiStyle(it)} data-loki="${escapeHtml(it.id)}" title="${escapeHtml(`${lokiItemName(it)} · ${lokiT(it)}${LOKI_LABEL[e.status]?' · '+LOKI_LABEL[e.status]:''}`)}"><span class="month-marker-emoji">${escapeHtml(lokiEmoji(it))}</span></button>`;
}
function openLokiDetails(id){
  const it=lokiData.items.find(x=>x.id===id);if(!it)return;
  const e=lokiEffective(it),label=LOKI_LABEL[e.status],struck=['failed','changed','cancelled'].includes(e.status);
  const when=new Date(`${it.date}T12:00:00`).toLocaleDateString(uiLocale(),{weekday:'long',month:'long',day:'numeric'}),time=lokiTimeText(it);
  showModal(`<div class="section-label">${escapeHtml(lokiItemName(it).toUpperCase())} · READ ONLY</div><h3 class="${struck?'loki-struck-title':''}">${escapeHtml(lokiEmoji(it))} ${escapeHtml(lokiT(it))}</h3><div class="next-meta">${escapeHtml(when)} · ${time?escapeHtml(time):'Any time'}</div>${label?`<div class="loki-status-line loki-${e.status}">${e.status==='done'?'✓ ':''}${label}</div>`:''}${lokiD(it)?`<div class="task-notes${e.status==='changed'?' loki-was':''}">${escapeHtml(lokiD(it))}</div>`:''}${lokiOutcomeHtml(it,e)}${e.auto?`<div class="next-meta" style="margin-top:10px">Shown as Complete by Garden after 11:59 PM. ${escapeHtml(lokiName())} has not confirmed this in Companion.</div>`:''}<div class="next-meta" style="margin-top:10px">${it.cid||lokiApiMode()?(uiLanguage==='zh'?'由 Garden 按角色人设生成，只读，不影响你自己的任务和提醒。':'Written by Garden from the character’s persona. Read-only; doesn’t affect your own tasks or reminders.'):'Managed in Companion. It can’t be edited here and doesn’t affect your own tasks or reminders.'}</div><div class="modal-actions"><button id="lokiDetailClose" class="soft-btn">Close</button></div>`);
  const b=$('#lokiDetailClose');if(b)b.onclick=closeModal;
  document.querySelectorAll('[data-loki-jump]').forEach(x=>x.onclick=()=>openLokiDetails(x.dataset.lokiJump));
}
/* What actually happened: the character's own note on the status (Uranus statusNote / doneText),
   what a changed plan became (changedTo → the replacement activity, or legacy actualText),
   and on a replacement activity, which plan it replaced (changedFrom). Only shown when present. */
function lokiOutcomeHtml(it,e){
  const zh=uiLanguage==='zh',nm=escapeHtml(lokiName()),out=[];
  const note=String(it.statusNote||it.note||it.reason||'').trim();
  if(e.status==='changed'){
    const rep=it.changedTo?lokiData.items.find(x=>String(x.id)===String(it.changedTo)):null;
    const actual=String(it.actualText||it.changedToText||'').trim();
    if(rep)out.push(`<button type="button" class="loki-outcome loki-jump" data-loki-jump="${escapeHtml(rep.id)}"><span>${zh?'改成了':'Changed to'}</span><strong>${escapeHtml(lokiT(rep))}</strong><small>${escapeHtml(new Date(`${rep.date}T12:00:00`).toLocaleDateString(uiLocale(),{month:'short',day:'numeric'}))}${lokiTimeText(rep)?' · '+escapeHtml(lokiTimeText(rep)):''} ›</small></button>`);
    else if(actual){const d=it.changedToDate?new Date(`${it.changedToDate}T12:00:00`).toLocaleDateString(uiLocale(),{month:'short',day:'numeric'}):'',t=it.changedToTime?new Date(`2000-01-01T${it.changedToTime}:00`).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'}):'';out.push(`<div class="loki-outcome"><span>${zh?'改成了':'Changed to'}</span><strong>${escapeHtml(actual)}</strong>${d||t?`<small>${escapeHtml([d,t].filter(Boolean).join(' · '))}</small>`:''}</div>`)}
  }
  if(e.status==='done'){const d=String(it.doneText||'').trim();if(d&&d!==String(it.title||'').trim())out.push(`<div class="loki-outcome"><span>${zh?'实际完成':'What got done'}</span><strong>${escapeHtml(d)}</strong></div>`)}
  if(note&&e.status!=='planned')out.push(`<div class="loki-say"><span>${escapeHtml(lokiEmoji(it))} ${nm}</span><p>${escapeHtml(note)}</p></div>`);
  if(it.changedFrom){const from=lokiData.items.find(x=>String(x.id)===String(it.changedFrom));if(from)out.push(`<button type="button" class="loki-outcome loki-jump loki-from" data-loki-jump="${escapeHtml(from.id)}"><span>${zh?'原本的计划':'Originally planned'}</span><strong>${escapeHtml(lokiT(from))}</strong><small>›</small></button>`)}
  return out.join('');
}
function bindLokiClicks(){
  document.querySelectorAll('[data-loki]').forEach(el=>el.onclick=e=>{e.stopPropagation();openLokiDetails(el.dataset.loki)});
}
function renderLokiTodo(){
  const root=$('#lokiTodo');if(!root)return;
  if(!lokiActive()){root.innerHTML='';return}
  const today=fmtDateInput(new Date()),end=fmtDateInput(addDays(new Date(),7));
  const items=lokiData.items.filter(i=>!i.hidden&&i.date>=today&&i.date<=end).sort((a,b)=>String(a.date+(a.time||'99:99')).localeCompare(String(b.date+(b.time||'99:99'))));
  root.innerHTML=`<details class="todo-section loki-todo-section" open><summary><span class="todo-arrow">›</span><span class="todo-section-label">${escapeHtml(lokiName())} · next 7 days</span><span class="todo-section-count">${items.length}</span></summary><div class="todo-section-items">${items.length?items.map(it=>{const e=lokiEffective(it),label=LOKI_LABEL[e.status];return `<div class="todo-item loki-todo-item ${lokiClasses(it)}"${lokiStyle(it)}><button class="todo-title-btn" data-loki="${escapeHtml(it.id)}">${escapeHtml(lokiEmoji(it))} <span class="loki-title">${escapeHtml(lokiT(it))}</span><small>${escapeHtml(new Date(`${it.date}T12:00:00`).toLocaleDateString(uiLocale(),{month:'short',day:'numeric'}))}${lokiTimeText(it)?' · '+escapeHtml(lokiTimeText(it)):''}${label?' · '+label:''}</small></button></div>`}).join(''):'<div class="todo-empty">Nothing planned.</div>'}</div></details>`;
  bindLokiClicks();
}
function lokiColorVars(hex){
  const m=/^#([0-9a-f]{6})$/i.exec(String(hex||''))||/^#([0-9a-f]{6})$/i.exec('#8b7bd8'),n=parseInt(m[1],16),r=n>>16&255,g=n>>8&255,b=n&255;
  return {loki:`rgb(${r},${g},${b})`,bg:`rgba(${r},${g},${b},.16)`,ink:`rgb(${Math.round(r*.45+30*.55)},${Math.round(g*.45+30*.55)},${Math.round(b*.45+30*.55)})`,glass:`rgba(${r},${g},${b},.34)`,on:(0.299*r+0.587*g+0.114*b)>165?'#1d2230':'#ffffff'};
}
function applyLokiAppearance(){
  const v=lokiColorVars(lokiCfg.color||'#8b7bd8'),st=document.documentElement.style;
  st.setProperty('--loki',v.loki);st.setProperty('--loki-bg',v.bg);st.setProperty('--loki-ink',v.ink);st.setProperty('--loki-glass',v.glass);st.setProperty('--loki-on',v.on);
}
function lokiSignature(){return JSON.stringify([fmtDateInput(new Date()),lokiData.items.map(i=>[i.id,lokiEffective(i).status,i.date,i.time,i.title,i.desc,i.cid,i.hidden]),calendarDisplay.description,calendarDisplay.time,lokiCfg.emoji,lokiCfg.color,lokiData.name])}
function renderLoki(){lokiSig=lokiSignature();renderCalendar();renderLokiTodo()}
async function fetchLoki(){
  if(lokiApiMode()){Char.loadIntoLoki();renderLoki();updateLokiStatus();return}
  if(!lokiCfg.url||!lokiCfg.token){lokiData.error='';if(window.Char){lokiData.items=Char.extraItems();renderLoki()}return}
  try{
    const r=await fetch(`${lokiCfg.url.replace(/\/+$/,'')}/garden/feed?t=${encodeURIComponent(lokiCfg.token)}`,{cache:'no-store'});
    const o=await r.json().catch(()=>null);
    if(!r.ok||!o?.ok)throw new Error(o?.error||`HTTP ${r.status}`);
    lokiData={name:String(o.characterName||''),items:(Array.isArray(o.items)?o.items.filter(i=>i&&i.id&&/^\d{4}-\d{2}-\d{2}$/.test(i.date||'')):[]).map(i=>window.Char&&Char.cfg.mainShow===false?{...i,hidden:true}:i).concat(window.Char?Char.extraItems():[]),fetchedAt:Date.now(),error:''};
    try{localStorage.setItem(LOKI_CACHE_KEY,JSON.stringify({name:lokiData.name,items:lokiData.items,fetchedAt:lokiData.fetchedAt}))}catch{}
  }catch(e){lokiData.error=String(e?.message||e)}
  renderLoki();updateLokiStatus();
}
function updateLokiStatus(){
  const el=$('#lokiConnStatus');if(!el)return;
  if(lokiApiMode()){el.textContent='';return}
  if(!lokiCfg.url||!lokiCfg.token){el.textContent='Not connected.';return}
  el.textContent=lokiData.error?`Can’t reach Companion: ${lokiData.error}`:(lokiData.fetchedAt?`Connected · ${lokiData.items.length} items · updated ${new Date(lokiData.fetchedAt).toLocaleTimeString(uiLocale(),{hour:'numeric',minute:'2-digit'})}`:'Connecting…');
}
// ---- ☰ sidebar ----
function closeSidebar(){const r=$('#sidebarRoot');if(r){r.classList.add('hidden');r.setAttribute('aria-hidden','true')}}
function openSidebar(){
  const r=$('#sidebarRoot');if(!r)return;
  const link=lokiCfg.url&&lokiCfg.token?`${lokiCfg.url}/garden/feed?t=${lokiCfg.token}`:'';
  const zh=uiLanguage==='zh',nm=escapeHtml(lokiName());
  $('#sidebarBody').innerHTML=`<button id="sbReminders" class="soft-btn sidebar-item" type="button">⏰ Reminder settings</button>
  <button id="sbSync" class="soft-btn sidebar-item" type="button">🔄 ${zh?'立即同步':'Sync now'}</button>
  <button id="sbCharacter" class="soft-btn sidebar-item sidebar-character" type="button"><span>🤖 ${zh?'角色与 API':'Character & API'}</span><small>${window.Char&&Char.mode()?(Char.mode()==='uranus'?(zh?'已连 Uranus':'Uranus'):(zh?'自己的 API':'Own API')):(zh?'未设置':'Not set')}</small></button>
  <details class="sidebar-section sidebar-fold" id="charAppearance"><summary class="section-label">${zh?`${nm} 外观`:`${nm.toUpperCase()} APPEARANCE`}</summary>
    <div class="sidebar-row"><label for="lokiColor">Color</label><input id="lokiColor" type="color" value="${escapeHtml(/^#[0-9a-f]{6}$/i.test(lokiCfg.color)?lokiCfg.color:'#8b7bd8')}"></div>
    <div class="sidebar-row"><label for="lokiEmoji">Emoji</label><input id="lokiEmoji" type="text" maxlength="8" value="${escapeHtml(lokiCfg.emoji||'')}" placeholder="✨"></div>
    <div class="sidebar-preview"><span class="event-chip loki-chip loki-item loki-planned" style="pointer-events:none">${lokiBadge()}<span class="event-main-line"><span class="task-icon emoji" id="lokiPreviewEmoji">${escapeHtml(lokiCfg.emoji||'✨')}</span><span>Sample plan</span></span></span></div>
    <div class="sidebar-help">${zh?`Garden 里所有 ${nm} 的日程都用这个样式，状态不会改变颜色。`:`Used for every ${nm} item in Garden. Status never changes the color.`}</div>
  </details>`;
  r.classList.remove('hidden');r.setAttribute('aria-hidden','false');
  $('#sbReminders').onclick=()=>{closeSidebar();const root=$('#authRoot');root.classList.remove('hidden');root.setAttribute('aria-hidden','false');openReminderSettings()};
  $('#sbSync').onclick=async()=>{
    if(!supabaseClient||!currentCloudUser){toast(zh?'先登录账号才能同步。':'Sign in to sync.');return}
    const b=$('#sbSync');b.disabled=true;b.textContent=zh?'🔄 同步中…':'🔄 Syncing…';
    try{await pollCloudState(true);await uploadGardenState();toast(zh?'已同步。':'Synced.')}
    catch(e){console.error(e);toast(zh?'同步失败，请稍后再试。':'Sync failed. Try again later.')}
    finally{b.disabled=false;b.textContent=zh?'🔄 立即同步':'🔄 Sync now'}
  };
  $('#sbCharacter').onclick=()=>{closeSidebar();withChar(C=>C.openSettings())};
  const color=$('#lokiColor'),emoji=$('#lokiEmoji');
  color.oninput=()=>{lokiCfg.color=color.value;saveLokiCfg();applyLokiAppearance();queueCloudSync();renderLoki()};
  emoji.oninput=()=>{lokiCfg.emoji=emoji.value.trim().slice(0,8);saveLokiCfg();$('#lokiPreviewEmoji').textContent=lokiCfg.emoji||'✨';queueCloudSync();renderLoki()};
  updateLokiStatus();
}
// Garden → Companion: read-only snapshot of the user's own DDL tasks (lets Loki *see* them; never edited or written back)
let ddlPushSig='',ddlPushAt=0,ddlPushTimer=null;
async function pushDdlSnapshot(force){
  if(!lokiCfg.url||!lokiCfg.token)return;
  const list=tasks.filter(t=>!t.quick&&t.date).map(t=>({id:t.id,title:t.title||'',course:t.course||'',date:t.date,time:t.time||'',startTime:t.startTime||'',endTime:t.endTime||'',eventType:t.eventType||'due',done:!!t.done,notes:(t.notes||'').slice(0,200)}));
  const sig=JSON.stringify(list);
  if(!force&&sig===ddlPushSig&&Date.now()-ddlPushAt<30*60000)return;
  try{
    const r=await fetch(`${lokiCfg.url.replace(/\/+$/,'')}/garden/ingest?t=${encodeURIComponent(lokiCfg.token)}`,{method:'POST',headers:{'content-type':'text/plain'},body:JSON.stringify({tasks:list})});
    if(r.ok){ddlPushSig=sig;ddlPushAt=Date.now()}
  }catch{}
}
function scheduleDdlPush(){clearTimeout(ddlPushTimer);ddlPushTimer=setTimeout(()=>pushDdlSnapshot().catch(()=>{}),4000)}
(function initLoki(){
  applyLokiAppearance();
  const b=$('#sidebarBtn');if(b)b.onclick=openSidebar;
  const sc=$('#sidebarScrim');if(sc)sc.onclick=closeSidebar;
  const cl=$('#sidebarClose');if(cl)cl.onclick=closeSidebar;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar()});
  const _renderAll=renderAll;renderAll=function(){_renderAll();renderLokiTodo();scheduleDdlPush()};
  const _renderCalendar=renderCalendar;renderCalendar=function(){_renderCalendar();bindLokiClicks()};
  setInterval(()=>{try{if(lokiSignature()!==lokiSig)renderLoki()}catch{}},30000);
  setInterval(()=>{if(!document.hidden)fetchLoki().catch(()=>{})},45000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)fetchLoki().catch(()=>{})});
  setTimeout(()=>fetchLoki().catch(()=>{}),600);
})();

(async()=>{
  try{initLanguage()}catch(err){console.error('Language initialization failed:',err)}
  try{initTheme()}catch(err){console.error('Theme initialization failed:',err)}
  try{initNotifications()}catch(err){console.error('Notification initialization failed:',err)}
  try{initPetalRain()}catch(err){console.error('Ambient effect initialization failed:',err)}
  try{
    await openDB();
    await refresh();
    try{await initSupabaseAuth()}catch(err){console.error('Account initialization failed:',err)}
  }catch(err){
    console.error('Task database initialization failed:',err);
    toast('Could not load tasks. Your saved data has not been cleared.');
  }
  setInterval(()=>{try{renderHeader();renderTodo();renderWarnings();maybePromptEndedEvent()}catch{}},1000);
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
})();
