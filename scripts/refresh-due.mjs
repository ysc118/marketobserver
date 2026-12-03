import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function refreshDue(status,event,source,now=Date.now()){
  if(event==='push'||(event==='workflow_dispatch'&&source!=='watchdog'))return true;
  const time=Date.parse(status.lastAttempt||status.lastSuccess||'');
  const minutes=status.state==='complete'?45:10;
  return !Number.isFinite(time)||time>now||now-time>=minutes*60000;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const status=JSON.parse(await fs.readFile(new URL('../site/data/status.json',import.meta.url)));
  const due=refreshDue(status,process.env.GITHUB_EVENT_NAME,process.env.REFRESH_SOURCE);
  await fs.appendFile(process.env.GITHUB_OUTPUT,'run='+due+'\n');
  console.log(due?'Cloud refresh is due.':'Recent check already completed; redundant API calls skipped.');
}
