// SMS gönderimi. Netgsm hesabı tanımlıysa gerçek SMS gönderilir:
//   NETGSM_USERCODE, NETGSM_PASSWORD, NETGSM_HEADER (onaylı gönderici adı)
// Tanımlı değilse ve NODE_ENV=production değilse "geliştirme" modunda çalışır: SMS gönderilmez,
// kod sunucu günlüğüne yazılır ve yanıtta devCode olarak döner (yalnızca test için).
// Production'da sağlayıcı yoksa SMS doğrulaması kapalıdır (kayıt olunamaz, giriş tek adımlıdır).
export function smsMode() {
  if (process.env.NETGSM_USERCODE && process.env.NETGSM_PASSWORD && process.env.NETGSM_HEADER) return 'netgsm';
  if (process.env.KOMSU_SMS === 'off') return 'off';
  return process.env.NODE_ENV === 'production' && process.env.KOMSU_SMS !== 'dev' ? 'off' : 'dev';
}

export async function sendSms(phone, message) {
  const mode = smsMode();
  if (mode === 'dev') { console.log(`[SMS geliştirme modu] 0${phone}: ${message}`); return { ok: true, dev: true }; }
  if (mode !== 'netgsm') throw Error('SMS sağlayıcısı ayarlanmadı');
  const q = new URLSearchParams({ usercode: process.env.NETGSM_USERCODE, password: process.env.NETGSM_PASSWORD, gsmno: '90' + phone, message, msgheader: process.env.NETGSM_HEADER, dil: 'TR' });
  const r = await fetch('https://api.netgsm.com.tr/sms/send/get?' + q, { signal: AbortSignal.timeout(10000) });
  const text = (await r.text()).trim();
  // Netgsm: "00 <id>" (veya "01"/"02") başarılı; diğer kodlar hata.
  if (!r.ok || !/^0[012]\b/.test(text)) throw Error('SMS gönderilemedi (' + text.slice(0, 20) + ')');
  return { ok: true };
}
