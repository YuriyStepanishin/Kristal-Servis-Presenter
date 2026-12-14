window.usePageTurn = function usePageTurn(React, pages, current, filters) {
  const previous = React.useRef(null);
  const key = JSON.stringify(filters);
  React.useLayoutEffect(() => {
    const old = previous.current;
    previous.current = { page: current, key };
    if (!old?.page || !current || old.key !== key || !window.St ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const delta = pages.indexOf(current) - pages.findIndex(p => p.id === old.page.id);
    if (Math.abs(delta) !== 1) return;
    const stage = document.querySelector(".presenter-image-stage");
    const image = stage?.querySelector("img");
    if (!image || stage.classList.contains("magnified")) return;
    const rect = stage.getBoundingClientRect();
    const ratio = image.naturalWidth / image.naturalHeight || rect.width / rect.height;
    const width = Math.round(Math.min(rect.width, rect.height * ratio));
    const height = Math.round(Math.min(rect.height, rect.width / ratio));
    if (width < 50 || height < 50) return;
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.className = "turn-layer";
    Object.assign(layer.style, {
      width: width+"px", height: height+"px",
      left: rect.left+(rect.width-width)/2+"px", top: rect.top+(rect.height-height)/2+"px"
    });
    const host = document.createElement("div");
    host.style.cssText = "width:100%;height:100%";
    layer.append(host);
    document.body.append(layer);
    const forward = delta > 0;
    const leaves = (forward ? [old.page,current] : [current,old.page]).map(page => {
      const leaf = document.createElement("div");
      const img = new Image();
      img.src = page.image;
      img.alt = "";
      leaf.append(img);
      return leaf;
    });
    let book, timer, frame;
    function close() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", close);
      layer.remove();
      book?.destroy();
      book = null;
    }
    try {
      book = new St.PageFlip(host, {
        width, height, size:"fixed", startPage:forward ? 0 : 1, usePortrait:true,
        flippingTime:600, maxShadowOpacity:0.28, autoSize:false,
        showPageCorners:false, mobileScrollSupport:false
      });
      book.loadFromHTML(leaves);
      window.addEventListener("resize", close);
      book.on("changeState", ({data}) => {
        if (data === "read") frame = requestAnimationFrame(close);
      });
      frame = requestAnimationFrame(() => {
        if (forward) book.flipNext("bottom");
        else book.flipPrev("bottom");
      });
      timer = setTimeout(close, 850);
    } catch { close(); }
    return close;
  }, [current?.id, key]);
};
