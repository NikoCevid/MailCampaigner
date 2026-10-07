import {google} from 'googleapis';
import type {EmailProvider,SendResult} from '../types.js';
import {db} from '../db.js';
import {encryptSecret,decryptSecret} from '../utils.js';
const scopes=['https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/userinfo.email'];
export function gmailOAuthUrl(state:string){
 const client=new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,process.env.GOOGLE_REDIRECT_URI);
 return client.generateAuthUrl({access_type:'offline',scope:scopes,prompt:'consent',state});
}
export async function finishGmail(code:string){
 const client=new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,process.env.GOOGLE_REDIRECT_URI);
 const {tokens}=await client.getToken(code); client.setCredentials(tokens);
 db.prepare(`INSERT INTO provider_tokens(provider,token_json,updated_at) VALUES('gmail',?,CURRENT_TIMESTAMP) ON CONFLICT(provider) DO UPDATE SET token_json=excluded.token_json,updated_at=CURRENT_TIMESTAMP`).run(encryptSecret(JSON.stringify(tokens)));
}
function getClient(){
 const row=db.prepare('SELECT token_json FROM provider_tokens WHERE provider=?').get('gmail') as {token_json:string}|undefined;
 if(!row) throw new Error('Gmail nije povezan.');
 const client=new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,process.env.GOOGLE_REDIRECT_URI);
 client.setCredentials(JSON.parse(decryptSecret(row.token_json)));
 client.on('tokens',tokens=>{ if(tokens.access_token||tokens.refresh_token){ const current=db.prepare('SELECT token_json FROM provider_tokens WHERE provider=?').get('gmail') as {token_json:string}; const merged={...JSON.parse(decryptSecret(current.token_json)),...tokens}; db.prepare('UPDATE provider_tokens SET token_json=?,updated_at=CURRENT_TIMESTAMP WHERE provider=?').run(encryptSecret(JSON.stringify(merged)),'gmail'); }});
 return client;
}
function raw(subject:string,to:string,text:string){
 // Strip CR/LF (header injection) and RFC 2047-encode non-ASCII subjects (č, ć, š, ž, đ) so they aren't garbled.
 const clean=subject.replace(/[\r\n]+/g,' '); const encoded=/^[\x20-\x7e]*$/.test(clean)?clean:`=?UTF-8?B?${Buffer.from(clean,'utf8').toString('base64')}?=`;
 const lines=[`To: ${to}`,`Subject: ${encoded}`,'Content-Type: text/plain; charset="UTF-8"','MIME-Version: 1.0','',text];
 return Buffer.from(lines.join('\r\n')).toString('base64url');
}
export class GmailProvider implements EmailProvider{
 // users.getProfile needs a Gmail read scope we don't request; userinfo is covered by userinfo.email.
 async getAccount(){const oauth2=google.oauth2({version:'v2',auth:getClient()}); const r=await oauth2.userinfo.get(); return r.data.email||'unknown';}
 async send(to:string,subject:string,text:string):Promise<SendResult>{
  try{const gmail=google.gmail({version:'v1',auth:getClient()}); await gmail.users.messages.send({userId:'me',requestBody:{raw:raw(subject,to,text)}}); return {ok:true};}
  catch(e:any){const code=Number(e?.code||e?.response?.status); const temporary=[408,429,500,502,503,504].includes(code)||['ECONNRESET','ETIMEDOUT','ECONNREFUSED','ENOTFOUND','EAI_AGAIN'].includes(e?.code); return {ok:false,temporary,error:e?.message||`Gmail error ${code}`};}
 }
}
export const gmailScopes=scopes;
