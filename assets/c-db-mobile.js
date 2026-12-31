// The projector scripts change slides in place. In a scrolling document the
// old scroll offset otherwise lands halfway through the next slide.
(() => {
  const mobile = matchMedia("(max-width: 900px)");
  const deck = document.documentElement.dataset.cdbDeck;
  const slides = [...document.querySelectorAll(deck === "d11" ? ".slide-container" : ".slide")];
  const selected = () => slides.find(s => deck === "c24" ? s.style.display === "block" : s.classList.contains("active"));
  let current = selected();
  const observer = new MutationObserver(() => {
    const next = selected();
    if (mobile.matches && current && next && next !== current) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    current = next;
  });
  for (const slide of slides) observer.observe(slide, {
    attributes: true, attributeFilter: [deck === "c24" ? "style" : "class"],
  });

  // The original swipe handlers listen on document. A gesture inside a wide
  // code sample or table should pan that region and leave the slide in place.
  if (["c5", "c24", "d17"].includes(deck)) {
    function pan(event) {
      if (!mobile.matches) return;
      for (let node = event.target; node && node !== document.body; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth && getComputedStyle(node).overflowX === "auto") {
          event.stopPropagation();
          return;
        }
      }
    }
    for (const type of ["touchstart", "touchend"]) document.body.addEventListener(type, pan, { passive: true });
  }
})();
