// DATI: gusti (articoli) e ordini (prenotazioni)
function oggiISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function giorniA(iso) {
  if (!iso) return null;
  return Math.round((new Date(iso + "T00:00:00") - new Date(oggiISO() + "T00:00:00")) / 86400000);
}
function formattaData(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return d + "/" + m + "/" + y;
}

// Somma per articolo dei pezzi prenotati (ordini non ancora ritirati)
function calcolaPrenotati(ordini) {
  const p = {};
  ordini.filter((o) => o.stato === "prenotato").forEach((o) => {
    Object.entries(o.righe || {}).forEach(([id, q]) => { p[id] = (p[id] || 0) + (Number(q) || 0); });
  });
  return p;
}

function statoArticolo(a, prenotati) {
  const q = Number(a.quantita) || 0;
  const disp = q - (prenotati || 0);
  const s = a.scortaMinima == null || a.scortaMinima === "" ? null : Number(a.scortaMinima);
  const g = giorniA(a.dataScadenza);
  const pre = Number(a.giorniPreavviso) || 30;
  return {
    disponibili: disp,
    esaurito: disp <= 0,
    sotto: disp > 0 && s !== null && disp <= s,
    scaduto: g !== null && g < 0,
    inScadenza: g !== null && g >= 0 && g <= pre,
    giorni: g
  };
}

function ascolta(coll, orderField, cb) {
  return db.collection(coll).orderBy(orderField).onSnapshot(
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })), null),
    (err) => cb([], err)
  );
}

// ---- Gusti ----
async function salvaArticolo(id, dati) {
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  if (id) await db.collection("articoli").doc(id).update(base);
  else { base.creatoIl = ts; base.avvisoScortaInviato = false; await db.collection("articoli").add(base); }
}
async function eliminaArticolo(id) { await db.collection("articoli").doc(id).delete(); }

// ---- Ordini ----
async function salvaOrdine(id, dati) {
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  const base = { ...dati, aggiornatoIl: ts, aggiornatoDa: currentUser.uid };
  if (id) await db.collection("ordini").doc(id).update(base);
  else { base.creatoIl = ts; base.stato = "prenotato"; await db.collection("ordini").add(base); }
}
async function eliminaOrdine(id) { await db.collection("ordini").doc(id).delete(); }

// Ritiro: scala la giacenza reale. Annulla ritiro: la rimette.
async function cambiaStatoOrdine(ordine, nuovoStato) {
  const inc = firebase.firestore.FieldValue.increment;
  const segno = nuovoStato === "ritirato" ? -1 : 1;
  const batch = db.batch();
  batch.update(db.collection("ordini").doc(ordine.id), {
    stato: nuovoStato,
    ritiratoIl: nuovoStato === "ritirato" ? firebase.firestore.FieldValue.serverTimestamp() : null,
    aggiornatoDa: currentUser.uid
  });
  Object.entries(ordine.righe || {}).forEach(([artId, q]) => {
    if (Number(q) > 0) batch.update(db.collection("articoli").doc(artId), { quantita: inc(segno * Number(q)) });
  });
  await batch.commit();
}

// ---- Produzione: registra e aumenta la giacenza ----
async function registraProduzione(data, righe) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  Object.entries(righe).forEach(([artId, q]) => {
    batch.set(db.collection("produzioni").doc(), {
      articoloId: artId, quantita: q, data, creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid
    });
    batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(q) });
  });
  await batch.commit();
}

async function annullaProduzione(p) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.delete(db.collection("produzioni").doc(p.id));
  batch.update(db.collection("articoli").doc(p.articoloId), { quantita: FV.increment(-Number(p.quantita)) });
  await batch.commit();
}

// ---- Vendita al dettaglio: registra e scala la giacenza ----
async function registraVendita(data, righe, note) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.set(db.collection("vendite").doc(), { data, righe, note: note || "", creatoIl: FV.serverTimestamp(), creatoDa: currentUser.uid });
  Object.entries(righe).forEach(([artId, q]) => {
    batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(-Number(q)) });
  });
  await batch.commit();
}

async function annullaVendita(v) {
  const FV = firebase.firestore.FieldValue;
  const batch = db.batch();
  batch.delete(db.collection("vendite").doc(v.id));
  Object.entries(v.righe || {}).forEach(([artId, q]) => {
    batch.update(db.collection("articoli").doc(artId), { quantita: FV.increment(Number(q)) });
  });
  await batch.commit();
}
