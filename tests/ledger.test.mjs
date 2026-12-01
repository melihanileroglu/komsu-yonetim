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
