import { formatPhone } from './people.mjs';
// Shared, storage-independent rules: account statements, role scoping and the state payload.
// Used by the Node server and by the in-browser demo (GitHub Pages), so both behave the same.
import { accountStatement } from './ledger.mjs';
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'});
export const buildingCodeOf=u=>String(u?.building||String(u?.unit||'').split('-')[0]||'').trim();
export const SITE_TYPES=['Site','Apartman'];
export const SUPPLIER_CATEGORIES=['Asansör','Temizlik','Güvenlik','Bahçe / Peyzaj','Elektrik','Sıhhi tesisat','Isıtma / Doğalgaz','Jeneratör','Hidrofor / Su','Havuz','İlaçlama','Sigorta','Hukuk / İcra','Muhasebe','Malzeme','Diğer'];
export const LEGAL_OVERRIDES=['Otomatik','Takip dışı','İhtar','İcra takibi'];
export function accountFor(unitRow,buildings,transactions,sites=[]){
 const building=buildings.find(b=>b.code===buildingCodeOf(unitRow));
 const site=sites.find(x=>String(x.id)===String(building?.site));
 const statement=accountStatement(transactions.filter(r=>r.unit===unitRow.unit&&r.type!=='Gider'),today(),building||{});
 const override=LEGAL_OVERRIDES.includes(unitRow.legalStatus)?unitRow.legalStatus:'Otomatik';
 // A manual stage only applies while there is an unpaid debt.
 const legalStatus=override==='Otomatik'||statement.outstanding===0?statement.stage:override;
 return {...statement,unit:unitRow.unit,name:unitRow.name,note:unitRow.note||'',building:building?.code||'',buildingName:building?.name||'',site:site?String(site.id):'',siteName:site?.name||'',legalOverride:override,legalStatus};
}
export const ROLES=['admin','manager','staff','resident'];
const ROLE_LABEL={admin:'genel yönetici',manager:'bina yöneticisi',staff:'görevli',resident:'sakin'};
export const scopeOf=user=>user.role==='admin'?null:new Set(String(user.buildings||'').split(',').filter(Boolean));
export function context(user,data){
 const sites=data.sites,buildings=data.buildings,units=data.units;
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
export const userBuildings=u=>String(u.buildings||'').split(',').filter(Boolean);
/** The /api/state payload for a user: every list filtered to what the role may see. */
export function buildState(user,data){
 const ctx=context(user,data);
 const {buildings,units,sites}=ctx,transactions=data.transactions,list=k=>data[k]||[];
 const siteName=data.siteName;
 const userInfo={id:user.id,name:user.name,phone:formatPhone(user.phone||''),role:user.role,unit:user.unit,buildings:user.role==='admin'?buildings.map(b=>b.code):userBuildings(user)};
 if(user.role==='resident'){
 const unitRow=units.find(u=>u.unit===user.unit);
 const building=unitRow?buildings.find(b=>b.code===buildingCodeOf(unitRow))||null:null;
 const account=unitRow?accountFor(unitRow,buildings,transactions,sites):{...accountStatement([]),unit:user.unit,name:user.name,building:'',buildingName:'',site:'',siteName:'',legalOverride:'Otomatik',legalStatus:'Güncel'};
 const site=sites.find(x=>String(x.id)===String(building?.site))||null;
 // Residents see announcements for everyone, for their yerleşke and for their own building.
 const forMe=a=>a.building?a.building===building?.code:(!a.site||String(a.site)===String(site?.id));
 const all={buildings,units,sites,transactions,suppliers:list('suppliers')};
 return {account,building,site,siteName:site?.name||siteName,users:[],user:userInfo,sites:[],buildings:[],units:unitRow?[unitRow]:[],tower:building?towerOf(building,units):null,expenses:unitRow?expenseShare(unitRow,all):[],board:boardFor(user,unitRow,list('requests'),buildings,units),requests:list('requests').filter(r=>r.unit===user.unit),transactions:transactions.filter(r=>r.unit===user.unit&&r.type!=='Gider'),announcements:list('announcements').filter(forMe),staff:[],assets:[],suppliers:[]};
 }
 // Görevli (kapıcı, teknik personel): yalnızca kendi görevleri ve çalıştığı binaların adları.
 if(user.role==='staff'){
  const mine=(data.tasks||[]).filter(t=>t.assignee===user.id);
  const reqs=list('requests').filter(r=>mine.some(t=>t.request===r.id)).map(r=>({id:r.id,title:r.title,description:r.description,unit:r.unit,photos:r.photos||[],status:r.status}));
  return {account:null,accounts:{},siteName,users:[],user:userInfo,sites:[],buildings:buildings.filter(b=>ctx.inScope(b.code)).map(b=>({code:b.code,name:b.name,site:b.site})),units:[],transactions:[],requests:reqs,announcements:[],staff:[],assets:[],suppliers:[],tasks:mine};
 }
 const visibleUnits=units.filter(u=>ctx.visible('units',u));
 const accounts=Object.fromEntries(visibleUnits.map(u=>[u.unit,accountFor(u,buildings,transactions,sites)]));
 const order={admin:0,manager:1,staff:2,resident:3};
 const allUsers=data.users.map(u=>({id:u.id,email:u.email||'',phone:formatPhone(u.phone||''),name:u.name,role:u.role,unit:u.unit,buildings:userBuildings(u)})).sort((a,b)=>order[a.role]-order[b.role]||b.id-a.id);
 const users=ctx.scope?allUsers.filter(u=>u.id===user.id||(u.role==='resident'&&ctx.scope.has(ctx.unitBuilding.get(u.unit)))||(u.role==='staff'&&u.buildings.some(c=>ctx.scope.has(c)))):allUsers;
 return {account:null,accounts,siteName,users,user:userInfo,sites:sites.filter(x=>ctx.visible('sites',x)).map(x=>({...x,buildingCount:ctx.siteBuildings(x.id).length})),buildings:buildings.filter(b=>ctx.visible('buildings',b)),units:visibleUnits,transactions:transactions.filter(t=>ctx.visible('transactions',t)),...Object.fromEntries(['requests','announcements','staff','assets','suppliers'].map(k=>[k,list(k).filter(r=>ctx.visible(k,r))])),tasks:(data.tasks||[]).filter(t=>ctx.inScope(t.building))};
}

// ——— Bina görünümü, gider şeffaflığı ve bina gündemi ———
export const unitNumber=u=>Number(String(u||'').split('-').pop())||0;
/** Floors and units of a building for the 3D view (floor = ceil(unit number / units per floor)). */
export function towerOf(building,units){
 const per=Math.max(1,Math.round(Number(building.perFloor)||4));
 const list=units.filter(u=>buildingCodeOf(u)===building.code).map(u=>({unit:u.unit,no:unitNumber(u.unit),floor:Math.max(1,Math.ceil(unitNumber(u.unit)/per))})).sort((a,b)=>a.no-b.no);
 const floors=Math.max(Number(building.floors)||0,...list.map(x=>x.floor),1);
 return {code:building.code,name:building.name,floors,perFloor:per,units:list};
}
const CATEGORY_WORDS=[['Asansör',/asans/i],['Temizlik',/temizl/i],['Güvenlik',/güvenl|guvenl|kamera/i],['Bahçe / Peyzaj',/bahçe|bahce|peyzaj/i],['Elektrik',/elektrik|aydınlat/i],['Isıtma / Doğalgaz',/doğalgaz|dogalgaz|kalorifer|ısıt|isit|yakıt/i],['Hidrofor / Su',/\bsu\b|hidrofor|su faturası/i],['Sigorta',/sigorta|dask/i],['Jeneratör',/jenerat/i],['İlaçlama',/ilaçla|ilacla/i]];
/** Expense category: the supplier's category, else a guess from the title, else "Diğer". */
export function expenseCategory(t,suppliers=[]){
 const s=t.supplier&&suppliers.find(x=>String(x.id)===String(t.supplier));
 if(s?.category)return s.category;
 return CATEGORY_WORDS.find(([,re])=>re.test(t.title||''))?.[0]||'Diğer';
}
/**
 * A unit's share of the common expenses, by month and category: building expenses are split between the
 * building's units, yerleşke expenses between the yerleşke's units, general expenses between all units.
 */
export function expenseShare(unitRow,{buildings,units,sites,transactions,suppliers}){
 const code=buildingCodeOf(unitRow),b=buildings.find(x=>x.code===code),siteId=String(b?.site||'');
 const inSite=units.filter(u=>String(buildings.find(x=>x.code===buildingCodeOf(u))?.site||'')===siteId).length||1;
 const inBuilding=units.filter(u=>buildingCodeOf(u)===code).length||1;
 const out={};
 for(const t of transactions){
  if(t.type!=='Gider'||!t.date)continue;
  let n;if(t.building)n=t.building===code?inBuilding:0;else if(t.site)n=String(t.site)===siteId?inSite:0;else n=units.length||1;
  if(!n)continue;
  const key=t.date.slice(0,7)+'|'+expenseCategory(t,suppliers);
  const o=out[key]||(out[key]={period:t.date.slice(0,7),category:key.split('|')[1],total:0,share:0});
  o.total+=Number(t.amount)||0;o.share+=(Number(t.amount)||0)/n;
 }
 return Object.values(out).map(o=>({...o,total:Math.round(o.total),share:Math.round(o.share*100)/100})).sort((a,b)=>a.period.localeCompare(b.period));
}
/** Shared requests ("bina gündemi") a resident sees: same building, no names or unit numbers, only the floor. */
export function boardFor(user,unitRow,requests,buildings,units){
 if(!unitRow)return [];
 const code=buildingCodeOf(unitRow),b=buildings.find(x=>x.code===code),tower=b?towerOf(b,units):null;
 const floorOf=u=>tower?.units.find(x=>x.unit===u)?.floor;
 return requests.filter(r=>r.shared&&units.some(u=>u.unit===r.unit&&buildingCodeOf(u)===code)).map(r=>({id:r.id,title:r.title,description:r.description,category:r.category,status:r.status,date:r.date,floor:floorOf(r.unit)||null,votes:(r.votes||[]).length,voted:(r.votes||[]).includes(user.id),mine:r.unit===user.unit,photos:Array.isArray(r.photos)?r.photos:[]})).sort((a,b)=>(a.status==='Çözüldü')-(b.status==='Çözüldü')||b.votes-a.votes||String(b.date).localeCompare(String(a.date)));
}

// ——— Komşular ve mesajlaşma ———
/**
 * Whom a user may message, with the names they may see:
 * resident → neighbours in the same building who chose to be listed, and the building's managers;
 * manager → residents of their buildings, other managers of those buildings and the general admin;
 * admin → everyone.
 */
export function contactsFor(user,users,ctx){
 const bOf=u=>ctx.unitBuilding.get(u)||'';
 const listed=u=>u.listed!==0&&u.listed!==false;
 const pub=u=>({id:u.id,name:u.name,role:u.role,unit:u.role==='resident'?u.unit||'':'',building:u.role==='resident'?bOf(u.unit):''});
 const others=users.filter(u=>u.id!==user.id);
 if(user.role==='resident'){
  if(!user.unit)return [];
  const b=bOf(user.unit);
  return others.filter(u=>(u.role==='resident'&&u.unit&&bOf(u.unit)===b&&listed(u))||(u.role==='manager'&&userBuildings(u).includes(b))).map(pub);
 }
 if(user.role==='manager'){
  const mine=new Set(userBuildings(user));
  return others.filter(u=>(u.role==='resident'&&mine.has(bOf(u.unit)))||u.role==='admin'||(['manager','staff'].includes(u.role)&&userBuildings(u).some(c=>mine.has(c)))).map(pub);
 }
 if(user.role==='staff'){
  const mine=new Set(userBuildings(user));
  return others.filter(u=>u.role==='admin'||(['manager','staff'].includes(u.role)&&userBuildings(u).some(c=>mine.has(c)))).map(pub);
 }
 return others.map(pub);
}
export const MESSAGE_MAX=1000;
// ——— Bina sohbeti ———
/** Kullanıcının katılabildiği bina sohbet odaları: sakin → kendi binası; yönetici → yönettiği binalar; genel yönetici → hepsi. */
export function roomsFor(user,ctx,buildings){
 if(user.role==='resident'){const b=user.unit?ctx.unitBuilding.get(user.unit):'';return buildings.filter(x=>x.code===b).map(x=>({code:x.code,name:x.name}));}
 return buildings.filter(b=>ctx.inScope(b.code)).map(b=>({code:b.code,name:b.name}));
}
/** Grup mesajında gönderenin nasıl görüneceği. Adını gizleyen sakin, komşularına "Komşu" olarak görünür. */
export function senderFor(viewer,sender){
 if(!sender)return {name:'Ayrılmış üye',role:'',unit:''};
 if(sender.role!=='resident'||viewer.role!=='resident'||sender.id===viewer.id)return {name:sender.name,role:sender.role,unit:sender.role==='resident'?sender.unit||'':''};
 const listed=sender.listed!==0&&sender.listed!==false;
 return listed?{name:sender.name,role:'resident',unit:sender.unit||''}:{name:'Komşu',role:'resident',unit:''};
}
