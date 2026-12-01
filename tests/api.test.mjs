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
