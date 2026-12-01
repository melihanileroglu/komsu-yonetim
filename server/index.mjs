import http from 'node:http';
import { accountStatement, normalizePolicy, INTEREST_PERIODS } from './ledger.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,statSync} from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
mkdirSync(process.env.DATA_DIR||path.join(root,'data'),{recursive:true});
const db=new DatabaseSync(path.join(process.env.DATA_DIR||path.join(root,'data'),'komsu.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,hash TEXT,salt TEXT,name TEXT,role TEXT,unit TEXT); CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires INTEGER); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT); INSERT OR IGNORE INTO settings VALUES('siteName','Güneş Sitesi');`);
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'});
const hashPassword=(pass,salt)=>scryptSync(pass,salt,64).toString('hex');
if(!db.prepare('SELECT id FROM users LIMIT 1').get()){
 const salt=randomBytes(16).toString('hex');
 const pass=process.env.ADMIN_PASSWORD||randomBytes(12).toString('base64url');
 db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run(process.env.ADMIN_EMAIL||'yonetici@komsu.local',hashPassword(pass,salt),salt,'Melih Yılmaz','admin','');
 console.log('İlk yönetici: '+(process.env.ADMIN_EMAIL||'yonetici@komsu.local')+' Geçici şifre: '+pass);
 const seed={buildings:[{name:'A Blok',code:'A',toleranceDays:15,enforcementDays:90,interestRate:5,interestPeriod:'Aylık'},{name:'B Blok',code:'B',toleranceDays:30,enforcementDays:120,interestRate:5,interestPeriod:'Aylık'}],units:[{name:'Ayşe Kaya',unit:'A-01',building:'A',type:'Ev sahibi',phone:'',dues:2000,legalStatus:'Otomatik'},{name:'Murat Demir',unit:'A-02',building:'A',type:'Kiracı',phone:'',dues:2000,legalStatus:'Otomatik'},{name:'Selin Koç',unit:'B-08',building:'B',type:'Ev sahibi',phone:'',dues:2000,legalStatus:'Otomatik'}],requests:[{title:'A Blok asansör arızası',description:'Asansör 3. katta dururken ses çıkarıyor. Kontrol edilmesini rica ederim.',category:'Teknik bakım',priority:'Yüksek',status:'Yeni',unit:'A-01',assignee:'Atanmadı',date:'2026-12-01'},{title:'Bahçe aydınlatması',description:'Yürüyüş yolundaki iki lamba yanmıyor.',category:'Elektrik',priority:'Normal',status:'İşlemde',unit:'B-08',assignee:'Ahmet Yıldız',date:'2026-11-30'},{title:'Ortak alan temizliği',description:'B Blok giriş temizliği tamamlandı.',category:'Temizlik',priority:'Düşük',status:'Çözüldü',unit:'A-02',assignee:'Fatma Şen',date:'2026-11-29'}],transactions:[{title:'Aralık aidatı',unit:'A-01',type:'Borçlandırma',amount:2000,date:'2026-12-01',period:'2026-12',dueDate:'2026-12-10',source:'aidat'},{title:'Aralık aidat tahsilatı',unit:'A-01',type:'Tahsilat',amount:2000,date:'2026-12-01',period:'2026-12',method:'Havale / EFT'},{title:'Aralık aidatı',unit:'A-02',type:'Borçlandırma',amount:2000,date:'2026-12-01',period:'2026-12',dueDate:'2026-12-10',source:'aidat'},{title:'Asansör bakımı',unit:'Ortak alan',type:'Gider',amount:4500,date:'2026-12-01'}],announcements:[{title:'Aralık ayı yönetim bilgilendirmesi',description:'Değerli sakinlerimiz, Aralık aidatlarının son ödeme tarihi 10 Aralık’tır.',date:'2026-12-01'}],staff:[{name:'Ahmet Yıldız',title:'Teknik personel',phone:'',status:'Aktif'},{name:'Fatma Şen',title:'Temizlik görevlisi',phone:'',status:'Aktif'}],assets:[{name:'A Blok asansörü',location:'A Blok',date:'2026-12-15',status:'Bakım planlandı'}]};
 for(const [kind,rows] of Object.entries(seed))for(const row of rows)db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(row));
}
const kinds=['buildings','units','requests','transactions','announcements','staff','assets'];
const list=kind=>db.prepare('SELECT * FROM records WHERE kind=? ORDER BY id DESC').all(kind).map(r=>({id:r.id,...JSON.parse(r.data)}));
const buildingCodeOf=u=>String(u?.building||String(u?.unit||'').split('-')[0]||'').trim();
// Older databases have no building records: create one per unit prefix ("A-01" → "A").
if(!list('buildings').length){
 const codes=[...new Set(list('units').map(buildingCodeOf).filter(Boolean))];
 for(const code of codes.length?codes:['A'])db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('buildings',JSON.stringify({name:code+' Blok',code,toleranceDays:15,enforcementDays:90,interestRate:0,interestPeriod:'Aylık'}));
}
const LEGAL_OVERRIDES=['Otomatik','Takip dışı','İhtar','İcra takibi'];
function accountFor(unitRow,buildings,transactions){
 const building=buildings.find(b=>b.code===buildingCodeOf(unitRow));
 const statement=accountStatement(transactions.filter(r=>r.unit===unitRow.unit&&r.type!=='Gider'),today(),building||{});
 const override=LEGAL_OVERRIDES.includes(unitRow.legalStatus)?unitRow.legalStatus:'Otomatik';
 // A manual stage only applies while there is an unpaid debt.
 const legalStatus=override==='Otomatik'||statement.outstanding===0?statement.stage:override;
 return {...statement,unit:unitRow.unit,name:unitRow.name,note:unitRow.note||'',building:building?.code||'',buildingName:building?.name||'',legalOverride:override,legalStatus};
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
class BadRequest extends Error{}
async function body(req){let data='';for await(const c of req){data+=c;if(data.length>65536)throw new BadRequest('İstek çok büyük');}try{return JSON.parse(data||'{}');}catch{throw new BadRequest('Geçersiz istek');}}
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validPeriod=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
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
 db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
 const t=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(t,u.id,Date.now()+86400000);res.setHeader('Set-Cookie',`session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.NODE_ENV==='production'?'; Secure':''}`);return json(res,200,{ok:true});}
 if(!user)return json(res,401,{error:'Oturum açmanız gerekiyor'});
 if(url.pathname==='/api/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(token);res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true});}
 if(url.pathname==='/api/state'){
 const buildings=list('buildings'),units=list('units'),transactions=list('transactions');
 const siteName=db.prepare("SELECT value FROM settings WHERE key='siteName'").get().value;
 const userInfo={name:user.name,role:user.role,unit:user.unit};
 if(user.role==='resident'){
 const unitRow=units.find(u=>u.unit===user.unit);
 const building=unitRow?buildings.find(b=>b.code===buildingCodeOf(unitRow))||null:null;
 const account=unitRow?accountFor(unitRow,buildings,transactions):{...accountStatement([]),unit:user.unit,name:user.name,building:'',buildingName:'',legalOverride:'Otomatik',legalStatus:'Güncel'};
 return json(res,200,{account,building,siteName,users:[],user:userInfo,buildings:[],...Object.fromEntries(['units','requests','transactions','announcements','staff','assets'].map(k=>[k,k==='announcements'?list(k):['requests','units'].includes(k)?list(k).filter(r=>r.unit===user.unit):k==='transactions'?transactions.filter(r=>r.unit===user.unit&&r.type!=='Gider'):[]]))});
 }
 const accounts=Object.fromEntries(units.map(u=>[u.unit,accountFor(u,buildings,transactions)]));
 return json(res,200,{account:null,accounts,siteName,users:db.prepare('SELECT id,email,name,role,unit FROM users ORDER BY id DESC').all(),user:{...userInfo,id:user.id},buildings,units,transactions,...Object.fromEntries(['requests','announcements','staff','assets'].map(k=>[k,list(k)]))});
 }
 if(url.pathname==='/api/password'&&req.method==='POST'){
 const b=await body(req);
 if(!timingSafeEqual(scryptSync(String(b.current||''),user.salt,64),Buffer.from(user.hash,'hex')))return json(res,400,{error:'Mevcut şifre hatalı'});
 if(String(b.next||'').length<12)return json(res,400,{error:'Yeni şifre en az 12 karakter olmalı'});
 const salt=randomBytes(16).toString('hex');db.prepare('UPDATE users SET hash=?,salt=? WHERE id=?').run(hashPassword(String(b.next),salt),salt,user.id);
 db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,token);
 return json(res,200,{ok:true});
 }
 if(user.role!=='admin'&&!(url.pathname==='/api/requests'&&req.method==='POST'))return json(res,403,{error:'Bu işlem için yönetici yetkisi gerekiyor'});
 if(url.pathname==='/api/settings'&&req.method==='POST'){
 const b=await body(req);if(!String(b.siteName||'').trim()||b.siteName.length>100)return json(res,400,{error:'Geçerli bir site adı girin'});db.prepare("UPDATE settings SET value=? WHERE key='siteName'").run(b.siteName.trim());return json(res,200,{ok:true});
 }
 // Bulk monthly dues: one charge per unit for the period, skipping units already charged.
 if(url.pathname==='/api/dues'&&req.method==='POST'){
 const b=await body(req);
 if(!validPeriod(b.period||''))return json(res,400,{error:'Geçerli bir aidat dönemi seçin'});
 if(!validDate(b.dueDate||''))return json(res,400,{error:'Geçerli bir son ödeme tarihi girin'});
 const scope=String(b.building||'Tümü');
 const existing=list('transactions').filter(t=>t.type==='Borçlandırma'&&t.source==='aidat'&&t.period===b.period);
 const label=new Intl.DateTimeFormat('tr-TR',{month:'long',year:'numeric'}).format(new Date(b.period+'-01T12:00:00'));
 let created=0,skipped=0;
 for(const u of list('units')){
 if(scope!=='Tümü'&&buildingCodeOf(u)!==scope)continue;
 const amount=Math.round(Number(u.dues)*100)/100;
 if(!(amount>0)||existing.some(t=>t.unit===u.unit)){skipped++;continue;}
 db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('transactions',JSON.stringify({title:label.charAt(0).toLocaleUpperCase('tr')+label.slice(1)+' aidatı',unit:u.unit,type:'Borçlandırma',amount,date:today(),period:b.period,dueDate:b.dueDate,source:'aidat'}));created++;
 }
 return json(res,200,{ok:true,created,skipped});
 }
 const [, ,kind,id]=url.pathname.split('/');
 if(kind==='users'&&req.method==='POST'){
 const b=await body(req);if(!b.name||!/^\S+@\S+\.\S+$/.test(b.email||'')||String(b.password||'').length<12||!['admin','resident'].includes(b.role))return json(res,400,{error:'Ad, geçerli e-posta ve en az 12 karakterli şifre girin'});
 if(b.role==='resident'&&!list('units').some(u=>u.unit===b.unit))return json(res,400,{error:'Sakin için kayıtlı bir daire seçin'});
 if(db.prepare('SELECT id FROM users WHERE email=?').get(b.email.toLowerCase()))return json(res,409,{error:'Bu e-posta zaten kayıtlı'});
 const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run(b.email.toLowerCase(),hashPassword(b.password,salt),salt,b.name,b.role,b.role==='resident'?b.unit:'');return json(res,200,{ok:true});
 }
 if(kind==='users'&&req.method==='DELETE'){
 if(Number(id)===user.id)return json(res,400,{error:'Kendi hesabınızı silemezsiniz'});
 if(!db.prepare('SELECT id FROM users WHERE id=?').get(Number(id)))return json(res,404,{error:'Kullanıcı bulunamadı'});
 db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(id));db.prepare('DELETE FROM users WHERE id=?').run(Number(id));return json(res,200,{ok:true});
 }
 if(!kinds.includes(kind))return json(res,404,{error:'Bulunamadı'});
 if(req.method==='DELETE'){
 const r=db.prepare('SELECT data FROM records WHERE id=? AND kind=?').get(Number(id),kind);if(!r)return json(res,404,{error:'Kayıt bulunamadı'});
 const row=JSON.parse(r.data);
 if(kind==='buildings'&&list('units').some(u=>buildingCodeOf(u)===row.code))return json(res,409,{error:'Bu binaya bağlı daireler var. Önce daireleri başka binaya taşıyın veya silin.'});
 if(kind==='units'&&list('transactions').some(t=>t.unit===row.unit))return json(res,409,{error:'Bu dairenin muhasebe kayıtları var. Daireyi silmeden önce kayıtlarını silin.'});
 if(kind==='units'&&db.prepare("SELECT id FROM users WHERE role='resident' AND unit=?").get(row.unit))return json(res,409,{error:'Bu daireye bağlı sakin hesabı var. Önce kullanıcıyı silin.'});
 db.prepare('DELETE FROM records WHERE id=? AND kind=?').run(Number(id),kind);return json(res,200,{ok:true});
 }
 if(req.method==='POST'||req.method==='PATCH'){
 const b=await body(req);delete b.id;if(user.role!=='admin'){b.unit=user.unit;b.status='Yeni';b.assignee='Atanmadı';}const required={buildings:['name','code'],units:['name','unit','building'],requests:['title','description','status'],transactions:['title','type','amount'],announcements:['title','description'],staff:['name','title'],assets:['name','location']}[kind];
 if(required.some(k=>b[k]===undefined||String(b[k]).trim()===''))return json(res,400,{error:'Zorunlu alanları doldurun'});
 if(kind==='buildings'){
 b.name=String(b.name).trim();b.code=String(b.code).trim().toLocaleUpperCase('tr');
 if(!/^[0-9A-ZÇĞİÖŞÜ]{1,10}$/.test(b.code))return json(res,400,{error:'Bina kodu harf ve rakamlardan oluşmalı (ör. A)'});
 const previous=req.method==='PATCH'?list('buildings').find(x=>x.id===Number(id)):null;
 if(list('buildings').some(x=>x.code===b.code&&x.id!==Number(id)))return json(res,409,{error:'Bu bina kodu zaten kullanılıyor'});
 if(previous&&previous.code!==b.code&&list('units').some(u=>buildingCodeOf(u)===previous.code))return json(res,409,{error:'Daireleri olan binanın kodu değiştirilemez'});
 const t=Number(b.toleranceDays),e=Number(b.enforcementDays),rate=Number(b.interestRate);
 if(!Number.isInteger(t)||t<0||t>365)return json(res,400,{error:'Tolerans süresi 0–365 gün arasında olmalı'});
 if(!Number.isInteger(e)||e<=t||e>3650)return json(res,400,{error:'İcra takibi süresi tolerans süresinden uzun olmalı'});
 if(!Number.isFinite(rate)||rate<0||rate>100)return json(res,400,{error:'Faiz oranı %0–100 arasında olmalı'});
 if(!INTEREST_PERIODS[b.interestPeriod])return json(res,400,{error:'Faiz dönemi günlük, aylık veya yıllık olmalı'});
 Object.assign(b,normalizePolicy({toleranceDays:t,enforcementDays:e,interestRate:rate,interestPeriod:b.interestPeriod}));
 }
 if(kind==='units'){
 if(list('units').some(u=>u.unit===b.unit&&u.id!==Number(id)))return json(res,409,{error:'Bu daire zaten kayıtlı'});
 if(!list('buildings').some(x=>x.code===b.building))return json(res,400,{error:'Kayıtlı bir bina seçin'});
 if(b.dues!==undefined&&b.dues!==''&&(!Number.isFinite(Number(b.dues))||Number(b.dues)<0))return json(res,400,{error:'Geçerli bir aidat tutarı girin'});
 if(!LEGAL_OVERRIDES.includes(b.legalStatus))b.legalStatus='Otomatik';
 if(req.method==='PATCH'){const prev=list('units').find(u=>u.id===Number(id));if(prev&&prev.unit!==b.unit&&list('transactions').some(t=>t.unit===prev.unit))return json(res,409,{error:'Muhasebe kaydı olan dairenin numarası değiştirilemez'});}
 }
 if(kind==='transactions'&&(!['Borçlandırma','Tahsilat','Gider'].includes(b.type)||!Number.isFinite(Number(b.amount))||Number(b.amount)<=0))return json(res,400,{error:'Geçerli işlem ve pozitif tutar girin'});
 if(kind==='transactions'){
 if(!b.unit || (b.type!=='Gider'&&!list('units').some(u=>u.unit===b.unit)))return json(res,400,{error:'Kayıtlı bir daire seçin'});
 if(b.period&&!validPeriod(b.period))return json(res,400,{error:'Geçerli dönem seçin'});
 if(b.date&&!validDate(b.date))return json(res,400,{error:'Geçerli işlem tarihi girin'});
 if(b.dueDate&&!validDate(b.dueDate))return json(res,400,{error:'Geçerli son ödeme tarihi girin'});
 if(b.type!=='Borçlandırma')delete b.dueDate;
 if(b.type!=='Tahsilat')delete b.method;
 b.amount=Math.round(Number(b.amount)*100)/100;
 }
 if(kind==='requests'&&!['Yeni','İşlemde','Çözüldü'].includes(b.status))return json(res,400,{error:'Geçersiz durum'});
 if(req.method==='PATCH'){const r=db.prepare('SELECT id FROM records WHERE id=? AND kind=?').get(Number(id),kind);if(!r)return json(res,404,{error:'Kayıt bulunamadı'});db.prepare('UPDATE records SET data=? WHERE id=? AND kind=?').run(JSON.stringify(b),Number(id),kind);}else db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(b));return json(res,200,{ok:true});}
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).replace(/^\//,'');const dist=path.join(root,'dist');let file=path.resolve(dist,rel);if(!file.startsWith(dist+path.sep))return json(res,403,{error:'Erişim reddedildi'});if(!existsSync(file)||!statSync(file).isFile())file=path.join(dist,'index.html');
 if(!existsSync(file)){res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Arayüz derlenmemiş. Önce "npm run build" çalıştırın.');}
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(readFileSync(file));
 }catch(e){if(e instanceof BadRequest)return json(res,400,{error:e.message});console.error(e);json(res,500,{error:'İşlem tamamlanamadı. Lütfen tekrar deneyin.'});}});
if(process.env.NODE_ENV!=='test')server.listen(Number(process.env.PORT||3001),'127.0.0.1',()=>console.log('Komşu: http://127.0.0.1:'+(process.env.PORT||3001)));
