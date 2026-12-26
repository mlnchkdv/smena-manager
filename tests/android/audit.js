// Standalone integration runner. Never connects a real Google account or production storage.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { OAuth2Client } from 'google-auth-library';
import { _android, chromium } from 'playwright';
import { preview } from 'vite';
import { isolatedApiEnvironment } from '../e2e/environment.js';

const desktop = process.argv.includes('--desktop');
const pkg = 'team.smena.app.sandbox';
const origin = 'http://127.0.0.1:5187';
const dir = resolve('.data/e2e/android-' + randomUUID());
const credential = randomUUID();
const audience = 'sandbox.apps.googleusercontent.com';
Object.assign(process.env, isolatedApiEnvironment, {
  NODE_ENV: 'test',
  SMENA_API_PORT: '3187',
  GOOGLE_CLIENT_ID: audience,
  GOOGLE_LOCALHOST_ENABLED: 'true',
  ACCESS_ID_LOGIN_ENABLED: 'false',
  DATABASE_PATH: dir + '/workspace.json',
  UPLOADS_PATH: dir + '/uploads',
  BACKUPS_PATH: dir + '/backups',
});
OAuth2Client.prototype.verifyIdToken = async request => {
  assert.deepEqual(request, { idToken: credential, audience });
  return { getPayload: () => ({ email: 'e2e@example.test', email_verified: true }) };
};
const { app } = await import('../../src/server/app.js');
const { initWorkspaceStore } = await import('../../src/server/workspace-store.js');
await initWorkspaceStore();
const api = app.listen(3187, '127.0.0.1');
await once(api, 'listening');
const web = await preview({ preview: { host: '127.0.0.1', port: 5187, strictPort: true } });
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', timeout: 30000 }).trim();
let browser, device, page;
const errors = [];
async function open(launch = ['-a', 'team.smena.app.files']) {
  if (desktop) {
    browser ??= await chromium.launch();
    page ??= await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    await page.goto(origin + '/#files');
  } else {
    assert.equal(adb('shell', 'getprop', 'ro.kernel.qemu'), '1');
    adb('reverse', 'tcp:5187', 'tcp:5187');
    adb('shell', 'am', 'force-stop', pkg);
    adb('shell', 'am', 'start', '-W', '-n', pkg + '/team.smena.app.MainActivity', ...launch);
    [device] = await _android.devices();
    if (!launch.length) {
      // The workflow ships adb/UI Automator, not the optional Playwright Android driver.
      let bounds,
        xml = '';
      for (let attempt = 0; attempt < 4 && !bounds; attempt++) {
        const path = '/sdcard/journal-' + attempt + '.xml';
        const result = adb('shell', 'uiautomator', 'dump', path);
        if (result.includes('dumped')) {
          xml = adb('exec-out', 'cat', path);
          const node = xml.match(/<node\b[^>]*resource-id="[^"]*\/pinned_journal"[^>]*>/)?.[0];
          bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
        }
        if (!bounds) await delay(350);
      }
      if (!bounds) console.log('Launcher IDs', xml.match(/resource-id="[^"]+"/g));
      assert.ok(bounds, 'Pinned journal should survive a cold start');
      const [, left, top, right, bottom] = bounds.map(Number);
      adb('shell', 'input', 'tap', String((left + right) >> 1), String((top + bottom) >> 1));
    }
    const view = await device.webView({ pkg }, { timeout: 20000 });
    page = await view.page();
    await page.waitForURL(origin + '/**', { timeout: 20000 });
  }
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => {
    if (r.status() >= 500) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
}
async function login() {
  await page.addInitScript(base => {
    if (location.origin === base && window === top)
      window.SmenaGoogle = {
        postMessage(msg) {
          if (msg === 'sign-in') this.requested = true;
        },
      };
  }, origin);
  // Simulate an interrupted shutdown that left a local marker but no server cookie.
  await page.evaluate(() => localStorage.setItem('smena.session.v1', 'cookie'));
  await page.reload();
  const button = page.locator('#google-signin button');
  await button.waitFor();
  assert.equal(await page.locator('#l-access').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('smena.session.v1')), null);
  for (const [value, status] of [
    ['', 0],
    ['expired', 401],
    [credential, 200],
  ]) {
    await button.click();
    assert.ok(await button.isDisabled());
    const response = status && page.waitForResponse(origin + '/api/auth/google');
    await page.evaluate(value => {
      const channel = window.SmenaGoogle;
      if (!channel.requested) throw Error('Account selection was not requested');
      channel.requested = false;
      channel.onmessage({ data: value });
    }, value);
    if (status) assert.equal((await response).status(), status);
    if (status === 401) await page.locator('[role="alert"],.alert.danger').first().waitFor();
  }
  console.log('Mock account picker: cancel, 401, retry, server session OK');
  await page.locator('#o-ws').fill('E2E Team');
  await page.locator('#o-url').fill('e2e-team');
  await page.locator('#onb-next').click();
  await page.locator('#onb-next').click();
  await page.locator('#o-proj').fill('3DGS');
  await page.locator('#onb-next').click();
  await page.locator('[data-a="onbNext"][data-skip="1"]').click();
  await page.locator('[data-a="onbFinish"]').click();
  await saved();
  return await page.evaluate(async () => {
    const { data } = await (await fetch('/api/workspace')).json();
    const id = data.projects[0].id;
    const enabled = await fetch('/api/research/projects/' + id + '/commands', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: crypto.randomUUID(), action: 'enable', enabled: true }),
    });
    if (!enabled.ok) throw Error('Research setup ' + enabled.status);
    return id;
  });
}
async function saved() {
  await delay(800);
  await page.locator('#sync-indicator[data-state="saved"]').waitFor({ state: 'attached' });
}
import {writeFileSync,appendFileSync,readFileSync} from 'node:fs';
const out='android/build/';
async function seed(id) {
 const makeRequest = method => async (url, opts={})=>{
   const multipart=opts.multipart
   const response=await page.evaluate(async({url,method,data,upload})=>{
     let body,headers={};
     if(upload){
       body=new FormData();
       body.append('file',new File([upload.text],upload.name,{type:upload.mime}));
       body.append('revision',upload.revision);body.append('project',upload.project)
     }else if(data){headers['Content-Type']='application/json';body=JSON.stringify(data)}
     const r=await fetch(url,{method,headers,body});
     return {status:r.status,text:await r.text()}
   },{url,method,data:opts.data,upload:multipart?{text:multipart.file.buffer.toString(),mime:multipart.file.mimeType,name:multipart.file.name,revision:multipart.revision,project:multipart.project}:null})
   return {ok:()=>response.status>=200&&response.status<300,status:()=>response.status,json:()=>JSON.parse(response.text)}
 }
 const req={get:makeRequest('GET'),post:makeRequest('POST'),put:makeRequest('PUT')}
 const now=Date.now();
 for (const [name,text,mime] of [['3DGS - Сравнение траекторий и качества обучения камер на длинном маршруте.html','<h1>3DGS</h1><p>Document</p>'.repeat(35),'text/html'],['notes.txt','Example','text/plain']]){
 const initial=(await (await req.get(origin+'/api/workspace')).json()).data;
 const r=await req.post(origin+'/api/files/upload',{multipart:{file:{name,mimeType:mime,buffer:Buffer.from(text)},revision:String(initial.revision),project:id}});assert.equal(r.status(),201)}
 const data=(await (await req.get(origin+'/api/workspace')).json()).data;
 data.tasks=Array.from({length:12},(_,i)=>({id:'sprint'+i,title:['Проверить точки съёмки и уточнить маршрут экспедиции с командой','Calibrate cameras and prepare a revised simulation','Compare output','Сводка и смета'][i%4]+' #'+(i+1),status:['todo','progress','todo','done'][i%4],priority:i%2?'none':'high',assignee:data.me,project:id,order:i+1,labels:[],subtasks:[],attachments:[],deps:[],desc:'Demo',created:now,updated:now,due:new Date(now+(i-4)*864e5).toISOString().slice(0,10)}))
 data.whiteboards.push({id:'board1',name:'3DGS • Протоколы и схемы установки оборудования',by:data.me,at:new Date().toISOString(),project:id,archived:false,desc:'',whiteboard:{version:1,nodes:[{id:'card',type:'text',x:0,y:0,width:240,height:160,color:'neutral',title:'Camera A',text:'Overview'}],edges:[]}})
 let r=await req.put(origin+'/api/workspace',{data:{revision:data.revision,data}});assert.equal(r.status(),200)
 for(const kind of ['knowledge','bookmarks']){
 const url=origin+'/api/workspace-documents/'+kind,doc=(await(await req.get(url)).json()).data
 for(let i=1;i<=5;i++){
 const fields={id:kind+i,title:(i%2?'Карта эксперимента — согласование и обсуждение результатов тестового прогона':'Spatial graphs')+' '+i,tags:['3DGS'],by:data.me,at:new Date().toISOString()}
 if(kind==='knowledge')doc.knowledgeNotes.push({...fields,formatted_markdown:'# Старт\n\n'+('Оборудование и маршруты. Test run.\n\n').repeat(24)})
 else doc.links.push({...fields,url:'https://example.com/3dgs/'+i})
 }
 assert.ok((await req.put(url,{data:{revision:doc.revision,data:doc}})).ok())}
 const record=randomUUID()
 r=await req.post(origin+'/api/research/projects/'+id+'/commands',{data:{operationId:randomUUID(),action:'create',id:record,record:{kind:'experiment',title:'3DGS · Проверка качества восстановления геометрии',body:'Synthetic data',data:{hypothesis:'Improve quality'}}}})
 assert.ok(r.ok());return record
}
async function scan(p,lang,width,height,route,tag){
 await p.goto(origin+'/e2e-team/'+route,{waitUntil:'domcontentloaded'})
 await p.waitForFunction(()=>{let c=document.querySelector('#main-content');return c?.innerText.trim().length>1 && !c.querySelector(':scope > [aria-busy=true]')},null,{timeout:20000})
 await p.waitForTimeout(420)
 const info=await p.evaluate(()=>{
 const c=document.querySelector('#main-content')
 const fmt=el=>(el.getAttribute('aria-label')||el.innerText||el.title||el.placeholder||el.dataset.a||el.className.toString()).trim().slice(0,52)
 const visible=el=>{const b=el.getBoundingClientRect();return b.width&&b.height&&b.bottom>0&&b.top<innerHeight&&b.right>0&&b.left<innerWidth&&getComputedStyle(el).visibility!=='hidden'&&(el.checkVisibility?.()??true)}
 const controls=[...c.querySelectorAll('button,a,input,select,summary,[role=button]')].filter(visible)
 let tiny=[],clip=[],unlabeled=[],miss=[];
 for(const a of controls){
 let b=a.getBoundingClientRect(),size=Math.round(b.width)+'×'+Math.round(b.height),name=fmt(a)
 if(!a.closest('label')&& Math.min(b.width,b.height)<36)tiny.push([name,size])
 if(a.tagName==='BUTTON'&&!a.getAttribute('aria-label')&&!a.innerText.trim()&&!a.title&&!a.getAttribute('aria-labelledby'))unlabeled.push(a.dataset.a||a.className)
 const hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)
 if(hit&&!a.contains(hit)&&!a.disabled&&!hit.contains(a)&&!a.closest('label')&&getComputedStyle(a).pointerEvents!=='none')miss.push([name,fmt(hit),Math.round(b.y)])
 }
 for(const a of c.querySelectorAll('button, h1,h2,summary,.btn,.trunc,label,span,a')){
 if(!visible(a)||!a.innerText.trim()||a.clientWidth<=1||a.scrollWidth<=a.clientWidth+3||getComputedStyle(a).overflowX==='visible')continue;
 clip.push([fmt(a),a.clientWidth,a.scrollWidth])
 }
 const surface=[...document.querySelectorAll('.modal,.drawer,.knowledge-drawer')].filter(visible).at(-1)||c
const txt=surface.innerText.slice(0,2600)
const rect=el=>{const b=el.getBoundingClientRect();return [Math.floor(b.x),Math.floor(b.y),Math.round(b.width),Math.round(b.height)]}
const ctrl=[...surface.querySelectorAll('button,a,summary,input,select,textarea,[role=button]')].filter(visible).map(n=>[fmt(n),n.dataset.a||n.dataset.in||n.tagName,...rect(n),n.disabled||false])
const nested=[...surface.querySelectorAll('div,article,ul,form,section,details,nav,header,footer,main')].filter(n=>visible(n)&&n.clientWidth>0&&n.scrollWidth>n.clientWidth+4).map(n=>[n.className.toString().slice(0,60),n.clientWidth,n.scrollWidth,getComputedStyle(n).overflowX])
const textSmall=[...surface.querySelectorAll('p,span,button,a,small,label,h1,h2')].filter(n=>visible(n)&&n.innerText.trim()&&parseFloat(getComputedStyle(n).fontSize)<12).map(n=>[fmt(n),getComputedStyle(n).fontSize]).slice(0,18)
return {vw:innerWidth,vh:innerHeight,txt,ctrl,nested,textSmall,url:location.pathname,lang:document.documentElement.lang,key:c.dataset.keep,overflow:document.documentElement.scrollWidth-innerWidth,err:c.querySelectorAll('.fullstate .err,.fullstate .code').length,tiny,clip,miss,unlabeled,content:c.innerText.slice(0,1100),height:c.clientHeight,scroll:c.scrollHeight}
 })
 const name='ui-'+lang+'-'+width+'-'+tag;
 await p.screenshot({path:out+name+'.png',timeout:12000})
 appendFileSync(out+'ui.ndjson',JSON.stringify({name,route,...info})+'\n')
}

