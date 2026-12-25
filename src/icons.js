// Line icons on a grid of 24, drawn here so that the file needs nothing from elsewhere.
const PATHS = {
  up: '<path d="M12 19V5.500M6 11.500l6-6 6 6"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>', plus: '<path d="M12 5v14M5 12h14"/>', menu: '<path d="M4 8h16M4 16h10"/>', close: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  tools: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>', copy: '<path d="M9 9h10.500v10.500H9zM15 5.500V4.500H4.500V15h1"/>', again: '<path d="M19 12a7 7 0 1 1-2-5l2 2M19 4.500V9h-4.500"/>', pen: '<path d="M5 19l1-4L16.500 4.500l3 3L9 18z"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  web_search: '<circle cx="11" cy="11" r="6"/><path d="m15.500 15.500 4.500 4.500"/>', read_page: '<path d="M6 4h8l4 4v12H6zM9 12h6M9 16h6"/>', run_code: '<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>', search_files: '<path d="M4 18.500v-12h5.500l2 2.500H20v9.500z"/>',
};
export function icon(name) { const box = document.createElement("span"); box.className = "icon"; box.ariaHidden = "true"; box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] ?? PATHS.tools}</svg>`; return box; }
