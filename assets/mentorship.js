// Keep the complete guide readable without JavaScript and in printed copies.
(() => {
  "use strict";
  const guide = document.getElementById("mentorship");
  const pages = guide.querySelector(".mentor-pages");
  const links = [...guide.querySelectorAll(".mentor-nav a")];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  function show(moveFocus) {
    const hash = location.hash;
    const selected = links.findIndex(link => link.hash === hash);
    if (selected < 0 && hash !== "#mentorship" && pages.dataset.ready) return;
    const index = Math.max(0, selected);
    sections.forEach((section, i) => {
      section.hidden = i !== index;
      if (i === index) links[i].setAttribute("aria-current", "location");
      else links[i].removeAttribute("aria-current");
    });
    pages.dataset.ready = "true";
    if (selected >= 0) {
      // A direct hash link may target a previously hidden panel. Keep its
      // navigation visible, including on a narrow phone.
      guide.scrollIntoView({block:"start", behavior:"instant"});
      if (moveFocus) links[index].focus({preventScroll:true});
    }
  }
  show(false);
  window.addEventListener("hashchange", () => show(true));
  const input = document.getElementById("mentor-overlap");
  function calculate() {
    const overlap = input.valueAsNumber;
    const diceB = 2 * overlap / (10 + 10);
    document.getElementById("mentor-pixels").textContent = overlap;
    document.getElementById("mentor-dice").textContent = diceB.toFixed(2);
    document.getElementById("mentor-mean").textContent = ((0.8 + diceB) / 2).toFixed(3);
    document.getElementById("mentor-pooled").textContent = (2 * (80 + overlap) / (90 + 110 + 10 + 10)).toFixed(3);
  }
  input.addEventListener("input", calculate);
  window.addEventListener("pageshow", calculate);
  calculate();
  input.parentElement.hidden = false;
})();
