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
 assert.equal((await call('buildings','POST',{name:'İkinci A',code:'a',toleranceDays:1,enforcementDays:2,interestRate:0,interestPeriod:'Aylık'})).status,409);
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
