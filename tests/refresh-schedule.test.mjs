import {test} from 'node:test';
import assert from 'node:assert/strict';
import {refreshDue} from '../scripts/refresh-due.mjs';
import {watchdogDue} from '../scripts/refresh-watchdog.mjs';
const now=Date.parse('2026-12-03T06:00:00Z');
const ago=minutes=>new Date(now-minutes*60000).toISOString();
test('manual checks and code pushes run immediately; timers avoid duplicate API calls',()=>{
  const status={state:'complete',lastAttempt:ago(5),lastSuccess:ago(4)};
  assert.equal(refreshDue(status,'push','',now),true);
  assert.equal(refreshDue(status,'workflow_dispatch','manual',now),true);
  assert.equal(refreshDue(status,'schedule','',now),false);
  assert.equal(refreshDue(status,'workflow_dispatch','watchdog',now),false);
  assert.equal(refreshDue({...status,lastAttempt:ago(46)},'schedule','',now),true);
});
test('failed checks retry sooner, and absent or future timestamps cannot stop checks',()=>{
  assert.equal(refreshDue({state:'error',lastAttempt:ago(9)},'schedule','',now),false);
  assert.equal(refreshDue({state:'error',lastAttempt:ago(11)},'schedule','',now),true);
  assert.equal(refreshDue({},'schedule','',now),true);
  assert.equal(refreshDue({lastAttempt:ago(-10)},'schedule','',now),true);
});
test('backup dispatch requires overdue data, no recent attempt and no active run',()=>{
  const stale={lastSuccess:ago(120),lastAttempt:ago(120)};
  assert.equal(watchdogDue(stale,[],now),true);
  assert.equal(watchdogDue({...stale,lastSuccess:ago(89)},[],now),false);
  assert.equal(watchdogDue({...stale,lastAttempt:ago(5)},[],now),false);
  for(const status of ['queued','in_progress','waiting','pending','requested'])assert.equal(watchdogDue(stale,[{status}],now),false);
  assert.equal(watchdogDue(stale,[{status:'completed'}],now),true);
  assert.equal(watchdogDue({},[],now),true);
  assert.equal(watchdogDue({lastSuccess:ago(-120),lastAttempt:ago(-120)},[],now),true);
});
