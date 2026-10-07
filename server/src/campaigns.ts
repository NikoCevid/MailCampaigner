import {db} from './db.js';
import {GmailProvider} from './providers/gmail.js';
import {OutlookProvider} from './providers/outlook.js';
import {sleep} from './utils.js';
import type {ProviderName} from './types.js';
const running=new Set<number>();
// MAX_RETRIES = total number of attempts per recipient (first send included).
const maxAttempts=()=>Math.max(1,Number(process.env.MAX_RETRIES)||3);
function provider(name:ProviderName){return name==='gmail'?new GmailProvider():new OutlookProvider();}
// After a restart no worker is alive: a recipient left in 'sending' may or may not have been delivered, so it is
// marked failed (never resent), and campaigns that were sending are paused so the user can resume them explicitly.
export function recoverInterrupted(){
 db.prepare(`UPDATE campaign_recipients SET status='failed',last_error='Prekinuto restartom servera; isporuka nepoznata, ne šalje se ponovno.' WHERE status='sending'`).run();
 db.prepare(`UPDATE campaigns SET status='paused' WHERE status IN ('queued','running')`).run();
}
export function campaignStats(id:number){return db.prepare(`SELECT COUNT(*) total,SUM(status='sent') sent,SUM(status='failed') failed,SUM(status IN ('pending','sending')) remaining FROM campaign_recipients WHERE campaign_id=?`).get(id) as any;}
export function activeCampaign(){return db.prepare(`SELECT id,name,status FROM campaigns WHERE status IN ('queued','running','paused') LIMIT 1`).get() as any;}
export async function runCampaign(id:number){if(running.has(id)){db.prepare(`UPDATE campaigns SET status='running' WHERE id=? AND status='queued'`).run(id);return;} running.add(id); try{
 const c=db.prepare('SELECT * FROM campaigns WHERE id=?').get(id) as any; if(!c) return;
 if(!['queued','running'].includes(c.status)) return;
 db.prepare(`UPDATE campaigns SET status='running',started_at=COALESCE(started_at,CURRENT_TIMESTAMP) WHERE id=? AND status IN ('queued','running')`).run(id);
 const send=provider(c.provider as ProviderName);
 const finish=()=>db.prepare(`UPDATE campaigns SET status='completed',finished_at=CURRENT_TIMESTAMP WHERE id=? AND status='running'`).run(id);
 while(true){
  // Paused/stopped: the worker exits; /resume starts a new one. No await between this check and the finally, so resume can't slip in between.
  const latest=db.prepare('SELECT status FROM campaigns WHERE id=?').get(id) as any; if(!latest||!['queued','running'].includes(latest.status)) break;
  if(latest.status==='queued') db.prepare(`UPDATE campaigns SET status='running' WHERE id=? AND status='queued'`).run(id);
  // Contacts suppressed or deleted after the campaign was created are skipped instead of staying 'pending' forever.
  db.prepare(`UPDATE campaign_recipients SET status='skipped',last_error='Kontakt je suppressan ili obrisan.' WHERE campaign_id=? AND status='pending' AND contact_id NOT IN (SELECT id FROM contacts WHERE suppressed_at IS NULL)`).run(id);
  const r=db.prepare(`SELECT * FROM campaign_recipients WHERE campaign_id=? AND status='pending' ORDER BY id LIMIT 1`).get(id) as any;
  if(!r){finish();break;}
  const sentCount=(db.prepare(`SELECT COUNT(*) n FROM campaign_recipients WHERE campaign_id=? AND status='sent'`).get(id) as any).n; if(sentCount>=c.max_messages){finish();break;}
  const claim=db.prepare(`UPDATE campaign_recipients SET status='sending',attempts=attempts+1 WHERE id=? AND status='pending'`).run(r.id); if(!claim.changes) continue;
  const attempt=r.attempts+1;
  const result=await send.send(r.email,c.subject,c.message);
  if(result.ok){db.prepare(`UPDATE campaign_recipients SET status='sent',sent_at=CURRENT_TIMESTAMP,last_error=NULL WHERE id=?`).run(r.id);db.prepare(`INSERT INTO send_attempts(campaign_id,recipient_id,email,status) VALUES(?,?,?,'sent')`).run(id,r.id,r.email);}
  else {const retry=result.temporary&&attempt<maxAttempts();db.prepare(`UPDATE campaign_recipients SET status=?,last_error=? WHERE id=?`).run(retry?'pending':'failed',result.error,r.id);db.prepare(`INSERT INTO send_attempts(campaign_id,recipient_id,email,status,error) VALUES(?,?,?,'failed',?)`).run(id,r.id,r.email,result.error);if(retry) await sleep(Math.min(60000,2000*Math.pow(2,attempt-1)+Math.floor(Math.random()*1000)));}
  await sleep(c.delay_ms);
 }
 }catch(e:any){console.error(`Campaign #${id} worker error:`,e?.message||e);db.prepare(`UPDATE campaigns SET status='failed',finished_at=CURRENT_TIMESTAMP WHERE id=?`).run(id);}
 finally{running.delete(id);}}
