import http from 'node:http';
import { normalizePolicy, INTEREST_PERIODS } from './ledger.mjs';
import { today, buildingCodeOf, SITE_TYPES, SUPPLIER_CATEGORIES, LEGAL_OVERRIDES, ROLES, context, userBuildings, buildState, contactsFor, MESSAGE_MAX, roomsFor, senderFor } from './core.mjs';
import { parsePhoto, MAX_PHOTOS } from './media.mjs';
import { PLANS, planById, quotaError } from './plans.mjs';
import { validateOutage, activeOutages, affects, outageText } from './nearby.mjs';
import { TASK_STATUSES, validateTask, taskNotice, managersOf, residentsOf, validateRating, ratingSummary, isoWeek, auditFilter, auditPage, auditLabel } from './ops.mjs';
import {DatabaseSync} from 'node:sqlite';
import { normalizePhone, formatPhone, maskPhone, validateImport, importedUnit, otpCode, otpMessage, OTP_TTL_MS, OTP_MAX_ATTEMPTS } from './people.mjs';
import { smsMode, sendSms } from './sms.mjs';
import {randomBytes,randomInt,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,statSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const DATA_DIR=process.env.DATA_DIR||path.join(root,'data');
// Fotoğraflar veritabanında değil diskte durur: veritabanı küçük kalır, yedek hızlı olur.
const PHOTO_DIR=path.join(DATA_DIR,'photos'),BACKUP_DIR=path.join(DATA_DIR,'backups');
for(const d of [DATA_DIR,PHOTO_DIR,BACKUP_DIR])mkdirSync(d,{recursive:true});
const db=new DatabaseSync(path.join(DATA_DIR,'komsu.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,hash TEXT,salt TEXT,name TEXT,role TEXT,unit TEXT); CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires INTEGER); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT); `);
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='buildings'))db.exec('ALTER TABLE users ADD COLUMN buildings TEXT');
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='phone'))db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='listed'))db.exec('ALTER TABLE users ADD COLUMN listed INTEGER DEFAULT 1');
db.exec('CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,from_id INTEGER NOT NULL,to_id INTEGER NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,read INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS messages_to ON messages(to_id); CREATE INDEX IF NOT EXISTS messages_from ON messages(from_id);');
if(!db.prepare('PRAGMA table_info(messages)').all().some(c=>c.name==='room'))db.exec('ALTER TABLE messages ADD COLUMN room TEXT');
// Bina gündemi fotoğrafları, grup sohbeti okundu bilgisi ve yönetim işlemleri kaydı (denetim izi).
db.exec('CREATE INDEX IF NOT EXISTS messages_room ON messages(room); CREATE TABLE IF NOT EXISTS photos(id INTEGER PRIMARY KEY,request_id INTEGER NOT NULL,user_id INTEGER,mime TEXT NOT NULL,data BLOB NOT NULL,created INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS photos_request ON photos(request_id); CREATE TABLE IF NOT EXISTS room_reads(user_id INTEGER,room TEXT,last INTEGER,PRIMARY KEY(user_id,room)); CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at INTEGER,user_id INTEGER,ip TEXT,action TEXT,detail TEXT)');
// Firma adı: her kurulumda FIRMA_ADI ortam değişkeniyle ilk açılışta belirlenir (sonra Ayarlar'dan değiştirilebilir).
db.prepare("INSERT OR IGNORE INTO settings VALUES('siteName',?)").run(String(process.env.FIRMA_ADI||'Güneş Sitesi').slice(0,100));
if(!db.prepare('PRAGMA table_info(photos)').all().some(c=>c.name==='file'))db.exec('ALTER TABLE photos ADD COLUMN file TEXT');
const EXT={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
// Eski sürümde veritabanına yazılmış fotoğraflar bir kez diske taşınır.
for(const ph of db.prepare("SELECT id,mime,data FROM photos WHERE file IS NULL AND length(data)>0").all()){const f=`${ph.id}.${EXT[ph.mime]||'bin'}`;writeFileSync(path.join(PHOTO_DIR,f),Buffer.from(ph.data));db.prepare("UPDATE photos SET file=?,data=x'' WHERE id=?").run(f,ph.id);}
const removePhotos=reqId=>{for(const ph of db.prepare('SELECT file FROM photos WHERE request_id=?').all(reqId))if(ph.file)rmSync(path.join(PHOTO_DIR,path.basename(ph.file)),{force:true});db.prepare('DELETE FROM photos WHERE request_id=?').run(reqId);};
/** Günlük yedek: veritabanının tutarlı bir kopyası backups/ klasörüne yazılır, son 14 gün saklanır. */
function backup(){
 const f=path.join(BACKUP_DIR,`komsu-${new Date().toISOString().slice(0,10)}.sqlite`);
 try{if(!existsSync(f))db.exec(`VACUUM INTO '${f.replace(/'/g,"''")}'`);
  const old=readdirSync(BACKUP_DIR).filter(x=>/^komsu-\d{4}-\d{2}-\d{2}\.sqlite$/.test(x)).sort().slice(0,-14);for(const x of old)rmSync(path.join(BACKUP_DIR,x),{force:true});}
 catch(e){console.warn('Yedek alınamadı:',e.message);}
}
if(process.env.NODE_ENV!=='test'){setTimeout(backup,10000).unref?.();setInterval(backup,6*3600000).unref?.();}
db.exec('CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,title TEXT,body TEXT,link TEXT,created INTEGER,read INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id,id); CREATE TABLE IF NOT EXISTS ratings(id INTEGER PRIMARY KEY,unit TEXT,building TEXT,week TEXT,scores TEXT,comment TEXT,created INTEGER,UNIQUE(unit,week)); CREATE INDEX IF NOT EXISTS audit_at ON audit(at)');
/** Uygulama içi bildirim; sms:true ise ve SMS sağlayıcısı tanımlıysa kısa bir SMS de gider. */
async function notifyUsers(ids,title,body='',link='',sms=false){
 const now=Date.now();const ins=db.prepare('INSERT INTO notifications(user_id,title,body,link,created) VALUES(?,?,?,?,?)');
 for(const id of new Set(ids)){ins.run(id,String(title).slice(0,140),String(body).slice(0,300),link,now);
  if(sms&&smsMode()==='netgsm'){const u=db.prepare('SELECT phone FROM users WHERE id=?').get(id);if(u?.phone)sendSms(u.phone,`${title}${body?' - '+body:''}`.slice(0,300)).catch(()=>{});}}
 // 90 günden eski okunmuş bildirimler silinir.
 db.prepare('DELETE FROM notifications WHERE read=1 AND created<?').run(now-90*864e5);
}
const allUsers=()=>db.prepare('SELECT id,name,role,unit,buildings,phone FROM users').all();
const recordsOf=kind=>db.prepare('SELECT id,data FROM records WHERE kind=?').all(kind).map(r=>({id:r.id,...JSON.parse(r.data)}));
/** Planlı kesinti: etkilenen yerleşkelerdeki sakinlere, yöneticilere ve görevlilere bildirim. scope: yöneticinin binaları (null = hepsi). */
async function announceOutage(o,scope=null){
 const sites=recordsOf('sites').filter(x=>affects(o,x));const buildings=recordsOf('buildings').filter(b=>sites.some(x=>String(x.id)===String(b.site))&&(!scope||scope.has(b.code)));
 const codes=new Set(buildings.map(b=>b.code));const unitB=new Map(recordsOf('units').map(u=>[u.unit,buildingCodeOf(u)]));
 const ids=allUsers().filter(u=>(u.role==='resident'&&codes.has(unitB.get(u.unit)))||(['manager','staff'].includes(u.role)&&String(u.buildings||'').split(',').some(c=>codes.has(c)))).map(u=>u.id);
 await notifyUsers(ids,`Planlı ${o.type.toLocaleLowerCase('tr')} kesintisi`,outageText(o)+(o.description?' · '+o.description:''),'nearby',false);
 return {sites:sites.length,notified:ids.length};
}
// Dış kesinti kaynağı (isteğe bağlı): OUTAGE_FEED_URL, [{type,district,neighborhoods,start,end,description,source}] döndüren bir JSON adresi.
// Dağıtım şirketlerinin (KCETAŞ, KASKİ, Kayserigaz) resmî bir veri servisi bağlandığında buraya uyarlanır.
async function pullOutageFeed(){
 const url=process.env.OUTAGE_FEED_URL;if(!url)return;
 try{const list=await (await fetch(url,{signal:AbortSignal.timeout(15000)})).json();const known=new Set(recordsOf('outages').map(o=>o.key));
  for(const raw of Array.isArray(list)?list:[]){let o;try{o=validateOutage(raw);}catch{continue;}const key=[o.type,o.district,o.start,o.neighborhoods.join('|')].join('#');if(known.has(key)||o.end<Date.now())continue;
   db.prepare("INSERT INTO records(kind,data) VALUES('outages',?)").run(JSON.stringify({...o,key,source:o.source||'otomatik',createdAt:Date.now()}));known.add(key);await announceOutage(o);}
 }catch(e){console.warn('Kesinti kaynağı okunamadı:',e.message);}
}
if(process.env.NODE_ENV!=='test'){setTimeout(pullOutageFeed,5000).unref?.();setInterval(pullOutageFeed,3600000).unref?.();}

db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_phone ON users(phone) WHERE phone IS NOT NULL; CREATE TABLE IF NOT EXISTS otps(id TEXT PRIMARY KEY,purpose TEXT,user_id INTEGER,phone TEXT,code_hash TEXT,payload TEXT,expires INTEGER,attempts INTEGER,created INTEGER)');
const sessionKey=t=>createHash('sha256').update(String(t)).digest('hex');
const hashPassword=(pass,salt)=>scryptSync(pass,salt,64).toString('hex');
if(!db.prepare('SELECT id FROM users LIMIT 1').get()){
 const salt=randomBytes(16).toString('hex');
 const pass=process.env.ADMIN_PASSWORD||randomBytes(12).toString('base64url');
 db.prepare('INSERT INTO users(email,hash,salt,name,role,unit) VALUES(?,?,?,?,?,?)').run(process.env.ADMIN_EMAIL||'yonetici@komsu.local',hashPassword(pass,salt),salt,process.env.ADMIN_NAME||'Melih Anıl Eroğlu','admin','');
 console.log('İlk yönetici: '+(process.env.ADMIN_EMAIL||'yonetici@komsu.local')+' Geçici şifre: '+pass);
 const seed={buildings:[{name:'A Blok',code:'A',toleranceDays:15,enforcementDays:90,interestRate:5,interestPeriod:'Aylık'},{name:'B Blok',code:'B',toleranceDays:30,enforcementDays:120,interestRate:5,interestPeriod:'Aylık'}],units:[{name:'Ayşe Kaya',unit:'A-01',building:'A',type:'Ev sahibi',phone:'',dues:2000,legalStatus:'Otomatik'},{name:'Murat Demir',unit:'A-02',building:'A',type:'Kiracı',phone:'',dues:2000,legalStatus:'Otomatik'},{name:'Selin Koç',unit:'B-08',building:'B',type:'Ev sahibi',phone:'',dues:2000,legalStatus:'Otomatik'}],requests:[{title:'A Blok asansör arızası',description:'Asansör 3. katta dururken ses çıkarıyor. Kontrol edilmesini rica ederim.',category:'Teknik bakım',priority:'Yüksek',status:'Yeni',unit:'A-01',assignee:'Atanmadı',date:'2026-12-01'},{title:'Bahçe aydınlatması',description:'Yürüyüş yolundaki iki lamba yanmıyor.',category:'Elektrik',priority:'Normal',status:'İşlemde',unit:'B-08',assignee:'Ahmet Yıldız',date:'2026-11-30'},{title:'Ortak alan temizliği',description:'B Blok giriş temizliği tamamlandı.',category:'Temizlik',priority:'Düşük',status:'Çözüldü',unit:'A-02',assignee:'Fatma Şen',date:'2026-11-29'}],transactions:[{title:'Aralık aidatı',unit:'A-01',type:'Borçlandırma',amount:2000,date:'2026-12-01',period:'2026-12',dueDate:'2026-12-10',source:'aidat'},{title:'Aralık aidat tahsilatı',unit:'A-01',type:'Tahsilat',amount:2000,date:'2026-12-01',period:'2026-12',method:'Havale / EFT'},{title:'Aralık aidatı',unit:'A-02',type:'Borçlandırma',amount:2000,date:'2026-12-01',period:'2026-12',dueDate:'2026-12-10',source:'aidat'},{title:'Asansör bakımı',unit:'Ortak alan',type:'Gider',amount:4500,date:'2026-12-01'}],announcements:[{title:'Aralık ayı yönetim bilgilendirmesi',description:'Değerli sakinlerimiz, Aralık aidatlarının son ödeme tarihi 10 Aralık’tır.',date:'2026-12-01'}],staff:[{name:'Ahmet Yıldız',title:'Teknik personel',phone:'',status:'Aktif'},{name:'Fatma Şen',title:'Temizlik görevlisi',phone:'',status:'Aktif'}],assets:[{name:'A Blok asansörü',location:'A Blok',date:'2026-12-15',status:'Bakım planlandı'}]};
 for(const [kind,rows] of Object.entries(seed))for(const row of rows)db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(row));
}
const kinds=['sites','buildings','units','requests','transactions','announcements','staff','assets','suppliers'];
const currentPlan=()=>db.prepare("SELECT value FROM settings WHERE key='plan'").get()?.value||'';
const list=kind=>db.prepare('SELECT * FROM records WHERE kind=? ORDER BY id DESC').all(kind).map(r=>({id:r.id,...JSON.parse(r.data)}));
// Older databases have no building records: create one per unit prefix ("A-01" → "A").
if(!list('buildings').length){
 const codes=[...new Set(list('units').map(buildingCodeOf).filter(Boolean))];
 for(const code of codes.length?codes:['A'])db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('buildings',JSON.stringify({name:code+' Blok',code,toleranceDays:15,enforcementDays:90,interestRate:0,interestPeriod:'Aylık'}));
}
// Yerleşkeler (sites): a "Site" with several blocks or a single "Apartman". Every building belongs to
// one. Older databases get one yerleşke named after the site setting, holding all buildings.
if(!list('sites').length){
 const name=db.prepare("SELECT value FROM settings WHERE key='siteName'").get()?.value||'Sitem';
 const info=db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('sites',JSON.stringify({name,type:list('buildings').length>1?'Site':'Apartman',address:'',district:'',city:'',lat:null,lng:null}));
 const siteId=String(info.lastInsertRowid);
 const update=db.prepare('UPDATE records SET data=? WHERE id=?');
 for(const b of list('buildings'))if(!b.site){const {id,...d}=b;update.run(JSON.stringify({...d,site:siteId}),id);}
 for(const kind of ['announcements','assets','transactions'])for(const r of list(kind))if((kind!=='transactions'||r.type==='Gider')&&!r.building&&r.site===undefined){const {id,...d}=r;update.run(JSON.stringify({...d,site:siteId}),id);}
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
class BadRequest extends Error{}
async function body(req,limit=65536){let data='';for await(const c of req){data+=c;if(data.length>limit)throw new BadRequest('İstek çok büyük');}try{return JSON.parse(data||'{}');}catch{throw new BadRequest('Geçersiz istek');}}
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validPeriod=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const attempts=new Map(),accountFails=new Map();
const PUBLIC_API=['/api/login','/api/register','/api/verify','/api/resend'];
const smsSent=new Map();
/** Creates a one-time code, sends it by SMS and returns what the client needs for the second step. */
async function challenge(purpose,phone,payload){
 const now=Date.now();const sent=(smsSent.get(phone)||[]).filter(t=>now-t<3600000);
 if(sent.length>=6)throw new BadRequest('Bu numaraya çok fazla kod gönderildi. Bir saat sonra tekrar deneyin.');
 const id=randomBytes(16).toString('hex'),code=otpCode(()=>randomInt(1e6)/1e6);
 try{await sendSms(phone,otpMessage(code,purpose));}catch(e){throw new BadRequest(e.message);}smsSent.set(phone,[...sent,now]);
 db.prepare('INSERT INTO otps VALUES(?,?,?,?,?,?,?,?,?)').run(id,purpose,payload.userId||null,phone,createHash('sha256').update(id+code).digest('hex'),JSON.stringify(payload),now+OTP_TTL_MS,0,now);
 return {twoFactor:true,challenge:id,phone:maskPhone(phone),...(smsMode()==='dev'?{devCode:code}:{})};
}
function startSession(res,u,client,extra={}){db.prepare('INSERT INTO audit(at,user_id,ip,action,detail) VALUES(?,?,?,?,?)').run(Date.now(),u.id,'','login',client==='mobile'?'mobil uygulama':'web');
 db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
 const t=randomBytes(32).toString('hex');
 // Mobile sessions last 30 days and the token is returned in the body (kept in the device's secure storage); web sessions use an HttpOnly cookie.
 // Veritabanında oturum anahtarının kendisi değil SHA-256 özeti tutulur; veritabanı sızsa bile oturumlar çalınamaz.
 if(client==='mobile'){db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sessionKey(t),u.id,Date.now()+30*86400000);return json(res,200,{ok:true,token:t,role:u.role,...extra});}
 db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sessionKey(t),u.id,Date.now()+86400000);res.setHeader('Set-Cookie',`session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.NODE_ENV==='production'?'; Secure':''}`);return json(res,200,{ok:true,role:u.role,...extra});
}
// Origins of the packaged mobile apps (Capacitor iOS: capacitor://localhost, Android: https://localhost).
const APP_ORIGINS=['capacitor://localhost','https://localhost','http://localhost','ionic://localhost',...String(process.env.APP_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean)];
// Roles: 'admin' (genel yönetici, whole site), 'manager' (bina yöneticisi, only the buildings in
// users.buildings), 'resident' (own unit only). Every read is filtered and every write is checked
// against the caller's building scope on the server.
// Ters vekil (Coolify/Traefik, Nginx) arkasında gerçek istemci IP'si X-Forwarded-For'dan okunur; TRUST_PROXY=1 olmalı.
const clientIp=req=>process.env.TRUST_PROXY==='1'?String(req.headers['x-forwarded-for']||'').split(',')[0].trim()||req.socket.remoteAddress||'':req.socket.remoteAddress||'';
export const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','same-origin');
 // Tarayıcı güvenlik başlıkları: yalnızca kendi betiklerimiz çalışır, sayfa başka sitelerce çerçevelenemez,
 // kamera/mikrofon/konum gibi izinler kapalıdır. Harita karoları OpenStreetMap'ten, yazı tipleri Google Fonts'tan gelir.
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://overpass-api.de https://router.project-osrm.org; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 if(url.pathname.startsWith('/api/')){
 // The iOS/Android app (Capacitor) calls the API from its own origin with a Bearer token.
 const origin=req.headers.origin;
 const appOrigin=!!origin&&APP_ORIGINS.includes(origin);
 if(appOrigin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS');res.setHeader('Access-Control-Max-Age','600');}
 if(req.method==='OPTIONS'){if(!appOrigin)return json(res,403,{error:'Geçersiz kaynak'});res.writeHead(204);return res.end();}
 // Herkese açık: sağlık kontrolü (Coolify/Docker) ve firma bilgisi (mobil uygulama "Firma kodu" doğrulaması).
 if(url.pathname==='/api/health'&&req.method==='GET'){db.prepare('SELECT 1').get();return json(res,200,{ok:true});}
 if(url.pathname==='/api/info'&&req.method==='GET')return json(res,200,{app:'komsu',name:db.prepare("SELECT value FROM settings WHERE key='siteName'").get()?.value||'',version:process.env.APP_VERSION||'1.1.0'});
 const bearer=(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!['GET','HEAD'].includes(req.method)&&origin&&origin!==`http://${req.headers.host}`&&origin!==`https://${req.headers.host}`&&!(appOrigin&&(bearer||PUBLIC_API.includes(url.pathname))))return json(res,403,{error:'Geçersiz kaynak'});
 // App requests authenticate only with the Bearer token, never with a cookie.
 const token=appOrigin?bearer:(bearer||(req.headers.cookie||'').match(/(?:^|; )session=([^;]+)/)?.[1]);
 const user=token?db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(sessionKey(token),Date.now()):null;
 if(PUBLIC_API.includes(url.pathname)&&req.method==='POST'){
 const key=clientIp(req);const a=attempts.get(key)||{n:0,time:Date.now()};if(Date.now()-a.time>600000){a.n=0;a.time=Date.now();}if(a.n>=30)return json(res,429,{error:'Çok fazla deneme. 10 dakika sonra tekrar deneyin.'});attempts.set(key,a);
 // Yalnızca başarısız girişler ve kod gönderimleri sayılır.
 const strike=()=>{a.n++;};
 const b=await body(req);
 if(url.pathname==='/api/login'){
 // Giriş: e-posta veya cep telefonu + şifre. Telefonu kayıtlı hesaplara SMS ile ikinci adım kodu gönderilir.
 const id=String(b.email||b.identifier||'').trim();const phone=normalizePhone(id);
 const u=id.includes('@')?db.prepare('SELECT * FROM users WHERE email=?').get(id.toLowerCase()):phone?db.prepare('SELECT * FROM users WHERE phone=?').get(phone):null;
 // Hesap bazlı kilit: aynı hesaba 15 dakikada 8 hatalı şifre denemesinden sonra geçici olarak giriş kapanır (farklı IP'lerden deneme de sayılır).
 const lock=accountFails.get(id.toLowerCase());if(lock&&lock.n>=8&&Date.now()-lock.time<900000)return json(res,429,{error:'Bu hesap için çok fazla hatalı deneme yapıldı. 15 dakika sonra tekrar deneyin.'});
 // Hesap yoksa da aynı süre harcanır; yanıt süresinden hesabın varlığı anlaşılmaz.
 const passOk=u?timingSafeEqual(scryptSync(String(b.password||''),u.salt,64),Buffer.from(u.hash,'hex')):(scryptSync(String(b.password||''),'komsu-yok',64),false);
 if(!passOk){strike();const f=lock&&Date.now()-lock.time<900000?lock:{n:0,time:Date.now()};f.n++;accountFails.set(id.toLowerCase(),f);return json(res,401,{error:'Giriş bilgileri hatalı'});}
 accountFails.delete(id.toLowerCase());
 // "Yönetici girişi" (role=admin) serves both the general admin and building managers.
 if(b.role!==undefined&&(b.role==='admin'?u.role==='resident':b.role!==u.role))return json(res,403,{error:u.role==='resident'?'Bu hesap bir sakin hesabıdır. Sakin girişini seçin.':'Bu hesap bir yönetici hesabıdır. Yönetici girişini seçin.'});
 if(u.phone&&smsMode()!=='off')return json(res,200,await challenge('login',u.phone,{userId:u.id,client:b.client}));
 return startSession(res,u,b.client);
 }
 if(url.pathname==='/api/register'){
 strike();
 // Hesap açma: ad, soyad, cep telefonu ve şifre. Telefon SMS koduyla doğrulanınca hesap açılır.
 if(smsMode()==='off')return json(res,503,{error:'SMS doğrulaması bu sunucuda henüz açılmadı. Hesabınızı yöneticiniz açabilir.'});
 const first=String(b.firstName||'').trim(),last=String(b.lastName||'').trim(),phone=normalizePhone(b.phone);
 if(!first||!last||first.length>60||last.length>60)return json(res,400,{error:'Adınızı ve soyadınızı girin'});
 if(!phone)return json(res,400,{error:'Cep telefonunuzu 05XX XXX XX XX biçiminde girin'});
 if(String(b.password||'').length<8)return json(res,400,{error:'Şifre en az 8 karakter olmalı'});
 if(db.prepare('SELECT id FROM users WHERE phone=?').get(phone))return json(res,409,{error:'Bu telefonla açılmış bir hesap var. Giriş yapın.'});
 const salt=randomBytes(16).toString('hex');
 return json(res,200,await challenge('register',phone,{name:first+' '+last,salt,hash:hashPassword(String(b.password),salt),client:b.client}));
 }
 if(url.pathname==='/api/verify'||url.pathname==='/api/resend'){
 db.prepare('DELETE FROM otps WHERE expires<=?').run(Date.now());
 const o=db.prepare('SELECT * FROM otps WHERE id=?').get(String(b.challenge||''));
 if(!o)return json(res,400,{error:'Kodun süresi doldu. Yeniden deneyin.'});
 if(url.pathname==='/api/resend'){
 if(Date.now()-o.created<30000)return json(res,429,{error:'Yeni kod için 30 saniye bekleyin'});
 db.prepare('DELETE FROM otps WHERE id=?').run(o.id);return json(res,200,await challenge(o.purpose,o.phone,JSON.parse(o.payload)));
 }
 const ok=/^\d{6}$/.test(String(b.code||''))&&timingSafeEqual(createHash('sha256').update(o.id+String(b.code)).digest(),Buffer.from(o.code_hash,'hex'));
 if(!ok){strike();const n=o.attempts+1;if(n>=OTP_MAX_ATTEMPTS){db.prepare('DELETE FROM otps WHERE id=?').run(o.id);return json(res,400,{error:'Çok fazla hatalı kod. Baştan başlayın.'});}db.prepare('UPDATE otps SET attempts=? WHERE id=?').run(n,o.id);return json(res,400,{error:`Kod hatalı. ${OTP_MAX_ATTEMPTS-n} deneme hakkınız kaldı.`});}
 db.prepare('DELETE FROM otps WHERE id=?').run(o.id);
 const p=JSON.parse(o.payload);
 if(o.purpose==='login'){const u=db.prepare('SELECT * FROM users WHERE id=?').get(p.userId);if(!u)return json(res,400,{error:'Hesap bulunamadı'});return startSession(res,u,p.client);}
 if(db.prepare('SELECT id FROM users WHERE phone=?').get(o.phone))return json(res,409,{error:'Bu telefonla açılmış bir hesap var. Giriş yapın.'});
 // Yönetimin yüklediği sakin listesinde bu telefon varsa hesap o daireye bağlanır; yoksa yönetici onayı bekler.
 const match=list('units').filter(x=>normalizePhone(x.phone)===o.phone);
 const unit=match.length===1&&!db.prepare("SELECT id FROM users WHERE role='resident' AND unit=?").get(match[0].unit)?match[0].unit:'';
 const info=db.prepare('INSERT INTO users(email,hash,salt,name,role,unit,buildings,phone) VALUES(NULL,?,?,?,?,?,?,?)').run(p.hash,p.salt,p.name,'resident',unit,'',o.phone);
 return startSession(res,db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid),p.client,{unit});
 }
 }
 if(!user)return json(res,401,{error:'Oturum açmanız gerekiyor'});
 if(url.pathname==='/api/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(sessionKey(token||''));res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true});}
 const ctx=context(user,{sites:list('sites'),buildings:list('buildings'),units:list('units')});
 const adminOnly=()=>json(res,403,{error:'Bu işlem yalnızca genel yönetici tarafından yapılabilir'});
 const outOfScope=()=>json(res,403,{error:'Bu kayıt yönettiğiniz binalara ait değil'});
 const audit=(action,detail='')=>db.prepare('INSERT INTO audit(at,user_id,ip,action,detail) VALUES(?,?,?,?,?)').run(Date.now(),user.id,clientIp(req),action,String(detail).slice(0,300));
 if(url.pathname==='/api/state'){
 const data={siteName:db.prepare("SELECT value FROM settings WHERE key='siteName'").get().value,users:db.prepare('SELECT id,email,name,role,unit,buildings,phone,listed FROM users').all(),transactions:list('transactions'),...Object.fromEntries(kinds.filter(k=>k!=='transactions').map(k=>[k,list(k)])),tasks:list('tasks')};
 const contacts=contactsFor(user,data.users,ctx);
 const messages=db.prepare('SELECT id,from_id AS "from",to_id AS "to",body,created AS at,read FROM messages WHERE room IS NULL AND (from_id=? OR to_id=?) ORDER BY id DESC LIMIT 400').all(user.id,user.id).reverse();
 const rooms=roomsFor(user,ctx,ctx.buildings).map(r=>({...r,last:db.prepare('SELECT last FROM room_reads WHERE user_id=? AND room=?').get(user.id,r.code)?.last||0}));
 const byId=new Map(data.users.map(u=>[u.id,u]));
 const roomMessages=rooms.flatMap(r=>db.prepare('SELECT id,from_id AS "from",room,body,created AS at FROM messages WHERE room=? ORDER BY id DESC LIMIT 200').all(r.code).reverse().map(m=>({...m,...senderFor(user,byId.get(m.from))})));
 const known=new Set(contacts.map(c=>c.id));
 // Eski bir konuşmanın karşı tarafı artık listede değilse adı yine de görünsün (yalnızca ad).
 for(const m of messages){const other=m.from===user.id?m.to:m.from;if(!known.has(other)){const u=data.users.find(x=>x.id===other);if(u){contacts.push({id:u.id,name:u.name,role:u.role,unit:'',building:'',inactive:true});known.add(other);}}}
 const planId=db.prepare("SELECT value FROM settings WHERE key='plan'").get()?.value||'';
 const license=user.role==='admin'?{plan:planId,units:data.units.length,plans:PLANS}:undefined;
 const notifications=db.prepare('SELECT id,title,body,link,created AS at,read FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 60').all(user.id);
 const allOutages=recordsOf('outages').filter(o=>o.end>Date.now());
 let outages;
 if(user.role==='resident'){const code=ctx.unitBuilding.get(user.unit);const b=ctx.buildings.find(x=>x.code===code);const site=b&&ctx.sites.find(x=>String(x.id)===String(b.site));outages=activeOutages(allOutages,site);}
 else outages=allOutages.filter(o=>ctx.sites.some(x=>ctx.visible('sites',x)&&affects(o,x))||user.role==='admin').sort((a,b)=>a.start-b.start);
 // Haftalık puanlama: sakin kendi binasının ortalamalarını ve bu haftaki kendi puanını görür; yönetim kapsamındaki binaları.
 const ratingRows=db.prepare('SELECT unit,building,week,scores,comment,created FROM ratings WHERE created>?').all(Date.now()-120*864e5).map(r=>({...r,scores:JSON.parse(r.scores)}));
 let ratings;
 if(user.role==='resident'){const code=ctx.unitBuilding.get(user.unit);const mine=ratingRows.find(r=>r.unit===user.unit&&r.week===isoWeek());ratings=code?{week:isoWeek(),mine:mine?{scores:mine.scores,comment:mine.comment}:null,summary:ratingSummary(ratingRows,[code])}:null;}
 else if(user.role!=='staff')ratings={week:isoWeek(),summary:ratingSummary(ratingRows,ctx.buildings.filter(b=>ctx.inScope(b.code)).map(b=>b.code))};
 return json(res,200,{...buildState(user,data),contacts,messages,rooms,roomMessages,license,notifications,ratings,outages,profile:{listed:user.listed!==0}});
 }
 if(url.pathname==='/api/password'&&req.method==='POST'){
 const b=await body(req);
 if(!timingSafeEqual(scryptSync(String(b.current||''),user.salt,64),Buffer.from(user.hash,'hex')))return json(res,400,{error:'Mevcut şifre hatalı'});
 if(String(b.next||'').length<8)return json(res,400,{error:'Yeni şifre en az 8 karakter olmalı'});
 const salt=randomBytes(16).toString('hex');db.prepare('UPDATE users SET hash=?,salt=? WHERE id=?').run(hashPassword(String(b.next),salt),salt,user.id);
 db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,sessionKey(token));
 return json(res,200,{ok:true});
 }
 // Bina gündemi: aynı binadaki sakinler paylaşılan bir soruna "ben de yaşıyorum" der (oy açılır/kapanır).
 const voteMatch=url.pathname.match(/^\/api\/requests\/(\d+)\/vote$/);
 if(voteMatch&&req.method==='POST'){
 const r=db.prepare("SELECT data FROM records WHERE id=? AND kind='requests'").get(Number(voteMatch[1]));const row=r&&JSON.parse(r.data);
 const sameBuilding=row&&user.unit&&ctx.unitBuilding.get(row.unit)===ctx.unitBuilding.get(user.unit);
 if(!row||!row.shared||(user.role==='resident'?!sameBuilding:!ctx.inScope(ctx.unitBuilding.get(row.unit))))return json(res,404,{error:'Gündem maddesi bulunamadı'});
 const votes=new Set(row.votes||[]);votes.has(user.id)?votes.delete(user.id):votes.add(user.id);
 db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify({...row,votes:[...votes]}),Number(voteMatch[1]));return json(res,200,{ok:true,votes:votes.size,voted:votes.has(user.id)});
 }
 // Mesajlaşma: yalnızca kişinin iletişim listesindekilere.
 if(url.pathname==='/api/messages'&&req.method==='POST'){
 const b=await body(req);const text=String(b.body||'').trim();const to=Number(b.to);
 if(!text||text.length>MESSAGE_MAX)return json(res,400,{error:'Mesaj 1-1000 karakter olmalı'});
 const now0=Date.now();if(db.prepare('SELECT COUNT(*) n FROM messages WHERE from_id=? AND created>?').get(user.id,now0-60000).n>=20)return json(res,429,{error:'Çok hızlı mesaj gönderiyorsunuz. Bir dakika sonra tekrar deneyin.'});
 if(b.room!==undefined){
 const room=String(b.room);if(!roomsFor(user,ctx,ctx.buildings).some(r=>r.code===room))return json(res,403,{error:'Bu bina sohbetine yazamazsınız'});
 const info=db.prepare('INSERT INTO messages(from_id,to_id,body,created,room,read) VALUES(?,0,?,?,?,1)').run(user.id,text,now0,room);
 db.prepare('INSERT INTO room_reads VALUES(?,?,?) ON CONFLICT(user_id,room) DO UPDATE SET last=excluded.last').run(user.id,room,Number(info.lastInsertRowid));
 return json(res,200,{ok:true,id:Number(info.lastInsertRowid)});
 }
 const users=db.prepare('SELECT id,name,role,unit,buildings,listed FROM users').all();
 if(!contactsFor(user,users,ctx).some(c=>c.id===to))return json(res,403,{error:'Bu kişiye mesaj gönderemezsiniz'});
 const now=Date.now();const recent=db.prepare('SELECT COUNT(*) n FROM messages WHERE from_id=? AND created>?').get(user.id,now-60000).n;
 if(recent>=20)return json(res,429,{error:'Çok hızlı mesaj gönderiyorsunuz. Bir dakika sonra tekrar deneyin.'});
 const info=db.prepare('INSERT INTO messages(from_id,to_id,body,created) VALUES(?,?,?,?)').run(user.id,to,text,now);return json(res,200,{ok:true,id:Number(info.lastInsertRowid)});
 }
 if(url.pathname==='/api/messages/read'&&req.method==='POST'){const b=await body(req);
 if(b.room!==undefined){const room=String(b.room);if(!roomsFor(user,ctx,ctx.buildings).some(r=>r.code===room))return json(res,403,{error:'Bu bina sohbetine erişiminiz yok'});const last=db.prepare('SELECT MAX(id) m FROM messages WHERE room=?').get(room).m||0;db.prepare('INSERT INTO room_reads VALUES(?,?,?) ON CONFLICT(user_id,room) DO UPDATE SET last=excluded.last').run(user.id,room,last);return json(res,200,{ok:true});}
 db.prepare('UPDATE messages SET read=1 WHERE to_id=? AND from_id=? AND room IS NULL').run(user.id,Number(b.peer));return json(res,200,{ok:true});}
 // Bina gündemi fotoğrafları: talep başına en fazla 3. Yalnızca talebi açan daire veya binanın yöneticisi ekler;
 // aynı binadaki sakinler (paylaşılan talepler için) ve yetkili yöneticiler görüntüler.
 const photoReq=url.pathname.match(/^\/api\/requests\/(\d+)\/photos$/);const photoGet=url.pathname.match(/^\/api\/photos\/(\d+)$/);
 if(photoReq||photoGet){
 const reqId=photoReq?Number(photoReq[1]):db.prepare('SELECT request_id FROM photos WHERE id=?').get(Number(photoGet[1]))?.request_id;
 const r=reqId&&db.prepare("SELECT data FROM records WHERE id=? AND kind='requests'").get(reqId);const row=r&&JSON.parse(r.data);
 const code=row&&ctx.unitBuilding.get(row.unit);
 const canSee=row&&(user.role==='resident'?(row.unit===user.unit||(row.shared&&code&&code===ctx.unitBuilding.get(user.unit))):ctx.inScope(code));
 if(!canSee)return json(res,404,{error:'Fotoğraf bulunamadı'});
 if(photoGet&&req.method==='GET'){const ph=db.prepare('SELECT mime,file,data FROM photos WHERE id=?').get(Number(photoGet[1]));const fp=ph.file&&path.join(PHOTO_DIR,path.basename(ph.file));if(fp&&!existsSync(fp))return json(res,404,{error:'Fotoğraf bulunamadı'});res.writeHead(200,{'Content-Type':ph.mime,'Cache-Control':'private, max-age=86400','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':'inline'});return res.end(fp?readFileSync(fp):Buffer.from(ph.data));}
 if(photoReq&&req.method==='POST'){
 if(user.role==='resident'&&row.unit!==user.unit)return json(res,403,{error:'Yalnızca kendi talebinize fotoğraf ekleyebilirsiniz'});
 const ids=Array.isArray(row.photos)?row.photos:[];if(ids.length>=MAX_PHOTOS)return json(res,400,{error:`Bir talebe en fazla ${MAX_PHOTOS} fotoğraf eklenebilir`});
 let ph;try{ph=parsePhoto((await body(req,2_200_000)).data);}catch(e){if(e instanceof BadRequest)throw e;return json(res,400,{error:e.message});}
 const info=db.prepare("INSERT INTO photos(request_id,user_id,mime,data,created) VALUES(?,?,?,x'',?)").run(reqId,user.id,ph.mime,Date.now());
 const pid=Number(info.lastInsertRowid);const pf=`${pid}.${EXT[ph.mime]}`;writeFileSync(path.join(PHOTO_DIR,pf),ph.bytes);db.prepare('UPDATE photos SET file=? WHERE id=?').run(pf,pid);db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify({...row,photos:[...ids,pid]}),reqId);return json(res,200,{ok:true,id:pid});
 }
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 if(url.pathname==='/api/profile'&&req.method==='POST'){const b=await body(req);db.prepare('UPDATE users SET listed=? WHERE id=?').run(b.listed?1:0,user.id);return json(res,200,{ok:true});}
 if(url.pathname==='/api/notifications/read'&&req.method==='POST'){const b=await body(req);if(Array.isArray(b.ids))for(const i of b.ids.slice(0,200))db.prepare('UPDATE notifications SET read=1 WHERE id=? AND user_id=?').run(Number(i),user.id);else db.prepare('UPDATE notifications SET read=1 WHERE user_id=?').run(user.id);return json(res,200,{ok:true});}
 // Haftalık değerlendirme: her daire haftada bir kez puan verir, aynı hafta içinde değiştirebilir.
 if(url.pathname==='/api/ratings'&&req.method==='POST'){
 if(user.role!=='resident'||!user.unit)return json(res,403,{error:'Puanlamayı daireye bağlı sakinler yapabilir'});
 let r;try{r=validateRating(await body(req));}catch(e){if(e instanceof BadRequest)throw e;return json(res,400,{error:e.message});}
 db.prepare('INSERT INTO ratings(unit,building,week,scores,comment,created) VALUES(?,?,?,?,?,?) ON CONFLICT(unit,week) DO UPDATE SET scores=excluded.scores,comment=excluded.comment,created=excluded.created').run(user.unit,ctx.unitBuilding.get(user.unit)||'',isoWeek(),JSON.stringify(r.scores),r.comment,Date.now());
 audit('rating',isoWeek());return json(res,200,{ok:true});
 }
 // Görevler: yönetici talepten veya doğrudan görevliye (bina görevlisi vb.) iş açar; görevliye bildirim ve SMS gider.
 const taskMatch=url.pathname.match(/^\/api\/tasks(?:\/(\d+))?$/);
 if(taskMatch){
 const tasks=list('tasks');const staff=allUsers().filter(u=>u.role==='staff');
 if(req.method==='POST'&&!taskMatch[1]){
 if(!['admin','manager'].includes(user.role))return adminOnly();
 let t;try{t=validateTask(await body(req),{ctx,staff,requests:list('requests')});}catch(e){if(e instanceof BadRequest)throw e;return json(res,400,{error:e.message});}
 const row={...t,status:'Açık',createdBy:user.id,createdByName:user.name,createdAt:Date.now(),note:''};
 const tid=Number(db.prepare("INSERT INTO records(kind,data) VALUES('tasks',?)").run(JSON.stringify(row)).lastInsertRowid);
 const n=taskNotice(row);await notifyUsers([t.assignee],n.title,n.body,'tasks/'+tid,true);
 if(t.request){const rr=db.prepare("SELECT data FROM records WHERE id=? AND kind='requests'").get(t.request);const rd=JSON.parse(rr.data);db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify({...rd,status:rd.status==='Yeni'?'İşlemde':rd.status,assignee:t.assigneeName}),t.request);
  await notifyUsers(residentsOf(rd.unit,allUsers()).map(u=>u.id),'Talebiniz işleme alındı',`${rd.title}: ${t.assigneeName} görevlendirildi.`,'requests');}
 audit('task',`#${tid} ${t.title} → ${t.assigneeName}`);return json(res,200,{ok:true,id:tid});
 }
 const cur=tasks.find(x=>x.id===Number(taskMatch[1]));if(!cur)return json(res,404,{error:'Görev bulunamadı'});
 const mine=user.role==='staff'&&cur.assignee===user.id;const manages=['admin','manager'].includes(user.role)&&ctx.inScope(cur.building);
 if(!mine&&!manages)return json(res,404,{error:'Görev bulunamadı'});
 if(req.method==='DELETE'){if(!manages)return adminOnly();db.prepare("DELETE FROM records WHERE id=? AND kind='tasks'").run(cur.id);audit('DELETE tasks',`#${cur.id} ${cur.title}`);return json(res,200,{ok:true});}
 if(req.method==='PATCH'){
 const b=await body(req);const status=b.status===undefined?cur.status:String(b.status);if(!TASK_STATUSES.includes(status))return json(res,400,{error:'Geçerli bir durum seçin'});
 const note=b.note===undefined?cur.note:String(b.note).trim().slice(0,500);
 let next={...cur,status,note};delete next.id;
 if(manages&&b.assignee!==undefined){try{const t=validateTask({...cur,...b,request:cur.request},{ctx,staff,requests:list('requests')});next={...next,...t};}catch(e){return json(res,400,{error:e.message});}}
 if(status==='Tamamlandı'&&cur.status!=='Tamamlandı')next.doneAt=Date.now();if(status!=='Tamamlandı')delete next.doneAt;
 db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify(next),cur.id);
 if(status!==cur.status){
  const all=allUsers();const who=user.role==='staff'?user.name:'Yönetim';
  await notifyUsers([...managersOf(cur.building,all).map(u=>u.id),cur.createdBy].filter(i=>i!==user.id),`Görev ${status.toLocaleLowerCase('tr')}: ${cur.title}`,`${who}${note?': '+note:''}`,'tasks/'+cur.id);
  if(user.role!=='staff'&&cur.assignee!==user.id)await notifyUsers([next.assignee],`Görev durumu: ${status}`,cur.title,'tasks/'+cur.id);
  if(cur.request&&status==='Tamamlandı'){const rr=db.prepare("SELECT data FROM records WHERE id=? AND kind='requests'").get(cur.request);if(rr){const rd=JSON.parse(rr.data);db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify({...rd,status:'Çözüldü'}),cur.request);await notifyUsers(residentsOf(rd.unit,all).map(u=>u.id),'Talebiniz çözüldü',rd.title+(note?` · ${note}`:''),'requests');}}
 }
 audit('task/status',`#${cur.id} ${cur.title}: ${status}`);return json(res,200,{ok:true});
 }
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 // İşlem kayıtları: yalnızca genel yönetici. Varsayılan son 7 gün; filtreyle eskiler gelir.
 if(url.pathname==='/api/audit'&&req.method==='GET'){
 if(user.role!=='admin')return adminOnly();
 const names=new Map(allUsers().map(u=>[u.id,u.name]));const q=Object.fromEntries(url.searchParams);
 const start=q.from?Date.parse(q.from+'T00:00:00'):Date.now()-7*864e5;
 const rows=db.prepare('SELECT id,at,user_id,ip,action,detail FROM audit WHERE at>=? ORDER BY id DESC').all(start).map(r=>({...r,name:names.get(r.user_id)||'Silinmiş kullanıcı',label:auditLabel(r.action)}));
 const total=db.prepare('SELECT COUNT(*) n, MIN(at) oldest FROM audit').get();
 return json(res,200,{...auditPage(auditFilter(rows,q),q.page),total:total.n,oldest:total.oldest});
 }
 // Planlı kesintiler: yönetim resmî duyurudan ekler; etkilenen binalara bildirim gider.
 const outMatch=url.pathname.match(/^\/api\/outages(?:\/(\d+))?$/);
 if(outMatch){
 if(!['admin','manager'].includes(user.role))return adminOnly();
 if(req.method==='POST'&&!outMatch[1]){let o;try{o=validateOutage(await body(req));}catch(e){if(e instanceof BadRequest)throw e;return json(res,400,{error:e.message});}
  const oid=Number(db.prepare("INSERT INTO records(kind,data) VALUES('outages',?)").run(JSON.stringify({...o,createdBy:user.id,createdAt:Date.now()})).lastInsertRowid);const r=await announceOutage(o,ctx.scope);audit('POST outages',`${o.type} · ${o.district}`);return json(res,200,{ok:true,id:oid,...r});}
 if(req.method==='DELETE'&&outMatch[1]){const row=recordsOf('outages').find(x=>x.id===Number(outMatch[1]));if(!row)return json(res,404,{error:'Kayıt bulunamadı'});if(user.role!=='admin'&&row.createdBy!==user.id)return adminOnly();db.prepare('DELETE FROM records WHERE id=?').run(row.id);audit('DELETE outages',row.type);return json(res,200,{ok:true});}
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 // Görevliler yalnızca yukarıdaki uçları (durum, mesaj, görev, bildirim) kullanır.
 if(user.role==='staff')return json(res,403,{error:'Bu işlem için yönetici yetkisi gerekiyor'});
 if(user.role==='resident'&&!(url.pathname==='/api/requests'&&req.method==='POST'))return json(res,403,{error:'Bu işlem için yönetici yetkisi gerekiyor'});
 if(url.pathname==='/api/settings'&&req.method==='POST'){
 if(user.role!=='admin')return adminOnly();
 const b=await body(req);
 if(b.plan!==undefined){const p=planById(String(b.plan));if(!p)return json(res,400,{error:'Geçerli bir paket seçin'});const n=list('units').length;if(p.max!=null&&n>p.max)return json(res,400,{error:`${p.name} paketi en fazla ${p.max} daire içerir; kayıtlı ${n} daireniz var.`});db.prepare("INSERT INTO settings VALUES('plan',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(p.id);audit('plan',p.id);return json(res,200,{ok:true});}
 if(!String(b.siteName||'').trim()||b.siteName.length>100)return json(res,400,{error:'Geçerli bir site adı girin'});db.prepare("UPDATE settings SET value=? WHERE key='siteName'").run(b.siteName.trim());return json(res,200,{ok:true});
 }
 // Bulk monthly dues: one charge per unit for the period, skipping units already charged.
 if(url.pathname==='/api/dues'&&req.method==='POST'){
 const b=await body(req);
 if(!validPeriod(b.period||''))return json(res,400,{error:'Geçerli bir aidat dönemi seçin'});
 if(!validDate(b.dueDate||''))return json(res,400,{error:'Geçerli bir son ödeme tarihi girin'});
 const scope=String(b.building||'Tümü');const onlySite=String(b.site||'');
 if(scope!=='Tümü'&&!ctx.inScope(scope))return outOfScope();
 const existing=list('transactions').filter(t=>t.type==='Borçlandırma'&&t.source==='aidat'&&t.period===b.period);
 const label=new Intl.DateTimeFormat('tr-TR',{month:'long',year:'numeric'}).format(new Date(b.period+'-01T12:00:00'));
 let created=0,skipped=0;
 for(const u of ctx.units){
 const code=buildingCodeOf(u);
 if(!ctx.inScope(code)||(scope!=='Tümü'&&code!==scope)||(onlySite&&ctx.siteOfBuilding.get(code)!==onlySite))continue;
 const amount=Math.round(Number(u.dues)*100)/100;
 if(!(amount>0)||existing.some(t=>t.unit===u.unit)){skipped++;continue;}
 db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('transactions',JSON.stringify({title:label.charAt(0).toLocaleUpperCase('tr')+label.slice(1)+' aidatı',unit:u.unit,type:'Borçlandırma',amount,date:today(),period:b.period,dueDate:b.dueDate,source:'aidat'}));created++;
 }
 return json(res,200,{ok:true,created,skipped});
 }
 // Excel ile toplu sakin yükleme: bir binanın dairelerini oluşturur veya günceller.
 if(url.pathname==='/api/units/import'&&req.method==='POST'){
 const b=await body(req,2_000_000);const code=String(b.building||'');
 if(!ctx.buildings.some(x=>x.code===code))return json(res,400,{error:'Bina seçin'});
 if(!ctx.inScope(code))return outOfScope();
 if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>2000)return json(res,400,{error:'Listede satır bulunamadı (en fazla 2000 satır)'});
 const existingUnits=ctx.units.filter(u=>buildingCodeOf(u)===code);
 const {items,valid}=validateImport(b.rows,{building:code,existingUnits,defaultDues:existingUnits[0]?.dues||0});
 const others=ctx.units.filter(u=>buildingCodeOf(u)!==code);
 for(const it of valid)if(others.some(u=>u.unit===it.unit))it.errors.push(it.unit+' başka bir binada kayıtlı');
 const ok=valid.filter(i=>!i.errors.length);let created=0,updated=0;
 const quota=quotaError(currentPlan(),list('units').length,ok.filter(i=>!i.id).length);if(quota)return json(res,402,{error:quota});
 for(const it of ok){const row=importedUnit(it,code);if(it.id){const cur=existingUnits.find(u=>u.id===it.id);db.prepare('UPDATE records SET data=? WHERE id=?').run(JSON.stringify({...cur,...row,id:undefined}),it.id);updated++;}else{db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run('units',JSON.stringify({...row,legalStatus:'Otomatik'}));created++;}}
 audit('units/import',`${code}: ${created} yeni, ${updated} güncellendi`);return json(res,200,{ok:true,created,updated,errors:items.filter(i=>i.errors.length).map(i=>({line:i.line,unit:i.unit,errors:i.errors}))});
 }
 const [, ,kind,id]=url.pathname.split('/');
 if(kind==='users'&&req.method==='POST'){
 const b=await body(req);const email=String(b.email||'').trim().toLowerCase(),phone=normalizePhone(b.phone);const name=String(b.name||[b.firstName,b.lastName].filter(Boolean).join(' ')).trim();
 if(!name||!ROLES.includes(b.role))return json(res,400,{error:'Ad soyad ve yetki seçin'});
 if(!email&&!phone)return json(res,400,{error:'Cep telefonu veya e-posta girin'});
 if(b.phone&&!phone)return json(res,400,{error:'Cep telefonu 05XX XXX XX XX biçiminde olmalı'});
 if(email&&!/^\S+@\S+\.\S+$/.test(email))return json(res,400,{error:'Geçerli bir e-posta girin'});
 if(String(b.password||'').length<8)return json(res,400,{error:'İlk şifre en az 8 karakter olmalı'});
 if(user.role!=='admin'&&!['resident','staff'].includes(b.role))return json(res,403,{error:'Bina yöneticileri yalnızca sakin ve görevli hesabı açabilir'});
 if(b.role==='resident'&&!ctx.units.some(u=>u.unit===b.unit))return json(res,400,{error:'Sakin için kayıtlı bir daire seçin'});
 if(b.role==='resident'&&!ctx.inScope(ctx.unitBuilding.get(b.unit)))return outOfScope();
 const managed=(Array.isArray(b.buildings)?b.buildings:String(b.buildings||'').split(',')).map(x=>String(x).trim()).filter(Boolean);
 if(['manager','staff'].includes(b.role)&&(!managed.length||managed.some(c=>!ctx.buildings.some(x=>x.code===c))))return json(res,400,{error:b.role==='staff'?'Görevlinin çalışacağı en az bir bina seçin':'Bina yöneticisi için en az bir bina seçin'});
 if(b.role==='staff'&&managed.some(c=>!ctx.inScope(c)))return outOfScope();
 if(email&&db.prepare('SELECT id FROM users WHERE email=?').get(email))return json(res,409,{error:'Bu e-posta zaten kayıtlı'});
 if(phone&&db.prepare('SELECT id FROM users WHERE phone=?').get(phone))return json(res,409,{error:'Bu telefon zaten kayıtlı'});
 const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users(email,hash,salt,name,role,unit,buildings,phone) VALUES(?,?,?,?,?,?,?,?)').run(email||null,hashPassword(b.password,salt),salt,name,b.role,b.role==='resident'?b.unit:'',['manager','staff'].includes(b.role)?[...new Set(managed)].join(','):'',phone||null);audit('POST users',`${name} (${b.role})`);return json(res,200,{ok:true});
 }
 if(kind==='users'&&req.method==='PATCH'){
 // Only the general admin changes a manager's buildings.
 const target=db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));if(!target)return json(res,404,{error:'Kullanıcı bulunamadı'});
 const b=await body(req);
 // A resident who signed up by phone is linked to a unit by the admin or the unit's building manager.
 if(target.role==='resident'){
 if(!ctx.units.some(u=>u.unit===b.unit))return json(res,400,{error:'Kayıtlı bir daire seçin'});
 if(!ctx.inScope(ctx.unitBuilding.get(b.unit))||(target.unit&&!ctx.inScope(ctx.unitBuilding.get(target.unit))))return outOfScope();
 db.prepare('UPDATE users SET unit=? WHERE id=?').run(b.unit,target.id);return json(res,200,{ok:true});
 }
 const managed=(Array.isArray(b.buildings)?b.buildings:[]).filter(c=>ctx.buildings.some(x=>x.code===c));
 if(target.role==='staff'){if(!managed.length)return json(res,400,{error:'Görevlinin çalışacağı en az bir bina seçin'});if(user.role!=='admin'&&(managed.some(c=>!ctx.inScope(c))||String(target.buildings||'').split(',').filter(Boolean).some(c=>!ctx.inScope(c))))return outOfScope();db.prepare('UPDATE users SET buildings=? WHERE id=?').run([...new Set(managed)].join(','),target.id);audit('PATCH users',target.name);return json(res,200,{ok:true});}
 if(user.role!=='admin')return adminOnly();
 if(target.role!=='manager'||!managed.length)return json(res,400,{error:'Bina yöneticisi için en az bir bina seçin'});
 db.prepare('UPDATE users SET buildings=? WHERE id=?').run([...new Set(managed)].join(','),target.id);return json(res,200,{ok:true});
 }
 if(kind==='users'&&req.method==='DELETE'){
 if(Number(id)===user.id)return json(res,400,{error:'Kendi hesabınızı silemezsiniz'});
 const target=db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
 if(!target)return json(res,404,{error:'Kullanıcı bulunamadı'});
 if(user.role!=='admin'&&!(target.role==='resident'&&ctx.inScope(ctx.unitBuilding.get(target.unit)))&&!(target.role==='staff'&&String(target.buildings||'').split(',').filter(Boolean).every(c=>ctx.inScope(c))))return outOfScope();
 audit('DELETE users',target.name);
 db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(id));db.prepare('DELETE FROM users WHERE id=?').run(Number(id));return json(res,200,{ok:true});
 }
 if(!kinds.includes(kind))return json(res,404,{error:'Bulunamadı'});
 if(user.role==='manager'&&(kind==='staff'||(['buildings','sites'].includes(kind)&&req.method!=='PATCH')))return adminOnly();
 const existingRow=['PATCH','DELETE'].includes(req.method)?(()=>{const r=db.prepare('SELECT data FROM records WHERE id=? AND kind=?').get(Number(id),kind);return r?{id:Number(id),...JSON.parse(r.data)}:null;})():null;
 if(['PATCH','DELETE'].includes(req.method)&&!existingRow)return json(res,404,{error:'Kayıt bulunamadı'});
 if(existingRow&&user.role!=='resident'&&!ctx.writable(kind,existingRow))return outOfScope();
 if(req.method==='DELETE'){
 const row=existingRow;
 if(kind==='sites'&&ctx.siteBuildings(row.id).length)return json(res,409,{error:'Bu yerleşkede binalar var. Önce binaları silin veya başka yerleşkeye taşıyın.'});
 if(kind==='suppliers'&&list('transactions').some(t=>String(t.supplier)===String(row.id)))return json(res,409,{error:'Bu tedarikçiye bağlı gider kayıtları var. Tedarikçiyi silmek yerine durumunu “Pasif” yapın.'});
 if(kind==='buildings'&&ctx.units.some(u=>buildingCodeOf(u)===row.code))return json(res,409,{error:'Bu binaya bağlı daireler var. Önce daireleri başka binaya taşıyın veya silin.'});
 if(kind==='buildings'&&db.prepare("SELECT id FROM users WHERE role='manager' AND (','||buildings||',') LIKE ?").get('%,'+row.code+',%'))return json(res,409,{error:'Bu binaya atanmış bina yöneticisi var. Önce yöneticinin binalarını değiştirin.'});
 if(kind==='units'&&list('transactions').some(t=>t.unit===row.unit))return json(res,409,{error:'Bu dairenin muhasebe kayıtları var. Daireyi silmeden önce kayıtlarını silin.'});
 if(kind==='units'&&db.prepare("SELECT id FROM users WHERE role='resident' AND unit=?").get(row.unit))return json(res,409,{error:'Bu daireye bağlı sakin hesabı var. Önce kullanıcıyı silin.'});
 db.prepare('DELETE FROM records WHERE id=? AND kind=?').run(Number(id),kind);if(kind==='requests')removePhotos(Number(id));audit('DELETE '+kind,String(id));return json(res,200,{ok:true});
 }
 if(req.method==='POST'||req.method==='PATCH'){
 const b=await body(req);delete b.id;if(user.role==='resident'){if(!user.unit)return json(res,403,{error:'Hesabınız henüz bir daireye bağlanmadı'});b.unit=user.unit;b.status='Yeni';b.assignee='Atanmadı';b.shared=!!b.shared;b.votes=b.shared?[user.id]:[];b.photos=[];}else if(kind==='requests'){b.shared=!!b.shared;b.votes=Array.isArray(existingRow?.votes)?existingRow.votes:[];b.photos=Array.isArray(existingRow?.photos)?existingRow.photos:[];}const required={sites:['name','type'],suppliers:['name','category'],buildings:['name','code','site'],units:['name','unit','building'],requests:['title','description','status'],transactions:['title','type','amount'],announcements:['title','description'],staff:['name','title'],assets:['name','location']}[kind];
 if(required.some(k=>b[k]===undefined||String(b[k]).trim()===''))return json(res,400,{error:'Zorunlu alanları doldurun'});
 if(['announcements','assets'].includes(kind)||(kind==='transactions'&&b.type==='Gider')){
 // Target: one building, one whole yerleşke ("site") or, with both empty, every yerleşke.
 b.building=String(b.building||'');b.site=String(b.site||'');
 if(b.building){if(!ctx.buildings.some(x=>x.code===b.building))return json(res,400,{error:'Kayıtlı bir bina seçin'});b.site=ctx.siteOfBuilding.get(b.building)||'';}
 else if(b.site&&!ctx.sites.some(x=>String(x.id)===b.site))return json(res,400,{error:'Kayıtlı bir site / apartman seçin'});
 }
 if(kind==='sites'){
 delete b.buildingCount;b.name=String(b.name).trim();if(b.name.length>100)return json(res,400,{error:'Ad en fazla 100 karakter olabilir'});
 if(!SITE_TYPES.includes(b.type))return json(res,400,{error:'Tür Site veya Apartman olmalı'});
 for(const k of ['address','district','city','phone'])b[k]=String(b[k]||'').trim().slice(0,200);
 const coord=(v,max)=>v===''||v===null||v===undefined?null:Number(v);
 b.lat=coord(b.lat);b.lng=coord(b.lng);
 if((b.lat===null)!==(b.lng===null)||(b.lat!==null&&(!Number.isFinite(b.lat)||!Number.isFinite(b.lng)||Math.abs(b.lat)>90||Math.abs(b.lng)>180)))return json(res,400,{error:'Konum için geçerli enlem ve boylam girin (veya haritadan seçin)'});
 }
 if(kind==='suppliers'){
 b.name=String(b.name).trim();
 if(!SUPPLIER_CATEGORIES.includes(b.category))return json(res,400,{error:'Geçerli bir hizmet kategorisi seçin'});
 const codes=(Array.isArray(b.buildings)?b.buildings:String(b.buildings||'').split(',')).map(x=>String(x).trim()).filter(Boolean);
 if(!codes.length||codes.some(c=>!ctx.buildings.some(x=>x.code===c)))return json(res,400,{error:'Tedarikçinin hizmet verdiği en az bir bina seçin'});
 b.buildings=[...new Set(codes)];
 if(b.email&&!/^\S+@\S+\.\S+$/.test(b.email))return json(res,400,{error:'Geçerli bir e-posta girin'});
 if(b.taxNumber&&!/^\d{10,11}$/.test(String(b.taxNumber)))return json(res,400,{error:'Vergi / TC kimlik numarası 10 veya 11 haneli olmalı'});
 if(b.iban){b.iban=String(b.iban).replace(/\s+/g,'').toUpperCase();if(!/^TR\d{24}$/.test(b.iban))return json(res,400,{error:'IBAN TR ile başlayan 26 karakter olmalı'});}
 for(const k of ['contractStart','contractEnd'])if(b[k]&&!validDate(b[k]))return json(res,400,{error:'Geçerli sözleşme tarihi girin'});
 if(b.contractStart&&b.contractEnd&&b.contractEnd<b.contractStart)return json(res,400,{error:'Sözleşme bitişi başlangıçtan önce olamaz'});
 if(b.monthlyFee!==undefined&&b.monthlyFee!==''&&(!Number.isFinite(Number(b.monthlyFee))||Number(b.monthlyFee)<0))return json(res,400,{error:'Geçerli bir aylık ücret girin'});
 if(b.rating!==undefined&&b.rating!==''&&![1,2,3,4,5].includes(Number(b.rating)))return json(res,400,{error:'Puan 1–5 arasında olmalı'});
 b.status=b.status==='Pasif'?'Pasif':'Aktif';
 }
 if(kind==='buildings'){
 b.name=String(b.name).trim();b.code=String(b.code).trim().toLocaleUpperCase('tr');b.site=String(b.site);
 for(const [k,lo,hi] of [['floors',1,80],['perFloor',1,20]]){if(b[k]===''||b[k]==null){delete b[k];continue;}const n=Number(b[k]);if(!Number.isInteger(n)||n<lo||n>hi)return json(res,400,{error:k==='floors'?'Kat sayısı 1-80 arasında olmalı':'Kattaki daire sayısı 1-20 arasında olmalı'});b[k]=n;}
 if(!ctx.sites.some(x=>String(x.id)===b.site))return json(res,400,{error:'Binanın bağlı olduğu site / apartmanı seçin'});
 if(user.role==='manager'&&existingRow&&String(existingRow.site)!==b.site)return outOfScope();
 if(!/^[0-9A-ZÇĞİÖŞÜ]{1,10}$/.test(b.code))return json(res,400,{error:'Bina kodu harf ve rakamlardan oluşmalı (ör. A)'});
 const previous=existingRow;
 if(ctx.buildings.some(x=>x.code===b.code&&x.id!==Number(id)))return json(res,409,{error:'Bu bina kodu zaten kullanılıyor'});
 if(previous&&previous.code!==b.code&&(user.role!=='admin'||ctx.units.some(u=>buildingCodeOf(u)===previous.code)||db.prepare("SELECT id FROM users WHERE role='manager' AND (','||buildings||',') LIKE ?").get('%,'+previous.code+',%')))return json(res,409,{error:'Dairesi veya yöneticisi olan binanın kodu değiştirilemez'});
 const t=Number(b.toleranceDays),e=Number(b.enforcementDays),rate=Number(b.interestRate);
 if(!Number.isInteger(t)||t<0||t>365)return json(res,400,{error:'Tolerans süresi 0–365 gün arasında olmalı'});
 if(!Number.isInteger(e)||e<=t||e>3650)return json(res,400,{error:'İcra takibi süresi tolerans süresinden uzun olmalı'});
 if(!Number.isFinite(rate)||rate<0||rate>100)return json(res,400,{error:'Faiz oranı %0–100 arasında olmalı'});
 if(!INTEREST_PERIODS[b.interestPeriod])return json(res,400,{error:'Faiz dönemi günlük, aylık veya yıllık olmalı'});
 Object.assign(b,normalizePolicy({toleranceDays:t,enforcementDays:e,interestRate:rate,interestPeriod:b.interestPeriod}));
 }
 if(kind==='units'){
 if(ctx.units.some(u=>u.unit===b.unit&&u.id!==Number(id)))return json(res,409,{error:'Bu daire zaten kayıtlı'});
 if(!ctx.buildings.some(x=>x.code===b.building))return json(res,400,{error:'Kayıtlı bir bina seçin'});
 if(b.dues!==undefined&&b.dues!==''&&(!Number.isFinite(Number(b.dues))||Number(b.dues)<0))return json(res,400,{error:'Geçerli bir aidat tutarı girin'});
 if(!LEGAL_OVERRIDES.includes(b.legalStatus))b.legalStatus='Otomatik';
 if(req.method==='POST'){const quota=quotaError(currentPlan(),list('units').length);if(quota)return json(res,402,{error:quota});}
 if(existingRow&&existingRow.unit!==b.unit&&list('transactions').some(t=>t.unit===existingRow.unit))return json(res,409,{error:'Muhasebe kaydı olan dairenin numarası değiştirilemez'});
 }
 if(kind==='transactions'&&(!['Borçlandırma','Tahsilat','Gider'].includes(b.type)||!Number.isFinite(Number(b.amount))||Number(b.amount)<=0))return json(res,400,{error:'Geçerli işlem ve pozitif tutar girin'});
 if(kind==='transactions'){
 if(!b.unit || (b.type!=='Gider'&&!ctx.units.some(u=>u.unit===b.unit)))return json(res,400,{error:'Kayıtlı bir daire seçin'});
 if(b.type==='Gider'){b.unit='Ortak alan';if(b.supplier&&!list('suppliers').some(x=>String(x.id)===String(b.supplier)))return json(res,400,{error:'Kayıtlı bir tedarikçi seçin'});if(!b.supplier)delete b.supplier;}else{delete b.building;delete b.site;delete b.supplier;}
 if(b.period&&!validPeriod(b.period))return json(res,400,{error:'Geçerli dönem seçin'});
 if(b.date&&!validDate(b.date))return json(res,400,{error:'Geçerli işlem tarihi girin'});
 if(b.dueDate&&!validDate(b.dueDate))return json(res,400,{error:'Geçerli son ödeme tarihi girin'});
 if(b.type!=='Borçlandırma')delete b.dueDate;
 if(b.type!=='Tahsilat')delete b.method;
 b.amount=Math.round(Number(b.amount)*100)/100;
 }
 if(kind==='requests'&&!['Yeni','İşlemde','Çözüldü'].includes(b.status))return json(res,400,{error:'Geçersiz durum'});
 if(kind==='requests'&&user.role!=='resident'&&!ctx.units.some(u=>u.unit===b.unit))return json(res,400,{error:'Kayıtlı bir daire seçin'});
 if(user.role!=='resident'&&!ctx.writable(kind,kind==='sites'?{...b,id:Number(id)}:b))return outOfScope();
 let newId=Number(id);if(req.method==='PATCH')db.prepare('UPDATE records SET data=? WHERE id=? AND kind=?').run(JSON.stringify(b),Number(id),kind);else newId=Number(db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(b)).lastInsertRowid);
 audit(req.method+' '+kind,String(newId)+(b.title?' '+String(b.title).slice(0,60):b.name?' '+String(b.name).slice(0,60):''));
 if(kind==='requests'){const all=allUsers();const code=ctx.unitBuilding.get(b.unit)||'';
  if(req.method==='POST'&&user.role==='resident')await notifyUsers(managersOf(code,all).map(u=>u.id),'Yeni talep: '+b.title,`Daire ${b.unit}${b.shared?' · bina gündeminde':''}`,'requests/'+newId);
  if(req.method==='PATCH'&&existingRow&&existingRow.status!==b.status)await notifyUsers(residentsOf(b.unit,all).map(u=>u.id),'Talebinizin durumu: '+b.status,b.title,'requests');}
 return json(res,200,{ok:true,id:newId});}
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).replace(/^\//,'');const dist=path.join(root,'dist');let file=path.resolve(dist,rel);if(!file.startsWith(dist+path.sep))return json(res,403,{error:'Erişim reddedildi'});if(!existsSync(file)||!statSync(file).isFile())file=path.join(dist,'index.html');
 if(!existsSync(file)){res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Arayüz derlenmemiş. Önce "npm run build" çalıştırın.');}
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.json':'application/json'};
 if(path.basename(file)==='sw.js')res.setHeader('Cache-Control','no-cache');res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(readFileSync(file));
 }catch(e){if(e instanceof BadRequest)return json(res,400,{error:e.message});console.error(e);json(res,500,{error:'İşlem tamamlanamadı. Lütfen tekrar deneyin.'});}});
// HOST=0.0.0.0 makes the server reachable from phones on the same network (use HTTPS in production).
const HOST=process.env.HOST||'127.0.0.1';
if(process.env.NODE_ENV!=='test')server.listen(Number(process.env.PORT||3001),HOST,()=>console.log('Komşu: http://'+(HOST==='0.0.0.0'?'127.0.0.1':HOST)+':'+(process.env.PORT||3001)+(HOST==='0.0.0.0'?' (ağdaki cihazlardan da erişilebilir)':'')));
