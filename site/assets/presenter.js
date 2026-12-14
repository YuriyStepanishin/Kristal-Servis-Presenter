"use strict";

window.createKristalPresenter = function createKristalPresenter(React, elements) {
  const { useEffect, useMemo, useRef, useState } = React;
  const { jsx, jsxs } = elements;
  const ALL = "Усі";
  const PHOTO_GROUP = "Власні фото";
  const DB_NAME = "kristal-presenter-library";
  function CatalogNotice() {
    const [notice, setNotice] = useState(null);
    const version = document.documentElement.dataset.catalogVersion;
    const seenKey = "kristal.catalog.seen";
    useEffect(() => {
      const workers = navigator.serviceWorker;
      if (!version || !workers) return;
      let previous;
      try {
        previous = localStorage.getItem(seenKey);
        if (!previous) localStorage.setItem(seenKey, version);
      } catch {}
      if (previous && previous !== version) setNotice("updated");
      let stopped = false, registration, pending, timer;
      const removers = [];
      function listen(target, event, handler) {
        target.addEventListener(event, handler);
        removers.push(() => target.removeEventListener(event, handler));
      }
      function inspect(worker) {
        if (!worker || stopped) return;
        const channel = new MessageChannel();
        channel.port1.onmessage = ({data}) => {
          channel.port1.close();
          if (stopped || data === version || !data) return;
          function show() {
            if (worker === workers.controller && worker.state === "activated") {
              pending = null;
              setNotice("ready");
            } else if (worker.state === "redundant") {
              if (pending === worker) {
                pending = null;
                setNotice(null);
              }
            } else if (registration.installing === worker || registration.waiting === worker || workers.controller === worker) {
              if (pending === worker) return;
              pending = worker;
              setNotice("downloading");
            }
          }
          listen(worker, "statechange", show);
          show();
        };
        try { worker.postMessage("catalog-version", [channel.port2]); }
        catch { channel.port1.close(); }
      }
      function check() {
        if (document.visibilityState === "visible" && navigator.onLine && !registration.installing)
          registration.update().catch(() => {});
      }
      workers.ready.then(reg => {
        if (stopped) return;
        registration = reg;
        listen(reg, "updatefound", () => inspect(reg.installing));
        listen(workers, "controllerchange", () => inspect(workers.controller));
        listen(window, "online", check);
        listen(document, "visibilitychange", check);
        inspect(reg.installing || reg.waiting || workers.controller);
        timer = setInterval(check, 15 * 60 * 1000);
      }).catch(() => {});
      return () => {
        stopped = true;
        clearInterval(timer);
        removers.forEach(remove => remove());
      };
    }, [version]);
    if (!notice) return null;
    function dismiss() {
      if (notice === "updated") {
        try { localStorage.setItem(seenKey, version); } catch {}
      }
      setNotice(null);
    }
    return jsxs("aside", { className:"catalog-notice", children:[
      jsx("span", { role:"status", children: notice === "updated" ? "Каталог оновлено" :
        notice === "ready" ? "Нова версія каталогу готова" : "Є оновлення каталогу. Завантажуємо…" }),
      notice === "ready" && jsx("button", { type:"button", onClick:() => location.reload(), children:"Відкрити" }),
      jsx("button", { type:"button", onClick:dismiss, "aria-label":"Закрити сповіщення", children:"×" }),
    ] });
  }


  function openLibrary() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("catalogs", { keyPath: "name" });
        request.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Сховище зайняте"));
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function readLibrary() {
    const db = await openLibrary();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["catalogs", "photos"]);
      const catalogs = transaction.objectStore("catalogs").getAll();
      const photos = transaction.objectStore("photos").getAll();
      transaction.oncomplete = () => {
        db.close();
        resolve({ catalogs: catalogs.result.map(catalog => catalog.name), photos: photos.result });
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    });
  }

  async function saveImport(catalog, createCatalog, photos) {
    const db = await openLibrary();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["catalogs", "photos"], "readwrite");
      const ids = [];
      transaction.oncomplete = () => {
        db.close();
        resolve(ids.map(request => request.result));
      };
      transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
      if (createCatalog) transaction.objectStore("catalogs").add({ name: catalog });
      for (const photo of photos) {
        ids.push(transaction.objectStore("photos").add({ ...photo, catalog }));
      }
    });
  }

  function unique(values) {
    return [...new Set(values)];
  }

  async function readPhoto(file) {
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      if (!image.naturalWidth) throw new Error("Порожнє зображення");
      return { blob: file, title: file.name.replace(/\.[^.]+$/, "") };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function ImportDialog({ dialog, mode, catalogs, selectedCatalog, onSaved }) {
    const [catalog, setCatalog] = useState(catalogs.includes(selectedCatalog) ? selectedCatalog : catalogs[0] ?? "");
    const [name, setName] = useState("");
    const [files, setFiles] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const creating = mode === "catalog";

    async function submit(event) {
      event.preventDefault();
      if (busy) return;
      const destination = creating ? name.trim() : catalog;
      if (!destination) return;
      if (creating && [ALL, ...catalogs].some(value => value.toLocaleLowerCase("uk") === destination.toLocaleLowerCase("uk"))) {
        setError("Каталог із такою назвою вже є.");
        return;
      }
      setError("");
      setBusy(true);
      try {
        const photos = [];
        for (const file of files) {
          try {
            photos.push(await readPhoto(file));
          } catch {
            setError(`Не вдалося відкрити «${file.name}». Виберіть інше зображення, наприклад JPG або PNG.`);
            return;
          }
        }
        const ids = await saveImport(destination, creating, photos);
        navigator.storage?.persist?.().catch(() => {});
        onSaved(destination, creating, photos.map((photo, index) => ({
          ...photo,
          catalog: destination,
          id: ids[index],
        })));
        dialog.current.close();
      } catch (error) {
        setError(error?.name === "ConstraintError"
          ? "Каталог із такою назвою вже є."
          : "Не вдалося зберегти. Перевірте доступ до сховища та вільне місце на пристрої.");
      } finally {
        setBusy(false);
      }
    }

    return jsxs("form", { className: "photo-form", onSubmit: submit, children: [
      jsx("h2", { id: "photo-dialog-title", children: creating ? "Новий каталог" : "Додати фото" }),
      creating
        ? jsxs("label", { children: ["Назва каталогу", jsx("input", {
          value: name, onChange: event => setName(event.target.value), maxLength: 80, required: true, autoFocus: true, disabled: busy,
        })] })
        : jsxs("label", { children: ["Каталог", jsx("select", {
          value: catalog, onChange: event => setCatalog(event.target.value), disabled: busy,
          children: catalogs.map(value => jsx("option", { value, children: value }, value)),
        })] }),
      jsxs("label", { children: [creating ? "Фото за бажанням" : "Фото з галереї", jsx("input", {
        type: "file", accept: "image/*", multiple: true, required: !creating, disabled: busy,
        onChange: event => setFiles([...event.target.files]),
      })] }),
      error && jsx("p", { role: "alert", className: "photo-error", children: error }),
      jsxs("div", { className: "photo-actions", children: [
        jsx("button", { type: "button", onClick: () => dialog.current.close(), children: "Скасувати", disabled: busy }),
        jsx("button", { type: "submit", disabled: busy || (!creating && !files.length),
          children: busy ? "Збереження…" : creating ? "Створити" : "Додати",
        }),
      ] }),
    ] });
  }

  return function Presenter({ bundled, Reader, Filters, OfflineStatus }) {
    const [group, setGroup] = useState(ALL);
    const [subgroup, setSubgroup] = useState(ALL);
    const [brand, setBrand] = useState(ALL);
    const [selected, setSelected] = useState(bundled[0].id);
    const [catalogs, setCatalogs] = useState([]);
    const [localPages, setLocalPages] = useState([]);
    const [storage, setStorage] = useState("loading");
    const [mode, setMode] = useState(null);
    const [notice, setNotice] = useState("");
    const dialog = useRef(null);
    const urls = useRef(new Set());

    function makePage(photo) {
      const image = URL.createObjectURL(photo.blob);
      urls.current.add(image);
      return { id: `photo-${photo.id}`, group: PHOTO_GROUP, subgroups: [], tm: photo.catalog, title: photo.title, image };
    }

    useEffect(() => {
      let active = true;
      const allocated = urls.current;
      readLibrary().then(result => {
        if (!active) return;
        setCatalogs(result.catalogs);
        setLocalPages(result.photos.map(makePage));
        setStorage("ready");
      }).catch(() => {
        if (active) setStorage("unavailable");
      });
      return () => {
        active = false;
        for (const url of allocated) URL.revokeObjectURL(url);
        allocated.clear();
      };
    }, []);

    useEffect(() => {
      if (mode && !dialog.current.open) dialog.current.showModal();
    }, [mode]);

    const pages = useMemo(() => [...bundled, ...localPages], [bundled, localPages]);
    const allCatalogs = useMemo(() => unique([...bundled.map(page => page.tm).filter(Boolean), ...catalogs]), [bundled, catalogs]);
    const brandPages = brand === ALL ? pages : pages.filter(page => page.tm === brand);
    const groupPages = group === ALL ? pages : pages.filter(page => page.group === group);
    const subgroupPages = subgroup === ALL ? groupPages : groupPages.filter(page => page.subgroups.includes(subgroup));
    const matches = brand === ALL ? subgroupPages : subgroupPages.filter(page => page.tm === brand);
    const current = matches.find(page => page.id === selected) ?? matches[0];
    window.usePageTurn(React, matches, current, [group, subgroup, brand]);
    const visibleCatalogs = unique([
      ...subgroupPages.map(page => page.tm).filter(Boolean),
      ...((group === ALL || group === PHOTO_GROUP) && subgroup === ALL ? catalogs : []),
    ]);

    function selectGroup(value) {
      setGroup(value);
      setSubgroup(ALL);
      setSelected(null);
    }

    function onSaved(catalog, creating, photos) {
      if (creating) setCatalogs(existing => [...existing, catalog]);
      const newPages = photos.map(makePage);
      setLocalPages(existing => [...existing, ...newPages]);
      setGroup(ALL);
      setSubgroup(ALL);
      setBrand(catalog);
      setSelected(newPages[0]?.id ?? null);
      setNotice(creating ? `Каталог «${catalog}» створено.` : `Збережено фото: ${newPages.length}.`);
    }

    const filters = jsx(Filters, {
      groups: [ALL, ...unique([...brandPages.map(page => page.group), ...((brand === ALL ? catalogs.length : catalogs.includes(brand)) ? [PHOTO_GROUP] : [])])],
      subgroups: [ALL, ...unique(groupPages.filter(page=>brand===ALL||page.tm===brand).flatMap(page => page.subgroups))],
      brands: [ALL, ...visibleCatalogs],
      selectedGroup: group,
      selectedSubgroup: subgroup,
      selectedBrand: brand,
      onSelectGroup: selectGroup,
      onSelectSubgroup: value => { setSubgroup(value); setSelected(null); },
      onSelectBrand: value => { setBrand(value); setSelected(null); },
      onReset: () => { setBrand(ALL); selectGroup(ALL); },
    });

    const status = jsxs("div", { className: "presenter-toolbar", children: [
      jsx(OfflineStatus, {}),
      jsx(CatalogNotice, {}),
      jsx("button", { className: "install-button", type: "button", "data-install": true, children: "Встановити" }),
      storage === "unavailable" && jsx("span", { role: "status", children: "Локальне сховище недоступне в цьому режимі." }),
      notice && jsx("span", { className: "photo-notice", role: "status", children: notice }),
    ] });

    return jsx("div", { className: "app-shell", children: jsxs("main", { className: "main-area", children: [
      current ? jsx(Reader, {
        pages: matches, selectedPage: current.id, onSelectedPageChange: setSelected, status, navigationPanel: filters,
      }) : jsxs("section", { className: "reader-panel empty-catalog", children: [
        status,
        jsx("p", { children: "У цьому каталозі поки немає фото." }),
        filters,
      ] }),
      jsx("dialog", { className: "photo-dialog", ref: dialog, onClose: () => setMode(null),
        "aria-labelledby": "photo-dialog-title",
        onCancel: event => { if (event.currentTarget.querySelector('button[type="submit"]')?.textContent === "Збереження…") event.preventDefault(); },
        children: mode && jsx(ImportDialog, { key: mode, dialog, mode, catalogs: allCatalogs, selectedCatalog: brand, onSaved }),
      }),
    ] }) });
  };
};

