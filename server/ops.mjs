// Görevler (kapıcı/görevli işleri), bildirimler, haftalık puanlama ve işlem kayıtları için ortak kurallar.
// Hem Node sunucusu hem tarayıcıdaki demo aynı fonksiyonları kullanır.
export const TASK_STATUSES=['Açık','Yapılıyor','Tamamlandı'];
export const TASK_PRIORITIES=['Normal','Acil'];
export const RATING_CATEGORIES=[
 {key:'temizlik',label:'Temizlik'},
 {key:'guvenlik',label:'Güvenlik'},
 {key:'sessizlik',label:'Sessizlik'},
 {key:'bakim',label:'Bakım ve onarım'},
 {key:'yonetim',label:'Yönetim iletişimi'},
];
const pad=n=>String(n).padStart(2,'0');
/** ISO 8601 hafta anahtarı: "2026-W49". Haftalar pazartesi başlar. */
export function isoWeek(date=new Date()){
 const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
 const day=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()+4-day);
 const y0=new Date(Date.UTC(d.getUTCFullYear(),0,1));
 return `${d.getUTCFullYear()}-W${pad(Math.ceil(((d-y0)/864e5+1)/7))}`;
}
/** Bir hafta anahtarının pazartesi tarihi. */
export function weekStart(key){
 const [y,w]=key.split('-W').map(Number);const jan4=new Date(Date.UTC(y,0,4));const day=jan4.getUTCDay()||7;
 const mon=new Date(jan4);mon.setUTCDate(jan4.getUTCDate()-day+1+(w-1)*7);return mon;
}
export const weekLabel=key=>{const s=weekStart(key),e=new Date(s);e.setUTCDate(s.getUTCDate()+6);const f=d=>d.toLocaleDateString('tr-TR',{day:'numeric',month:'short',timeZone:'UTC'});return `${f(s)} – ${f(e)}`;};
/** Son n haftanın anahtarları, eskiden yeniye. */
export function lastWeeks(n,now=new Date()){const out=[];for(let i=n-1;i>=0;i--){const d=new Date(now);d.setDate(d.getDate()-7*i);out.push(isoWeek(d));}return [...new Set(out)];}

/** Puanlama formunu doğrular: her kategori 1-5 tam sayı; yorum en fazla 300 karakter. */
export function validateRating(b){
 const scores={};
 for(const c of RATING_CATEGORIES){const v=Number(b?.scores?.[c.key]);if(!Number.isInteger(v)||v<1||v>5)throw Error(`${c.label} için 1-5 arası puan verin`);scores[c.key]=v;}
 const comment=String(b?.comment||'').trim();if(comment.length>300)throw Error('Yorum en fazla 300 karakter olabilir');
 return {scores,comment};
}
/** Bina bazında haftalık ortalamalar. Kişi ve daire bilgisi dönmez; yorumlar adsız. */
export function ratingSummary(rows,codes,weeks=8,now=new Date()){
 const keys=lastWeeks(weeks,now);
 return codes.map(code=>{
  const mine=rows.filter(r=>r.building===code);
  const series=keys.map(week=>{const w=mine.filter(r=>r.week===week);const avg=Object.fromEntries(RATING_CATEGORIES.map(c=>[c.key,w.length?Math.round(w.reduce((s,r)=>s+r.scores[c.key],0)/w.length*10)/10:null]));
   const all=w.length?Math.round(RATING_CATEGORIES.reduce((s,c)=>s+avg[c.key],0)/RATING_CATEGORIES.length*10)/10:null;return {week,label:weekLabel(week),count:w.length,avg,all};});
  const comments=mine.filter(r=>r.comment).sort((a,b)=>b.created-a.created).slice(0,12).map(r=>({week:r.week,text:r.comment,all:Math.round(RATING_CATEGORIES.reduce((s,c)=>s+r.scores[c.key],0)/RATING_CATEGORIES.length*10)/10}));
  return {building:code,series,comments};
 });
}

