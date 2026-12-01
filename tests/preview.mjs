// Disposable browser QA environment. Never opens the real data directory.
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync} from 'node:crypto';
process.env.NODE_ENV='test';process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),'komsu-preview-'));process.env.ADMIN_PASSWORD='Preview-admin-2026';
const {server}=await import('../server/index.mjs');
const db=new DatabaseSync(path.join(process.env.DATA_DIR,'komsu.sqlite'));
const salt=randomBytes(16).toString('hex');
db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run('sakin@komsu.local',scryptSync('Preview-sakin-2026',salt,64).toString('hex'),salt,'Ayşe Kaya','resident','A-01');
for(const row of [
 {title:'Ekim aidatı',unit:'A-01',type:'Borçlandırma',amount:2000,date:'2026-10-01',period:'2026-10',dueDate:'2026-10-10'},
 {title:'Ekim aidat ödemesi',unit:'A-01',type:'Tahsilat',amount:2000,date:'2026-10-05',period:'2026-10',method:'Havale / EFT'},
 {title:'Kasım aidatı',unit:'A-01',type:'Borçlandırma',amount:2000,date:'2026-11-01',period:'2026-11',dueDate:'2026-11-10'},
 {title:'Kasım kısmi aidat ödemesi',unit:'A-01',type:'Tahsilat',amount:750,date:'2026-11-09',period:'2026-11',method:'Nakit'},
 {title:'Ağustos aidatı',unit:'A-02',type:'Borçlandırma',amount:2000,date:'2026-08-01',period:'2026-08',dueDate:'2026-08-10',source:'aidat'},
 {title:'Eylül aidatı',unit:'A-02',type:'Borçlandırma',amount:2000,date:'2026-09-01',period:'2026-09',dueDate:'2026-09-10',source:'aidat'},
 {title:'Kasım aidatı',unit:'B-08',type:'Borçlandırma',amount:2000,date:'2026-11-01',period:'2026-11',dueDate:'2026-11-10',source:'aidat'}
])db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('transactions',JSON.stringify(row));
server.listen(3002,'127.0.0.1',()=>console.log('QA: http://127.0.0.1:3002 · sakin@komsu.local / Preview-sakin-2026'));
const stop=()=>server.close(()=>{db.close();rmSync(process.env.DATA_DIR,{recursive:true,force:true});process.exit(0);});process.on('SIGINT',stop);process.on('SIGTERM',stop);
