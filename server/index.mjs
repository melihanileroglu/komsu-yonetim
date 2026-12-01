import http from 'node:http';
import { accountStatement } from './ledger.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
mkdirSync(process.env.DATA_DIR||path.join(root,'data'),{recursive:true});
const db=new DatabaseSync(path.join(process.env.DATA_DIR||path.join(root,'data'),'komsu.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,hash TEXT,salt TEXT,name TEXT,role TEXT,unit TEXT); CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires INTEGER); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT); INSERT OR IGNORE INTO settings VALUES('siteName','Güneş Sitesi');`);
const salt=randomBytes(16).toString('hex');
if(!db.prepare('SELECT id FROM users LIMIT 1').get()){
 const pass=process.env.ADMIN_PASSWORD||randomBytes(12).toString('base64url');
 db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run(process.env.ADMIN_EMAIL||'yonetici@komsu.local',scryptSync(pass,salt,64).toString('hex'),salt,'Melih Yılmaz','admin','A-12');
 console.log('İlk yönetici: '+(process.env.ADMIN_EMAIL||'yonetici@komsu.local')+' Geçici şifre: '+pass);
 const seed={units:[{name:'Ayşe Kaya',unit:'A-01',type:'Ev sahibi',phone:'',dues:2000},{name:'Murat Demir',unit:'A-02',type:'Kiracı',phone:'',dues:2000},{name:'Selin Koç',unit:'B-08',type:'Ev sahibi',phone:'',dues:2000}],requests:[{title:'A Blok asansör arızası',description:'Asansör 3. katta dururken ses çıkarıyor. Kontrol edilmesini rica ederim.',category:'Teknik bakım',priority:'Yüksek',status:'Yeni',unit:'A-01',assignee:'Atanmadı',date:'2026-12-01'},{title:'Bahçe aydınlatması',description:'Yürüyüş yolundaki iki lamba yanmıyor.',category:'Elektrik',priority:'Normal',status:'İşlemde',unit:'B-08',assignee:'Ahmet Yıldız',date:'2026-11-30'},{title:'Ortak alan temizliği',description:'B Blok giriş temizliği tamamlandı.',category:'Temizlik',priority:'Düşük',status:'Çözüldü',unit:'A-02',assignee:'Fatma Şen',date:'2026-11-29'}],transactions:[{title:'Aralık aidatı',unit:'A-01',type:'Borçlandırma',amount:2000,date:'2026-12-01'},{title:'Aralık aidat tahsilatı',unit:'A-01',type:'Tahsilat',amount:2000,date:'2026-12-01'},{title:'Aralık aidatı',unit:'A-02',type:'Borçlandırma',amount:2000,date:'2026-12-01'},{title:'Asansör bakımı',unit:'Ortak alan',type:'Gider',amount:4500,date:'2026-12-01'}],announcements:[{title:'Aralık ayı yönetim bilgilendirmesi',description:'Değerli sakinlerimiz, Aralık aidatlarının son ödeme tarihi 10 Aralık’tır.',date:'2026-12-01'}],staff:[{name:'Ahmet Yıldız',title:'Teknik personel',phone:'',status:'Aktif'},{name:'Fatma Şen',title:'Temizlik görevlisi',phone:'',status:'Aktif'}],assets:[{name:'A Blok asansörü',location:'A Blok',date:'2026-12-15',status:'Bakım planlandı'}]};
 for(const [kind,rows] of Object.entries(seed))for(const row of rows)db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(row));
}
const kinds=['units','requests','transactions','announcements','staff','assets'];
const list=kind=>db.prepare('SELECT * FROM records WHERE kind=? ORDER BY id DESC').all(kind).map(r=>({id:r.id,...JSON.parse(r.data)}));
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
async function body(req){let data='';for await(const c of req){data+=c;if(data.length>65536)throw Error('İstek çok büyük');}return JSON.parse(data||'{}');}
const attempts=new Map();
export const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','same-origin');
 if(url.pathname.startsWith('/api/')){
 if(!['GET','HEAD'].includes(req.method)&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`&&req.headers.origin!==`https://${req.headers.host}`)return json(res,403,{error:'Geçersiz kaynak'});
 const token=(req.headers.cookie||'').match(/(?:^|; )session=([^;]+)/)?.[1];
 const user=token?db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(token,Date.now()):null;
 if(url.pathname==='/api/login'&&req.method==='POST'){
 const key=req.socket.remoteAddress;const a=attempts.get(key)||{n:0,time:Date.now()};if(Date.now()-a.time>600000){a.n=0;a.time=Date.now();}if(++a.n>20)return json(res,429,{error:'Çok fazla deneme. 10 dakika sonra tekrar deneyin.'});attempts.set(key,a);
 const b=await body(req);const u=db.prepare('SELECT * FROM users WHERE email=?').get(String(b.email||'').toLowerCase());
 if(!u||!timingSafeEqual(scryptSync(String(b.password||''),u.salt,64),Buffer.from(u.hash,'hex')))return json(res,401,{error:'E-posta veya şifre hatalı'});
 if(b.role!==undefined&&b.role!==u.role)return json(res,403,{error:u.role==='admin'?'Bu hesap bir yönetici hesabıdır. Yönetici girişini seçin.':'Bu hesap bir sakin hesabıdır. Sakin girişini seçin.'});
 const t=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(t,u.id,Date.now()+86400000);res.setHeader('Set-Cookie',`session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.NODE_ENV==='production'?'; Secure':''}`);return json(res,200,{ok:true});}
 if(!user)return json(res,401,{error:'Oturum açmanız gerekiyor'});
 if(url.pathname==='/api/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(token);res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true});}
 if(url.pathname==='/api/state')return json(res,200,{account:user.role==='resident'?accountStatement(list('transactions').filter(r=>r.unit===user.unit&&r.type!=='Gider')):null,siteName:db.prepare("SELECT value FROM settings WHERE key='siteName'").get().value,users:user.role==='admin'?db.prepare('SELECT id,email,name,role,unit FROM users ORDER BY id DESC').all():[],user:{name:user.name,role:user.role,unit:user.unit},...Object.fromEntries(kinds.map(k=>[k,list(k).filter(r=>user.role==='admin'||k==='announcements'||(['requests','transactions','units'].includes(k)&&r.unit===user.unit&&(k!=='transactions'||r.type!=='Gider')))]))});
 if(url.pathname==='/api/settings'&&req.method==='POST'){
 if(user.role!=='admin')return json(res,403,{error:'Yönetici yetkisi gerekiyor'});const b=await body(req);if(!String(b.siteName||'').trim()||b.siteName.length>100)return json(res,400,{error:'Geçerli bir site adı girin'});db.prepare("UPDATE settings SET value=? WHERE key='siteName'").run(b.siteName.trim());return json(res,200,{ok:true});
 }
 const [, ,kind,id]=url.pathname.split('/');
 if(kind==='users'&&req.method==='POST'){
 if(user.role!=='admin')return json(res,403,{error:'Yönetici yetkisi gerekiyor'});
 const b=await body(req);if(!b.name||!/^\S+@\S+\.\S+$/.test(b.email||'')||String(b.password||'').length<12||!['admin','resident'].includes(b.role))return json(res,400,{error:'Ad, geçerli e-posta ve en az 12 karakterli şifre girin'});
 if(b.role==='resident'&&!list('units').some(u=>u.unit===b.unit))return json(res,400,{error:'Sakin için kayıtlı bir daire seçin'});
 if(db.prepare('SELECT id FROM users WHERE email=?').get(b.email.toLowerCase()))return json(res,409,{error:'Bu e-posta zaten kayıtlı'});
 const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run(b.email.toLowerCase(),scryptSync(b.password,salt,64).toString('hex'),salt,b.name,b.role,b.unit||'');return json(res,200,{ok:true});
 }
 if(!kinds.includes(kind))return json(res,404,{error:'Bulunamadı'});
 if(user.role!=='admin'&&!(kind==='requests'&&req.method==='POST'))return json(res,403,{error:'Bu işlem için yönetici yetkisi gerekiyor'});
 if(req.method==='POST'||req.method==='PATCH'){
 const b=await body(req);delete b.id;if(user.role!=='admin'){b.unit=user.unit;b.status='Yeni';b.assignee='Atanmadı';}const required={units:['name','unit'],requests:['title','description','status'],transactions:['title','type','amount'],announcements:['title','description'],staff:['name','title'],assets:['name','location']}[kind];
 if(required.some(k=>b[k]===undefined||String(b[k]).trim()===''))return json(res,400,{error:'Zorunlu alanları doldurun'});
 if(kind==='units'&&list('units').some(u=>u.unit===b.unit&&u.id!==Number(id)))return json(res,409,{error:'Bu daire zaten kayıtlı'});
 if(kind==='transactions'&&(!['Borçlandırma','Tahsilat','Gider'].includes(b.type)||!Number.isFinite(Number(b.amount))||Number(b.amount)<=0))return json(res,400,{error:'Geçerli işlem ve pozitif tutar girin'});
 if(kind==='transactions'){
 if(!b.unit || (b.type!=='Gider'&&!list('units').some(u=>u.unit===b.unit)))return json(res,400,{error:'Kayıtlı bir daire seçin'});
 if(b.period&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.period))return json(res,400,{error:'Geçerli dönem seçin'});
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(b.date&&!validDate(b.date))return json(res,400,{error:'Geçerli işlem tarihi girin'});
 if(b.dueDate&&!validDate(b.dueDate))return json(res,400,{error:'Geçerli son ödeme tarihi girin'});
 b.amount=Math.round(Number(b.amount)*100)/100;
 }
 if(kind==='requests'&&!['Yeni','İşlemde','Çözüldü'].includes(b.status))return json(res,400,{error:'Geçersiz durum'});
 if(req.method==='PATCH'){const r=db.prepare('SELECT id FROM records WHERE id=? AND kind=?').get(Number(id),kind);if(!r)return json(res,404,{error:'Kayıt bulunamadı'});db.prepare('UPDATE records SET data=? WHERE id=? AND kind=?').run(JSON.stringify(b),Number(id),kind);}else db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(b));return json(res,200,{ok:true});}
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).replace(/^\//,'');const dist=path.join(root,'dist');let file=path.resolve(dist,rel);if(!file.startsWith(dist+path.sep))return json(res,403,{error:'Erişim reddedildi'});if(!existsSync(file))file=path.join(dist,'index.html');
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(readFileSync(file));
 }catch(e){console.error(e.message);json(res,400,{error:'İşlem tamamlanamadı. Verileri kontrol edin.'});}});
if(process.env.NODE_ENV!=='test')server.listen(Number(process.env.PORT||3001),'127.0.0.1',()=>console.log('Komşu: http://127.0.0.1:'+(process.env.PORT||3001)));
