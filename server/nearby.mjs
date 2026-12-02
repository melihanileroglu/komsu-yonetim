// Binanın çevresi: sağlık kuruluşları (OpenStreetMap/Overpass), nöbetçi eczaneler (sağlayıcı anahtarıyla)
// ve planlı kesintiler (elektrik, su, doğalgaz). Sunucu ve tarayıcıdaki demo aynı kuralları kullanır.
export const OUTAGE_TYPES=['Elektrik','Su','Doğalgaz'];
export const PLACE_KINDS={eczane:'Eczane',hastane:'Hastane',asm:'Aile sağlığı merkezi',klinik:'Sağlık kuruluşu',dis:'Diş'};
const R=6371000,rad=x=>x*Math.PI/180;
export const distance=(a,b)=>{const dLat=rad(b.lat-a.lat),dLng=rad(b.lng-a.lng);const h=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;return Math.round(2*R*Math.asin(Math.sqrt(h)));};
export const fmtDistance=m=>m<1000?`${Math.round(m/10)*10} m`:`${(m/1000).toLocaleString('tr-TR',{maximumFractionDigits:1})} km`;
/** Overpass sorgusu: konumun çevresindeki eczane, hastane, klinik, doktor ve diş hekimleri. */
export const overpassQuery=(lat,lng,radius=2500)=>`[out:json][timeout:20];(nwr["amenity"~"^(pharmacy|hospital|clinic|doctors|dentist)$"](around:${radius},${lat},${lng});nwr["healthcare"~"^(pharmacy|hospital|clinic|centre|doctor)$"](around:${radius},${lat},${lng}););out center tags 150;`;
const tr=s=>String(s||'').toLocaleLowerCase('tr');
export function kindOf(tags={}){
 const a=tags.amenity||tags.healthcare||'',n=tr(tags.name);
 if(a==='pharmacy')return 'eczane';
 if(a==='hospital')return 'hastane';
 if(a==='dentist'||/diş/.test(n))return 'dis';
 if(/aile sağlığı|asm\b|sağlık ocağı/.test(n)||tags['healthcare:speciality']==='general')return 'asm';
 return 'klinik';
}
/** Overpass yanıtını sade yer listesine çevirir, uzaklığa göre sıralar. */
export function parsePlaces(json,origin){
 const seen=new Set();const out=[];
 for(const e of json?.elements||[]){
  const lat=e.lat??e.center?.lat,lng=e.lon??e.center?.lon;const t=e.tags||{};if(lat==null||!t.name)continue;
  const key=tr(t.name)+Math.round(lat*1e3)+Math.round(lng*1e3);if(seen.has(key))continue;seen.add(key);
  const address=[t['addr:street'],t['addr:housenumber']].filter(Boolean).join(' ')||t['addr:full']||'';
  out.push({id:`${e.type}/${e.id}`,kind:kindOf(t),name:t.name,lat,lng,address,phone:t.phone||t['contact:phone']||'',hours:t.opening_hours||'',distance:distance(origin,{lat,lng})});
 }
 return out.sort((a,b)=>a.distance-b.distance);
}
/** CollectAPI "dutyPharmacy" yanıtı → nöbetçi eczane listesi. */
export function parseDuty(json,origin){
 return (json?.result||[]).map((p,i)=>{const [lat,lng]=String(p.loc||'').split(',').map(Number);const has=Number.isFinite(lat)&&Number.isFinite(lng);
  return {id:'duty/'+i,kind:'eczane',duty:true,name:p.name,address:p.address||'',phone:p.phone||'',district:p.dist||'',...(has?{lat,lng,distance:origin?distance(origin,{lat,lng}):null}:{})};}).sort((a,b)=>(a.distance??1e9)-(b.distance??1e9));
}
/** "Bahçelievler Mah. Park 3. Sk." → "bahçelievler" (eşleştirme için sade biçim). */
export const norm=s=>tr(s).replace(/\s+(mahallesi|mah\.?|mh\.?)$/,'').replace(/[^a-zçğıöşü0-9 ]/g,'').trim();
export function neighborhoodOf(address){const m=/([A-Za-zÇĞİÖŞÜçğıöşü0-9 .'-]+?)\s+(Mahallesi|Mah\.?|Mh\.?)(\s|,|$)/.exec(String(address||''));return m?m[1].trim():'';}
/** Kesinti bir yerleşkeyi etkiliyor mu? İlçe eşleşmeli; mahalle listesi boşsa tüm ilçe. */
export function affects(o,site){
 if(!site)return false;
 if(o.district&&norm(o.district)!==norm(site.district))return false;
 const n=norm(neighborhoodOf(site.address));
 return !(o.neighborhoods||[]).length||(n&&(o.neighborhoods||[]).some(x=>norm(x)===n));
}
/** Kesinti formunu doğrular. */
export function validateOutage(b){
 const type=OUTAGE_TYPES.includes(b.type)?b.type:null;if(!type)throw Error('Kesinti türünü seçin');
 const district=String(b.district||'').trim();if(!district)throw Error('İlçe girin');
 const neighborhoods=(Array.isArray(b.neighborhoods)?b.neighborhoods:String(b.neighborhoods||'').split(',')).map(x=>String(x).trim()).filter(Boolean).slice(0,40);
 const start=Date.parse(b.start),end=Date.parse(b.end);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Başlangıç ve bitiş zamanını kontrol edin');
 if(end-start>7*864e5)throw Error('Bir kesinti en fazla 7 gün sürebilir');
 const description=String(b.description||'').trim().slice(0,500);const source=String(b.source||'').trim().slice(0,200);
 return {type,district,neighborhoods,start,end,description,source};
}
export const outageText=o=>{const f=t=>new Date(t).toLocaleString('tr-TR',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});return `${f(o.start)} – ${new Date(o.end).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}${o.neighborhoods?.length?' · '+o.neighborhoods.join(', '):' · '+o.district+' geneli'}`;};
/** Bir yerleşkeyi etkileyen, bitmemiş kesintiler (yakın tarihli önce). */
export const activeOutages=(list,site,now=Date.now())=>list.filter(o=>o.end>now&&affects(o,site)).sort((a,b)=>a.start-b.start);
