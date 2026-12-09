(() => {
  "use strict";

  // Paths tried in order on each app's own address when no "icon" is set.
  // These are the usual places a site keeps the icon shown in the browser tab.
  const ICON_PATHS = ["/favicon.svg", "/apple-touch-icon.png", "/favicon.png", "/favicon.ico"];
  const LETTER_COLORS = ["#e07a8b", "#7fb58f", "#e9a65a", "#7a9be0", "#b28be0", "#5fb3b3"];
  const PIN_KEY = "homepage-edit-pin";

  const $ = (sel) => document.querySelector(sel);
  const appsEl = $("#apps");
  const noticeEl = $("#notice");
  const editBar = $("#edit-bar");
  const editToggle = $("#edit-toggle");
  const sensorsEl = $("#sensors");
  const SENSOR_REFRESH_MS = 60 * 1000;
  const STATUS_REFRESH_MS = 30 * 1000;

  let config = { title: "", subtitle: "", openInNewTab: false, categories: [], sensors: [], machines: [] };
  let readings = {};        // entity id -> { value, unit } or null, from Home Assistant
  let haConfigured = true;  // false when the server has no HA_URL / HA_TOKEN
  let sensorsLoaded = false;
  let statusChecks = false;  // set by the server (on for THEME=homelab)
  let status = null;
  let configLoaded = false;         // { apps: {url: {up, since}}, machines: {host: {up, since}} }
  let editing = false;
  let pinRequired = false;

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const storage = {
    get(k) { try { return sessionStorage.getItem(k) || ""; } catch { return ""; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
  };

  /* ---------- View ---------- */

  function greeting(hour) {
    if (hour >= 5 && hour < 10) return "God morgen!";
    if (hour >= 10 && hour < 17) return "Hei, hei!";
    if (hour >= 17 && hour < 23) return "God kveld!";
    return "God natt!";
  }

  // A short icon value without ":" or "/" is an emoji, e.g. "🍲".
  const isEmoji = (v) => !!v && v.length <= 8 && !/[:/<>\\"']/.test(v);

  function iconCandidates(app) {
    if (app.icon) return [app.icon];
    try {
      const origin = new URL(app.url).origin;
      // Last try: ask our server to read the icon the app's page declares.
      return [...ICON_PATHS.map((p) => origin + p), `api/icon?url=${encodeURIComponent(app.url)}`];
    } catch {
      return [];
    }
  }

  function letterColor(name) {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return LETTER_COLORS[h % LETTER_COLORS.length];
  }

  function makeTile(app) {
    const tile = el("span", "tile");
    tile.setAttribute("aria-hidden", "true");
    // Keeps other children (the status light) and only swaps the picture for a letter.
    const showLetter = () => {
      const img = tile.querySelector("img");
      if (img) img.remove();
      tile.prepend(app.name.trim().charAt(0).toUpperCase());
      tile.classList.add("letter");
      tile.style.background = letterColor(app.name);
    };
    if (isEmoji(app.icon)) {
      tile.textContent = app.icon;
      tile.classList.add("emoji");
      return tile;
    }
    const candidates = iconCandidates(app);
    if (!candidates.length) {
      showLetter();
      return tile;
    }
    const img = el("img");
    img.alt = "";
    img.decoding = "async";
    let i = 0;
    img.addEventListener("error", () => {
      i += 1;
      if (i < candidates.length) img.src = candidates[i];
      else showLetter();
    });
    img.src = candidates[0];
    tile.append(img);
    return tile;
  }

  /* ---------- Status lights ---------- */

  function sinceText(ts) {
    const d = new Date(ts * 1000);
    const time = d.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === new Date().toDateString()) return `siden ${time}`;
    return `siden ${d.toLocaleDateString("nb-NO", { day: "numeric", month: "short" })} ${time}`;
  }

  function statusDot(st) {
    const dot = el("span", st.up ? "status-dot is-up" : "status-dot is-down");
    const text = st.up ? "Svarer" : `Svarer ikke ${sinceText(st.since)}`;
    dot.title = text;
    dot.append(el("span", "visually-hidden", text));
    return dot;
  }

  async function refreshStatus() {
    if (!statusChecks || !configLoaded) return;
    try {
      const res = await fetch("api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      status = await res.json();
    } catch {
      status = null;
    }
    render();
  }

  setInterval(() => { if (!document.hidden) refreshStatus(); }, STATUS_REFRESH_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshStatus(); });

  function makeMachine(machine, i) {
    const st = status && status.machines[machine.host];
    const card = el(editing ? "button" : "div", "machine");
    if (st && !st.up) card.classList.add("is-down");
    const head = el("span", "machine-head");
    head.append(el("span", st ? (st.up ? "led is-up" : "led is-down") : "led"), el("span", "machine-name", machine.name));
    card.append(head, el("span", "machine-host", machine.host));
    let line = "Sjekker …";
    if (st) line = st.up ? "Oppe" : `Svarer ikke ${sinceText(st.since)}`;
    card.append(el("span", "machine-state", line));
    if (machine.description) card.append(el("span", "machine-desc", machine.description));
    if (editing) {
      card.type = "button";
      card.classList.add("is-editing");
      card.setAttribute("aria-label", `Rediger ${machine.name}`);
      card.addEventListener("click", () => openMachineForm(i));
    }
    return card;
  }

  function renderMachines() {
    const machines = config.machines;
    if (!statusChecks || (!editing && !machines.length)) return null;
    const section = el("section", "category machines");
    const head = el("div", "category-head");
    head.append(el("h2", null, "Maskiner"));
    section.append(head);
    const grid = el("div", "machine-grid");
    machines.forEach((m, i) => grid.append(makeMachine(m, i)));
    if (editing) {
      const add = el("button", "machine add-machine", "+ Legg til maskin");
      add.type = "button";
      add.addEventListener("click", () => openMachineForm(-1));
      grid.append(add);
    }
    section.append(grid);
    return section;
  }

  function summaryChips() {
    if (!statusChecks || !status) return [];
    const chips = [];
    const machines = config.machines.filter((m) => status.machines[m.host]);
    if (machines.length) {
      const up = machines.filter((m) => status.machines[m.host].up).length;
      chips.push([up === machines.length ? "" : "warn",
        `${up} av ${machines.length} ${machines.length === 1 ? "maskin" : "maskiner"} oppe`]);
    }
    const apps = config.categories.flatMap((c) => c.apps).filter((a) => status.apps[a.url]);
    if (apps.length) {
      const down = apps.filter((a) => !status.apps[a.url].up).length;
      chips.push(down ? ["warn", `${down} ${down === 1 ? "tjeneste svarer" : "tjenester svarer"} ikke`]
                      : ["", "Alle tjenester svarer"]);
    }
    return chips.map(([cls, text]) => {
      const chip = el("span", "chip summary");
      const dot = el("span", "dot ok");
      if (cls) dot.className = "dot warn";
      chip.append(dot, document.createTextNode(text));
      return chip;
    });
  }

  /* ---------- Temperatures from Home Assistant ---------- */

  function formatReading(r) {
    if (!r) return "–";
    const isTemp = r.unit === "°C" || r.unit === "°F";
    const num = r.value.toLocaleString("nb-NO", {
      minimumFractionDigits: isTemp ? 1 : 0,
      maximumFractionDigits: 1,
    });
    if (isTemp) return `${num}°`;
    return r.unit ? `${num} ${r.unit}` : num;
  }

  function sensorChip(sensor) {
    const r = readings[sensor.entity];
    const chip = el(editing ? "button" : "span", "chip");
    const dot = el("span", "dot");
    if (r && r.unit === "°C" && r.value < 10) dot.classList.add("cold");
    if (!r) dot.classList.add("none");
    chip.append(dot, document.createTextNode(sensor.name + " "), el("b", null, formatReading(r)));
    if (editing) {
      chip.type = "button";
      chip.classList.add("is-editing");
      chip.setAttribute("aria-label", `Rediger ${sensor.name}`);
    }
    return chip;
  }

  function renderSensors() {
    const sensors = config.sensors;
    sensorsEl.textContent = "";
    const summary = summaryChips();
    const showSensors = editing || (sensors.length && haConfigured && sensorsLoaded);
    if (!showSensors && !summary.length) {
      sensorsEl.hidden = true;
      return;
    }
    sensorsEl.append(...summary);
    if (showSensors) sensors.forEach((sensor, i) => {
      const chip = sensorChip(sensor);
      if (editing) chip.addEventListener("click", () => openSensorForm(i));
      sensorsEl.append(chip);
    });
    if (editing) {
      const add = el("button", "chip add-chip", "+ Temperatur");
      add.type = "button";
      add.addEventListener("click", () => openSensorForm(-1));
      sensorsEl.append(add);
      if (!haConfigured) {
        sensorsEl.append(el("span", "sensors-note", "Home Assistant er ikke koblet til ennå (HA_URL og HA_TOKEN mangler på serveren)."));
      }
    }
    sensorsEl.hidden = false;
  }

  async function refreshSensors() {
    if (!config.sensors.length) return;
    try {
      const res = await fetch("api/sensors", { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      const body = await res.json();
      haConfigured = !!body.configured;
      readings = body.sensors || {};
    } catch {
      readings = {};
    }
    sensorsLoaded = true;
    renderSensors();
  }

  setInterval(() => { if (!document.hidden) refreshSensors(); }, SENSOR_REFRESH_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshSensors(); });

  function makeCard(app, ci, ai, count) {
    const card = editing ? el("button", "card is-editing") : el("a", "card");
    if (editing) {
      card.type = "button";
      card.setAttribute("aria-label", `Rediger ${app.name}`);
      card.addEventListener("click", () => openAppForm(ci, ai));
    } else {
      card.href = app.url;
      if (config.openInNewTab) {
        card.target = "_blank";
        card.rel = "noopener";
      }
    }

    const text = el("span", "card-text");
    text.append(el("span", "card-name", app.name));
    if (app.description) text.append(el("span", "card-desc", app.description));
    const tile = makeTile(app);
    const st = statusChecks && status && status.apps[app.url];
    if (st) tile.append(statusDot(st));
    card.append(tile, text);

    if (!editing) return card;

    const wrap = el("div", "card-wrap");
    const tools = el("div", "card-tools");
    tools.append(
      iconButton("‹", `Flytt ${app.name} til venstre`, ai === 0, () => moveApp(ci, ai, -1)),
      iconButton("›", `Flytt ${app.name} til høyre`, ai === count - 1, () => moveApp(ci, ai, 1)),
    );
    wrap.append(card, tools);
    return wrap;
  }

  function iconButton(label, aria, disabled, onClick) {
    const b = el("button", "mini", label);
    b.type = "button";
    b.setAttribute("aria-label", aria);
    b.title = aria;
    b.disabled = disabled;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  function render() {
    const title = config.title || "Hjemme hos oss";
    $("#title").textContent = title;
    document.title = title;
    $("#subtitle").textContent = config.subtitle || "";
    document.body.classList.toggle("editing", editing);
    editBar.hidden = !editing;
    editToggle.hidden = editing;
    renderSensors();

    appsEl.textContent = "";
    const machinesSection = renderMachines();
    if (machinesSection) appsEl.append(machinesSection);
    const cats = config.categories;
    cats.forEach((cat, ci) => {
      if (!editing && !cat.apps.length) return;
      const section = el("section", "category");
      const head = el("div", "category-head");
      head.append(el("h2", null, cat.name));
      if (editing) {
        const tools = el("div", "category-tools");
        tools.append(
          iconButton("↑", `Flytt ${cat.name} opp`, ci === 0, () => moveCategory(ci, -1)),
          iconButton("↓", `Flytt ${cat.name} ned`, ci === cats.length - 1, () => moveCategory(ci, 1)),
          iconButton("✎", `Gi ${cat.name} nytt navn`, false, () => openCategoryForm(ci)),
        );
        head.append(tools);
      }
      section.append(head);

      const grid = el("div", "grid");
      cat.apps.forEach((app, ai) => grid.append(makeCard(app, ci, ai, cat.apps.length)));
      if (editing) {
        const add = el("button", "card add-card");
        add.type = "button";
        add.append(el("span", "tile add-tile", "+"), el("span", "card-name", "Legg til app"));
        add.addEventListener("click", () => openAppForm(ci, -1));
        grid.append(add);
      }
      section.append(grid);
      appsEl.append(section);
    });

    const hasApps = cats.some((c) => c.apps.length);
    if (!editing && !hasApps) {
      showNotice("Ingen apper ennå. Trykk på blyanten nede i hjørnet for å legge til den første.");
    } else {
      noticeEl.hidden = true;
    }
  }

  function showNotice(text) {
    noticeEl.textContent = text;
    noticeEl.hidden = false;
  }

  /* ---------- Saving ---------- */

  let toastTimer;
  function toast(text, isError) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.toggle("is-error", !!isError);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 5000 : 1800);
  }

  async function save(next) {
    const res = await fetch("api/apps", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Edit-Pin": storage.get(PIN_KEY) },
      body: JSON.stringify(next),
    }).catch(() => null);
    if (!res) throw new Error("Fikk ikke kontakt med serveren. Prøv igjen.");
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      storage.set(PIN_KEY, "");
      throw new Error("PIN-koden stemmer ikke lenger. Trykk Ferdig og lås opp på nytt.");
    }
    if (!res.ok) throw new Error(body.error || `Kunne ikke lagre (${res.status}).`);
    config = { ...body, sensors: body.sensors || [], machines: body.machines || [] };
    render();
    refreshSensors();
    refreshStatus();
    toast("Lagret");
  }

  // Apply a change to a copy of the config and save it. The page only updates
  // once the server has accepted the change, so it never shows unsaved state.
  async function change(mutate) {
    const next = structuredClone(config);
    mutate(next);
    try {
      await save(next);
      return true;
    } catch (err) {
      toast(err.message, true);
      return false;
    }
  }

  const swap = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };
  const moveApp = (ci, ai, d) => change((c) => swap(c.categories[ci].apps, ai, ai + d));
  const moveCategory = (ci, d) => change((c) => swap(c.categories, ci, ci + d));

  /* ---------- Dialog ---------- */

  const dialog = $("#dialog");
  const form = $("#dialog-form");
  const fieldsEl = $("#dialog-fields");
  const errorEl = $("#dialog-error");
  const deleteBtn = $("#dialog-delete");
  let current = null;

  function openForm(opts) {
    current = opts;
    $("#dialog-title").textContent = opts.title;
    $("#dialog-save").textContent = opts.saveLabel || "Lagre";
    fieldsEl.textContent = "";
    errorEl.hidden = true;

    for (const f of opts.fields) {
      const id = `field-${f.id}`;
      const row = el("div", f.type === "checkbox" ? "field field-check" : "field");
      const label = el("label", null, f.label);
      label.htmlFor = id;
      let input;
      if (f.type === "select") {
        input = el("select");
        f.options.forEach((o, i) => {
          const opt = el("option", null, o);
          opt.value = String(i);
          input.append(opt);
        });
        input.value = String(f.value);
      } else {
        input = el("input");
        input.type = f.type || "text";
        if (f.type === "checkbox") input.checked = !!f.value;
        else input.value = f.value || "";
        if (f.placeholder) input.placeholder = f.placeholder;
        if (f.autocomplete) input.autocomplete = f.autocomplete;
      }
      input.id = id;
      input.name = f.id;
      if (f.type === "checkbox") row.append(input, label);
      else row.append(label, input);
      if (f.help) row.append(el("small", "help", f.help));
      fieldsEl.append(row);
    }

    deleteBtn.hidden = !opts.onDelete;
    deleteBtn.textContent = opts.deleteLabel || "Slett";
    deleteBtn.classList.remove("is-confirming");
    dialog.showModal();
    const first = fieldsEl.querySelector("input, select");
    if (first) first.focus();
  }

  function formValues() {
    const out = {};
    for (const f of current.fields) {
      const input = form.elements[f.id];
      out[f.id] = f.type === "checkbox" ? input.checked : input.value.trim();
    }
    return out;
  }

  function formError(text) {
    errorEl.textContent = text;
    errorEl.hidden = false;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const values = formValues();
    const problem = current.validate ? current.validate(values) : null;
    if (problem) return formError(problem);
    const saveBtn = $("#dialog-save");
    saveBtn.disabled = true;
    const ok = await current.onSave(values);
    saveBtn.disabled = false;
    if (ok !== false) dialog.close();
  });

  $("#dialog-cancel").addEventListener("click", () => dialog.close());

  // Two-step delete: the first click asks, the second deletes.
  deleteBtn.addEventListener("click", async () => {
    if (!deleteBtn.classList.contains("is-confirming")) {
      deleteBtn.classList.add("is-confirming");
      deleteBtn.textContent = current.confirmLabel || "Ja, slett";
      return;
    }
    const ok = await current.onDelete();
    if (ok !== false) dialog.close();
  });

  const urlProblem = (v) => (/^https?:\/\/\S+$/i.test(v) ? null : "Adressen må starte med http:// eller https://");

  function openAppForm(ci, ai) {
    const isNew = ai < 0;
    const app = isNew ? {} : config.categories[ci].apps[ai];
    openForm({
      title: isNew ? "Ny app" : `Rediger ${app.name}`,
      fields: [
        { id: "name", label: "Navn", value: app.name, placeholder: "Immich" },
        { id: "url", label: "Adresse", type: "url", value: app.url, placeholder: "https://immich.hjemme.lan" },
        { id: "description", label: "Beskrivelse", value: app.description, placeholder: "Bilder og videoer fra familien" },
        { id: "category", label: "Kategori", type: "select", value: ci, options: config.categories.map((c) => c.name) },
        {
          id: "icon", label: "Eget ikon (valgfritt)", value: app.icon, placeholder: "🍲 eller https://…/logo.png",
          help: "En emoji eller en bildeadresse. La stå tomt for å bruke ikonet fra nettleserfanen til appen.",
        },
      ],
      validate: (v) => (!v.name ? "Appen trenger et navn." : urlProblem(v.url)),
      onSave: (v) => change((c) => {
        const item = { name: v.name, url: v.url };
        if (v.description) item.description = v.description;
        if (v.icon) item.icon = v.icon;
        const target = Number(v.category);
        if (!isNew && target === ci) {
          c.categories[ci].apps[ai] = item;
          return;
        }
        if (!isNew) c.categories[ci].apps.splice(ai, 1);
        c.categories[target].apps.push(item);
      }),
      onDelete: isNew ? null : () => change((c) => c.categories[ci].apps.splice(ai, 1)),
      confirmLabel: `Ja, slett ${app.name || ""}`.trim(),
    });
  }

  function openCategoryForm(ci) {
    const isNew = ci < 0;
    const cat = isNew ? { name: "", apps: [] } : config.categories[ci];
    const n = cat.apps.length;
    openForm({
      title: isNew ? "Ny kategori" : "Endre kategori",
      fields: [{ id: "name", label: "Navn", value: cat.name, placeholder: "Underholdning" }],
      validate: (v) => (v.name ? null : "Kategorien trenger et navn."),
      onSave: (v) => change((c) => {
        if (isNew) c.categories.push({ name: v.name, apps: [] });
        else c.categories[ci].name = v.name;
      }),
      onDelete: isNew ? null : () => change((c) => c.categories.splice(ci, 1)),
      deleteLabel: "Slett kategori",
      confirmLabel: n ? `Ja, slett med ${n} ${n === 1 ? "app" : "apper"}` : "Ja, slett",
    });
  }

  function openSensorForm(i) {
    const isNew = i < 0;
    const sensor = isNew ? {} : config.sensors[i];
    const n = config.sensors.length;
    openForm({
      title: isNew ? "Ny temperatur" : `Rediger ${sensor.name}`,
      fields: [
        { id: "name", label: "Navn", value: sensor.name, placeholder: "Stue" },
        {
          id: "entity", label: "Sensor i Home Assistant", value: sensor.entity, placeholder: "sensor.stue_temperatur",
          help: "Entity ID fra Home Assistant: åpne sensoren, trykk på tannhjulet og kopier «Entity ID».",
        },
        ...(isNew ? [] : [{ id: "position", label: "Plassering", type: "select", value: i,
          options: config.sensors.map((_, k) => `${k + 1} av ${n}`) }]),
      ],
      validate: (v) => {
        if (!v.name) return "Gi temperaturen et navn.";
        if (!/^sensor\.[a-z0-9_]+$/.test(v.entity)) return "Sensor-ID skal se ut som sensor.stue_temperatur.";
        return null;
      },
      onSave: (v) => change((c) => {
        c.sensors = c.sensors || [];
        const item = { name: v.name, entity: v.entity };
        if (isNew) return void c.sensors.push(item);
        c.sensors.splice(i, 1);
        c.sensors.splice(Number(v.position), 0, item);
      }),
      onDelete: isNew ? null : () => change((c) => c.sensors.splice(i, 1)),
      confirmLabel: `Ja, fjern ${sensor.name || ""}`.trim(),
    });
  }

  function openMachineForm(i) {
    const isNew = i < 0;
    const machine = isNew ? {} : config.machines[i];
    const n = config.machines.length;
    openForm({
      title: isNew ? "Ny maskin" : `Rediger ${machine.name}`,
      fields: [
        { id: "name", label: "Navn", value: machine.name, placeholder: "Raspberry Pi" },
        {
          id: "host", label: "Adresse", value: machine.host, placeholder: "10.0.0.250",
          help: "IP eller navn. Siden ser om maskinen svarer på nettet (port 22, 443 eller 80). Legg til :port for å sjekke en bestemt port.",
        },
        { id: "description", label: "Beskrivelse (valgfritt)", value: machine.description, placeholder: "Docker, Technitium" },
        ...(isNew ? [] : [{ id: "position", label: "Plassering", type: "select", value: i,
          options: config.machines.map((_, k) => `${k + 1} av ${n}`) }]),
      ],
      validate: (v) => {
        if (!v.name) return "Gi maskinen et navn.";
        if (!/^[A-Za-z0-9][A-Za-z0-9.-]*(:[0-9]{1,5})?$/.test(v.host)) return "Adressen skal være en IP eller et navn, f.eks. 10.0.0.250 eller nas.lan:5000.";
        return null;
      },
      onSave: (v) => change((c) => {
        c.machines = c.machines || [];
        const item = { name: v.name, host: v.host };
        if (v.description) item.description = v.description;
        if (isNew) return void c.machines.push(item);
        c.machines.splice(i, 1);
        c.machines.splice(Number(v.position), 0, item);
      }),
      onDelete: isNew ? null : () => change((c) => c.machines.splice(i, 1)),
      confirmLabel: `Ja, fjern ${machine.name || ""}`.trim(),
    });
  }

  function openHeadingForm() {
    openForm({
      title: "Overskrift",
      fields: [
        { id: "title", label: "Tittel", value: config.title, placeholder: "Hjemme hos oss" },
        { id: "subtitle", label: "Undertittel", value: config.subtitle },
        { id: "openInNewTab", label: "Åpne apper i ny fane", type: "checkbox", value: config.openInNewTab },
      ],
      onSave: (v) => change((c) => {
        c.title = v.title;
        c.subtitle = v.subtitle;
        c.openInNewTab = v.openInNewTab;
      }),
    });
  }

  /* ---------- Edit mode ---------- */

  function setEditing(on) {
    editing = on;
    render();
    if (on && !config.categories.length) openCategoryForm(-1);
  }

  editToggle.addEventListener("click", () => {
    if (!pinRequired || storage.get(PIN_KEY)) return setEditing(true);
    openForm({
      title: "Skriv inn PIN-kode",
      saveLabel: "Lås opp",
      fields: [{ id: "pin", label: "PIN-kode", type: "password", autocomplete: "off" }],
      onSave: async (v) => {
        const res = await fetch("api/unlock", { method: "POST", headers: { "X-Edit-Pin": v.pin } }).catch(() => null);
        if (!res || !res.ok) {
          formError(res && res.status === 401 ? "Feil PIN-kode." : "Fikk ikke kontakt med serveren.");
          return false;
        }
        storage.set(PIN_KEY, v.pin);
        setTimeout(() => setEditing(true));
      },
    });
  });

  $("#edit-done").addEventListener("click", () => setEditing(false));
  $("#add-category").addEventListener("click", () => openCategoryForm(-1));
  $("#edit-heading").addEventListener("click", openHeadingForm);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && editing && !dialog.open) setEditing(false);
  });

  /* ---------- Start ---------- */

  const now = new Date();
  $("#greeting").textContent = greeting(now.getHours());
  $("#today").textContent = now.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });

  fetch("api/settings", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : {}))
    .then((s) => {
      pinRequired = !!s.pinRequired;
      statusChecks = !!s.statusChecks;
      refreshStatus();
    })
    .catch(() => {});

  fetch("apps.json", { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((data) => {
      config = {
        title: data.title || "",
        subtitle: data.subtitle || "",
        openInNewTab: !!data.openInNewTab,
        categories: (data.categories || []).map((c) => ({ name: c.name || "", apps: c.apps || [] })),
        sensors: Array.isArray(data.sensors) ? data.sensors : [],
        machines: Array.isArray(data.machines) ? data.machines : [],
      };
      configLoaded = true;
      render();
      refreshSensors();
      refreshStatus();
    })
    .catch(() => showNotice("Fikk ikke hentet app-listen fra serveren."));
})();
