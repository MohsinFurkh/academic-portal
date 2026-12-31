/* A controller for public reading downloads. All storage decisions and URL
   validation belong to the worker. No notes or grades are passed to it. */
(() => {
  "use strict";
  const S = window.portalStudy;
  const {node, button, anchor, url, destination, courses, current} = S;
  const library = document.getElementById("offline");
  const sw = navigator.serviceWorker;
  const message = node("p","learn-subtle","Preparing offline reading…");
  const list = node("div","offline-list");
  const install = node("div","offline-actions");
  const unitControl = node("div","offline-actions");
  const feedback = node("span","learn-subtle");
  message.setAttribute("role","status");
  feedback.setAttribute("role","status");
  let registration, state, busy = false;
  const selections = new Map(), byPath = new Map();
  for (const c of courses) for (const u of c.units) {
    selections.set(c.id + ":" + u.number, {c,u});
    for (const item of u.items) byPath.set(item.path,item);
  }
  function installation() {
    install.replaceChildren();
    if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
      install.append(node("span","learn-subtle","Running as an installed app."));
    } else if (S.installPrompt) {
      install.append(button("Install portal", async () => {
        try { await S.installPrompt.prompt(); } catch {}
        S.installPrompt = null;
        installation();
      }, "btn"));
    } else {
      install.append(node("p","learn-subtle","To install, choose Install app in your browser menu, or Share → Add to Home Screen on iPhone or iPad, if available."));
    }
  }
  function mount() {
    if (!library) return;
    library.replaceChildren(library.querySelector("summary"), message, list,
      node("p","learn-subtle","Opening a public lesson saves a reading copy automatically, up to 30 lessons. Download a whole unit from Roadmap. Assessments and faculty pages stay online. External media, interactive runtimes and some equation formatting may need a connection."),
      node("p","learn-subtle","Saved on this device. Remove reading copies on shared computers. Browsers may free this space when storage is low."),install);
    installation();
    window.addEventListener("portalinstall",installation);
    window.addEventListener("appinstalled",() => {
      install.replaceChildren(node("span","learn-subtle","Portal installed."));
    });
    window.addEventListener("hashchange", () => {
      if (location.hash === "#offline") {
        library.open = true;
        library.scrollIntoView();
      }
    });
    const {view} = S.selection;
    if (view === "roadmap") document.querySelector(".learn-links").after(unitControl);
    const shortcut = anchor("Offline","#offline","offline-jump");
    shortcut.setAttribute("aria-label","Offline library");
    document.querySelector(".learn-guide").before(shortcut);
    shortcut.addEventListener("click", () => { library.open = true; });
    display();
  }

  function display() {
    if (!library || !S.selection || !state) return;
    const {course,unit} = S.selection;
    const id = course.id + ":" + unit.number;
    const available = unit.items.filter(i => !state.disabledPaths.includes(i.path));
    unitControl.replaceChildren();
    if (available.length) {
      const saved = state.units.includes(id);
      const label = saved ? "Remove download" : "Download unit · " + size(state.sizes[id]);
      const control = button(label, () => manage(saved ? "remove" : "download",id),"link");
      control.id = "offline-unit";
      control.disabled = busy || (!navigator.onLine && !saved);
      unitControl.append(control);
      if (saved) unitControl.append(node("span","learn-subtle","Available offline"));
      if (unit.items.length !== available.length) unitControl.append(node("span","learn-subtle","Excludes assessment forms."));
      unitControl.append(feedback);
    } else if (unit.items.length) {
      unitControl.append(node("span","learn-subtle","These materials require a connection."));
    }
    const connection = navigator.onLine ? "Online" : "Offline";
    const n = state.units.length;
    message.textContent = connection + " · " + n + " downloaded unit" + (n === 1 ? "" : "s") +
      " · " + state.recent + " other saved lesson" + (state.recent === 1 ? "" : "s");
    list.replaceChildren();
    for (const key of state.units) {
      const selection = selections.get(key);
      if (!selection) continue;
      const {c,u} = selection;
      const row = node("div","offline-row");
      row.append(anchor(c.title + " · " + u.label,destination(c,u)),node("span","learn-subtle",size(state.sizes[key])),
        button("Remove",() => manage("remove",key),"link"));
      list.append(row);
    }
    if (state.recentPaths.length) {
      const recent = node("details");
      recent.append(node("summary","","Previously opened lessons"));
      for (const path of state.recentPaths) {
        const item = byPath.get(path);
        if (item) recent.append(anchor(item.course.title + " · " + item.title,url(path)));
      }
      list.append(recent);
    }
    const actions = node("div","offline-actions");
    if (navigator.onLine) actions.append(button("Check for updates",() => manage("refresh"),"link"));
    if (state.recent || n) actions.append(button("Clear reading copies",() => {
      if (confirm("Remove all downloaded units and recent reading copies? Bookmarks, notes and progress will stay.")) manage("clear");
    },"link"));
    list.append(actions);
    for (const control of list.querySelectorAll("button")) control.disabled = busy;
  }
  function size(bytes) {
    return bytes >= 1048576 ? (bytes/1048576).toFixed(1) + " MB" : Math.ceil(bytes/1024) + " KB";
  }
  function report(text) {
    message.textContent = text;
    feedback.textContent = text;
  }
  function send(data) {
    return new Promise((resolve,reject) => {
      const channel = new MessageChannel();
      let timer;
      function finish(error, result) {
        clearTimeout(timer);
        channel.port1.close();
        if (error) reject(error);
        else resolve(result);
      }
      function reset() {
        clearTimeout(timer);
        timer = setTimeout(() => finish(Error("Offline storage is not responding. Reload to check your downloads.")),45000);
      }
      channel.port1.onmessage = ({data:reply}) => {
        if (reply.progress) {
          reset();
          report("Saving " + reply.done + " of " + reply.total + " files…");
        } else finish(reply.ok ? null : Error(reply.error),reply);
      };
      reset();
      try { registration.active.postMessage(data,[channel.port2]); }
      catch (error) { finish(error); }
    });
  }
  async function manage(type, unit) {
    if (busy) return;
    busy = true;
    display();
    if (type === "refresh") report("Checking for updates…");
    let result;
    try {
      state = await send({type,unit});
      if (type === "refresh") result = registration.installing ? "Updating reading copies…" : "Checked for updates.";
      if (type === "download") result = "Unit saved.";
      if (type === "remove" || type === "clear") result = "Reading copies removed.";
    } catch (err) { result = err.message; }
    finally {
      busy = false;
      feedback.textContent = "";
      display();
      if (result) {
        message.textContent += " · " + result;
        if (type !== "refresh") feedback.textContent = result;
      }
    }
  }
  if (library) {
    if (S.selection) mount();
    else window.addEventListener("portallearning",mount,{once:true});
  }
  if (!window.isSecureContext || !sw || !/^https?:$/.test(location.protocol)) {
    report("Offline reading requires a supported browser on HTTPS or localhost.");
    return;
  }
  async function register() {
    const initial = !sw.controller;
    // A fresh registration can fail when the network is down, even on a
    // successfully restored document. Reuse the matching active worker.
    registration = await sw.getRegistration(url("./"));
    if (registration?.scope !== url("./") || registration.active?.scriptURL !== url("sw.js")) {
      registration = await sw.register(url("sw.js"),{scope:url("./"),updateViaCache:"none"});
    } else if (navigator.onLine && !current) {
      registration.update().catch(() => {});
    }
    if (!registration.active) {
      await new Promise((resolve,reject) => {
        const worker = registration.installing || registration.waiting;
        function check() {
          if (worker?.state === "activated" || registration.active?.state === "activated") resolve();
          else if (!worker || worker.state === "redundant") reject(Error("Installation failed"));
        }
        worker?.addEventListener("statechange", check);
        check();
      });
    }
    if (current && initial && !location.search) await send({type:"visit",path:current.path}).catch(() => {});
    if (library) {
      await manage("status");
      sw.addEventListener("controllerchange", () => manage("status"));
      window.addEventListener("offline", () => manage("status"));
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) manage("status");
      });
      window.addEventListener("pageshow", e => { if (e.persisted) manage("status"); });
    }
    window.addEventListener("online", () => manage("refresh"));
  }
  register().catch(() => report("Offline reading is unavailable. Check your connection and site storage permissions, then reload."));
})();
