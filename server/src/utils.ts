import crypto from 'node:crypto';
export const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export const validEmail=(email:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const normalizeEmails=(items:string[])=>[...new Set(items.map(x=>x.trim().toLowerCase()).filter(validEmail))];
export const tokenKey=(provider:string)=>crypto.createHash('sha256').update(provider).digest('hex');

export function encryptSecret(value:string){const keyHex=process.env.TOKEN_ENCRYPTION_KEY;if(!keyHex||!/^[0-9a-fA-F]{64}$/.test(keyHex)) throw new Error('TOKEN_ENCRYPTION_KEY mora biti 64 hex znakova (32 bajta).');const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',Buffer.from(keyHex,'hex'),iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return [iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),data.toString('base64url')].join('.');}
export function decryptSecret(value:string){const keyHex=process.env.TOKEN_ENCRYPTION_KEY;if(!keyHex||!/^[0-9a-fA-F]{64}$/.test(keyHex)) throw new Error('TOKEN_ENCRYPTION_KEY nije ispravan.');const [iv,tag,data]=value.split('.');const decipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(keyHex,'hex'),Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));return Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8');}
