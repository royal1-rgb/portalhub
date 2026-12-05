// Web Push: notifikasi chat ke ponsel walau aplikasi tertutup.
// Aktif hanya jika env VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY terisi (VAPID_SUBJECT opsional, mis. mailto:hr@perusahaan.co.id).
let wp = null, why = '';
// Bersihkan kesalahan umum saat menyalin: spasi/enter, tanda kutip, "=" di ujung kunci.
const clean = v => String(v || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
function lib() {
  if (wp !== null) return wp || null;
  const pub = clean(process.env.VAPID_PUBLIC_KEY).replace(/=+$/, ''), priv = clean(process.env.VAPID_PRIVATE_KEY).replace(/=+$/, '');
  let subj = clean(process.env.VAPID_SUBJECT) || 'mailto:admin@example.com';
  if (/^[^\s:@]+@[^\s:@]+$/.test(subj)) subj = 'mailto:' + subj;
  if (!pub || !priv) { wp = false; why = 'variabel kosong/tidak terbaca di server: ' + (!pub ? 'VAPID_PUBLIC_KEY ' : '') + (!priv ? 'VAPID_PRIVATE_KEY ' : '') + '(sudah Redeploy? environment Production tercentang?)'; return null; }
  try { wp = require('web-push'); wp.setVapidDetails(subj, pub, priv); process.env.__VAPID_PUB = pub; }
  catch (e) { wp = false; why = 'kunci/subject tidak valid: ' + (e && e.message || e) + ` (panjang public=${pub.length}, private=${priv.length}; normalnya 87 dan 43)`; }
  return wp || null;
}
const publicKey = () => (lib() ? process.env.__VAPID_PUB : null);
const reason = () => { lib(); return why; };

// Kirim ke semua langganan milik `uids`. Langganan yang sudah tidak berlaku (404/410) dihapus otomatis.
async function notify(q, uids, payload) {
  const w = lib(); if (!w || !uids.length) return { sent: 0, gone: 0 };
  const rows = (await q('SELECT endpoint, uid, p256dh, auth FROM push_subs WHERE uid = ANY($1)', [uids])).rows;
  const body = JSON.stringify(payload); let sent = 0; const gone = [];
  for (let i = 0; i < rows.length; i += 25) { // paralel per 25 agar tidak membebani
    await Promise.all(rows.slice(i, i + 25).map(r => w.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, body, { TTL: 3600, urgency: 'high', timeout: 6000 })
      .then(() => { sent++; }).catch(e => { if (e && (e.statusCode === 404 || e.statusCode === 410)) gone.push(r.endpoint); })));
  }
  if (gone.length) await q('DELETE FROM push_subs WHERE endpoint = ANY($1)', [gone]).catch(() => {});
  return { sent, gone: gone.length };
}
module.exports = { publicKey, reason, notify, _use: m => { wp = m; } }; // _use: hanya untuk pengujian (mengganti pengirim)
