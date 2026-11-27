// Controllo giornaliero -> Telegram: scorta disponibile, scadenze, ritiri di oggi/domani
const admin = require("firebase-admin");

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT = process.env.TELEGRAM_CHAT_ID;

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const oggiRoma = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());
const giorniA = (iso, oggi) => Math.round((new Date(iso + "T00:00:00Z") - new Date(oggi + "T00:00:00Z")) / 86400000);
const fmt = (iso) => iso.split("-").reverse().join("/");

async function telegram(testo) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT, text: testo, parse_mode: "HTML" })
  });
  if (!r.ok) throw new Error("Telegram: " + r.status + " " + (await r.text()));
}

(async () => {
  const oggi = oggiRoma();
  const [artSnap, ordSnap] = await Promise.all([
    db.collection("articoli").get(),
    db.collection("ordini").where("stato", "==", "prenotato").get()
  ]);

  const prenotati = {};
  const nomi = {};
  artSnap.forEach((d) => { nomi[d.id] = d.data().nome; });
  const ritiri = [];
  ordSnap.forEach((d) => {
    const o = d.data();
    Object.entries(o.righe || {}).forEach(([id, q]) => { prenotati[id] = (prenotati[id] || 0) + Number(q); });
    if (o.dataRitiro) {
      const g = giorniA(o.dataRitiro, oggi);
      if (g === 0 || g === 1 || g < 0) {
        const det = Object.entries(o.righe || {}).map(([id, q]) => `${q}× ${esc(nomi[id] || "?")}`).join(", ");
        const quando = g < 0 ? `IN RITARDO (${fmt(o.dataRitiro)})` : g === 0 ? "OGGI" : "domani";
        ritiri.push(`• <b>${esc(o.cliente)}</b> — ${quando}: ${det}`);
      }
    }
  });

  const scorta = [], scadenze = [], aggiorna = [];
  artSnap.forEach((doc) => {
    const a = doc.data();
    const disp = (Number(a.quantita) || 0) - (prenotati[doc.id] || 0);
    const min = a.scortaMinima == null ? null : Number(a.scortaMinima);
    const sotto = disp <= 0 || (min !== null && disp <= min);

    if (sotto && !a.avvisoScortaInviato) {
      scorta.push(`• <b>${esc(a.nome)}</b>: ${disp} disponibili` + (disp <= 0 ? " — ESAURITO" : ` (min ${min})`));
      aggiorna.push([doc.ref, { avvisoScortaInviato: true }]);
    } else if (!sotto && a.avvisoScortaInviato) {
      aggiorna.push([doc.ref, { avvisoScortaInviato: false }]);
    }

    if (a.dataScadenza) {
      const g = giorniA(a.dataScadenza, oggi);
      const pre = Number(a.giorniPreavviso) || 30;
      if (g === pre || g === 7 || g === 3 || g === 1 || g === 0) {
        scadenze.push(`• <b>${esc(a.nome)}</b>: ${g === 0 ? "scade OGGI" : g === 1 ? "scade domani" : "scade tra " + g + " giorni"} (${fmt(a.dataScadenza)})`);
      }
    }
  });

  let msg = "";
  if (ritiri.length) msg += "🛍️ <b>Ritiri</b>\n" + ritiri.join("\n") + "\n\n";
  if (scorta.length) msg += "📉 <b>Scorta disponibile</b>\n" + scorta.join("\n") + "\n\n";
  if (scadenze.length) msg += "⏰ <b>Scadenze</b>\n" + scadenze.join("\n");

  if (msg.trim()) { await telegram("🎄 <b>Panettoni</b>\n\n" + msg.trim()); console.log("Avviso inviato."); }
  else console.log("Nessun avviso.");

  for (const [ref, dati] of aggiorna) await ref.update(dati);
})().catch((e) => { console.error(e); process.exit(1); });
