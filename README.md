# Hjemme hos oss

En liten, koselig startside for appene vi hoster hjemme (Immich, matplan, økonomi,
brettspill osv.).

## Redigere apper og kategorier

Nede i høyre hjørne er det en nesten gjennomsiktig blyant. Trykk på den for å gå i
redigeringsmodus:

- **Trykk på et kort** for å endre navn, adresse, beskrivelse, kategori eller ikon,
  eller for å slette appen.
- **‹ ›** på kortene flytter appen. **↑ ↓** ved kategorinavnet flytter kategorien,
  og **✎** gir den nytt navn eller sletter den.
- **+ Legg til app** finnes nederst i hver kategori. **+ Ny kategori** og
  **Endre overskrift** ligger i linjen nederst.
- **Ferdig** (eller Esc) går tilbake til vanlig visning.

Hver endring lagres med en gang på serveren, så hele familien ser den.

Er `EDIT_PIN` satt, må man skrive PIN-koden før man kan redigere. Nettleseren husker
den til fanen lukkes.

### Ikoner

Uten eget ikon henter siden ikonet appen selv viser i nettleserfanen, direkte fra
appens egen adresse. Den prøver `/favicon.svg`, `/apple-touch-icon.png`, `/favicon.png`
og `/favicon.ico` i den rekkefølgen. Finner den ingen av dem, leser serveren appens
forside og bruker ikonet den oppgir i `<link rel="icon">`. Fungerer ikke det heller,
vises en farget forbokstav.
Blir et ikon feil eller uskarpt, kan du skrive en emoji (f.eks. 🍲) eller lime inn
adressen til et bilde i feltet «Eget ikon».

Viser en app bare forbokstaven, står grunnen i containerloggen i Portainer, på en linje
som starter med `Icon lookup:`. Står det `could not read`, kommer containeren ikke til
appens adresse.

### Temperaturer fra Home Assistant

Under overskriften kan siden vise temperaturer (eller andre tall) fra Home Assistant som
små brikker. I redigeringsmodus trykker du **+ Temperatur**, gir den et navn og limer inn
sensorens *Entity ID* (f.eks. `sensor.aqara_2_temperature`). Trykk på en brikke for å
endre, flytte eller fjerne den. Verdiene oppdateres hvert minutt.

Bruk selve sensoren, ikke rommets temperatur i HA: rommet kan vise noe annet, f.eks.
den innebygde «Device temperature» på en dørsensor.

Krever `HA_URL` og `HA_TOKEN` på serveren (se Deployment). Siden henter bare sensorene
som er lagt til her. Vises en brikke med «–», står grunnen i containerloggen på en linje
som starter med `Sensor lookup:`.

## Hvordan det henger sammen

- `site/`: selve siden (HTML, CSS, JS).
- `server.py`: en liten Python-server (kun standardbiblioteket). Den serverer siden,
  leser app-listen fra `/data/apps.json` og lagrer endringer dit.
- `default-apps.json`: startlisten som kopieres til `/data/apps.json` første gang.
  Senere endringer gjøres på siden, ikke i denne filen.

Kjøre lokalt:

```bash
DATA_DIR=./data PORT=8000 python3 server.py
```

## Deployment

Portainer stack from this repository, compose path `docker-compose.yml`.
Optional stack environment variables:

- `EDIT_PIN`: PIN code required to edit the page; leave unset for no PIN.
- `HA_URL`: Home Assistant address as seen from the container, e.g.
  `http://homeassistant:8123` (same Docker network) or `https://ha.example.net`.
- `HA_TOKEN`: a Home Assistant long-lived access token (HA profile → Security →
  Long-lived access tokens). Preferably made on a non-admin HA user.
- `HA_VERIFY_TLS`: set to `false` if `HA_URL` is https with a self-signed certificate.

Without `HA_URL` and `HA_TOKEN` the temperature chips are simply not shown.

The container `homepage` has no host port. It joins the external Docker network `proxy`
and serves plain HTTP on port 8080. Point Traefik at `http://homepage:8080`; Traefik
terminates HTTPS.

The app list is stored in `/opt/homepage/apps.json` on the host, so edits survive
redeploys. Back up that file if you want to keep the list.

To update, use **Pull and redeploy** on the stack.