try{
 await open();const id=await login(); await saved();const record=await seed(id)
 const cases=['home','inbox','mytasks','favorites','notifications','search','overview','projects','files','tasks','calendar','timeline','knowledge','bookmarks','whiteboards','graph','members','teams','activity','settings','archive','whiteboard/board1','note/knowledge1','task/sprint0',...['board','overview','list','table','calendar','timeline','files','research','activity','research/'+record].map(t=>'project/'+id+'/'+t),...['profile','appearance','language','datetime','preferences','shortcuts','workspace','members','teams','projects','permissions','integrations','data-transfer','notif-mentions','notif-assign','notif-email','notif-push','notif-delivery','security','help'].map(k=>'settings/'+k)];
writeFileSync(out+'back.log','')
const emit=(...facts)=>{appendFileSync(out+'back.log',JSON.stringify(facts)+'\n');console.log(...facts)}
const lang=process.env.QA_LANG||'ru'
await page.goto(origin+'/e2e-team/settings/language')
await page.locator('select[data-k="lang"]').selectOption(lang==='ru'?'Русский':'English (US)')
await saved()
const go=async route=>{await page.goto(origin+'/e2e-team/'+route);await page.locator('#main-content').waitFor();await delay(700)}
for(const [w,h] of [[320,640],[390,844],[768,1024],[844,390]]){
adb('shell','wm','size',w+'x'+h)
await page.waitForFunction(w=>innerWidth===w,w,{timeout:15000})
const pfx=lang+'-'+w+'-'
const shot=async label=>{await delay(450);await page.screenshot({path:out+pfx+label+'.png',timeout:7000})}
const isKeyboard=()=>/mInputShown=true/.test(adb('shell','dumpsys','input_method'))
const press=async()=>{adb('shell','input','keyevent','BACK');await delay(900)}
const by=a=>page.locator('[data-a='+a+']:visible').first()


const run=async(r,tag,fn)=>{
 try{await go('home');await go(r);page.setDefaultTimeout(5800)
 const snap=async label=>{
 await delay(500)
 const d=await page.evaluate(()=>{
 const e=document.activeElement,b=e.getBoundingClientRect(),m=document.querySelector('[role=dialog],.modal')
 const q=s=>document.querySelector(s)?.value
 const rect=s=>{const el=document.querySelector(s); if(!el)return; const v=el.getBoundingClientRect();return [Math.round(v.top),Math.round(v.bottom),Math.round(el.scrollTop)]}
 return {fields:[...document.querySelectorAll('input,textarea')].filter(k=>k.offsetWidth&&k.value&&k.value!=='on').slice(0,12).map(k=>[k.id,k.value.slice(0,70)]),text:(m||document.querySelector('#main-content'))?.innerText.slice(0,560),url:location.pathname,lang:document.documentElement.lang,w:innerWidth,h:innerHeight,focus:e.id||e.dataset?.a||e.tagName,top:Math.round(b.top),bot:Math.round(b.bottom),modal:m?.innerText.slice(0,55),q:q('#workspace-file-q')||q('#research-query')||q('#settings-find-mobile')||q('#composer-in')||q('#bookmark-url'),main:rect('#main-content'),frame:rect('iframe'),nav:rect('.bottomnav'),card:rect('.whiteboard-card'),tools:rect('.whiteboard-navigation'),has:document.querySelector('.project-whiteboard')?.dataset.hasSelection,action:rect('[data-a=researchSave]'),first:document.querySelector('#main-content')?.innerText.slice(0,90)}
 })
 emit(pfx+tag+label,isKeyboard(),d);await shot(tag+label)
 }
 await fn(snap)
 }catch(e){emit(pfx+tag,'problem',e.message.slice(0,120));if(page.isClosed()){await device.close();await open()}}
}
const input=async(sel,value)=>{const a=page.locator(sel).first();await a.click();await a.fill(value);await delay(750)}
const hide=async()=>{if(isKeyboard())await press()}

await run('mytasks','create',async snap=>{await by('newTask').click();await input('.modal input:visible','Meeting 240-'+w);await snap('type');await hide();await snap('hide');await press();await snap('back');if(await by('newTask').count()){await by('newTask').click();await snap('again');await hide()}})
await run('files','select',async snap=>{await input('#workspace-file-q','3DGS');await hide();await by('startFileSelection').click();await snap('mode');await press();await snap('back');await press();await snap('again')})
await run('knowledge','folders',async snap=>{const b=page.locator('.knowledge-content .knowledge-mobile-folder-button:visible').first();if(await b.count()){await b.click();await snap('open');await press();await snap('back')}})
await run('bookmarks','library',async snap=>{await by('viewBookmarkPage').click();await snap('preview');await press();await snap('back')})
await run('bookmarks','bookmark',async snap=>{
 await by('newBookmark').click();await input('#bookmark-url','https://example.test/2026/long/sample');await snap('ime');await hide();await snap('filled');await press();await snap('back');if(await by('newBookmark').count()){await by('newBookmark').click();await snap('again')}
})
await run('bookmarks','bulk',async snap=>{await by('startBookmarkSelection').click();await by('toggleSelectedBookmark').click();await snap('one');await press();await snap('back')})
await run('note/knowledge1','note',async snap=>{await by('editKnowledgeNote').click()
 const field=page.locator('#knowledge-body');await field.click();await page.keyboard.press('End');await page.keyboard.type(' ENTRY240');await delay(1000);await snap('edit');await hide();await snap('hide');await press();await snap('back')
 await go('note/knowledge1');await snap('loaded');emit(pfx+'saved-note',await page.locator('body').innerText().then(s=>s.includes('ENTRY240')))})
await run('project/'+id+'/board','board',async snap=>{await by('startComposer').click();await input('#composer-in','draft');await snap('edit');await hide();await press();await snap('back');await by('startComposer').click();await snap('again');await hide()})
await run('project/'+id+'/research','research',async snap=>{await input('#research-query','3DGS');await page.keyboard.press('Enter');await delay(900);await snap('res');await hide();await by('researchOpen').click();await snap('entry');await press();await snap('back');await by('researchNew').click();await snap('new');await by('researchSave').click();await snap('save')})
await run('settings/profile','settings',async snap=>{await by('toggleSettingsSearch').click()
 await input('#settings-find-mobile',lang==='en'?'notif':'уведом');await snap('ime');await by('findSetting').click();await hide();await snap('open');await press();await snap('back')})

await run('files','reader',async snap=>{
 await input('#workspace-file-q','3DGS');await hide()
 const file=page.locator('[data-a=previewFile]').filter({hasText:'3DGS'}).first();await file.click()
 await page.locator('[data-html-preview-frame]').waitFor();await delay(850);await snap('safe')
 await page.locator('#mt-filePreview').click();await snap('title')
 await by('toggleHtmlInteraction').click();await snap('confirm');await page.locator('.modal-f .btn-primary:visible').last().click();await delay(750);await snap('switch');await press();await snap('back')})
}
}finally{await device?.close();web.httpServer.close();api.close()}
