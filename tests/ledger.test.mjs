import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountStatement } from '../server/ledger.mjs';
const charge=(id,amount,period,dueDate)=>({id,amount,period,dueDate,type:'Borçlandırma',date:period+'-01'});
const pay=(id,amount,date,period)=>({id,amount,date,period,type:'Tahsilat'});
test('Geçmiş aylar, kısmi ödeme, gecikme ve fazla ödeme ayrı hesaplanır',()=>{
 const s=accountStatement([charge(1,1000,'2025-12','2026-01-10'),charge(2,2000,'2026-11','2026-11-10'),charge(3,2000,'2026-12','2026-12-10'),pay(4,1500,'2026-01-05'),pay(5,500,'2026-11-15','2026-11'),pay(6,2500,'2026-12-01','2026-12')],'2026-12-01');
 assert.equal(s.charged,5000);assert.equal(s.paid,4500);assert.equal(s.outstanding,1000);assert.equal(s.credit,500);assert.equal(s.balance,500);assert.equal(s.overdue,1000);
 assert.equal(s.monthly.find(m=>m.period==='2025-12').status,'Ödendi');assert.equal(s.monthly.find(m=>m.period==='2026-11').remaining,1000);assert.equal(s.monthly.find(m=>m.period==='2026-12').status,'Ödendi');
});
test('Kuruş hassasiyeti korunur ve vadesiz borç gecikmiş gösterilmez',()=>{
 const s=accountStatement([charge(1,0.3,'2026-11',''),pay(2,0.1,'2026-12-01'),pay(3,0.2,'2026-12-02')],'2026-12-03');assert.equal(s.outstanding,0);assert.equal(s.credit,0);assert.equal(s.balance,0);assert.equal(s.overdue,0);assert.equal(s.monthly[0].status,'Ödendi');
});
test('Ay belirtilmiş ödeme başka ayın borcunu kapatmaz; eski kayıtlar tarihten dönem alır',()=>{
 const s=accountStatement([{id:1,type:'Borçlandırma',amount:1000,date:'2026-11-01'},pay(2,1000,'2026-12-01','2026-12')],'2026-12-01');assert.equal(s.outstanding,1000);assert.equal(s.credit,1000);assert.equal(s.monthly.find(m=>m.period==='2026-11').status,'Ödeme bekliyor');assert.equal(s.monthly.find(m=>m.period==='2026-12').status,'Avans');
});
test('Boş hesap için ödeme veya borç üretilmez',()=>{const s=accountStatement([]);assert.deepEqual(s.monthly,[]);assert.deepEqual(s.payments,[]);assert.equal(s.balance,0);});

test('Tolerans içinde faiz işlemez, aşılınca ihtar ve icra takibi aşamalarına geçilir',()=>{
 const policy={toleranceDays:15,enforcementDays:90,interestRate:5,interestPeriod:'Aylık'};
 const rec=[charge(1,1000,'2026-11','2026-11-20')];
 assert.equal(accountStatement(rec,'2026-12-01',policy).stage,'Tolerans süresinde');
 assert.equal(accountStatement(rec,'2026-12-01',policy).interest,0);
 const ihtar=accountStatement(rec,'2026-12-20',policy);assert.equal(ihtar.stage,'İhtar');assert.equal(ihtar.maxDaysLate,30);assert.equal(ihtar.interest,50);assert.equal(ihtar.totalDue,1050);
 assert.equal(accountStatement(rec,'2027-02-18',policy).stage,'İcra takibi');
 assert.equal(accountStatement(rec,'2026-11-20',policy).stage,'Güncel');
});
test('Günlük, aylık ve yıllık faiz dönemleri doğru hesaplanır; ödenen borca faiz işlemez',()=>{
 const rec=[charge(1,1000,'2026-10','2026-10-01')];
 assert.equal(accountStatement(rec,'2026-10-31',{toleranceDays:0,interestRate:0.1,interestPeriod:'Günlük'}).interest,30);
 assert.equal(accountStatement(rec,'2026-10-31',{toleranceDays:0,interestRate:3,interestPeriod:'Aylık'}).interest,30);
 assert.equal(accountStatement(rec,'2027-10-01',{toleranceDays:0,interestRate:36.5,interestPeriod:'Yıllık'}).interest,365);
 const paid=accountStatement([...rec,pay(2,1000,'2026-10-20','2026-10')],'2026-12-01',{toleranceDays:0,interestRate:5,interestPeriod:'Aylık'});
 assert.equal(paid.interest,0);assert.equal(paid.stage,'Güncel');
 const partial=accountStatement([...rec,pay(2,400,'2026-10-20','2026-10')],'2026-10-31',{toleranceDays:0,interestRate:3,interestPeriod:'Aylık'});
 assert.equal(partial.interest,18);assert.equal(partial.charges[0].remaining,600);
});

test('Demo verisi: 3 yerleşke, Güneş Evleri bloklarında 30-40 daire, tüm takip aşamaları ve tedarikçiler',async()=>{
 const {buildDemo}=await import('../scripts/demo-data.mjs');
 const {records}=buildDemo('2026-12-01');
 assert.equal(records.sites.length,3);assert.ok(records.sites.some(x=>x.type==='Apartman'));assert.ok(records.suppliers.length>=8);
 assert.ok(records.transactions.some(t=>t.type==='Gider'&&t.supplier));
 for(const b of records.buildings.filter(b=>['A','B','C'].includes(b.code))){const n=records.units.filter(u=>u.building===b.code).length;assert.ok(n>=30&&n<=40,b.code+': '+n);}
 const stages=new Set(),credits=[];let interest=0;
 for(const u of records.units){const b=records.buildings.find(x=>x.code===u.building);const s=accountStatement(records.transactions.filter(t=>t.unit===u.unit),'2026-12-01',b);stages.add(s.stage);interest+=s.interest;if(s.credit>0)credits.push(u.unit);}
 for(const st of ['Güncel','İhtar','İcra takibi','Tolerans süresinde'])assert.ok(stages.has(st),st);
 assert.ok(interest>0);assert.ok(credits.length>=5);
});
