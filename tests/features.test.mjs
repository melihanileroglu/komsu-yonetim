// Bina sohbeti, gündem fotoğrafları, lisans paketleri ve güvenlik başlıkları.
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
process.env.NODE_ENV='test';process.env.KOMSU_SMS='off';process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),'komsu-feat-'));process.env.ADMIN_PASSWORD='Test-only-password-1928';
const {server}=await import('../server/index.mjs');await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api/`;
const {parsePhoto}=await import('../server/media.mjs');const {quotaError,planFor}=await import('../server/plans.mjs');
after(()=>{server.close();rmSync(process.env.DATA_DIR,{recursive:true,force:true});});
const call=(cookie,p,method='GET',b)=>fetch(base+p,{method,headers:{'Content-Type':'application/json',Cookie:cookie},body:b?JSON.stringify(b):undefined});
const login=async(email,password)=>{const r=await call('','login','POST',{email,password});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
const png=n=>'data:image/png;base64,'+Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(n)]).toString('base64');
let admin,ali,ayse,selin;
test('Hazırlık: üç sakin hesabı',async()=>{
 admin=await login('yonetici@komsu.local',process.env.ADMIN_PASSWORD);
 for(const [email,unit] of [['ali@example.com','A-01'],['ayse@example.com','A-02'],['selin@example.com','B-08']])assert.equal((await call(admin,'users','POST',{name:email.split('@')[0]+' Test',email,password:'Sakin-password-1928',role:'resident',unit})).status,200);
 [ali,ayse,selin]=await Promise.all(['ali','ayse','selin'].map(n=>login(n+'@example.com','Sakin-password-1928')));
});
test('Sağlık kontrolü ve firma bilgisi herkese açık',async()=>{
 assert.deepEqual(await(await call('','health')).json(),{ok:true});
 const i=await(await call('','info')).json();assert.equal(i.app,'komsu');assert.ok(i.name);
});
test('Güvenlik başlıkları her yanıtta',async()=>{
 const r=await call('','state');assert.equal(r.status,401);
 assert.match(r.headers.get('content-security-policy'),/default-src 'self'/);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.equal(r.headers.get('x-frame-options'),'DENY');assert.match(r.headers.get('permissions-policy'),/camera=\(\)/);assert.equal(r.headers.get('cross-origin-opener-policy'),'same-origin');
});
test('Bina sohbeti: aynı binadakiler yazar ve görür, başka bina yazamaz',async()=>{
 let s=await(await call(ali,'state')).json();assert.deepEqual(s.rooms.map(r=>r.code),['A']);
 assert.equal((await call(ali,'messages','POST',{room:'A',body:'Merhaba A Blok'})).status,200);
 assert.equal((await call(ali,'messages','POST',{room:'B',body:'izinsiz'})).status,403);
 assert.equal((await call(selin,'messages','POST',{room:'A',body:'izinsiz'})).status,403);
 s=await(await call(ayse,'state')).json();const m=s.roomMessages.find(x=>x.body==='Merhaba A Blok');assert.ok(m);assert.equal(m.name,'ali Test');assert.ok(m.id>s.rooms[0].last);
 assert.equal((await call(ayse,'messages/read','POST',{room:'A'})).status,200);
 s=await(await call(ayse,'state')).json();assert.ok(s.rooms[0].last>=m.id);
 // Adını gizleyen komşu grup sohbetinde "Komşu" görünür; yönetici gerçek adı görür.
 await call(ali,'profile','POST',{listed:false});
 s=await(await call(ayse,'state')).json();assert.equal(s.roomMessages.find(x=>x.body==='Merhaba A Blok').name,'Komşu');
 s=await(await call(admin,'state')).json();assert.equal(s.roomMessages.find(x=>x.body==='Merhaba A Blok').name,'ali Test');assert.ok(s.rooms.length>=2);
 s=await(await call(selin,'state')).json();assert.ok(!s.roomMessages.some(x=>x.room==='A'));
 // Grup mesajları kişisel mesaj listesine karışmaz.
 assert.ok(!s.messages.some(x=>x.body==='Merhaba A Blok'));
});
test('Gündem fotoğrafları: imza kontrolü, en fazla 3, bina dışına kapalı',async()=>{
 assert.throws(()=>parsePhoto('data:image/svg+xml;base64,'+Buffer.from('<svg onload=alert(1)>').toString('base64')),/JPEG, PNG veya WebP/);
 assert.throws(()=>parsePhoto('data:image/png;base64,'+Buffer.from('GIF89a-not-a-png').toString('base64')),/JPEG, PNG veya WebP/);
 assert.equal(parsePhoto(png(40)).mime,'image/png');
 const r=await(await call(ayse,'requests','POST',{title:'Asansör',description:'Takılıyor',category:'Teknik bakım',shared:true,status:'Yeni'})).json();assert.ok(r.id);
 const bad=await call(ayse,`requests/${r.id}/photos`,'POST',{data:'data:image/png;base64,'+Buffer.from('<html>').toString('base64')});assert.equal(bad.status,400);
 const ids=[];for(let i=0;i<3;i++){const x=await call(ayse,`requests/${r.id}/photos`,'POST',{data:png(100+i)});assert.equal(x.status,200);ids.push((await x.json()).id);}
 assert.equal((await call(ayse,`requests/${r.id}/photos`,'POST',{data:png(5)})).status,400);
 assert.equal((await call(ali,`requests/${r.id}/photos`,'POST',{data:png(5)})).status,403);
 const g=await call(ali,'photos/'+ids[0]);assert.equal(g.status,200);assert.equal(g.headers.get('content-type'),'image/png');assert.match(g.headers.get('content-security-policy'),/sandbox/);
 assert.equal((await call(selin,'photos/'+ids[0])).status,404);
 // Fotoğraflar diskte (DATA_DIR/photos), veritabanında değil.
 const {readdirSync}=await import('node:fs');assert.ok(readdirSync(path.join(process.env.DATA_DIR,'photos')).includes(ids[0]+'.png'));
 const {DatabaseSync}=await import('node:sqlite');const pdb=new DatabaseSync(path.join(process.env.DATA_DIR,'komsu.sqlite'));assert.equal(pdb.prepare('SELECT SUM(length(data)) n FROM photos').get().n,0);pdb.close();
 const s=await(await call(ali,'state')).json();assert.deepEqual(s.board.find(b=>b.id===r.id).photos,ids);
 // Yönetici talebi düzenlediğinde fotoğraflar korunur.
 const a=await(await call(admin,'state')).json();const row=a.requests.find(x=>x.id===r.id);
 assert.equal((await call(admin,'requests/'+r.id,'PATCH',{...row,status:'İşlemde',photos:[]})).status,200);
 assert.deepEqual((await(await call(admin,'state')).json()).requests.find(x=>x.id===r.id).photos,ids);
});
test('Lisans paketi: daire sayısına göre sınır',async()=>{
 assert.equal(planFor(40).id,'apartman');assert.equal(planFor(41).id,'site');assert.equal(planFor(250).id,'site-plus');assert.equal(planFor(251).id,'kampus');assert.equal(planFor(9000).id,'kurumsal');
 assert.equal(quotaError('',1000),'');assert.equal(quotaError('apartman',39),'');assert.match(quotaError('apartman',40),/en fazla 40 daire/);
 assert.equal((await call(admin,'settings','POST',{plan:'yok'})).status,400);
 assert.equal((await call(ali,'settings','POST',{plan:'apartman'})).status,403);
 assert.equal((await call(admin,'settings','POST',{plan:'apartman'})).status,200);
 const s=await(await call(admin,'state')).json();assert.equal(s.license.plan,'apartman');assert.equal(s.license.units,3);
 assert.equal((await(await call(ali,'state')).json()).license,undefined);
 const b=s.buildings.find(x=>x.code==='A');
 const rows=Array.from({length:40},(_,i)=>({line:i+2,firstName:'Kişi',lastName:'Test'+i,unitNo:String(10+i)}));
 const imp=await call(admin,'units/import','POST',{building:'A',rows});assert.equal(imp.status,402);assert.match((await imp.json()).error,/Apartman paketi/);
 assert.equal((await call(admin,'units','POST',{name:'Yeni',unit:'A-90',building:b.code,dues:100})).status,200);
});
test('Oturum anahtarı veritabanında açık saklanmaz; çıkış oturumu kapatır',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(path.join(process.env.DATA_DIR,'komsu.sqlite'));
 const raw=ali.split('=')[1];assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(raw).n,0);db.close();
 assert.equal((await call(ali,'logout','POST')).status,200);assert.equal((await call(ali,'state')).status,401);
});
test('Hesap bazlı kilit: aynı hesaba art arda hatalı şifre',async()=>{
 for(let i=0;i<8;i++)assert.equal((await call('','login','POST',{email:'selin@example.com',password:'yanlis'+i})).status,401);
 assert.equal((await call('','login','POST',{email:'selin@example.com',password:'Sakin-password-1928'})).status,429);
});
