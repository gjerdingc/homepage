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
Stack environment variables (all optional):

- `EDIT_PIN`: PIN code required to edit the page; leave unset for no PIN.
- `CONTAINER_NAME`: container and image name, default `homepage`.
- `DATA_PATH`: host folder for `apps.json`, default `/opt/homepage`.

The container has no host port. It joins the external Docker network `proxy` and serves
plain HTTP on port 8080. Point Traefik at `http://<CONTAINER_NAME>:8080`; Traefik
terminates HTTPS.

**Running more than one copy** (for example a home page and a lab page): give each stack
its own `CONTAINER_NAME` and `DATA_PATH`, and point each Traefik route at its own
container name. Never point Traefik at the service name `homepage`: every stack built from
this file gets that name as an alias on the `proxy` network, so Docker answers with a
random one of the containers for each request, and the pages get mixed up.

The app list is stored in `apps.json` in `DATA_PATH` on the host, so edits survive
redeploys. Back up that file if you want to keep the list.

To update, use **Pull and redeploy** on the stack.
