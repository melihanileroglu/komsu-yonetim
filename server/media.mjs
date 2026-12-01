// Bina gündemi fotoğrafları: sunucu ve tarayıcıdaki demo aynı kuralları kullanır.
// Yalnızca JPEG, PNG ve WebP kabul edilir; tür, dosyanın ilk baytlarından (imza) anlaşılır,
// istemcinin söylediği türe güvenilmez. SVG/HTML gibi betik taşıyabilen türler reddedilir.
export const MAX_PHOTOS=3;
export const MAX_PHOTO_BYTES=1_500_000;
const SIGNATURES=[
 ['image/jpeg',b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff],
 ['image/png',b=>b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47&&b[4]===0x0d&&b[5]===0x0a&&b[6]===0x1a&&b[7]===0x0a],
 ['image/webp',b=>b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50],
];
const decode=b64=>typeof Buffer!=='undefined'?Buffer.from(b64,'base64'):Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
/** "data:image/...;base64,..." → {mime, bytes, base64}. Hatalıysa Error fırlatır. */
export function parsePhoto(dataUrl){
 const m=/^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl||''));
 if(!m)throw Error('Fotoğraf okunamadı. JPEG, PNG veya WebP yükleyin.');
 if(m[1].length*3/4>MAX_PHOTO_BYTES)throw Error('Fotoğraf en fazla 1,5 MB olabilir');
 const bytes=decode(m[1]);
 if(bytes.length<12||bytes.length>MAX_PHOTO_BYTES)throw Error('Fotoğraf en fazla 1,5 MB olabilir');
 const hit=SIGNATURES.find(([,ok])=>ok(bytes));
 if(!hit)throw Error('Yalnızca JPEG, PNG veya WebP fotoğraf yüklenebilir');
 return {mime:hit[0],bytes,base64:m[1]};
}
