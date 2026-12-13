"use strict";

window.createKristalPresenter = function createKristalPresenter(React, elements) {
  const { useEffect, useMemo, useRef, useState } = React;
  const { jsx, jsxs } = elements;
  const ALL = "Усі";
  const PHOTO_GROUP = "Власні фото";
  const DB_NAME = "kristal-presenter-library";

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
    const groupPages = group === ALL ? pages : pages.filter(page => page.group === group);
    const subgroupPages = subgroup === ALL ? groupPages : groupPages.filter(page => page.subgroups.includes(subgroup));
    const matches = brand === ALL ? subgroupPages : subgroupPages.filter(page => page.tm === brand);
    const current = matches.find(page => page.id === selected) ?? matches[0];
    const visibleCatalogs = unique([
      ...subgroupPages.map(page => page.tm).filter(Boolean),
      ...((group === ALL || group === PHOTO_GROUP) && subgroup === ALL ? catalogs : []),
    ]);

    function selectGroup(value) {
      setGroup(value);
      setSubgroup(ALL);
      setBrand(ALL);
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
      groups: [ALL, ...unique([...pages.map(page => page.group), ...(catalogs.length ? [PHOTO_GROUP] : [])])],
      subgroups: [ALL, ...unique(groupPages.flatMap(page => page.subgroups))],
      brands: [ALL, ...visibleCatalogs],
      selectedGroup: group,
      selectedSubgroup: subgroup,
      selectedBrand: brand,
      onSelectGroup: selectGroup,
      onSelectSubgroup: value => { setSubgroup(value); setBrand(ALL); setSelected(null); },
      onSelectBrand: value => { setBrand(value); setSelected(null); },
      onReset: () => selectGroup(ALL),
    });

    const status = jsxs("div", { className: "presenter-toolbar", children: [
      jsx(OfflineStatus, {}),
      jsxs("div", { className: "photo-actions", children: [
        jsx("button", { type: "button", disabled: storage !== "ready", onClick: () => setMode("photo"), children: "+ Фото" }),
        jsx("button", { type: "button", disabled: storage !== "ready", onClick: () => setMode("catalog"), children: "+ Каталог" }),
      ] }),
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

window.packSheets = pages => {
  const sheets = [], groups = new Map();
  for(const page of pages){
    if(!page.image.startsWith("images/catalogs/vodnyj-svit/")){sheets.push(page);continue}
    const title=page.title.replace("»з маринованою","» з маринованою").replace(" (пластикова упаковка)",", 180 г");
    const match=title.match(/,?\s+(\d+)\s*г$/);
    const name=match?title.slice(0,match.index):title;
    const key=JSON.stringify([page.subgroups,name]);
    if(!groups.has(key)){
      const sheet={...page,title:name,packs:[]};
      groups.set(key,sheet);
      sheets.push(sheet);
    }
    const packs=groups.get(key).packs;
    packs.push({...page,grams:match?Number(match[1]):null});
    packs.sort((a,b)=>a.grams-b.grams);
  }
  return sheets;
};
window.oceanSheet = (page,jsx) => jsx("div",{className:"ocean-sheet count-"+page.packs.length,children:
  page.packs.map(pack=>jsx("figure",{children:[
    jsx("img",{src:pack.image,alt:pack.title,draggable:false,onError:e=>{e.currentTarget.alt="Фото недоступне · "+pack.title}},"photo"),
    pack.grams && jsx("figcaption",{children:pack.grams+" г"},"weight")
  ]},pack.image))
});
