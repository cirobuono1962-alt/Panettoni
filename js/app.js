// APP: un solo DOMContentLoaded
document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  let articoli = [], ordini = [], produzioni = [], vendite = [];
  let editArt = null, editOrd = null;
  let unsubs = [];

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const prenotati = () => calcolaPrenotati(ordini);
  const venduti = () => {
    const m = {};
    vendite.forEach((v) => Object.entries(v.righe || {}).forEach(([id, q]) => { m[id] = (m[id] || 0) + (Number(q) || 0); }));
    return m;
  };

  // ---------- Login / password ----------
  $("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-errore").textContent = "";
    $("btn-login").disabled = true;
    try { await login($("login-email").value, $("login-password").value); }
    catch (err) { $("login-errore").textContent = err; }
    $("btn-login").disabled = false;
  });
  $("btn-password-dimenticata").addEventListener("click", async () => {
    const m = $("reset-messaggio");
    const email = $("login-email").value.trim();
    if (!email) { m.style.color = "#c0392b"; m.textContent = "Scrivi prima la tua email."; return; }
    try { await inviaResetPassword(email); m.style.color = "#2e7d32"; m.textContent = "Email di reset inviata."; }
    catch (err) { m.style.color = "#c0392b"; m.textContent = err; }
  });
  $("btn-logout").addEventListener("click", logout);
  $("btn-cambia-password").addEventListener("click", async () => {
    const n = prompt("Nuova password (min. 6 caratteri):");
    if (!n) return;
    try { await cambiaPassword(n); alert("Password cambiata."); } catch (err) { alert(err); }
  });

  // ---------- Tab ----------
  document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((x) => x.classList.toggle("attivo", x === b));
    document.querySelectorAll(".tab-content").forEach((t) => t.classList.toggle("attivo", t.id === "tab-" + b.dataset.tab));
  }));

  // ---------- Render magazzino ----------
  function renderMagazzino() {
    const p = prenotati();
    // Prodotti = giacenza reale + pezzi già ritirati (inventario + produzioni)
    const ritirati = {};
    ordini.filter((o) => o.stato === "ritirato").forEach((o) => {
      Object.entries(o.righe || {}).forEach(([id, q]) => { ritirati[id] = (ritirati[id] || 0) + (Number(q) || 0); });
    });
    const prod = {};
    let totProd = 0;
    const vend = venduti();
    const totVend = Object.values(vend).reduce((s, q) => s + q, 0);
    articoli.forEach((a) => { prod[a.id] = (Number(a.quantita) || 0) + (ritirati[a.id] || 0) + (vend[a.id] || 0); totProd += prod[a.id]; });
    let tot = 0, totDisp = 0;
    $("lista-articoli").innerHTML = articoli.length ? articoli.map((a) => {
      const s = statoArticolo(a, p[a.id] || 0);
      tot += Number(a.quantita) || 0; totDisp += s.disponibili;
      const cls = s.esaurito || s.scaduto ? "esaurito" : s.sotto || s.inScadenza ? "sotto" : "";
      let b = "";
      if (s.esaurito) b += '<span class="badge">Esaurito</span>';
      else if (s.sotto) b += '<span class="badge warn">Scorta bassa</span>';
      if (s.scaduto) b += '<span class="badge">Scaduto</span>';
      else if (s.inScadenza) b += `<span class="badge warn">Scade ${s.giorni === 0 ? "oggi" : "tra " + s.giorni + " gg"}</span>`;
      return `<div class="card ${cls}" data-id="${esc(a.id)}">
        <div class="info"><div class="titolo">${esc(a.nome)}</div>
        <div class="dettagli">Prodotti ${prod[a.id] || 0} · Reale ${a.quantita} · Prenotati ${p[a.id] || 0}${a.dataScadenza ? " · scad. " + formattaData(a.dataScadenza) : ""}</div>
        <div class="dettagli">${b}</div></div>
        <div class="qta">${s.disponibili}<small>disponibili</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun gusto. Aggiungine uno con "+ Gusto".</div>';
    $("riepilogo-articoli").textContent = `${totProd} prodotti in totale · ${totVend} venduti al dettaglio · ${tot} in magazzino · ${totDisp} disponibili`;
  }

  // ---------- Render ordini ----------
  const nomeArt = (id) => articoli.find((a) => a.id === id)?.nome || "(gusto eliminato)";
  function renderOrdini() {
    const st = $("select-stato-ordini").value;
    const t = $("input-ricerca-ordini").value.trim().toLowerCase();
    let l = ordini.filter((o) => (!st || o.stato === st) && (!t || (o.cliente || "").toLowerCase().includes(t)));
    l.sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (st === "ritirato") l.reverse();
    $("lista-ordini").innerHTML = l.length ? l.map((o) => {
      const righe = Object.entries(o.righe || {}).filter(([, q]) => q > 0);
      const pezzi = righe.reduce((s, [, q]) => s + Number(q), 0);
      const g = giorniA(o.dataRitiro);
      let b = "";
      if (o.stato === "ritirato") b = `<span class="badge ok">${o.modalita === "consegna" ? "Consegnato" : "Ritirato"}</span>`;
      else if (g < 0) b = '<span class="badge">In ritardo</span>';
      else if (g === 0) b = '<span class="badge warn">Oggi</span>';
      else if (g === 1) b = '<span class="badge warn">Domani</span>';
      const cls = o.stato === "ritirato" ? "" : g < 0 ? "esaurito" : g <= 1 ? "sotto" : "";
      return `<div class="card ${cls}" data-id="${esc(o.id)}">
        <div class="info"><div class="titolo">${esc(o.cliente)}</div>
        <div class="dettagli">${righe.map(([id, q]) => q + "× " + esc(nomeArt(id))).join(", ")}</div>
        <div class="dettagli">${o.modalita === "consegna" ? "🚚 Consegna" : "🛍️ Ritiro"} ${formattaData(o.dataRitiro)} ${b}</div>${o.modalita === "consegna" && o.indirizzo ? `<div class="dettagli">${esc(o.indirizzo)}</div>` : ""}</div>
        <div class="qta">${pezzi}<small>pezzi</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessun ordine.</div>';
    const da = ordini.filter((o) => o.stato === "prenotato");
    const pz = Object.values(prenotati()).reduce((s, q) => s + q, 0);
    $("riepilogo-ordini").textContent = `${da.length} ordini da ritirare · ${pz} pezzi prenotati`;
  }

  function renderProduzioni() {
    const l = produzioni.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 30);
    $("lista-produzioni").innerHTML = l.length ? l.map((p) =>
      `<div class="card" data-id="${esc(p.id)}"><div class="info"><div class="titolo">${esc(nomeArt(p.articoloId))}</div>
       <div class="dettagli">Prodotti il ${formattaData(p.data)}</div></div><div class="qta">+${p.quantita}</div></div>`
    ).join("") : '<div class="testo-secondario">Nessuna produzione registrata.</div>';
  }
  $("lista-produzioni").addEventListener("click", async (e) => {
    const c = e.target.closest(".card");
    if (!c || !isAdmin()) return;
    const p = produzioni.find((x) => x.id === c.dataset.id);
    if (!p || !confirm("Annullare questa produzione (" + p.quantita + "× " + nomeArt(p.articoloId) + ")?\nLa giacenza verrà ridotta di " + p.quantita + ".")) return;
    try { await annullaProduzione(p); } catch (err) { alert("Errore: " + err.message); }
  });

  function renderTutto() { renderMagazzino(); renderOrdini(); renderProduzioni(); renderVendite(); }
  ["input-ricerca-ordini", "select-stato-ordini"].forEach((id) => $(id).addEventListener("input", renderOrdini));
  $("lista-articoli").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriArticolo(c.dataset.id); });
  $("lista-ordini").addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) apriOrdine(c.dataset.id); });

  // ---------- Modale ordine ----------
  function righeHTML(o, p) {
    return articoli.map((a) => {
      const mio = o && o.stato === "prenotato" ? Number(o.righe?.[a.id]) || 0 : 0;
      const disp = (Number(a.quantita) || 0) - (p[a.id] || 0) + mio;
      const val = Number(o?.righe?.[a.id]) || 0;
      return `<div class="riga-ordine" data-id="${esc(a.id)}" data-disp="${disp}">
        <div class="nome">${esc(a.nome)}<small>disponibili: ${disp}</small></div>
        <input type="number" class="qty-input" min="0" step="1" inputmode="numeric" value="${val || ""}" placeholder="0" /></div>`;
    }).join("");
  }
  function aggiornaTotale() {
    let tot = 0;
    document.querySelectorAll("#ord-righe .riga-ordine").forEach((r) => {
      const q = Number(r.querySelector("input").value) || 0;
      tot += q;
      r.classList.toggle("eccesso", q > Number(r.dataset.disp));
    });
    $("ord-totale").textContent = "Totale: " + tot + " pezzi";
  }
  $("ord-righe").addEventListener("input", aggiornaTotale);
  function aggiornaModalita() { $("campo-indirizzo").classList.toggle("nascosto", $("ord-modalita").value !== "consegna"); }
  $("ord-modalita").addEventListener("change", aggiornaModalita);

  function apriOrdine(id) {
    editOrd = id ? ordini.find((x) => x.id === id) : null;
    const o = editOrd;
    const w = puoScrivere();
    const ritirato = o?.stato === "ritirato";
    $("modale-titolo-ordine").textContent = o ? "Ordine di " + o.cliente : "Nuova prenotazione";
    $("ord-cliente").value = o?.cliente || "";
    $("ord-telefono").value = o?.telefono || "";
    $("ord-data").value = o?.dataRitiro || "";
    $("ord-modalita").value = o?.modalita || "ritiro";
    $("ord-indirizzo").value = o?.indirizzo || "";
    aggiornaModalita();
    $("ord-note").value = o?.note || "";
    $("ord-righe").innerHTML = articoli.length ? righeHTML(o, prenotati()) : '<div class="stato-vuoto">Aggiungi prima i gusti nel Magazzino.</div>';
    const bloccato = !w || ritirato;
    document.querySelectorAll("#form-ordine input, #form-ordine textarea, #form-ordine select").forEach((x) => (x.disabled = bloccato));
    $("btn-salva-ordine").classList.toggle("nascosto", bloccato);
    const ex = $("ord-azioni-extra");
    ex.innerHTML = "";
    if (o && w) {
      const add = (txt, cls, fn) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn btn-blocco " + cls; b.style.marginTop = "10px"; b.textContent = txt;
        b.addEventListener("click", fn); ex.appendChild(b);
      };
      if (!ritirato) add((o.modalita === "consegna" ? "✅ Segna come consegnato (scala il magazzino)" : "✅ Segna come ritirato (scala il magazzino)"), "btn-primario", async () => {
        try { await cambiaStatoOrdine(o, "ritirato"); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
      else add("↩️ Riporta a prenotato (rimette in magazzino)", "btn-secondario", async () => {
        try { await cambiaStatoOrdine(o, "prenotato"); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
      add("Elimina ordine", "btn-pericolo", async () => {
        const avv = ritirato ? "\nAttenzione: è già ritirato, il magazzino NON viene ripristinato." : "";
        if (!confirm("Eliminare l'ordine di " + o.cliente + "?" + avv)) return;
        try { await eliminaOrdine(o.id); chiudiOrdine(); } catch (e) { alert("Errore: " + e.message); }
      });
    }
    aggiornaTotale();
    $("modale-ordine").classList.remove("nascosto");
  }
  function chiudiOrdine() { $("modale-ordine").classList.add("nascosto"); }
  $("fab-ordine").addEventListener("click", () => apriOrdine(null));
  $("btn-annulla-ordine").addEventListener("click", chiudiOrdine);
  $("modale-ordine").addEventListener("click", (e) => { if (e.target === $("modale-ordine")) chiudiOrdine(); });

  $("form-ordine").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const righe = {};
    let eccesso = [];
    document.querySelectorAll("#ord-righe .riga-ordine").forEach((r) => {
      const q = Math.floor(Number(r.querySelector("input").value) || 0);
      if (q > 0) { righe[r.dataset.id] = q; if (q > Number(r.dataset.disp)) eccesso.push(nomeArt(r.dataset.id)); }
    });
    if (!Object.keys(righe).length) { alert("Inserisci almeno un panettone."); return; }
    if (eccesso.length && !confirm("Disponibilità insufficiente per: " + eccesso.join(", ") + ".\nSalvare comunque?")) return;
    const b = $("btn-salva-ordine");
    b.disabled = true;
    try {
      await salvaOrdine(editOrd?.id || null, {
        cliente: $("ord-cliente").value.trim(),
        telefono: $("ord-telefono").value.trim(),
        dataRitiro: $("ord-data").value,
        modalita: $("ord-modalita").value,
        indirizzo: $("ord-modalita").value === "consegna" ? $("ord-indirizzo").value.trim() : "",
        note: $("ord-note").value.trim(),
        righe
      });
      chiudiOrdine();
    } catch (err) { alert("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Modale gusto ----------
  function apriArticolo(id) {
    editArt = id ? articoli.find((x) => x.id === id) : null;
    const a = editArt, w = puoScrivere();
    $("modale-titolo-articolo").textContent = a ? a.nome : "Nuovo gusto";
    $("art-nome").value = a?.nome || "";
    $("art-quantita").value = a ? a.quantita : 0;
    $("art-scorta").value = a?.scortaMinima ?? "";
    $("art-scadenza").value = a?.dataScadenza || "";
    $("art-preavviso").value = String(a?.giorniPreavviso || 30);
    $("art-note").value = a?.note || "";
    document.querySelectorAll("#form-articolo input, #form-articolo select, #form-articolo textarea, #btn-cancella-scadenza").forEach((x) => (x.disabled = !w));
    $("btn-salva-articolo").classList.toggle("nascosto", !w);
    const ex = $("art-azioni-extra");
    ex.innerHTML = "";
    if (a && isAdmin()) {
      const d = document.createElement("button");
      d.type = "button"; d.className = "btn btn-pericolo btn-blocco"; d.style.marginTop = "10px"; d.textContent = "Elimina gusto";
      d.addEventListener("click", async () => {
        if (!confirm("Eliminare «" + a.nome + "»?")) return;
        try { await eliminaArticolo(a.id); chiudiArticolo(); } catch (e) { alert("Errore: " + e.message); }
      });
      ex.appendChild(d);
    }
    $("modale-articolo").classList.remove("nascosto");
  }
  function chiudiArticolo() { $("modale-articolo").classList.add("nascosto"); }
  $("btn-nuovo-articolo").addEventListener("click", () => apriArticolo(null));
  $("btn-annulla-articolo").addEventListener("click", chiudiArticolo);
  $("modale-articolo").addEventListener("click", (e) => { if (e.target === $("modale-articolo")) chiudiArticolo(); });
  $("btn-cancella-scadenza").addEventListener("click", () => { $("art-scadenza").value = ""; });

  $("form-articolo").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const sc = $("art-scorta").value;
    const b = $("btn-salva-articolo");
    b.disabled = true;
    try {
      await salvaArticolo(editArt?.id || null, {
        nome: $("art-nome").value.trim(),
        quantita: Math.floor(Number($("art-quantita").value) || 0),
        scortaMinima: sc === "" ? null : Number(sc),
        dataScadenza: $("art-scadenza").value || null,
        giorniPreavviso: Number($("art-preavviso").value) || 30,
        note: $("art-note").value.trim()
      });
      chiudiArticolo();
    } catch (err) { alert("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Vendite al dettaglio ----------
  function renderVendite() {
    const l = vendite.slice().sort((a, b) => (b.data || "").localeCompare(a.data || "")).slice(0, 50);
    $("lista-vendite").innerHTML = l.length ? l.map((v) => {
      const righe = Object.entries(v.righe || {}).filter(([, q]) => q > 0);
      const pz = righe.reduce((s, [, q]) => s + Number(q), 0);
      return `<div class="card" data-id="${esc(v.id)}"><div class="info">
        <div class="titolo">${righe.map(([id, q]) => q + "× " + esc(nomeArt(id))).join(", ")}</div>
        <div class="dettagli">${formattaData(v.data)}${v.note ? " · " + esc(v.note) : ""}</div></div>
        <div class="qta">${pz}<small>pezzi</small></div></div>`;
    }).join("") : '<div class="stato-vuoto">Nessuna vendita registrata.</div>';
    const tot = Object.values(venduti()).reduce((s, q) => s + q, 0);
    $("riepilogo-vendite").textContent = `${tot} pezzi venduti al dettaglio in totale · ${vendite.length} vendite`;
  }
  $("lista-vendite").addEventListener("click", async (e) => {
    const c = e.target.closest(".card");
    if (!c || !isAdmin()) return;
    const v = vendite.find((x) => x.id === c.dataset.id);
    if (!v || !confirm("Annullare questa vendita?\nI pezzi tornano in magazzino.")) return;
    try { await annullaVendita(v); } catch (err) { alert("Errore: " + err.message); }
  });

  function aggiornaTotaleVend() {
    let t = 0;
    document.querySelectorAll("#vend-righe .riga-ordine").forEach((r) => {
      const q = Number(r.querySelector("input").value) || 0;
      t += q;
      r.classList.toggle("eccesso", q > Number(r.dataset.disp));
    });
    $("vend-totale").textContent = "Totale: " + t + " pezzi";
  }
  $("vend-righe").addEventListener("input", aggiornaTotaleVend);
  $("btn-nuova-vendita").addEventListener("click", () => {
    const p = prenotati();
    $("vend-data").value = oggiISO();
    $("vend-note").value = "";
    $("vend-righe").innerHTML = articoli.length ? articoli.map((a) => {
      const disp = (Number(a.quantita) || 0) - (p[a.id] || 0);
      return `<div class="riga-ordine" data-id="${esc(a.id)}" data-disp="${disp}" data-reale="${Number(a.quantita) || 0}">
        <div class="nome">${esc(a.nome)}<small>disponibili: ${disp}</small></div>
        <input type="number" class="qty-input" min="0" step="1" inputmode="numeric" placeholder="0" /></div>`;
    }).join("") : '<div class="stato-vuoto">Aggiungi prima i gusti.</div>';
    aggiornaTotaleVend();
    $("modale-vendita").classList.remove("nascosto");
  });
  const chiudiVend = () => $("modale-vendita").classList.add("nascosto");
  $("btn-annulla-vendita").addEventListener("click", chiudiVend);
  $("modale-vendita").addEventListener("click", (e) => { if (e.target === $("modale-vendita")) chiudiVend(); });
  $("form-vendita").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const righe = {};
    const oltreDisp = [];
    for (const r of document.querySelectorAll("#vend-righe .riga-ordine")) {
      const q = Math.floor(Number(r.querySelector("input").value) || 0);
      if (q <= 0) continue;
      if (q > Number(r.dataset.reale)) { alert("Non puoi vendere più di quelli in magazzino: " + nomeArt(r.dataset.id) + " (" + r.dataset.reale + ")."); return; }
      if (q > Number(r.dataset.disp)) oltreDisp.push(nomeArt(r.dataset.id));
      righe[r.dataset.id] = q;
    }
    if (!Object.keys(righe).length) { alert("Inserisci almeno una quantità."); return; }
    if (oltreDisp.length && !confirm("Stai usando panettoni già prenotati per: " + oltreDisp.join(", ") + ".\nVendere comunque?")) return;
    const b = $("btn-salva-vendita");
    b.disabled = true;
    try { await registraVendita($("vend-data").value, righe, $("vend-note").value.trim()); chiudiVend(); }
    catch (err) { alert("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- PDF ----------
  function caricaScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("Caricamento libreria PDF fallito (controlla la connessione)"));
      document.head.appendChild(s);
    });
  }
  async function conRetry(src) {
    for (let i = 0; i < 3; i++) { try { await caricaScript(src); return; } catch (e) { if (i === 2) throw e; } }
  }
  async function preparaPdf() {
    if (!window.jspdf) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    if (!window.jspdf.jsPDF.API.autoTable) await conRetry("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
    return window.jspdf.jsPDF;
  }
  async function esportaPdf(doc, nome) {
    const blob = doc.output("blob");
    const file = new File([blob], nome, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: nome }); return; }
      catch (e) { if (e.name === "AbortError") return; }
    }
    doc.save(nome);
  }

  $("btn-pdf-ordini").addEventListener("click", async () => {
    const l = ordini.filter((o) => o.stato === "prenotato").sort((a, b) => (a.dataRitiro || "").localeCompare(b.dataRitiro || ""));
    if (!l.length) { alert("Nessun ordine da evadere."); return; }
    const b = $("btn-pdf-ordini");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF({ orientation: "landscape" });
      doc.setFontSize(16);
      doc.text("Ordini da evadere - " + formattaData(oggiISO()), 14, 15);
      const totGusto = {};
      let totPezzi = 0;
      const body = l.map((o) => {
        const righe = Object.entries(o.righe || {}).filter(([, q]) => q > 0);
        let pz = 0;
        righe.forEach(([id, q]) => { pz += Number(q); totGusto[id] = (totGusto[id] || 0) + Number(q); });
        totPezzi += pz;
        const cons = o.modalita === "consegna";
        const dettagli = [cons ? o.indirizzo : "", o.note].filter(Boolean).join("\n");
        return [formattaData(o.dataRitiro), cons ? "Consegna" : "Ritiro", o.cliente, o.telefono || "", dettagli, righe.map(([id, q]) => q + " x " + nomeArt(id)).join("\n"), pz, ""];
      });
      doc.autoTable({
        startY: 22,
        head: [["Data", "Tipo", "Cliente", "Telefono", "Indirizzo / note", "Panettoni", "Pezzi", "Fatto"]],
        body,
        styles: { fontSize: 9, valign: "top" },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 6: { halign: "right" }, 7: { cellWidth: 16 } },
        didParseCell: (d) => { if (d.section === "head" && d.column.index === 6) d.cell.styles.halign = "right"; }
      });
      const rig = Object.entries(totGusto).map(([id, q]) => [nomeArt(id), q]);
      rig.push(["TOTALE", totPezzi]);
      doc.autoTable({
        startY: doc.lastAutoTable.finalY + 10,
        head: [["Da preparare per gusto", "Pezzi"]],
        body: rig,
        styles: { fontSize: 10 },
        headStyles: { fillColor: [224, 137, 43] },
        tableWidth: 90,
        columnStyles: { 1: { halign: "right" } },
        didParseCell: (d) => { if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "right"; }
      });
      await esportaPdf(doc, "ordini-" + oggiISO() + ".pdf");
    } catch (err) { alert("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  $("btn-pdf-magazzino").addEventListener("click", async () => {
    if (!articoli.length) { alert("Nessun gusto in magazzino."); return; }
    const b = $("btn-pdf-magazzino");
    b.disabled = true;
    try {
      const JsPDF = await preparaPdf();
      const doc = new JsPDF();
      doc.setFontSize(16);
      doc.text("Magazzino panettoni - " + formattaData(oggiISO()), 14, 15);
      const p = prenotati();
      const ritirati = {};
      ordini.filter((o) => o.stato === "ritirato").forEach((o) => {
        Object.entries(o.righe || {}).forEach(([id, q]) => { ritirati[id] = (ritirati[id] || 0) + (Number(q) || 0); });
      });
      const vend = venduti();
      let tProd = 0, tVend = 0, tReale = 0, tPren = 0, tDisp = 0;
      const body = articoli.map((a) => {
        const reale = Number(a.quantita) || 0;
        const pren = p[a.id] || 0;
        const v = vend[a.id] || 0;
        const prod = reale + (ritirati[a.id] || 0) + v;
        tProd += prod; tVend += v; tReale += reale; tPren += pren; tDisp += reale - pren;
        return [a.nome, prod, v, reale, pren, reale - pren];
      });
      body.push(["TOTALE", tProd, tVend, tReale, tPren, tDisp]);
      doc.autoTable({
        startY: 22,
        head: [["Gusto", "Prodotti", "Vendite dettaglio", "In magazzino", "Prenotati", "Disponibili"]],
        body,
        styles: { fontSize: 10 },
        headStyles: { fillColor: [31, 111, 92] },
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index >= 1) d.cell.styles.halign = "right";
          if (d.section === "body" && d.row.index === body.length - 1) d.cell.styles.fontStyle = "bold";
        }
      });
      await esportaPdf(doc, "magazzino-" + oggiISO() + ".pdf");
    } catch (err) { alert("Impossibile creare il PDF: " + err.message); }
    b.disabled = false;
  });

  // ---------- Modale produzione ----------
  function aggiornaTotaleProd() {
    let t = 0;
    document.querySelectorAll("#prod-righe .riga-ordine input").forEach((i) => { t += Number(i.value) || 0; });
    $("prod-totale").textContent = "Totale: " + t + " pezzi";
  }
  $("prod-righe").addEventListener("input", aggiornaTotaleProd);
  $("btn-nuova-produzione").addEventListener("click", () => {
    $("prod-data").value = oggiISO();
    $("prod-righe").innerHTML = articoli.length ? articoli.map((a) =>
      `<div class="riga-ordine" data-id="${esc(a.id)}"><div class="nome">${esc(a.nome)}<small>in magazzino: ${Number(a.quantita) || 0}</small></div>
       <input type="number" class="qty-input" min="0" step="1" inputmode="numeric" placeholder="0" /></div>`
    ).join("") : '<div class="stato-vuoto">Aggiungi prima i gusti.</div>';
    aggiornaTotaleProd();
    $("modale-produzione").classList.remove("nascosto");
  });
  const chiudiProd = () => $("modale-produzione").classList.add("nascosto");
  $("btn-annulla-produzione").addEventListener("click", chiudiProd);
  $("modale-produzione").addEventListener("click", (e) => { if (e.target === $("modale-produzione")) chiudiProd(); });
  $("form-produzione").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!puoScrivere()) return;
    const righe = {};
    document.querySelectorAll("#prod-righe .riga-ordine").forEach((r) => {
      const q = Math.floor(Number(r.querySelector("input").value) || 0);
      if (q > 0) righe[r.dataset.id] = q;
    });
    if (!Object.keys(righe).length) { alert("Inserisci almeno una quantità."); return; }
    const b = $("btn-salva-produzione");
    b.disabled = true;
    try { await registraProduzione($("prod-data").value, righe); chiudiProd(); }
    catch (err) { alert("Errore nel salvataggio: " + err.message); }
    b.disabled = false;
  });

  // ---------- Stato autenticazione ----------
  onAuthChange((user, errMsg) => {
    unsubs.forEach((u) => u()); unsubs = [];
    if (!user) {
      $("vista-app").classList.add("nascosto");
      $("vista-login").classList.remove("nascosto");
      if (errMsg) $("login-errore").textContent = errMsg;
      return;
    }
    $("vista-login").classList.add("nascosto");
    $("vista-app").classList.remove("nascosto");
    $("nome-utente").textContent = currentUserData.nome || user.email;
    const w = puoScrivere();
    $("fab-ordine").classList.toggle("nascosto", !w);
    $("btn-nuovo-articolo").classList.toggle("nascosto", !w);
    $("btn-nuova-produzione").classList.toggle("nascosto", !w);
    $("btn-nuova-vendita").classList.toggle("nascosto", !w);
    unsubs.push(ascolta("articoli", "nome", (l, err) => {
      if (err) { $("lista-articoli").innerHTML = '<div class="stato-vuoto">Errore: ' + esc(err.message) + "</div>"; return; }
      articoli = l; renderTutto();
    }));
    unsubs.push(ascolta("vendite", "data", (l) => { vendite = l; renderMagazzino(); renderVendite(); }));
    unsubs.push(ascolta("produzioni", "data", (l) => { produzioni = l; renderMagazzino(); renderProduzioni(); }));
    unsubs.push(ascolta("ordini", "dataRitiro", (l, err) => {
      if (err) { $("lista-ordini").innerHTML = '<div class="stato-vuoto">Errore: ' + esc(err.message) + "</div>"; return; }
      ordini = l; renderTutto();
    }));
  });
});
