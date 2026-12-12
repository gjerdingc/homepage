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

## Hjemmelab-versjonen

Samme app kan kjøres en gang til som side for hjemmelabben: nattblått tema, et serverskap
i stedet for huset, en oversikt over maskiner og et statuslys på hver lenke. Det velges med
`THEME=homelab` (se Deployment).

- **Statuslys:** Hvert halve minutt sjekker serveren om adressen til hver app svarer.
  Grønt betyr at den svarer, rødt (blinkende) at den ikke svarer, eller svarer 404 eller
  5xx, som er det Traefik gir når appen bak er borte. Hold musen over lyset for å se siden
  når den har vært nede. Står en app bak en Traefik-regel som stenger ute
  Docker-nettverket, kan lyset bli grønt selv om bare Traefik svarer.
- **Maskiner:** I redigeringsmodus trykker du **+ Legg til maskin** og skriver IP eller
  navn. Maskinen regnes som oppe hvis den svarer på port 22, 443 eller 80 (også et «nei»
  fra en lukket port teller, for da er maskinen der). Skriv `adresse:port` for å sjekke
  én bestemt port.
- Øverst vises «x av y maskiner oppe» og hvor mange tjenester som ikke svarer.
- Når status endrer seg, står det i containerloggen på en linje som starter med `Status:`.

Statuslysene kan også slås på for familiesiden med `STATUS_CHECKS=true`.

## Hvordan det henger sammen

- `site/`: selve siden (HTML, CSS, JS).
- `server.py`: en liten Python-server (kun standardbiblioteket). Den serverer siden,
  leser app-listen fra `/data/apps.json` og lagrer endringer dit.
- `default-apps.json`: startlisten som kopieres til `/data/apps.json` første gang
  (`default-homelab.json` for hjemmelab-versjonen).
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

- `THEME`: `homelab` for the homelab page; leave unset for the family page.
- `STATUS_CHECKS`: `true`/`false` to force the status lights on or off (default: on
  for `THEME=homelab`, off otherwise).
- `CONTAINER_NAME` and `DATA_PATH`: needed when the same repository runs as more than
  one stack, so they don't share a container name, an image or an app list. The family
  stack then needs one too (e.g. `CONTAINER_NAME=hjemme`), see below.

Without `HA_URL` and `HA_TOKEN` the temperature chips are simply not shown.

### Second stack for the homelab page

Add another Portainer stack from this same repository and compose path, with:

```
THEME=homelab
CONTAINER_NAME=homelab
DATA_PATH=/opt/homelab
```

Point a Traefik router at `http://homelab:8080`. Give the family stack its own name too
(`CONTAINER_NAME=hjemme`, Traefik at `http://hjemme:8080`); see the warning below. The first start fills the page from
`default-homelab.json` (two machines and empty categories); everything else is added in
edit mode. Both stacks get code updates with **Pull and redeploy**.

The container has no host port. It joins the external Docker network `proxy` and serves
plain HTTP on port 8080. Point Traefik at `http://<CONTAINER_NAME>:8080`; Traefik
terminates HTTPS.

**Never point Traefik at `http://homepage:8080`** when more than one stack runs. Every
stack built from this file gets the service name `homepage` as an alias on the `proxy`
network, so Docker answers with a random one of the containers for each request and the
pages get mixed up. Give each stack its own `CONTAINER_NAME` (for example `hjemme` and
`homelab`) and point each Traefik router at its own name.

The app list is stored in `apps.json` in `DATA_PATH` on the host, so edits survive
redeploys. Back up that file if you want to keep the list.

To update, use **Pull and redeploy** on the stack.
