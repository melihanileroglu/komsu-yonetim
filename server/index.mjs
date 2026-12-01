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
if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='buildings'))db.exec('ALTER TABLE users ADD COLUMN buildings TEXT');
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
const kinds=['sites','buildings','units','requests','transactions','announcements','staff','assets','suppliers'];
const list=kind=>db.prepare('SELECT * FROM records WHERE kind=? ORDER BY id DESC').all(kind).map(r=>({id:r.id,...JSON.parse(r.data)}));
const buildingCodeOf=u=>String(u?.building||String(u?.unit||'').split('-')[0]||'').trim();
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
const SITE_TYPES=['Site','Apartman'];
const SUPPLIER_CATEGORIES=['Asansör','Temizlik','Güvenlik','Bahçe / Peyzaj','Elektrik','Sıhhi tesisat','Isıtma / Doğalgaz','Jeneratör','Hidrofor / Su','Havuz','İlaçlama','Sigorta','Hukuk / İcra','Muhasebe','Malzeme','Diğer'];
const LEGAL_OVERRIDES=['Otomatik','Takip dışı','İhtar','İcra takibi'];
function accountFor(unitRow,buildings,transactions,sites=[]){
 const building=buildings.find(b=>b.code===buildingCodeOf(unitRow));
 const site=sites.find(x=>String(x.id)===String(building?.site));
 const statement=accountStatement(transactions.filter(r=>r.unit===unitRow.unit&&r.type!=='Gider'),today(),building||{});
 const override=LEGAL_OVERRIDES.includes(unitRow.legalStatus)?unitRow.legalStatus:'Otomatik';
 // A manual stage only applies while there is an unpaid debt.
 const legalStatus=override==='Otomatik'||statement.outstanding===0?statement.stage:override;
 return {...statement,unit:unitRow.unit,name:unitRow.name,note:unitRow.note||'',building:building?.code||'',buildingName:building?.name||'',site:site?String(site.id):'',siteName:site?.name||'',legalOverride:override,legalStatus};
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
class BadRequest extends Error{}
async function body(req){let data='';for await(const c of req){data+=c;if(data.length>65536)throw new BadRequest('İstek çok büyük');}try{return JSON.parse(data||'{}');}catch{throw new BadRequest('Geçersiz istek');}}
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validPeriod=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const attempts=new Map();
// Roles: 'admin' (genel yönetici, whole site), 'manager' (bina yöneticisi, only the buildings in
// users.buildings), 'resident' (own unit only). Every read is filtered and every write is checked
// against the caller's building scope on the server.
const ROLES=['admin','manager','resident'];
const ROLE_LABEL={admin:'genel yönetici',manager:'bina yöneticisi',resident:'sakin'};
const scopeOf=user=>user.role==='admin'?null:new Set(String(user.buildings||'').split(',').filter(Boolean));
function context(user){
 const sites=list('sites'),buildings=list('buildings'),units=list('units');
 const scope=scopeOf(user);
 const inScope=code=>!scope||scope.has(code);
 const unitBuilding=new Map(units.map(u=>[u.unit,buildingCodeOf(u)]));
 const siteOfBuilding=new Map(buildings.map(b=>[b.code,String(b.site||'')]));
 const siteBuildings=id=>buildings.filter(b=>String(b.site)===String(id)).map(b=>b.code);
 /** {building, site} a record belongs to. Both empty means it concerns every yerleşke. */
 const scopeOfRow=(kind,row)=>{
  let building='';
  if(kind==='buildings')building=row.code;
  else if(kind==='units')building=buildingCodeOf(row);
  else if(kind==='requests'||(kind==='transactions'&&row.type!=='Gider'))building=unitBuilding.get(row.unit)||'';
  else if(kind==='sites')return {building:'',site:String(row.id??'')};
  else building=String(row.building||'');
  return {building,site:building?(kind==='buildings'?String(row.site||''):siteOfBuilding.get(building)||''):String(row.site||'')};
 };
 const visible=(kind,row)=>{
  if(!scope||kind==='staff')return true;
  if(kind==='suppliers')return (row.buildings||[]).some(c=>scope.has(c));
  const {building,site}=scopeOfRow(kind,row);
  if(building)return scope.has(building);
  if(site)return siteBuildings(site).some(c=>scope.has(c));
  return ['announcements','assets'].includes(kind)||(kind==='transactions'&&row.type==='Gider');
 };
 /** Managers write only records of their own buildings, or of a yerleşke whose buildings they all manage. */
 const writable=(kind,row)=>{
  if(!scope)return true;
  if(kind==='staff')return false;
  if(kind==='suppliers'){const b=row.buildings||[];return b.length>0&&b.every(c=>scope.has(c));}
  const {building,site}=scopeOfRow(kind,row);
  if(building)return scope.has(building);
  if(site){const all=siteBuildings(site);return all.length>0&&all.every(c=>scope.has(c));}
  return false;
 };
 return {sites,buildings,units,scope,inScope,unitBuilding,siteOfBuilding,siteBuildings,visible,writable};
}
const userBuildings=u=>String(u.buildings||'').split(',').filter(Boolean);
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
 // "Yönetici girişi" (role=admin) serves both the general admin and building managers.
 if(b.role!==undefined&&(b.role==='admin'?u.role==='resident':b.role!==u.role))return json(res,403,{error:u.role==='resident'?'Bu hesap bir sakin hesabıdır. Sakin girişini seçin.':'Bu hesap bir yönetici hesabıdır. Yönetici girişini seçin.'});
 db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
 const t=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(t,u.id,Date.now()+86400000);res.setHeader('Set-Cookie',`session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.NODE_ENV==='production'?'; Secure':''}`);return json(res,200,{ok:true});}
 if(!user)return json(res,401,{error:'Oturum açmanız gerekiyor'});
 if(url.pathname==='/api/logout'){db.prepare('DELETE FROM sessions WHERE token=?').run(token);res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true});}
 const ctx=context(user);
 if(url.pathname==='/api/state'){
 const {buildings,units,sites}=ctx,transactions=list('transactions');
 const siteName=db.prepare("SELECT value FROM settings WHERE key='siteName'").get().value;
 const userInfo={id:user.id,name:user.name,role:user.role,unit:user.unit,buildings:user.role==='admin'?buildings.map(b=>b.code):userBuildings(user)};
 if(user.role==='resident'){
 const unitRow=units.find(u=>u.unit===user.unit);
 const building=unitRow?buildings.find(b=>b.code===buildingCodeOf(unitRow))||null:null;
 const account=unitRow?accountFor(unitRow,buildings,transactions,sites):{...accountStatement([]),unit:user.unit,name:user.name,building:'',buildingName:'',site:'',siteName:'',legalOverride:'Otomatik',legalStatus:'Güncel'};
 const site=sites.find(x=>String(x.id)===String(building?.site))||null;
 // Residents see announcements for everyone, for their yerleşke and for their own building.
 const forMe=a=>a.building?a.building===building?.code:(!a.site||String(a.site)===String(site?.id));
 return json(res,200,{account,building,site,siteName:site?.name||siteName,users:[],user:userInfo,sites:[],buildings:[],units:unitRow?[unitRow]:[],requests:list('requests').filter(r=>r.unit===user.unit),transactions:transactions.filter(r=>r.unit===user.unit&&r.type!=='Gider'),announcements:list('announcements').filter(forMe),staff:[],assets:[],suppliers:[]});
 }
 const visibleUnits=units.filter(u=>ctx.visible('units',u));
 const accounts=Object.fromEntries(visibleUnits.map(u=>[u.unit,accountFor(u,buildings,transactions,sites)]));
 const allUsers=db.prepare("SELECT id,email,name,role,unit,buildings FROM users ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, id DESC").all().map(u=>({...u,buildings:userBuildings(u)}));
 const users=ctx.scope?allUsers.filter(u=>u.id===user.id||(u.role==='resident'&&ctx.scope.has(ctx.unitBuilding.get(u.unit)))):allUsers;
 return json(res,200,{account:null,accounts,siteName,users,user:userInfo,sites:sites.filter(x=>ctx.visible('sites',x)).map(x=>({...x,buildingCount:ctx.siteBuildings(x.id).length})),buildings:buildings.filter(b=>ctx.visible('buildings',b)),units:visibleUnits,transactions:transactions.filter(t=>ctx.visible('transactions',t)),...Object.fromEntries(['requests','announcements','staff','assets','suppliers'].map(k=>[k,list(k).filter(r=>ctx.visible(k,r))]))});
 }
 if(url.pathname==='/api/password'&&req.method==='POST'){
 const b=await body(req);
 if(!timingSafeEqual(scryptSync(String(b.current||''),user.salt,64),Buffer.from(user.hash,'hex')))return json(res,400,{error:'Mevcut şifre hatalı'});
 if(String(b.next||'').length<12)return json(res,400,{error:'Yeni şifre en az 12 karakter olmalı'});
 const salt=randomBytes(16).toString('hex');db.prepare('UPDATE users SET hash=?,salt=? WHERE id=?').run(hashPassword(String(b.next),salt),salt,user.id);
 db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,token);
 return json(res,200,{ok:true});
 }
 if(user.role==='resident'&&!(url.pathname==='/api/requests'&&req.method==='POST'))return json(res,403,{error:'Bu işlem için yönetici yetkisi gerekiyor'});
 const adminOnly=()=>json(res,403,{error:'Bu işlem yalnızca genel yönetici tarafından yapılabilir'});
 const outOfScope=()=>json(res,403,{error:'Bu kayıt yönettiğiniz binalara ait değil'});
 if(url.pathname==='/api/settings'&&req.method==='POST'){
 if(user.role!=='admin')return adminOnly();
 const b=await body(req);if(!String(b.siteName||'').trim()||b.siteName.length>100)return json(res,400,{error:'Geçerli bir site adı girin'});db.prepare("UPDATE settings SET value=? WHERE key='siteName'").run(b.siteName.trim());return json(res,200,{ok:true});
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
 const [, ,kind,id]=url.pathname.split('/');
 if(kind==='users'&&req.method==='POST'){
 const b=await body(req);if(!b.name||!/^\S+@\S+\.\S+$/.test(b.email||'')||String(b.password||'').length<12||!ROLES.includes(b.role))return json(res,400,{error:'Ad, geçerli e-posta ve en az 12 karakterli şifre girin'});
 if(user.role!=='admin'&&b.role!=='resident')return json(res,403,{error:'Bina yöneticileri yalnızca sakin hesabı açabilir'});
 if(b.role==='resident'&&!ctx.units.some(u=>u.unit===b.unit))return json(res,400,{error:'Sakin için kayıtlı bir daire seçin'});
 if(b.role==='resident'&&!ctx.inScope(ctx.unitBuilding.get(b.unit)))return outOfScope();
 const managed=(Array.isArray(b.buildings)?b.buildings:String(b.buildings||'').split(',')).map(x=>String(x).trim()).filter(Boolean);
 if(b.role==='manager'&&(!managed.length||managed.some(c=>!ctx.buildings.some(x=>x.code===c))))return json(res,400,{error:'Bina yöneticisi için en az bir bina seçin'});
 if(db.prepare('SELECT id FROM users WHERE email=?').get(b.email.toLowerCase()))return json(res,409,{error:'Bu e-posta zaten kayıtlı'});
 const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users(email,hash,salt,name,role,unit,buildings) VALUES(?,?,?,?,?,?,?)').run(b.email.toLowerCase(),hashPassword(b.password,salt),salt,b.name,b.role,b.role==='resident'?b.unit:'',b.role==='manager'?[...new Set(managed)].join(','):'');return json(res,200,{ok:true});
 }
 if(kind==='users'&&req.method==='PATCH'){
 // Only the general admin changes a manager's buildings.
 if(user.role!=='admin')return adminOnly();
 const target=db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));if(!target)return json(res,404,{error:'Kullanıcı bulunamadı'});
 const b=await body(req);const managed=(Array.isArray(b.buildings)?b.buildings:[]).filter(c=>ctx.buildings.some(x=>x.code===c));
 if(target.role!=='manager'||!managed.length)return json(res,400,{error:'Bina yöneticisi için en az bir bina seçin'});
 db.prepare('UPDATE users SET buildings=? WHERE id=?').run([...new Set(managed)].join(','),target.id);return json(res,200,{ok:true});
 }
 if(kind==='users'&&req.method==='DELETE'){
 if(Number(id)===user.id)return json(res,400,{error:'Kendi hesabınızı silemezsiniz'});
 const target=db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
 if(!target)return json(res,404,{error:'Kullanıcı bulunamadı'});
 if(user.role!=='admin'&&!(target.role==='resident'&&ctx.inScope(ctx.unitBuilding.get(target.unit))))return outOfScope();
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
 db.prepare('DELETE FROM records WHERE id=? AND kind=?').run(Number(id),kind);return json(res,200,{ok:true});
 }
 if(req.method==='POST'||req.method==='PATCH'){
 const b=await body(req);delete b.id;if(user.role==='resident'){b.unit=user.unit;b.status='Yeni';b.assignee='Atanmadı';}const required={sites:['name','type'],suppliers:['name','category'],buildings:['name','code','site'],units:['name','unit','building'],requests:['title','description','status'],transactions:['title','type','amount'],announcements:['title','description'],staff:['name','title'],assets:['name','location']}[kind];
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
 if(req.method==='PATCH')db.prepare('UPDATE records SET data=? WHERE id=? AND kind=?').run(JSON.stringify(b),Number(id),kind);else db.prepare('INSERT INTO records(kind,data) VALUES(?,?)').run(kind,JSON.stringify(b));return json(res,200,{ok:true});}
 return json(res,405,{error:'Desteklenmeyen işlem'});
 }
 const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname).replace(/^\//,'');const dist=path.join(root,'dist');let file=path.resolve(dist,rel);if(!file.startsWith(dist+path.sep))return json(res,403,{error:'Erişim reddedildi'});if(!existsSync(file)||!statSync(file).isFile())file=path.join(dist,'index.html');
 if(!existsSync(file)){res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Arayüz derlenmemiş. Önce "npm run build" çalıştırın.');}
 const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(readFileSync(file));
 }catch(e){if(e instanceof BadRequest)return json(res,400,{error:e.message});console.error(e);json(res,500,{error:'İşlem tamamlanamadı. Lütfen tekrar deneyin.'});}});
if(process.env.NODE_ENV!=='test')server.listen(Number(process.env.PORT||3001),'127.0.0.1',()=>console.log('Komşu: http://127.0.0.1:'+(process.env.PORT||3001)));
