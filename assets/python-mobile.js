/* Some early Python lessons store indented source directly in a div. Remove
   only the common HTML indentation and keep Python's nested blocks intact. */
(() => {
  const mobile = matchMedia('screen and (max-width: 768px)');
  for (const block of document.querySelectorAll('.lecture-content .code')) {
    if (block.childElementCount || !block.textContent.trim()) continue;
    const original = block.textContent;
    const lines = original.trimEnd().replace(/^\s*\n/, '').split('\n');
    const indent = Math.min(...lines.filter(line => line.trim()).map(line => line.search(/\S/)));
    const code = lines.map(line => line.slice(indent)).join('\n');
    const render = () => {
      block.textContent = mobile.matches ? code : original;
      block.classList.toggle('python-source', mobile.matches);
    };
    render();
    mobile.addEventListener('change', render);
  }

  // Let the browser pan long code and tables without also advancing the
  // deck. Swiping anywhere else still reaches the original slide controls.
  for (const example of document.querySelectorAll('.slides-track :is(pre, table, .table-wrap, .code-body)')) {
    example.addEventListener('touchend', event => {
      if (mobile.matches && example.scrollWidth > example.clientWidth) event.stopPropagation();
    }, { passive: true });
  }
})();
