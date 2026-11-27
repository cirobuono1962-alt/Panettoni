# 🎄 Panettoni — prenotazioni e magazzino

PWA per prenotazioni di panettoni e giacenza reale. Firebase (Auth + Firestore), GitHub Pages, avvisi Telegram.

## 1. Firebase
1. console.firebase.google.com → nuovo progetto.
2. **Authentication** → Metodo di accesso → Email/Password → abilita.
3. **Firestore Database** → crea database.
4. Scheda **Regole** → incolla il contenuto di `firestore.rules` → Pubblica.
5. Impostazioni progetto → Le tue app → Web (`</>`) → copia la config in `js/firebase-config.js`.

## 2. Primo utente admin
1. Authentication → Utenti → Aggiungi utente (email + password). Copia l'**UID**.
2. Firestore → collezione `utenti` → documento con ID = UID, campi:
   - `nome` (string): il tuo nome
   - `ruolo` (string): `admin`
3. Altri utenti: stessa procedura con ruolo `operatore` (carica/modifica) o `lettore` (sola lettura). Solo l'admin può eliminare articoli.
4. Nel tab **Magazzino** aggiungi i tuoi gusti con "+ Gusto" e la giacenza reale.

## 3. GitHub Pages
1. Nuovo repository, carica tutto il contenuto di questa cartella (incluso `.github`).
2. Settings → Pages → Deploy from branch → `main` / root.
3. Firebase → Authentication → Impostazioni → Domini autorizzati → aggiungi `tuonome.github.io`.

## 4. Telegram
1. Su Telegram scrivi a **@BotFather** → `/newbot` → copia il token.
2. Scrivi un messaggio al tuo bot, poi apri `https://api.telegram.org/bot<TOKEN>/getUpdates` e copia `chat.id`. (Per un gruppo: aggiungi il bot al gruppo.)
3. Firebase → Impostazioni progetto → Account di servizio → Genera nuova chiave privata (file JSON).
4. GitHub → repository → Settings → Secrets and variables → Actions → crea:
   - `FIREBASE_SERVICE_ACCOUNT`: tutto il contenuto del file JSON
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`
5. Tab **Actions** → "Avvisi magazzino" → Run workflow per provarlo. Poi gira ogni giorno (circa le 8-9 ora italiana).

## Come funzionano gli avvisi
- **Scorta**: un solo avviso quando i disponibili scendono sotto la scorta minima (o si esauriscono). Si riarma quando la quantità risale.
- **Scadenze**: avviso al giorno di preavviso scelto, poi a 7, 3, 1 giorno e il giorno stesso.

## Uso
- **Ordini → +**: nome cliente, telefono, data ritiro, quantità accanto a ogni gusto (si vede quanti sono disponibili; se superi, l'app ti avvisa).
- **Disponibili** = giacenza reale − prenotati (ordini non ancora ritirati).
- Quando il cliente ritira: apri l'ordine → "Segna come ritirato". La giacenza reale si scala da sola. Si può annullare con "Riporta a prenotato".
- Telegram avvisa anche dei ritiri di oggi, domani e in ritardo.
