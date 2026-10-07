import {ConfidentialClientApplication,PublicClientApplication,DeviceCodeRequest} from '@azure/msal-node';
import type {EmailProvider,SendResult} from '../types.js';
import {db} from '../db.js';
import {encryptSecret,decryptSecret} from '../utils.js';
const scopes=['https://graph.microsoft.com/Mail.Send','https://graph.microsoft.com/User.Read'];
const authority=()=>`https://login.microsoftonline.com/${process.env.MS_TENANT_ID||'common'}`;
export async function startOutlookDeviceCode(onCode:(msg:string)=>void){
 const app=new PublicClientApplication({auth:{clientId:process.env.MS_CLIENT_ID||'',authority:authority()}});
 const result=await app.acquireTokenByDeviceCode({scopes,deviceCodeCallback:response=>onCode(response.message)});
 db.prepare(`INSERT INTO provider_tokens(provider,token_json,updated_at) VALUES('outlook',?,CURRENT_TIMESTAMP) ON CONFLICT(provider) DO UPDATE SET token_json=excluded.token_json,updated_at=CURRENT_TIMESTAMP`).run(encryptSecret(JSON.stringify({accessToken:result?.accessToken,account:result?.account?.username,expiresOn:result?.expiresOn})));
}
export class OutlookProvider implements EmailProvider{
 private async token(){const r=db.prepare('SELECT token_json FROM provider_tokens WHERE provider=?').get('outlook') as {token_json:string}|undefined; if(!r) throw new Error('Outlook nije povezan. Ponovno pokreni povezivanje.'); return JSON.parse(decryptSecret(r.token_json)).accessToken as string;}
 async getAccount(){const t=await this.token(); const r=await fetch('https://graph.microsoft.com/v1.0/me',{headers:{Authorization:`Bearer ${t}`}}); if(!r.ok) throw new Error(`Microsoft Graph ${r.status}`); const x=await r.json() as any; return x.mail||x.userPrincipalName;}
 async send(to:string,subject:string,text:string):Promise<SendResult>{let t:string; try{t=await this.token();}catch(e:any){return {ok:false,temporary:false,error:e?.message||'Outlook nije povezan.'};} try{const r=await fetch('https://graph.microsoft.com/v1.0/me/sendMail',{method:'POST',headers:{Authorization:`Bearer ${t}`,'Content-Type':'application/json'},body:JSON.stringify({message:{subject,body:{contentType:'Text',content:text},toRecipients:[{emailAddress:{address:to}}]}})}); if(r.ok) return {ok:true}; const body=await r.text(); const temporary=[408,429,500,502,503,504].includes(r.status); return {ok:false,temporary,error:`Graph ${r.status}: ${body.slice(0,500)}`};}catch(e:any){return {ok:false,temporary:true,error:e?.message||'Network error'};}}
}
