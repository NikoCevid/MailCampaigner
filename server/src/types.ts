export type ProviderName='gmail'|'outlook';
export type CampaignStatus='draft'|'queued'|'running'|'paused'|'stopped'|'completed'|'failed';
export type RecipientStatus='pending'|'sending'|'sent'|'failed'|'skipped';
export type SendResult={ok:true}|{ok:false,temporary:boolean,error:string};
export interface EmailProvider { send(to:string,subject:string,text:string):Promise<SendResult>; getAccount():Promise<string>; }
