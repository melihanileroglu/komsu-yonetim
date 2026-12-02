import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
process.env.NODE_ENV='test';process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),'komsu-test-'));process.env.ADMIN_PASSWORD='Test-only-password-1928';
const {server}=await import('../server/index.mjs');await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api/`;
let cookie='';const call=(p,method='GET',b,extra={})=>fetch(base+p,{method,headers:{'Content-Type':'application/json',Cookie:cookie,...extra},body:b?JSON.stringify(b):undefined});
after(()=>{server.close();rmSync(process.env.DATA_DIR,{recursive:true,force:true});});
test('Yetkisiz erişim ve hatalı giriş reddedilir',async()=>{assert.equal((await call('state')).status,401);assert.equal((await call('login','POST',{email:'yonetici@komsu.local',password:'wrong'})).status,401);});
test('Oturum, kalıcı kayıt, düzenleme ve finans doğrulama',async()=>{const r=await call('login','POST',{email:'yonetici@komsu.local',password:process.env.ADMIN_PASSWORD});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];assert.match(r.headers.get('set-cookie'),/HttpOnly/);let s=await(await call('state')).json();assert.equal(s.user.role,'admin');const b={title:'Test talebi',description:'API testi',status:'Yeni',priority:'Yüksek',unit:'A-01'};assert.equal((await call('requests','POST',b)).status,200);s=await(await call('state')).json();const row=s.requests.find(r=>r.title===b.title);assert.ok(row.id);assert.equal((await call('requests/'+row.id,'PATCH',{...row,status:'Çözüldü'})).status,200);s=await(await call('state')).json();assert.equal(s.requests.find(r=>r.id===row.id).status,'Çözüldü');assert.equal((await call('transactions','POST',{title:'Hatalı',type:'Tahsilat',amount:-10})).status,400);assert.equal((await call('requests','POST',b,{Origin:'https://untrusted.example'})).status,403);assert.equal((await call('logout','POST')).status,200);assert.equal((await call('state')).status,401);});

test('Sakin hesabı yalnızca kendi verilerini görür ve yönetim işlemlerini yapamaz',async()=>{
 const login=await call('login','POST',{email:'yonetici@komsu.local',password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('users','POST',{name:'Test Sakin',email:'sakin@example.com',password:'Sakin-password-1928',role:'resident',unit:'A-02'})).status,200);
 await call('transactions','POST',{title:'Kasım aidatı',type:'Borçlandırma',amount:2000,unit:'A-02',date:'2026-11-01',period:'2026-11',dueDate:'2026-11-10'});
 await call('transactions','POST',{title:'Kasım kısmi ödeme',type:'Tahsilat',amount:750,unit:'A-02',date:'2026-11-08',period:'2026-11',method:'Havale / EFT'});
 await call('transactions','POST',{title:'Daireye bağlı gizli gider',type:'Gider',amount:10,unit:'A-02',date:'2026-11-08'});
 const resident=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=resident.headers.get('set-cookie').split(';')[0];
 let s=await(await call('state')).json();assert.equal(s.user.role,'resident');assert.equal(s.users.length,0);assert.ok(s.units.every(r=>r.unit==='A-02'));assert.ok(s.transactions.every(r=>r.unit==='A-02'));assert.equal(s.staff.length,0);assert.equal(s.account.monthly.find(m=>m.period==='2026-11').remaining,1250);assert.equal(s.account.payments.length,1);assert.ok(s.transactions.every(r=>r.type!=='Gider'));assert.equal(s.account.outstanding,3250);
 assert.equal((await call('transactions','POST',{title:'Yetkisiz',type:'Tahsilat',amount:100})).status,403);
 assert.equal((await call('requests','POST',{title:'Sakin talebi',description:'Yeni talep',unit:'A-01',status:'Çözüldü',assignee:'Başka kişi'})).status,200);
 s=await(await call('state')).json();const r=s.requests.find(r=>r.title==='Sakin talebi');assert.equal(r.unit,'A-02');assert.equal(r.status,'Yeni');assert.equal(r.assignee,'Atanmadı');assert.equal((await call('requests/'+r.id,'PATCH',{...r,status:'Çözüldü'})).status,403);
});

test('Seçilen giriş türü hesabın rolüyle eşleşmelidir',async()=>{
 const wrongAdmin=await call('login','POST',{email:'yonetici@komsu.local',password:process.env.ADMIN_PASSWORD,role:'resident'});assert.equal(wrongAdmin.status,403);assert.equal(wrongAdmin.headers.get('set-cookie'),null);
 const wrongResident=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928',role:'admin'});assert.equal(wrongResident.status,403);assert.equal(wrongResident.headers.get('set-cookie'),null);
 assert.equal((await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928',role:'resident'})).status,200);
 assert.equal((await call('login','POST',{email:'yonetici@komsu.local',password:process.env.ADMIN_PASSWORD,role:'admin'})).status,200);
});

test('Bina kuralları, toplu aidat, borç takibi, silme ve şifre değiştirme',async()=>{
 const login=await call('login','POST',{email:'yonetici@komsu.local',password:process.env.ADMIN_PASSWORD});cookie=login.headers.get('set-cookie').split(';')[0];
 let s=await(await call('state')).json();
 const a=s.buildings.find(b=>b.code==='A');assert.ok(a);
 assert.equal((await call('buildings/'+a.id,'PATCH',{...a,toleranceDays:10,enforcementDays:5})).status,400);
 assert.equal((await call('buildings/'+a.id,'PATCH',{...a,interestPeriod:'Haftalık'})).status,400);
 assert.equal((await call('buildings/'+a.id,'PATCH',{...a,toleranceDays:'10',enforcementDays:'60',interestRate:'0.1',interestPeriod:'Günlük'})).status,200);
 assert.equal((await call('buildings','POST',{name:'İkinci A',code:'a',site:a.site,toleranceDays:1,enforcementDays:2,interestRate:0,interestPeriod:'Aylık'})).status,409);
 assert.equal((await call('buildings/'+a.id,'DELETE')).status,409);
 // A-02 already has a 2026-11 charge due 2026-11-10 with 750 paid → 1250 remaining
 s=await(await call('state')).json();const acc=s.accounts['A-02'];
 assert.equal(acc.policy.interestPeriod,'Günlük');assert.ok(acc.maxDaysLate>10);assert.ok(['İhtar','İcra takibi'].includes(acc.legalStatus));assert.ok(acc.interest>0);
 const unit=s.units.find(u=>u.unit==='A-02');
 assert.equal((await call('units/'+unit.id,'PATCH',{...unit,legalStatus:'Takip dışı'})).status,200);
 s=await(await call('state')).json();assert.equal(s.accounts['A-02'].legalStatus,'Takip dışı');
 assert.equal((await call('units/'+unit.id,'DELETE')).status,409);
 let r=await(await call('dues','POST',{period:'2027-03',dueDate:'2027-03-10',building:'Tümü'})).json();assert.equal(r.created,s.units.length);
 r=await(await call('dues','POST',{period:'2027-03',dueDate:'2027-03-10',building:'Tümü'})).json();assert.equal(r.created,0);assert.equal(r.skipped,s.units.length);
 assert.equal((await call('dues','POST',{period:'2027-13',dueDate:'2027-03-10'})).status,400);
 s=await(await call('state')).json();const staff=s.staff[0];assert.equal((await call('staff/'+staff.id,'DELETE')).status,200);
 s=await(await call('state')).json();assert.ok(!s.staff.some(x=>x.id===staff.id));
 assert.equal((await call('users/'+s.user.id,'DELETE')).status,400);
 assert.equal((await call('password','POST',{current:'yanlış',next:'Yeni-sifre-1928-abc'})).status,400);
 assert.equal((await call('password','POST',{current:process.env.ADMIN_PASSWORD,next:'kısa'})).status,400);
 assert.equal((await call('password','POST',{current:process.env.ADMIN_PASSWORD,next:'Yeni-sifre-1928-abc'})).status,200);
 assert.equal((await call('login','POST',{email:'yonetici@komsu.local',password:'Yeni-sifre-1928-abc'})).status,200);
 // resident sees own account with policy, cannot manage buildings or dues
 const res=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=res.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();assert.equal(s.building.code,'A');assert.equal(s.account.policy.toleranceDays,10);assert.equal(s.buildings.length,0);assert.equal(s.accounts,undefined);
 assert.equal((await call('dues','POST',{period:'2027-04',dueDate:'2027-04-10'})).status,403);
 assert.equal((await call('buildings/'+a.id,'PATCH',{...a,interestRate:0})).status,403);
 assert.equal((await call('requests/1','DELETE')).status,403);
});

test('Bina yöneticisi yalnızca kendi binasını görür ve yönetir',async()=>{
 let r=await call('login','POST',{email:'yonetici@komsu.local',password:'Yeni-sifre-1928-abc'});cookie=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('users','POST',{name:'B Yöneticisi',email:'b@example.com',password:'Bina-yonetici-1928',role:'manager',buildings:[]})).status,400);
 assert.equal((await call('users','POST',{name:'B Yöneticisi',email:'b@example.com',password:'Bina-yonetici-1928',role:'manager',buildings:['B']})).status,200);
 assert.equal((await call('announcements','POST',{title:'A duyurusu',description:'Yalnızca A',date:'2026-12-01',building:'A'})).status,200);
 assert.equal((await call('announcements','POST',{title:'Site duyurusu',description:'Herkese',date:'2026-12-01',building:''})).status,200);
 let s=await(await call('state')).json();const mgr=s.users.find(u=>u.email==='b@example.com');assert.deepEqual(mgr.buildings,['B']);
 const bUnit=s.units.find(u=>u.unit==='B-08'),aUnit=s.units.find(u=>u.unit==='A-01');const bBld=s.buildings.find(b=>b.code==='B'),aBld=s.buildings.find(b=>b.code==='A');
 // manager login through "Yönetici girişi"
 r=await call('login','POST',{email:'b@example.com',password:'Bina-yonetici-1928',role:'admin'});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('login','POST',{email:'b@example.com',password:'Bina-yonetici-1928',role:'resident'})).status,403);
 s=await(await call('state')).json();
 assert.equal(s.user.role,'manager');assert.deepEqual(s.buildings.map(b=>b.code),['B']);
 assert.ok(s.units.every(u=>u.unit.startsWith('B-')));assert.ok(Object.keys(s.accounts).every(u=>u.startsWith('B-')));
 assert.ok(s.transactions.every(t=>t.type==='Gider'?(!t.building||t.building==='B'):t.unit.startsWith('B-')));
 assert.ok(s.requests.every(q=>q.unit.startsWith('B-')));
 assert.ok(s.announcements.some(a=>a.title==='Site duyurusu'));assert.ok(!s.announcements.some(a=>a.title==='A duyurusu'));
 assert.ok(s.users.every(u=>u.id===s.user.id||u.role==='resident'));
 // writes outside scope are refused
 assert.equal((await call('units/'+aUnit.id,'PATCH',{...aUnit,dues:1})).status,403);
 assert.equal((await call('units/'+bUnit.id,'PATCH',{...bUnit,building:'A'})).status,403);
 assert.equal((await call('units/'+bUnit.id,'PATCH',{...bUnit,dues:2100})).status,200);
 assert.equal((await call('transactions','POST',{title:'A tahsilat',type:'Tahsilat',amount:10,unit:'A-01'})).status,403);
 assert.equal((await call('transactions','POST',{title:'B tahsilat',type:'Tahsilat',amount:10,unit:'B-08',date:'2026-12-01'})).status,200);
 assert.equal((await call('transactions','POST',{title:'Site gideri',type:'Gider',amount:10,unit:'Ortak alan',building:''})).status,403);
 assert.equal((await call('transactions','POST',{title:'B gideri',type:'Gider',amount:10,unit:'Ortak alan',building:'B'})).status,200);
 assert.equal((await call('announcements','POST',{title:'Site',description:'x',building:''})).status,403);
 assert.equal((await call('buildings/'+aBld.id,'PATCH',{...aBld,interestRate:1})).status,403);
 assert.equal((await call('buildings/'+bBld.id,'PATCH',{...bBld,interestRate:2})).status,200);
 assert.equal((await call('buildings','POST',{name:'Yeni',code:'Z',toleranceDays:1,enforcementDays:2,interestRate:0,interestPeriod:'Aylık'})).status,403);
 assert.equal((await call('buildings/'+bBld.id,'DELETE')).status,403);
 assert.equal((await call('staff','POST',{name:'x',title:'y'})).status,403);
 assert.equal((await call('settings','POST',{siteName:'Başka'})).status,403);
 assert.equal((await call('users','POST',{name:'Admin',email:'x@example.com',password:'Uzun-sifre-19281',role:'admin'})).status,403);
 assert.equal((await call('users','POST',{name:'A Sakin',email:'as@example.com',password:'Uzun-sifre-19281',role:'resident',unit:'A-01'})).status,403);
 assert.equal((await call('users','POST',{name:'B Sakin',email:'bs@example.com',password:'Uzun-sifre-19281',role:'resident',unit:'B-08'})).status,200);
 const aResident=(await(await call('state')).json()).users.find(u=>u.email==='sakin@example.com');assert.equal(aResident,undefined);
 const dues=await(await call('dues','POST',{period:'2027-05',dueDate:'2027-05-10',building:'Tümü'})).json();assert.equal(dues.created,1);
 assert.equal((await call('dues','POST',{period:'2027-05',dueDate:'2027-05-10',building:'A'})).status,403);
 // resident of A sees site-wide and A announcements only
 r=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=r.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();assert.ok(s.announcements.some(a=>a.title==='A duyurusu'));assert.ok(s.announcements.every(a=>!a.building||a.building==='A'));
});

test('Site/apartman yapısı ve tedarikçiler: göç, kapsam ve doğrulama',async()=>{
 let r=await call('login','POST',{email:'yonetici@komsu.local',password:'Yeni-sifre-1928-abc'});cookie=r.headers.get('set-cookie').split(';')[0];
 let s=await(await call('state')).json();
 assert.equal(s.sites.length,1);const main=s.sites[0];assert.ok(s.buildings.every(b=>String(b.site)===String(main.id)));assert.equal(main.buildingCount,2);
 assert.equal((await call('sites','POST',{name:'Lale Apartmanı',type:'Apartman',lat:'40.98',lng:''})).status,400);
 assert.equal((await call('sites','POST',{name:'Lale Apartmanı',type:'Apartman',address:'Moda Cd.',lat:'40.9862',lng:'29.027'})).status,200);
 s=await(await call('state')).json();const lale=s.sites.find(x=>x.name==='Lale Apartmanı');assert.equal(lale.lat,40.9862);
 assert.equal((await call('buildings','POST',{name:'Lale Apartmanı',code:'L',site:lale.id,toleranceDays:7,enforcementDays:60,interestRate:3,interestPeriod:'Aylık'})).status,200);
 assert.equal((await call('units','POST',{name:'Deneme Sakin',unit:'L-01',building:'L',dues:1500})).status,200);
 assert.equal((await call('sites/'+lale.id,'DELETE')).status,409);
 // suppliers
 assert.equal((await call('suppliers','POST',{name:'Firma',category:'Uçak',buildings:['L']})).status,400);
 assert.equal((await call('suppliers','POST',{name:'Firma',category:'Asansör',buildings:[]})).status,400);
 assert.equal((await call('suppliers','POST',{name:'Firma',category:'Asansör',buildings:['L'],iban:'TR12'})).status,400);
 assert.equal((await call('suppliers','POST',{name:'Lale Asansör',category:'Asansör',buildings:['L'],iban:'TR12 0006 4000 0011 2345 6789 01',taxNumber:'1234567890',contractStart:'2026-01-01',contractEnd:'2026-12-31',monthlyFee:1500})).status,200);
 assert.equal((await call('suppliers','POST',{name:'Ortak Güvenlik',category:'Güvenlik',buildings:['A','L']})).status,200);
 s=await(await call('state')).json();const sup=s.suppliers.find(x=>x.name==='Lale Asansör');assert.equal(sup.iban,'TR120006400000112345678901');
 assert.equal((await call('transactions','POST',{title:'Asansör bakımı',type:'Gider',amount:1500,unit:'Ortak alan',building:'L',supplier:sup.id,date:'2026-12-01'})).status,200);
 assert.equal((await call('transactions','POST',{title:'X',type:'Gider',amount:1,unit:'Ortak alan',supplier:999999})).status,400);
 assert.equal((await call('transactions','POST',{title:'Site gideri',type:'Gider',amount:100,unit:'Ortak alan',site:String(main.id),date:'2026-12-01'})).status,200);
 assert.equal((await call('suppliers/'+sup.id,'DELETE')).status,409);
 // manager of L: sees Lale only, can write Lale-wide records, not suppliers shared with A
 assert.equal((await call('users','POST',{name:'Lale Yön',email:'lale@example.com',password:'Lale-yonetici-1928',role:'manager',buildings:['L']})).status,200);
 r=await call('login','POST',{email:'lale@example.com',password:'Lale-yonetici-1928'});cookie=r.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();
 assert.deepEqual(s.sites.map(x=>x.name),['Lale Apartmanı']);assert.ok(s.transactions.every(t=>t.type!=='Gider'||t.building==='L'||t.site===String(lale.id)||(!t.site&&!t.building)));
 assert.ok(!s.transactions.some(t=>t.title==='Site gideri'));
 assert.deepEqual(s.suppliers.map(x=>x.name).sort(),['Lale Asansör','Ortak Güvenlik']);
 const shared=s.suppliers.find(x=>x.name==='Ortak Güvenlik');assert.equal((await call('suppliers/'+shared.id,'PATCH',{...shared,phone:'1'})).status,403);
 const own=s.suppliers.find(x=>x.name==='Lale Asansör');assert.equal((await call('suppliers/'+own.id,'PATCH',{...own,phone:'0 216 000 00 00'})).status,200);
 assert.equal((await call('suppliers','POST',{name:'A firması',category:'Temizlik',buildings:['A']})).status,403);
 assert.equal((await call('announcements','POST',{title:'Lale duyurusu',description:'x',site:String(lale.id)})).status,200);
 assert.equal((await call('announcements','POST',{title:'Güneş duyurusu',description:'x',site:String(main.id)})).status,403);
 assert.equal((await call('sites/'+lale.id,'PATCH',{...s.sites[0],phone:'0 216 555 30 40'})).status,200);
 assert.equal((await call('sites','POST',{name:'Yeni',type:'Site'})).status,403);
});

test('Mobil uygulama: Bearer token, CORS ve çerezsiz oturum',async()=>{
 const app='capacitor://localhost';
 const pre=await fetch(base+'login',{method:'OPTIONS',headers:{Origin:app,'Access-Control-Request-Method':'POST'}});assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),app);
 assert.equal((await fetch(base+'login',{method:'OPTIONS',headers:{Origin:'https://evil.example'}})).status,403);
 const r=await fetch(base+'login',{method:'POST',headers:{'Content-Type':'application/json',Origin:app},body:JSON.stringify({email:'sakin@example.com',password:'Sakin-password-1928',role:'resident',client:'mobile'})});
 assert.equal(r.status,200);assert.equal(r.headers.get('set-cookie'),null);const {token,role}=await r.json();assert.match(token,/^[a-f0-9]{64}$/);assert.equal(role,'resident');
 const auth={Authorization:'Bearer '+token,Origin:app};
 const s=await(await fetch(base+'state',{headers:auth})).json();assert.equal(s.user.unit,'A-02');
 assert.equal((await fetch(base+'requests',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({title:'Mobil talep',description:'Uygulamadan',status:'Yeni'})})).status,200);
 // a cookie alone is not accepted from the app origin
 const web=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});const c=web.headers.get('set-cookie').split(';')[0];
 assert.equal((await fetch(base+'state',{headers:{Cookie:c,Origin:app}})).status,401);
 assert.equal((await fetch(base+'logout',{method:'POST',headers:auth})).status,200);
 assert.equal((await fetch(base+'state',{headers:auth})).status,401);
});
test('Telefonla hesap açma, SMS kodu, iki adımlı giriş ve daireye bağlanma',async()=>{
 cookie='';
 let r=await call('login','POST',{email:'yonetici@komsu.local',password:'Yeni-sifre-1928-abc'});cookie=r.headers.get('set-cookie').split(';')[0];
 // Excel listesiyle gelen daire: telefon bu daireyi eşleştirecek
 r=await call('units/import','POST',{building:'A',rows:[{line:2,firstName:'Zehra',lastName:'Kayseri',unitNo:'31',tc:'10000000146',phone:'0532 111 22 33',type:'Kiracı',dues:'2.250'},{line:3,firstName:'Hatalı',lastName:'Satır',unitNo:'32',tc:'12345678901'}]});
 assert.equal(r.status,200);let j=await r.json();assert.equal(j.created,1);assert.equal(j.errors.length,1);assert.match(j.errors[0].errors[0],/kimlik/);
 let s=await(await call('state')).json();const unit=s.units.find(u=>u.unit==='A-31');assert.equal(unit.name,'Zehra Kayseri');assert.equal(unit.dues,2250);assert.equal(unit.phone,'0 532 111 22 33');
 // aynı liste tekrar yüklenince günceller
 j=await(await call('units/import','POST',{building:'A',rows:[{line:2,firstName:'Zehra',lastName:'Kayseri Yılmaz',unitNo:'A-31',phone:'05321112233'}]})).json();assert.equal(j.updated,1);
 cookie='';
 assert.equal((await call('register','POST',{firstName:'Zehra',lastName:'K',phone:'123',password:'uzun-sifre-1'})).status,400);
 r=await call('register','POST',{firstName:'Zehra',lastName:'Kayseri',phone:'+90 532 111 22 33',password:'zehra-sifre-1'});j=await r.json();
 assert.equal(r.status,200);assert.ok(j.twoFactor);assert.match(j.phone,/\*\*\*/);assert.match(j.devCode,/^\d{6}$/);
 const wrong=j.devCode==='000000'?'111111':'000000';
 r=await call('verify','POST',{challenge:j.challenge,code:wrong});assert.equal(r.status,400);
 r=await call('verify','POST',{challenge:j.challenge,code:j.devCode});assert.equal(r.status,200);assert.equal((await r.json()).unit,'A-31');cookie=r.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();assert.equal(s.user.role,'resident');assert.equal(s.account.unit,'A-31');
 // kod bir kez kullanılır
 assert.equal((await call('verify','POST',{challenge:j.challenge,code:j.devCode})).status,400);
 cookie='';
 // telefonla giriş iki adımlıdır
 r=await call('login','POST',{email:'0532 111 22 33',password:'zehra-sifre-1'});j=await r.json();assert.ok(j.twoFactor);assert.equal(r.headers.get('set-cookie'),null);
 r=await call('verify','POST',{challenge:j.challenge,code:j.devCode});assert.equal(r.status,200);
 assert.equal((await call('register','POST',{firstName:'Başka',lastName:'Kişi',phone:'05321112233',password:'baska-sifre-1'})).status,409);
});
test('Bina gündemi: paylaşılan talep, oy ve sakin grafik verisi',async()=>{
 cookie='';let r=await call('login','POST',{email:'yonetici@komsu.local',password:'Yeni-sifre-1928-abc'});cookie=r.headers.get('set-cookie').split(';')[0];
 let s=await(await call('state')).json();const A=s.buildings.find(b=>b.code==='A');
 assert.equal((await call('buildings/'+A.id,'PATCH',{...A,floors:9,perFloor:4})).status,200);
 assert.equal((await call('buildings/'+A.id,'PATCH',{...A,perFloor:99})).status,400);
 assert.equal((await call('transactions','POST',{title:'Asansör bakımı',type:'Gider',unit:'Ortak alan',amount:9000,date:new Date().toISOString().slice(0,10),building:'A'})).status,200);
 cookie='';r=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=r.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('requests','POST',{title:'Asansör duruyor',description:'Sabahları duruyor',category:'Teknik bakım',priority:'Yüksek',shared:true,votes:[1,2,3]})).status,200);
 s=await(await call('state')).json();
 assert.ok(s.tower&&s.tower.floors>=1);assert.ok(s.expenses.some(e=>e.category==='Asansör'&&e.share>0));
 const item=s.board.find(b=>b.title==='Asansör duruyor');assert.ok(item);assert.equal(item.votes,1);assert.ok(item.voted);assert.equal(item.unit,undefined);
 r=await call('requests/'+item.id+'/vote','POST');assert.equal((await r.json()).votes,0);
 r=await call('requests/'+item.id+'/vote','POST');assert.equal((await r.json()).voted,true);
});
test('Komşular arası mesajlaşma ve rehberde görünme ayarı',async()=>{
 cookie='';let r=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=r.headers.get('set-cookie').split(';')[0];
 let s=await(await call('state')).json();const zehra=s.contacts.find(c=>c.name.startsWith('Zehra'));assert.ok(zehra);assert.equal(zehra.unit,'A-31');
 assert.equal((await call('messages','POST',{to:zehra.id,body:'Merhaba, asansör sizde de duruyor mu?'})).status,200);
 assert.equal((await call('messages','POST',{to:99999,body:'x'})).status,403);
 assert.equal((await call('messages','POST',{to:zehra.id,body:''})).status,400);
 const me=s.user.id;cookie='';
 r=await call('login','POST',{email:'05321112233',password:'zehra-sifre-1'});let j=await r.json();r=await call('verify','POST',{challenge:j.challenge,code:j.devCode});cookie=r.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();const m=s.messages.find(x=>x.from===me);assert.ok(m);assert.equal(m.read,0);
 await call('messages/read','POST',{peer:me});s=await(await call('state')).json();assert.equal(s.messages.find(x=>x.from===me).read,1);
 assert.equal((await call('profile','POST',{listed:false})).status,200);
 cookie='';r=await call('login','POST',{email:'sakin@example.com',password:'Sakin-password-1928'});cookie=r.headers.get('set-cookie').split(';')[0];
 s=await(await call('state')).json();assert.ok(!s.contacts.some(c=>c.unit==='A-31'&&!c.inactive));
});