/** Görev formunu doğrular. staff: görevli kullanıcılar; ctx: rol kapsamı. */
export function validateTask(b,{ctx,staff,requests=[]}){
 const title=String(b.title||'').trim(),description=String(b.description||'').trim();
 if(!title||title.length>120)throw Error('Görev başlığı 1-120 karakter olmalı');
 if(description.length>1000)throw Error('Açıklama en fazla 1000 karakter olabilir');
 const request=b.request?requests.find(r=>Number(r.id)===Number(b.request)):null;
 if(b.request&&!request)throw Error('Bağlı talep bulunamadı');
 const building=request?ctx.unitBuilding.get(request.unit)||'':String(b.building||'');
 if(!ctx.buildings.some(x=>x.code===building))throw Error('Bir bina seçin');
 if(!ctx.inScope(building))throw Error('Bu binada görev açma yetkiniz yok');
 const who=staff.find(u=>u.id===Number(b.assignee));
 if(!who)throw Error('Görevi atayacağınız görevliyi seçin');
 if(!String(who.buildings||'').split(',').includes(building))throw Error(`${who.name} bu binada görevli değil`);
 const due=String(b.due||'');if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error('Geçerli bir tarih seçin');
 const priority=TASK_PRIORITIES.includes(b.priority)?b.priority:'Normal';
 return {title,description,building,request:request?request.id:null,assignee:who.id,assigneeName:who.name,due,priority};
}
export const taskNotice=t=>({title:(t.priority==='Acil'?'Acil görev: ':'Yeni görev: ')+t.title,body:[t.description,t.due?`Son tarih: ${t.due}`:''].filter(Boolean).join(' · ').slice(0,200)});
/** Bir binanın yöneticileri (bildirim alıcıları). */
export const managersOf=(code,users)=>users.filter(u=>u.role==='admin'||(u.role==='manager'&&String(u.buildings||'').split(',').includes(code)));
export const residentsOf=(unit,users)=>users.filter(u=>u.role==='resident'&&u.unit===unit);

/** İşlem kaydı filtresi: varsayılan son 7 gün. Kayıtlar hiçbir zaman silinmez; sayfa sayfa gösterilir. */
export function auditFilter(rows,{from,to,user,q,action}={},now=Date.now()){
 const start=from?Date.parse(from+'T00:00:00'):now-7*864e5,end=to?Date.parse(to+'T23:59:59'):Infinity;
 const needle=String(q||'').toLocaleLowerCase('tr');
 return rows.filter(r=>r.at>=start&&r.at<=end&&(!user||Number(user)===r.user_id)&&(!action||r.action.startsWith(action))&&(!needle||`${r.action} ${r.detail} ${r.name||''}`.toLocaleLowerCase('tr').includes(needle))).sort((a,b)=>b.at-a.at);
}
export const AUDIT_PAGE=25;
/** Sayfalama: {rows, page, pages, count}. page 1'den başlar. */
export function auditPage(rows,page=1,per=AUDIT_PAGE){const pages=Math.max(1,Math.ceil(rows.length/per));const p=Math.min(Math.max(1,Number(page)||1),pages);return {rows:rows.slice((p-1)*per,p*per),page:p,pages,count:rows.length};}
/** İşlem kodlarını okunur Türkçeye çevirir. */
const KIND_TR={requests:'talep',transactions:'muhasebe kaydı',units:'daire',buildings:'bina',sites:'yerleşke',announcements:'duyuru',staff:'personel',assets:'demirbaş',suppliers:'tedarikçi',users:'kullanıcı',tasks:'görev'};
export function auditLabel(action){
 const [verb,kind]=action.split(' ');const k=KIND_TR[kind]||kind;
 if(verb==='POST')return `Yeni ${k}`;if(verb==='PATCH')return `${k[0]?.toLocaleUpperCase('tr')+k.slice(1)} düzenlendi`;if(verb==='DELETE')return `${k[0]?.toLocaleUpperCase('tr')+k.slice(1)} silindi`;
 return {login:'Giriş',logout:'Çıkış','units/import':'Excel ile daire yükleme',plan:'Paket değişikliği',dues:'Toplu aidat','task':'Görev','task/status':'Görev durumu','rating':'Haftalık puan',password:'Şifre değişikliği'}[action]||action;
}
