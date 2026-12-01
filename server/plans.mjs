// Lisans paketleri: fiyat, yönetilen toplam daire (bağımsız bölüm) sayısına göre kademelidir.
// Tutarlar yıllık, KDV hariç TL. Ayrıntılı gerekçe: docs/pazar-arastirmasi.md
export const PLANS=[
 {id:'apartman',name:'Apartman',max:40,price:6000,note:'Tek apartman, 40 daireye kadar'},
 {id:'site',name:'Site',max:120,price:12000,note:'Küçük siteler, 41–120 daire'},
 {id:'site-plus',name:'Site Plus',max:250,price:20000,note:'121–250 daire'},
 {id:'kampus',name:'Kampüs',max:500,price:40000,note:'251–500 daire, çok bloklu yerleşkeler'},
 {id:'kurumsal',name:'Kurumsal',max:null,price:null,perUnit:80,note:'500+ daire ve yönetim firmaları; daire başı yıllık 80 TL, teklifle'},
];
export const planById=id=>PLANS.find(p=>p.id===id)||null;
/** Bir daire sayısına uyan en küçük paket. */
export const planFor=units=>PLANS.find(p=>p.max==null||units<=p.max);
export const yearlyPrice=(plan,units)=>plan.price??Math.max(units,501)*plan.perUnit;
/** Paket sınırı aşılacaksa Türkçe hata metni, yoksa ''. Paket seçilmemişse sınır yok (deneme). */
export function quotaError(planId,current,adding=1){
 const p=planById(planId);if(!p||p.max==null)return '';
 const next=current+adding;if(next<=p.max)return '';
 const up=planFor(next);
 return `${p.name} paketi en fazla ${p.max} daire içerir (şu an ${current}). ${up?up.name+' paketine geçerek':'Paketinizi yükselterek'} daire eklemeye devam edebilirsiniz.`;
}
