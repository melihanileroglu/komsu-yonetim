// Görevli (kapıcı) görevleri, bildirimler, haftalık puanlama ve işlem kayıtları.
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
process.env.NODE_ENV='test';process.env.KOMSU_SMS='off';process.env.DATA_DIR=mkdtempSync(path.join(tmpdir(),'komsu-ops-'));process.env.ADMIN_PASSWORD='Test-only-password-1928';
const {server}=await import('../server/index.mjs');await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api/`;
const {isoWeek,validateRating,ratingSummary,auditLabel}=await import('../server/ops.mjs');
after(()=>{server.close();rmSync(process.env.DATA_DIR,{recursive:true,force:true});});
const call=(cookie,p,method='GET',b)=>fetch(base+p,{method,headers:{'Content-Type':'application/json',Cookie:cookie},body:b?JSON.stringify(b):undefined});
const login=async(email,password)=>{const r=await call('','login','POST',{email,password});assert.equal(r.status,200,email);return r.headers.get('set-cookie').split(';')[0];};
const pw='Kapici-password-1928';
let admin,mgr,kapici,kapiciB,ali,selin;
test('Hazırlık',async()=>{
 admin=await login('yonetici@komsu.local',process.env.ADMIN_PASSWORD);
 assert.equal((await call(admin,'users','POST',{name:'Ayşe Yönetici',email:'mgr@example.com',password:pw,role:'manager',buildings:['A']})).status,200);
 mgr=await login('mgr@example.com',pw);
 // Bina yöneticisi kendi binasına görevli açabilir, başka binaya açamaz.
 assert.equal((await call(mgr,'users','POST',{name:'Hasan Kapıcı',email:'kapici@example.com',password:pw,role:'staff',buildings:['A']})).status,200);
 assert.equal((await call(mgr,'users','POST',{name:'İzinsiz',email:'x@example.com',password:pw,role:'staff',buildings:['B']})).status,403);
 assert.equal((await call(admin,'users','POST',{name:'Bekir Kapıcı',email:'kapicib@example.com',password:pw,role:'staff',buildings:['B']})).status,200);
 assert.equal((await call(admin,'users','POST',{name:'Ali Sakin',email:'ali@example.com',password:pw,role:'resident',unit:'A-01'})).status,200);
 assert.equal((await call(admin,'users','POST',{name:'Selin Sakin',email:'selin@example.com',password:pw,role:'resident',unit:'B-08'})).status,200);
 [kapici,kapiciB,ali,selin]=await Promise.all(['kapici','kapicib','ali','selin'].map(n=>login(n+'@example.com',pw)));
});
test('Talep → görev → kapıcıya bildirim → tamamlandı → sakine bildirim',async()=>{
 const r=await(await call(ali,'requests','POST',{title:'Merdiven lambası',description:'2. kat',category:'Teknik bakım',status:'Yeni'})).json();
 let s=await(await call(mgr,'state')).json();assert.ok(s.notifications.some(n=>n.title==='Yeni talep: Merdiven lambası'));
 const staffId=s.users.find(u=>u.role==='staff').id;
 assert.equal((await call(mgr,'tasks','POST',{title:'Lambayı değiştir',request:r.id,assignee:(await(await call(admin,'state')).json()).users.find(u=>u.name==='Bekir Kapıcı').id})).status,400,'başka binanın görevlisi');
 const t=await(await call(mgr,'tasks','POST',{title:'Lambayı değiştir',description:'Ampul depoda',request:r.id,assignee:staffId,due:'2026-12-05',priority:'Acil'})).json();assert.ok(t.id);
 s=await(await call(kapici,'state')).json();
 assert.equal(s.tasks.length,1);assert.equal(s.tasks[0].title,'Lambayı değiştir');assert.equal(s.requests[0].title,'Merdiven lambası');assert.ok(s.notifications[0].title.startsWith('Acil görev'));
 assert.equal(s.units.length,0);assert.deepEqual(s.accounts,{});
 assert.equal((await(await call(kapiciB,'state')).json()).tasks.length,0);
 let a=await(await call(ali,'state')).json();assert.equal(a.requests[0].status,'İşlemde');assert.ok(a.notifications.some(n=>n.title==='Talebiniz işleme alındı'));
 // Görevli başka işlere erişemez.
 assert.equal((await call(kapici,'transactions','POST',{title:'x',type:'Gider',amount:1})).status,403);
 assert.equal((await call(kapiciB,'tasks/'+t.id,'PATCH',{status:'Tamamlandı'})).status,404);
 assert.equal((await call(kapici,'tasks/'+t.id,'PATCH',{status:'Geçersiz'})).status,400);
 assert.equal((await call(kapici,'tasks/'+t.id,'PATCH',{status:'Tamamlandı',note:'Ampul değişti'})).status,200);
 a=await(await call(ali,'state')).json();assert.equal(a.requests[0].status,'Çözüldü');assert.ok(a.notifications.some(n=>n.title==='Talebiniz çözüldü'));
 s=await(await call(mgr,'state')).json();assert.ok(s.notifications.some(n=>n.title==='Görev tamamlandı: Lambayı değiştir'));assert.equal(s.tasks[0].status,'Tamamlandı');
 // Okundu işaretleme
 assert.equal((await call(mgr,'notifications/read','POST',{})).status,200);
 assert.ok((await(await call(mgr,'state')).json()).notifications.every(n=>n.read===1));
 // Görevli bina sohbetinde ve yönetimle mesajlaşabilir.
 s=await(await call(kapici,'state')).json();assert.deepEqual(s.rooms.map(r=>r.code),['A']);assert.ok(s.contacts.some(c=>c.name==='Ayşe Yönetici'));
});
test('Haftalık puanlama',async()=>{
 assert.match(isoWeek(new Date(2026,11,2)),/^2026-W49$/);
 assert.throws(()=>validateRating({scores:{temizlik:6}}),/1-5/);
 const scores={temizlik:4,guvenlik:5,sessizlik:3,bakim:4,yonetim:5};
 assert.equal((await call(ali,'ratings','POST',{scores,comment:'Asansör daha sık temizlenmeli'})).status,200);
 assert.equal((await call(ali,'ratings','POST',{scores:{...scores,temizlik:2}})).status,200,'aynı hafta güncellenir');
 assert.equal((await call(mgr,'ratings','POST',{scores})).status,403);
 let a=await(await call(ali,'state')).json();assert.equal(a.ratings.mine.scores.temizlik,2);
 const last=a.ratings.summary[0].series.at(-1);assert.equal(last.count,1);assert.equal(last.avg.temizlik,2);
 const m=await(await call(mgr,'state')).json();assert.deepEqual(m.ratings.summary.map(x=>x.building),['A']);
 assert.equal(JSON.stringify(m.ratings).includes('A-01'),false,'puanlar adsız');
 assert.equal(ratingSummary([],['A'],4)[0].series.length,4);
});
test('İşlem kayıtları: yalnız genel yönetici, filtre ve temizlik',async()=>{
 assert.equal((await call(mgr,'audit')).status,403);
 const r=await(await call(admin,'audit')).json();
 assert.ok(r.rows.some(x=>x.action==='login'&&x.name==='Hasan Kapıcı'));assert.ok(r.rows.some(x=>x.action==='task'));
 const f=await(await call(admin,'audit?q=Lambayı')).json();assert.ok(f.rows.length>0&&f.rows.every(x=>/Lambayı/.test(x.detail)));
 assert.equal(auditLabel('DELETE requests'),'Talep silindi');
 // Silme yok; sayfalama 25'er kayıt.
 assert.equal((await call(admin,'audit/purge','POST',{days:7})).status,404);
 assert.ok(r.rows.length<=25);assert.equal(r.page,1);assert.equal(r.pages,Math.max(1,Math.ceil(r.count/25)));
 const {auditPage}=await import('../server/ops.mjs');const pg=auditPage(Array.from({length:130},(_,i)=>i),6);assert.deepEqual([pg.page,pg.pages,pg.rows.length,pg.rows[0]],[6,6,5,125]);
 assert.equal(auditPage([1,2],9).page,1);
});
test('Planlı kesinti: yerleşkenin mahallesine göre bildirim ve sakin görünümü',async()=>{
 const {affects,validateOutage}=await import('../server/nearby.mjs');
 assert.throws(()=>validateOutage({type:'Su',district:'Melikgazi',start:'2026-12-05T10:00',end:'2026-12-05T09:00'}),/zamanı/);
 assert.equal(affects({district:'Melikgazi',neighborhoods:['Bahçelievler Mahallesi']},{district:'melikgazi',address:'Bahçelievler Mah. Park 3. Sk. No: 1'}),true);
 let s=await(await call(admin,'state')).json();const site=s.sites[0];
 assert.equal((await call(admin,'sites/'+site.id,'PATCH',{...site,address:'Bahçelievler Mah. Park 3. Sk. No: 1',district:'Melikgazi',city:'Kayseri',lat:38.7081,lng:35.5236})).status,200);
 const start=new Date(Date.now()+864e5),end=new Date(Date.now()+864e5+4*3600e3);
 assert.equal((await call(ali,'outages','POST',{type:'Su',district:'Melikgazi',start,end})).status,403);
 const other=await(await call(admin,'outages','POST',{type:'Elektrik',district:'Talas',neighborhoods:'Mevlana',start,end})).json();assert.equal(other.notified,0);
 const r=await(await call(admin,'outages','POST',{type:'Su',district:'Melikgazi',neighborhoods:'Bahçelievler',start,end,description:'Ana hat bakımı',source:'KASKİ'})).json();assert.ok(r.notified>=2);
 const a=await(await call(ali,'state')).json();assert.deepEqual(a.outages.map(o=>o.type),['Su']);assert.ok(a.notifications.some(n=>n.title==='Planlı su kesintisi'));
 assert.ok((await(await call(kapici,'state')).json()).notifications.some(n=>n.title==='Planlı su kesintisi'));
 assert.deepEqual(await(await call(ali,'duty-pharmacies?site='+site.id)).json(),{source:null,items:[]});
 assert.equal((await call(mgr,'outages/'+r.id,'DELETE')).status,403);
 assert.equal((await call(admin,'outages/'+r.id,'DELETE')).status,200);
});
