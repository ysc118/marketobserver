/* Team data stays encrypted on GitHub and is unlocked only in the reader's browser. */
(() => {
  const originalFetch=window.fetch.bind(window),base=new URL('./',location.href);
  let snapshot,team='',manifest,started=false;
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
    if(route==='./market.json')return json(snapshot.market);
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
    const lastAttempt=Date.parse(status.lastAttempt||status.lastSuccess||'');
    const delayed=status.state==='complete'&&Number.isFinite(lastAttempt)&&Date.now()-lastAttempt>2*60*60*1000;
    const result=status.state==='complete'
      ?(status.changed===false?'本次检查未返回新增数据。':'已保存本次 API 返回的数据。')
      :(status.message||'当前为迁移归档数据，自动更新待启用。');
    element.textContent='月狐完整日度覆盖至 '+(status.dailyThrough||'—')+'（全部 App 均有数据） · 最近 API 成功检查：'+time(status.lastSuccess)+'（香港时间）。'+result+
      (delayed?'距离上次检查已超过 2 小时，自动任务尚未按计划完成下一次检查。':'')+
      '计划每小时检查，实际执行可能延迟；刷新只读取已发布数据，不会立即调用 API。';
    element.dataset.state=delayed?'delayed':status.state;
    let marketStatus=document.getElementById('market-cloud-status');
    if(!marketStatus){marketStatus=document.createElement('p');marketStatus.id='market-cloud-status';element.insertAdjacentElement('afterend',marketStatus);}
    marketStatus.textContent='市场动态最近核实：'+time(snapshot?.market?.marketCheckedAt)+'（香港时间）。目前尚未接入 GitHub 云端自动采集，月狐同步不会更新市场动态。';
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
      showStatus(status);
      document.getElementById('station-gate').hidden=true;
      document.getElementById('station-shell').hidden=false;
      started=true;
      for(const name of window.STATION_SCRIPTS){
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');script.src=new URL(name,base);script.onload=resolve;script.onerror=reject;document.body.append(script);
        });
      }
      document.getElementById('cloud-refresh').textContent='刷新已发布数据';
      document.getElementById('cloud-refresh').onclick=()=>location.reload();
      document.getElementById('cloud-lock').onclick=()=>{try{sessionStorage.removeItem('moonfox.team');}catch{}history.replaceState(null,'',base.pathname);location.reload();};
      setInterval(async()=>{
        try{
          showStatus(status);
          const current=await (await asset('data/manifest.json')).json();
          if(current.generation!==manifest.generation){
            const button=document.getElementById('cloud-refresh');button.textContent='有新版本，刷新查看';button.classList.add('new-data');
          }
        }catch{document.getElementById('cloud-status').textContent='更新状态暂时无法检查，当前资料仍可阅读。';}
      },300000);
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
