import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto,createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {seal} from '../scripts/crypto.mjs';
const team='a'.repeat(43);
const app=value=>({daily_new:{'2026-12-01':{Bank:value}},dau:{},monthly_new:{},mau:{}});
const status={state:'complete',dailyThrough:'2026-12-01',lastSuccess:new Date().toISOString(),changed:true};
const catalog=seal(gzipSync(JSON.stringify({xhs:{},library:{},notes:{}})),team,'hkbeat-catalog-v1/');
function publication(value=1,catalogValue){
  const data={
    'app.enc':seal(Buffer.from(JSON.stringify(app(value))),team,'moonfox-team-v1/'),
    'catalog.enc':catalogValue?seal(gzipSync(JSON.stringify(catalogValue)),team,'hkbeat-catalog-v1/'):catalog,
    'status.json':JSON.stringify(status)
  };
  const hashes=Object.fromEntries(Object.entries(data).map(([name,value])=>[name,createHash('sha256').update(value).digest('hex')]));
  return {data,manifest:{hashes,generation:String(value)}};
}
async function browser(){
  let published=publication(),interval,fail=false,reloads=0;
  const elements=new Map(),events=[],listeners={};
  const element=id=>{
    if(!elements.has(id))elements.set(id,{hidden:false,textContent:'',dataset:{},classList:{toggle(){}},setAttribute(){},addEventListener(){}});
    return elements.get(id);
  };
  const document={visibilityState:'visible',getElementById:element,addEventListener:(name,fn)=>listeners[name]=fn,dispatchEvent:event=>events.push(event)};
  const window={STATION_SCRIPTS:[],addEventListener(){},fetch:async url=>{
    if(fail)throw Error('Offline');
    const file=new URL(url).pathname.split('/').at(-1);
    return new Response(file==='manifest.json'?JSON.stringify(published.manifest):published.data[file]);
  }};
  const context=vm.createContext({window,document,location:{href:'https://example.test/marketobserver/#moonfox?team='+team,hash:'#moonfox?team='+team,reload:()=>reloads++},history:{replaceState(){}},sessionStorage:{setItem(){},getItem(){return team;}},crypto:webcrypto,URL,URLSearchParams,TextEncoder,TextDecoder,Response,Blob,DecompressionStream,Uint8Array,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},setInterval:fn=>interval=fn});
  vm.runInContext(readFileSync(new URL('../site/bootstrap.js',import.meta.url),'utf8'),context);
  for(let i=0;i<200&&!interval;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(interval,'Dashboard unlocked and installed refresh timer');
  return {element,events,listeners,document,tick:()=>interval(),refresh:()=>element('cloud-refresh').onclick(),publish:value=>published=value,offline:value=>fail=value,reloads:()=>reloads};
}
test('published App changes decrypt and update in place; status-only updates do not reload',async()=>{
  const browserState=await browser();
  browserState.publish(publication(2));
  await browserState.tick();
  assert.equal(browserState.events.length,1);
  assert.equal(browserState.events[0].type,'moonfox-data-updated');
  assert.equal(browserState.events[0].detail.daily_new['2026-12-01'].Bank,2);
  // Keep the exact App ciphertext so this is only a status publication.
  const stable=publication(3);browserState.publish(stable);await browserState.refresh();
  stable.data['status.json']=JSON.stringify({...status,changed:false,lastSuccess:'2026-12-03T02:00:00Z'});
  stable.manifest.hashes['status.json']=createHash('sha256').update(stable.data['status.json']).digest('hex');
  browserState.publish(stable);await browserState.refresh();
  assert.equal(browserState.events.length,2);
  assert.match(browserState.element('cloud-status').textContent,/本次检查未返回新增数据/);
  assert.equal(browserState.reloads(),0);
});
test('failed reads or mismatched publication preserve the loaded data and retry later',async()=>{
  const b=await browser();b.offline(true);await b.refresh();
  assert.equal(b.events.length,0);assert.match(b.element('cloud-refresh-note').textContent,/保留当前资料/);
  b.offline(false);const next=publication(2),hash=next.manifest.hashes['app.enc'];next.manifest.hashes['app.enc']='0'.repeat(64);
  b.publish(next);await b.refresh();assert.equal(b.events.length,0);
  next.manifest.hashes['app.enc']=hash;await b.refresh();assert.equal(b.events.length,1);
  assert.equal(b.element('station-shell').hidden,false);
});
test('catalog changes prompt reload while App changes continue to update automatically',async()=>{
  const b=await browser();b.publish(publication(2,{xhs:{changed:true},library:{},notes:{}}));
  await b.refresh();assert.equal(b.events.length,1);assert.equal(b.reloads(),0);
  assert.match(b.element('cloud-refresh').textContent,/小红书资料有更新/);
  await b.refresh();assert.equal(b.reloads(),1);
});
test('an older initial App read cannot overwrite a newly published snapshot or reset filters',async()=>{
  let resolveRead;const pending=new Promise(resolve=>resolveRead=resolve);
  let renders=0;
  const query=new URLSearchParams('appMetric=dau&appPeriod=week&weekEnd=0&bank=Bank&team='+team);
  const context=vm.createContext({document:{addEventListener(){}},params:query,URLSearchParams,page:'moonfox',renderControls:()=>renders++,renderResults:()=>renders++,pending});
  vm.runInContext(readFileSync(new URL('../site/assets/institution-v3/moonfox.js',import.meta.url),'utf8'),context);
  vm.runInContext('moonPending=pending.then(()=>{moonSnapshot={old:true};});',context);
  const update=vm.runInContext('applyMoonSnapshot({newData:true})',context);
  resolveRead();await update;
  assert.equal(vm.runInContext('moonSnapshot.newData',context),true);
  assert.equal(query.get('weekEnd'),'0');assert.equal(query.get('bank'),'Bank');assert.equal(renders,2);
});
