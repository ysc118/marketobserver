import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function watchdogDue(status,runs,now=Date.now()){
  const last=Date.parse(status.lastSuccess||'');
  const attempt=Date.parse(status.lastAttempt||'');
  if(Number.isFinite(last)&&last<=now&&now-last<90*60000)return false;
  if(Number.isFinite(attempt)&&attempt<=now&&now-attempt<10*60000)return false;
  return !runs.some(run=>run.status!=='completed');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const status=JSON.parse(await fs.readFile(new URL('../site/data/status.json',import.meta.url)));
  const repo=process.env.GITHUB_REPOSITORY;
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo||'')||!process.env.GH_TOKEN)throw Error('Repository authorization missing');
  const headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+process.env.GH_TOKEN,'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'};
  const root='https://api.github.com/repos/'+repo+'/actions/workflows/publish.yml';
  const active=[];
  for(const state of ['queued','in_progress','waiting','pending','requested']){
    const response=await fetch(root+'/runs?per_page=100&status='+state,{headers,signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error('Workflow status unavailable: HTTP '+response.status);
    active.push(...(await response.json()).workflow_runs);
  }
  if(!watchdogDue(status,active)){console.log('Refresh is recent or already active; no duplicate run requested.');process.exit(0);}
  const response=await fetch(root+'/dispatches',{method:'POST',headers,body:JSON.stringify({ref:'main',inputs:{refresh_source:'watchdog'}}),signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Refresh dispatch failed: HTTP '+response.status);
  console.log('Overdue refresh dispatched; completion will be recorded by the publishing workflow.');
}
