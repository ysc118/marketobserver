/* Team data stays encrypted on GitHub and is unlocked only in the reader's browser. */
(() => {
  const originalFetch=window.fetch.bind(window),base=new URL('./',location.href);
  let snapshot,team='',manifest,started=false,currentStatus,checking=false,needsReload=false;
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const valid=value=>/^[A-Za-z0-9_-]{43}$/.test(value||'');
  const readTeam=()=>{
    const incoming=new URLSearchParams(location.hash.split('?')[1]||'').get('team');
    if(incoming!==null)return incoming;
    try{return sessionStorage.getItem('moonfox.team')||'';}catch{return '';}
  };
  async function asset(name,hash){
    const url=new URL(name,base);if(hash)url.searchParams.set('v',hash);
    const result=await originalFetch(url,{cache:'no-store',redirect:'error'});
    if(!result.ok)throw Error('资料未能读取，请稍后刷新。');
    return result;
  }
  async function decrypt(bytes,domain){
    const hash=await crypto.subtle.digest('SHA-256',encoder.encode(domain+team));
    const key=await crypto.subtle.importKey('raw',hash,'AES-GCM',false,['decrypt']);
    return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12));
  }
  const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
  window.stationFetch=async(input,options={})=>{
    if(!snapshot)throw Error('请先使用团队链接打开资料。');
    if(options.method&&options.method!=='GET')return new Response('',{status:405});
    const route=String(input);
    if(route==='/api/xhs')return json(snapshot.xhs);
    if(route==='/api/team-library')return json(snapshot.library);
    if(route==='/api/team-library/lingxi-data')return json(snapshot.lingxi);
    if(route==='/api/app-snapshot')return asset('data/app.enc',manifest.hashes['app.enc']);
    if(route.startsWith('/api/team-notes/')){
      const week=route.slice('/api/team-notes/'.length);
      return snapshot.notes[week]?json(snapshot.notes[week]):new Response('',{status:404});
    }
    const pdf=route.match(/^\/api\/team-library\/(weekly|lingxi)\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/);
    if(pdf){
      const record=snapshot.library.files.find(row=>row.kind===pdf[1]&&row.start===pdf[2]&&row.end===pdf[3]);
      if(!record)return new Response('',{status:404});
      const response=await asset('data/pdf/'+pdf.slice(1).join('_')+'.enc');
      return new Response(await response.arrayBuffer(),{headers:{'Content-Type':'application/vnd.market.team-pdf'}});
    }
    return new Response('',{status:404});
  };
  function gate(message,needsLink=true){
    document.getElementById('station-gate').hidden=false;
    document.getElementById('station-shell').hidden=true;
    document.getElementById('station-gate').setAttribute('aria-busy',String(!needsLink));
    document.getElementById('gate-form').hidden=!needsLink;
    document.getElementById('gate-help').hidden=!needsLink;
    document.getElementById('gate-message').textContent=message;
  }
  function showStatus(status){
    const element=document.getElementById('cloud-status');
    const time=value=>value?new Date(value).toLocaleString('zh-HK',{timeZone:'Asia/Hong_Kong',hour12:false}):'尚无记录';
    const lastSuccess=Date.parse(status.lastSuccess||'');
    const delayed=status.state==='complete'&&Number.isFinite(lastSuccess)&&Date.now()-lastSuccess>2*60*60*1000;
    const result=status.state==='complete'
      ?(status.changed===false?'本次检查未返回新增数据。':'已保存本次 API 返回的数据。')
      :(status.message||'当前为迁移归档数据，自动更新待启用。');
    element.textContent='日新增最新日期：'+(status.latestDates?.daily_new||status.dailyThrough||'—')+' · DAU 最新日期：'+(status.latestDates?.dau||status.dailyThrough||'—')+'；全部 App 同日齐全至 '+(status.dailyThrough||'—')+'。最近 API 成功检查：'+time(status.lastSuccess)+'（香港时间）。'+result+
      (delayed?'距离上次检查已超过 2 小时，自动任务尚未按计划完成下一次检查。':'')+
      '云端计划约每小时取数，可能延迟；网页每分钟读取已发布更新。需要立即取数，请用「手动检查月狐」在 GitHub 点击 Run workflow。';
    element.dataset.state=delayed?'delayed':status.state;

  }
  async function refreshPublished(manual=false){
    if(checking)return;
    checking=true;
    const button=document.getElementById('cloud-refresh'),note=document.getElementById('cloud-refresh-note');
    if(manual){button.disabled=true;note.textContent='正在检查已发布数据…';}
    try{
      const next=await (await asset('data/manifest.json')).json();
      if(!next.hashes?.['app.enc']||!next.hashes?.['status.json'])throw Error('Missing manifest');
      const status=await (await asset('data/status.json',next.hashes['status.json'])).json();
      const changed=next.hashes['app.enc']!==manifest.hashes['app.enc'];
      let fresh;
      if(changed){
        const bytes=new Uint8Array(await (await asset('data/app.enc',next.hashes['app.enc'])).arrayBuffer());
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
        if(digest!==next.hashes['app.enc'])throw Error('Publication not ready');
        fresh=JSON.parse(decoder.decode(await decrypt(bytes,'moonfox-team-v1/')));
      }
      needsReload=next.hashes['catalog.enc']!==manifest.hashes['catalog.enc'];
      // Keep the loaded catalog hash until the user chooses to reload reports.
      manifest={...next,hashes:{...next.hashes,'catalog.enc':manifest.hashes['catalog.enc']}};
      currentStatus=status;
      if(changed)document.dispatchEvent(new CustomEvent('moonfox-data-updated',{detail:fresh}));
      showStatus(currentStatus);
      button.textContent=needsReload?'小红书资料有更新，点击载入':'刷新已发布数据';
      button.classList.toggle('new-data',needsReload);
      note.textContent=needsReload?'App 数据已自动同步；点击按钮载入新发布的小红书资料。':changed?'已自动载入最新 App 数据，当前筛选保持不变。':manual?'已检查发布版本。此按钮读取云端资料，不会触发月狐取数。':'';
    }catch{note.textContent='暂时无法检查更新，已保留当前资料，请稍后重试。';}
    finally{checking=false;button.disabled=false;}
  }
  async function start(){
    const candidate=readTeam();
    if(!valid(candidate)){gate('请使用收到的完整团队链接打开，无需登录 GitHub 或 ChatGPT。');return;}
    if(started)return;
    team=candidate;
    try{
      gate('正在加载资料，请稍候…',false);
      manifest=await (await asset('data/manifest.json')).json();
      const [catalogBuffer,appBuffer,status]=await Promise.all([
        asset('data/catalog.enc',manifest.hashes['catalog.enc']).then(response=>response.arrayBuffer()),
        asset('data/app.enc',manifest.hashes['app.enc']).then(response=>response.arrayBuffer()),
        asset('data/status.json',manifest.hashes['status.json']).then(response=>response.json())
      ]);
      const bytes=new Uint8Array(catalogBuffer);
      const compressed=await decrypt(bytes,'hkbeat-catalog-v1/');
      const plain=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      snapshot=JSON.parse(plain);
      // Verify the App key before revealing the rest of the dashboard.
      const appBytes=new Uint8Array(appBuffer);
      JSON.parse(decoder.decode(await decrypt(appBytes,'moonfox-team-v1/')));
      try{sessionStorage.setItem('moonfox.team',team);}catch{}
      currentStatus=status;showStatus(currentStatus);
      document.getElementById('station-gate').hidden=true;
      document.getElementById('station-shell').hidden=false;
      started=true;
      for(const name of window.STATION_SCRIPTS){
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');script.src=new URL(name,base);script.onload=resolve;script.onerror=reject;document.body.append(script);
        });
      }
      document.getElementById('cloud-refresh').textContent='刷新已发布数据';
      document.getElementById('cloud-refresh').onclick=()=>needsReload?location.reload():refreshPublished(true);
      document.getElementById('cloud-lock').onclick=()=>{try{sessionStorage.removeItem('moonfox.team');}catch{}history.replaceState(null,'',base.pathname);location.reload();};
      setInterval(()=>{if(document.visibilityState!=='hidden')return refreshPublished();},60000);
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshPublished();});
    }catch{
      started=false;snapshot=null;
      gate('资料未能解锁或网络未连通。请确认使用完整团队链接，然后刷新重试。');
    }
  }
  document.getElementById('gate-form').addEventListener('submit',event=>{
    event.preventDefault();
    let value=document.getElementById('team-link').value.trim();
    try{if(value.startsWith('https://'))value=new URLSearchParams(new URL(value).hash.split('?')[1]||'').get('team')||'';}catch{value='';}
    if(!valid(value)){document.getElementById('gate-message').textContent='这条团队链接不完整。';return;}
    const [section,query]=location.hash.slice(1).split('?'),params=new URLSearchParams(query||'');params.set('team',value);
    history.replaceState(null,'','#'+(section||'moonfox')+'?'+params.toString());
    start();
  });
  window.addEventListener('hashchange',()=>{if(!started)start();});
  start();
})();
