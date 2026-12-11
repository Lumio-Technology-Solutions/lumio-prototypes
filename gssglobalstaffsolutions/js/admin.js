/* ==========================================================================
   GSS admin prototype
   Everything is saved in this browser's localStorage, so it survives a
   refresh. Open jobs saved here also show on jobs.html in the same browser.
   ========================================================================== */
(() => {
  const KEYS = { session: "gss-admin-session", jobs: "gss-admin-jobs", team: "gss-admin-team", config: "gss-admin-config", applicants: "gss-admin-applicants" };
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; } },
    set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode: keep in memory */ } },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };

  const session = store.get(KEYS.session);
  if (!session) { location.replace("admin-login.html"); return; }

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const AV = ["#E6EDF8", "#FCF3DF", "#E3F4EB", "#EFE8FA", "#FBE9E7", "#E2F1F5"];
  const avColor = (s) => AV[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length];
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "job";
  const lines = (s) => s.split("\n").map((l) => l.replace(/^[\s•*-]+/, "").trim()).filter(Boolean);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  /* ---------- Pagination, shared by the jobs and applicants lists ----------
     Shows the first and last page, the pages around the current one, and
     "…" for the gaps, so it never gets wider than 7 slots. */
  const pageNums = (cur, last) => {
    if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
    const lo = cur <= 4 ? 2 : cur >= last - 3 ? last - 4 : cur - 1;
    const hi = cur <= 4 ? 5 : cur >= last - 3 ? last - 1 : cur + 1;
    const mid = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    return [1, lo > 2 ? "gap" : null, ...mid, hi < last - 1 ? "gap" : null, last].filter(Boolean);
  };
  const ARROW = { prev: '<svg viewBox="0 0 16 16"><path d="m10 4-4 4 4 4"/></svg>', next: '<svg viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg>' };
  const pagerHtml = (total, page, size, noun) => {
    if (total <= size) return "";
    const last = Math.ceil(total / size);
    const from = (page - 1) * size + 1;
    const to = Math.min(page * size, total);
    return `
      <nav class="pager" aria-label="${noun} pages">
        <span class="pager__range">${from}–${to} of ${total}</span>
        <div class="pager__pages">
          <button type="button" class="pager__step" data-act="page" data-page="${page - 1}" aria-label="Previous page" ${page === 1 ? "disabled" : ""}>${ARROW.prev}</button>
          <span class="pager__nums">${pageNums(page, last).map((n) => n === "gap"
            ? '<span class="pager__gap" aria-hidden="true">…</span>'
            : `<button type="button" class="pager__num num" data-act="page" data-page="${n}" ${n === page ? 'aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`).join("")}</span>
          <span class="pager__compact">Page ${page} of ${last}</span>
          <button type="button" class="pager__step" data-act="page" data-page="${page + 1}" aria-label="Next page" ${page === last ? "disabled" : ""}>${ARROW.next}</button>
        </div>
      </nav>`;
  };
  // Keeps a list's page, going back to page 1 whenever what's being listed changes
  const makePager = (size) => {
    let page = 1; let key = "";
    return {
      size,
      slice(items, k) {
        if (k !== key) { key = k; page = 1; }
        page = Math.min(page, Math.max(1, Math.ceil(items.length / size)));
        return items.slice((page - 1) * size, page * size);
      },
      get page() { return page; },
      go(n) { page = n; },
    };
  };
  const afterPageChange = (list) => {
    if (list.getBoundingClientRect().top < 72) window.scrollTo({ top: window.scrollY + list.getBoundingClientRect().top - 96, behavior: "smooth" });
    const cur = list.querySelector('.pager [aria-current="page"]');
    if (cur) cur.focus({ preventScroll: true });
  };

  const ICON = {
    dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    check: '<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6 9.5 3.6"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/></svg>',
    people: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><circle cx="12" cy="12.5" r="2"/><path d="M8.5 18a3.5 3.5 0 0 1 7 0"/></svg>',
    briefcase: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18"/></svg>',
  };

  /* ---------- Data ---------- */

  const ROLES = [
    { id: "owner", name: "Owner", desc: "Full access, including billing and removing people." },
    { id: "admin", name: "Admin", desc: "Manages jobs and the team." },
    { id: "recruiter", name: "Recruiter", desc: "Posts and edits jobs, reviews applicants." },
    { id: "viewer", name: "Viewer", desc: "Can see jobs and applicants, but not change them." },
  ];
  const roleName = (id) => (ROLES.find((r) => r.id === id) || {}).name || id;

  // Past roles, mostly closed, so the jobs list has some history (and pages)
  const PAST_JOBS = [
    ["Accounts payable officer", "Finance and accounting", "Australian business hours", "2026-08-04", "closed", 37],
    ["Bookkeeper, part-time", "Finance and accounting", "Australian business hours", "2026-06-22", "closed", 24],
    ["Financial analyst", "Finance and accounting", "UK business hours", "2026-05-11", "closed", 31],
    ["Customer support specialist", "Customer and sales support", "US Eastern hours", "2026-09-02", "closed", 58],
    ["Live chat agent", "Customer and sales support", "Australian business hours", "2026-07-15", "closed", 44],
    ["Inside sales representative", "Customer and sales support", "US Pacific hours", "2026-04-28", "closed", 29],
    ["Executive assistant", "Operations and admin", "Australian business hours", "2026-08-19", "closed", 52],
    ["Data entry specialist", "Operations and admin", "Flexible hours", "2026-03-30", "closed", 71],
    ["Project coordinator", "Operations and admin", "UK business hours", "2026-06-03", "closed", 19],
    ["Social media manager", "Digital marketing", "Australian business hours", "2026-07-07", "closed", 46],
    ["Content writer", "Digital marketing", "Flexible hours", "2026-05-26", "closed", 38],
    ["WordPress developer", "IT and development", "Australian business hours", "2026-08-11", "closed", 22],
    ["QA tester", "IT and development", "US Eastern hours", "2026-04-14", "closed", 17],
    ["Shopify store assistant", "eCommerce and logistics", "Australian business hours", "2026-09-09", "closed", 33],
    ["Graphic designer", "Digital marketing", "Australian business hours", "", "draft", 0],
    ["IT helpdesk support", "IT and development", "US Eastern hours", "", "draft", 0],
  ].map(([title, category, shift, posted, status, applicants]) => ({
    id: `past-${slug(title)}`, title, category, location: "Philippines", type: title.includes("part-time") ? "Part-time" : "Full-time",
    shift, posted: posted || today(), status, applicants,
    summary: `Join a GSS client team as their ${title.toLowerCase()}.`,
    responsibilities: ["Work as part of the client's own team", "Report to the client's manager each day"],
    requirements: ["2+ years in a similar role", "Clear written and spoken English"],
  }));

  const seedJobs = () => {
    const applicants = [18, 42, 11, 27, 9, 15];
    const base = (window.GSS_SEED_JOBS || []).map((j, i) => ({ ...j, status: "open", applicants: applicants[i % applicants.length] }));
    return base.concat([
      {
        id: "payroll-officer", title: "Payroll officer", category: "Finance and accounting", location: "Philippines",
        type: "Full-time", shift: "Australian business hours", posted: today(), status: "draft", applicants: 0,
        summary: "Run fortnightly payroll for a group of hospitality venues.",
        responsibilities: ["Process payroll in Xero and KeyPay", "Check timesheets and leave"],
        requirements: ["2+ years of payroll experience", "Strong attention to detail"],
      },
      {
        id: "seo-specialist", title: "SEO specialist", category: "Digital marketing", location: "Philippines",
        type: "Full-time", shift: "US Eastern hours", posted: "2026-09-18", status: "closed", applicants: 63,
        summary: "Grow organic traffic for a US software company.",
        responsibilities: ["Plan and run keyword research", "Brief writers and track rankings"],
        requirements: ["3+ years of SEO experience", "Comfortable with Ahrefs and Search Console"],
      },
    ], PAST_JOBS);
  };

  // Birthday and company position, also used to fill in teams saved before these fields existed
  const USER_EXTRA = {
    u1: { birthday: "1988-04-12", position: "Managing Director", branch: "Manila, Philippines" },
    u2: { birthday: "1990-09-03", position: "Operations Manager", branch: "Manila, Philippines" },
    u3: { birthday: "1994-01-27", position: "Senior Recruiter", branch: "Cebu City, Philippines" },
    u4: { birthday: "1996-06-15", position: "Recruiter", branch: "Davao City, Philippines" },
    u5: { birthday: "1999-11-08", position: "HR Assistant", branch: "Manila, Philippines" },
  };
  const seedTeam = () => [
    { id: "u1", name: session.name || "You", ...splitName(session.name || "You"), email: session.email, role: "owner", status: "active", seen: "Now", ...USER_EXTRA.u1 },
    { id: "u2", name: "Maria Santos", firstName: "Maria", lastName: "Santos", email: "maria@gssglobalstaffsolutions.com", role: "admin", status: "active", seen: "2 hours ago", ...USER_EXTRA.u2 },
    { id: "u3", name: "Joshua Reyes", firstName: "Joshua", lastName: "Reyes", email: "joshua@gssglobalstaffsolutions.com", role: "recruiter", status: "active", seen: "Yesterday", ...USER_EXTRA.u3 },
    { id: "u4", name: "Angela Cruz", firstName: "Angela", lastName: "Cruz", email: "angela@gssglobalstaffsolutions.com", role: "recruiter", status: "active", seen: "3 days ago", ...USER_EXTRA.u4 },
    { id: "u5", name: "Paolo Garcia", firstName: "Paolo", lastName: "Garcia", email: "paolo@gssglobalstaffsolutions.com", role: "viewer", status: "invited", seen: "Invite sent 1 day ago", ...USER_EXTRA.u5 },
  ];

  let jobs = store.get(KEYS.jobs) || seedJobs();
  // Browsers that saved jobs before the past roles existed get them added once
  if (!store.get("gss-admin-past-jobs")) {
    PAST_JOBS.forEach((pj) => { if (!jobs.some((j) => j.id === pj.id)) jobs.push({ ...pj }); });
    store.set("gss-admin-past-jobs", true);
  }
  let team = store.get(KEYS.team) || seedTeam();
  // Make sure whoever signed in is on the team as an owner
  if (!team.some((p) => p.email === session.email)) {
    team.unshift({ id: `u${Date.now()}`, name: session.name || "You", ...splitName(session.name || "You"), email: session.email, role: "owner", status: "active", seen: "Now" });
  }
  // Fill in fields added after a team was first saved: birthday, position, branch, first and last name
  const splitName = (name) => { const [first, ...rest] = String(name || "").trim().split(/\s+/); return { firstName: first || "", lastName: rest.join(" ") }; };
  team.forEach((p) => {
    if (p.position == null) Object.assign(p, { birthday: "", position: "" }, USER_EXTRA[p.id]);
    if (p.branch == null) p.branch = (USER_EXTRA[p.id] || {}).branch || "";
    if (p.firstName == null) Object.assign(p, splitName(p.name));
  });
  const me = () => team.find((p) => p.email === session.email);
  const saveJobs = () => store.set(KEYS.jobs, jobs);
  const saveTeam = () => store.set(KEYS.team, team);
  saveJobs(); saveTeam();

  /* ---------- Toasts (with optional undo) ---------- */
  const toasts = $("#toasts");
  const toast = (msg, undo) => {
    const el = document.createElement("div");
    el.className = "toast";
    el.style.pointerEvents = "auto";
    el.innerHTML = `<i aria-hidden="true">${ICON.check}</i><span>${esc(msg)}</span>`;
    if (undo) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn--quiet"; b.textContent = "Undo";
      b.style.cssText = "height:30px;padding:0 12px;color:var(--gold-soft)";
      b.addEventListener("click", () => { undo(); leave(); });
      el.appendChild(b);
    }
    const leave = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 250); };
    toasts.appendChild(el);
    setTimeout(leave, undo ? 6000 : 3200);
  };

  /* ---------- Menus (account + row menus) ---------- */
  let openMenu = null;
  const closeMenu = () => {
    if (!openMenu) return;
    openMenu.menu.hidden = true;
    openMenu.btn.setAttribute("aria-expanded", "false");
    openMenu = null;
  };
  const toggleMenu = (btn, menu) => {
    const wasOpen = openMenu && openMenu.menu === menu;
    closeMenu();
    if (wasOpen) return;
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    openMenu = { btn, menu };
    const first = menu.querySelector("a, button");
    if (first) first.focus();
  };
  document.addEventListener("click", (e) => {
    if (openMenu && !openMenu.menu.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openMenu) { const b = openMenu.btn; closeMenu(); b.focus(); }
  });

  /* ---------- Account ---------- */
  const renderMe = () => {
    const m = me();
    const av = $("#me-avatar");
    av.textContent = initials(m.name); av.style.setProperty("--av", avColor(m.email));
    $("#me-name").textContent = m.name;
    $("#me-menu-name").textContent = `${m.name}, ${roleName(m.role).toLowerCase()}`;
    $("#me-menu-email").textContent = m.email;
  };
  $("#me-btn").addEventListener("click", (e) => { e.stopPropagation(); toggleMenu($("#me-btn"), $("#me-menu")); });
  $("#sign-out").addEventListener("click", () => { store.del(KEYS.session); location.href = "admin-login.html"; });
  $("#reset-data").addEventListener("click", () => {
    store.del(KEYS.jobs); store.del(KEYS.team); store.del(KEYS.config); store.del(KEYS.applicants); store.del(SEEDED); store.set("gss-admin-past-jobs", true);
    if (A) A.clearFiles().catch(() => {});
    jobs = seedJobs(); team = seedTeam(); saveJobs(); saveTeam();
    applicants = loadApplicants();
    config = window.GSS_loadConfig ? window.GSS_loadConfig() : config;
    closeMenu(); renderAll(); toast("Prototype data reset");
  });

  /* ---------- Views ---------- */
  const views = { jobs: $("#view-jobs"), applicants: $("#view-applicants"), settings: $("#view-settings") };
  const titles = { jobs: "Jobs | GSS admin", applicants: "Applicants | GSS admin", settings: "Settings | GSS admin" };
  const route = () => {
    closeMenu();
    const [top, sub, third] = location.hash.slice(1).split("/");
    const v = views[top] ? top : "jobs";
    if (v === "applicants") { appJob = sub && jobs.some((j) => j.id === decodeURIComponent(sub) && j.status !== "draft") ? decodeURIComponent(sub) : ""; renderApplicants(); }
    if (v === "settings") {
      settingsItem = sub === USERS.id || CONFIG_ITEMS.some((c) => c.id === sub) ? sub : CONFIG_ITEMS[0].id;
      // #settings/users/new adds someone, #settings/users/<id> opens their profile
      profileId = settingsItem === USERS.id && third && (third === "new" || team.some((p) => p.id === decodeURIComponent(third))) ? decodeURIComponent(third) : "";
      renderSettings();
    }
    Object.entries(views).forEach(([k, el]) => { el.hidden = k !== v; });
    document.querySelectorAll(".switch a").forEach((a) => {
      if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = v === "settings" ? `${settingsItem === USERS.id ? (profileId ? "User profile" : "User management") : "System configuration"} | GSS admin` : titles[v];
    window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", route);

  /* ==========================================================================
     Jobs
     ========================================================================== */
  let jobFilter = "all";
  let jobQuery = "";
  // Status lives in jobFilter, shared with the tabs
  const filters = { posted: "any", location: "", category: "" };

  const renderPulse = () => {
    const open = jobs.filter((j) => j.status === "open");
    const drafts = jobs.filter((j) => j.status === "draft").length;
    const closed = jobs.filter((j) => j.status === "closed").length;
    const posted = jobs.filter((j) => j.status !== "draft");
    const recent = posted.filter((j) => (Date.now() - new Date(`${j.posted}T00:00:00`).getTime()) / 86400000 <= 30).length;
    const latest = posted.slice().sort((a, b) => b.posted.localeCompare(a.posted))[0];
    const lead = drafts
      ? `${plural(drafts, "draft")} waiting to be published`
      : "Every job is up to date";
    $("#pulse-strip").innerHTML = `
      <div class="pulse-strip__lead">
        <span class="pulse-strip__icon" aria-hidden="true">
          <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11"/><path d="M16 5a11 11 0 0 1 11 11"/></svg>
        </span>
        <span class="pulse-strip__text">
          <strong>${lead}</strong>
          <span>Open jobs appear on your careers page.</span>
        </span>
        ${drafts ? '<button type="button" class="btn btn--line" data-review-drafts>Review drafts</button>' : ""}
      </div>
      <dl class="stat">
        <dt>Open jobs</dt><dd class="num">${open.length}</dd>
        <div class="viz-split" role="img" aria-label="${open.length} open, ${drafts} draft, ${closed} closed">
          ${[["open", open.length], ["draft", drafts], ["closed", closed]].map(([k, n]) => n ? `<i class="viz-split--${k}" style="flex:${n}"></i>` : "").join("")}
        </div>
        <div class="viz-legend" aria-hidden="true"><span class="viz-split--open">${open.length} open</span><span class="viz-split--draft">${drafts} draft</span><span class="viz-split--closed">${closed} closed</span></div>
      </dl>
      <dl class="stat">
        <dt>Posted in the last 30 days</dt><dd class="num">${recent}</dd>
        <p class="viz-fact" title="${latest ? esc(latest.title) : ""}">
          <span>Latest${latest ? `, ${fmtDate(latest.posted)}` : ""}</span>
          <b>${latest ? esc(latest.title) : "Nothing posted yet"}</b>
        </p>
      </dl>
      <dl class="stat">
        <dt>Applicants</dt><dd class="num">${applicants.length}</dd>
        <div class="viz-faces" aria-hidden="true">
          ${newestApplicants().slice(0, 5).map((p) => `<span class="avatar" style="--av:${avColor(p.email)}">${esc(initials(`${p.first} ${p.last}`))}</span>`).join("")}
        </div>
        <div class="viz-legend" aria-hidden="true"><span>${applicants.filter((p) => daysAgo(p.at.slice(0, 10)) <= 7).length} in the last 7 days</span></div>
      </dl>`;
  };

  const renderTabs = () => {
    const counts = { all: jobs.length, open: 0, draft: 0, closed: 0 };
    jobs.forEach((j) => { counts[j.status] += 1; });
    const tabs = [["all", "All"], ["open", "Open"], ["draft", "Drafts"], ["closed", "Closed"]];
    $("#job-tabs").innerHTML = tabs.map(([id, label]) =>
      `<button role="tab" type="button" data-filter="${id}" aria-selected="${jobFilter === id}">${label}<span class="count num">${counts[id]}</span></button>`
    ).join("");
  };

  const jobRowMenu = (j) => {
    const items = [
      `<button type="button" data-act="edit">${ICON.edit}Edit job</button>`,
      j.applicants ? `<a href="#applicants/${encodeURIComponent(j.id)}">${ICON.people}See applicants</a>` : "",
      j.status === "open" ? `<a href="job.html?id=${encodeURIComponent(j.id)}&preview=1" target="_blank" rel="noopener">${ICON.eye}View on careers page</a>` : "",
      j.status !== "open" ? `<button type="button" data-act="publish">${ICON.send}${j.status === "closed" ? "Reopen job" : "Publish job"}</button>` : "",
      j.status === "open" ? `<button type="button" data-act="close">${ICON.pause}Close job</button>` : "",
      `<button type="button" data-act="duplicate">${ICON.copy}Duplicate</button>`,
      `<button type="button" data-act="delete" style="color:var(--red)">${ICON.trash}Delete job</button>`,
    ];
    return items.join("");
  };

  const daysAgo = (iso) => (Date.now() - new Date(`${iso}T00:00:00`).getTime()) / 86400000;
  const matchesPosted = (j) => {
    if (filters.posted === "any") return true;
    if (filters.posted === "none") return j.status === "draft";
    return j.status !== "draft" && daysAgo(j.posted) <= Number(filters.posted);
  };
  const activeFilters = () => [filters.posted !== "any", jobFilter !== "all", filters.location, filters.category].filter(Boolean).length;

  const fillFilterSelect = (sel, any, values, current) => {
    const list = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (current && !list.includes(current)) list.push(current);
    sel.innerHTML = `<option value="">${any}</option>` + list.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    sel.value = current;
  };
  const renderFilters = () => {
    fillFilterSelect($("#flt-location"), "Any location", jobs.map((j) => j.location), filters.location);
    fillFilterSelect($("#flt-category"), "Any category", [...config.categories, ...jobs.map((j) => j.category)], filters.category);
    $("#flt-posted").value = filters.posted;
    $("#flt-status").value = jobFilter;
    const n = activeFilters();
    const count = $("#filter-count");
    count.hidden = !n; count.textContent = n;
    $("#filter-btn").classList.toggle("is-active", n > 0);
    $("#filter-btn").setAttribute("aria-label", n ? `Filters, ${n} on` : "Filters");
    $("#flt-clear").disabled = !n;
  };

  const jobPager = makePager(10);
  const renderJobs = () => {
    renderPulse(); renderTabs(); renderFilters();
    const q = jobQuery.trim().toLowerCase();
    const shown = jobs
      .filter((j) => jobFilter === "all" || j.status === jobFilter)
      .filter(matchesPosted)
      .filter((j) => !filters.location || j.location === filters.location)
      .filter((j) => !filters.category || j.category === filters.category)
      .filter((j) => !q || `${j.title} ${j.category}`.toLowerCase().includes(q))
      .sort((a, b) => ({ draft: 0, open: 1, closed: 2 }[a.status] - { draft: 0, open: 1, closed: 2 }[b.status]) || b.posted.localeCompare(a.posted));
    const list = $("#admin-job-list");
    const pageItems = jobPager.slice(shown, JSON.stringify([jobFilter, q, filters]));

    if (!shown.length) {
      const isSearch = Boolean(q);
      const isFiltered = Boolean(filters.location || filters.category || filters.posted !== "any");
      list.innerHTML = isSearch || isFiltered ? `
        <div class="empty">
          ${ICON.briefcase}
          <h3>No jobs match ${isSearch && isFiltered ? "your search and filters" : isSearch ? "your search" : "these filters"}</h3>
          <p>Try ${isSearch ? "a different title or category" : "different filters"}, or clear ${isSearch && isFiltered ? "them" : isSearch ? "the search" : "the filters"}.</p>
          <button class="btn btn--line" type="button" data-act="clear-search">${isSearch && isFiltered ? "Clear search and filters" : isSearch ? "Clear search" : "Clear filters"}</button>
        </div>` : `
        <div class="empty">
          ${ICON.briefcase}
          <h3>${jobFilter === "draft" ? "No drafts" : jobFilter === "closed" ? "No closed jobs" : jobFilter === "open" ? "No open jobs" : "No jobs yet"}</h3>
          <p>Post a job and it will show here. You can save it as a draft first.</p>
          <button class="btn btn--gold" type="button" data-act="new">Post a job</button>
        </div>`;
      return;
    }

    list.innerHTML = `
      <div class="list__head" aria-hidden="true">
        <span>Job</span><span class="col-where">Location and hours</span><span>Status</span><span class="col-posted">Posted</span><span></span>
      </div>
      ${pageItems.map((j) => `
        <div class="list__row${j._new ? " is-new" : ""}" data-id="${esc(j.id)}">
          <div class="cell-title">
            <button type="button" data-act="edit">${esc(j.title)}</button>
            <span>${esc(j.category)}</span>
          </div>
          <div class="cell-muted col-where">${esc(j.location)}<br>${esc(j.shift)}</div>
          <div><span class="status status--${j.status}">${{ open: "Open", draft: "Draft", closed: "Closed" }[j.status]}</span></div>
          <div class="cell-muted col-posted">${j.status === "draft" ? "Not posted" : fmtDate(j.posted)}</div>
          <div class="row-menu">
            <button class="icon-btn" type="button" data-act="menu" aria-haspopup="true" aria-expanded="false" aria-label="Actions for ${esc(j.title)}">${ICON.dots}</button>
            <div class="menu" hidden>${jobRowMenu(j)}</div>
          </div>
        </div>`).join("")}
      ${pagerHtml(shown.length, jobPager.page, jobPager.size, "Jobs")}`;
    jobs.forEach((j) => delete j._new);
  };

  const setFieldError = (input, msg) => {
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    $(`#${input.id}-error`).textContent = msg;
  };

  const setJobStatus = (j, status) => {
    const prev = { status: j.status, posted: j.posted };
    j.status = status;
    if (status === "open" && prev.status !== "open") j.posted = today();
    saveJobs(); renderJobs();
    const msg = { open: prev.status === "closed" ? "Job reopened" : "Job published", closed: "Job closed", draft: "Job moved to drafts" }[status];
    toast(msg, () => { Object.assign(j, prev); saveJobs(); renderJobs(); });
  };

  $("#job-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    jobFilter = b.dataset.filter; renderJobs();
    $(`#job-tabs [data-filter="${jobFilter}"]`).focus();
  });
  $("#pulse-strip").addEventListener("click", (e) => {
    if (!e.target.closest("[data-review-drafts]")) return;
    jobFilter = "draft"; renderJobs();
    $('#job-tabs [data-filter="draft"]').focus();
  });
  $("#job-search").addEventListener("input", (e) => { jobQuery = e.target.value; renderJobs(); });

  /* Filter panel */
  const filterBtn = $("#filter-btn");
  const filterPanel = $("#job-filters");
  filterBtn.addEventListener("click", () => {
    const open = filterPanel.hidden;
    filterPanel.hidden = !open;
    filterBtn.setAttribute("aria-expanded", String(open));
    if (open) $("#flt-posted").focus();
  });
  filterPanel.addEventListener("change", (e) => {
    const id = e.target.id;
    if (id === "flt-posted") filters.posted = e.target.value;
    if (id === "flt-status") jobFilter = e.target.value;
    if (id === "flt-location") filters.location = e.target.value;
    if (id === "flt-category") filters.category = e.target.value;
    renderJobs();
  });
  const clearFilters = () => { Object.assign(filters, { posted: "any", location: "", category: "" }); jobFilter = "all"; };
  $("#flt-clear").addEventListener("click", () => { clearFilters(); renderJobs(); $("#flt-posted").focus(); });

  $("#admin-job-list").addEventListener("click", (e) => {
    const actEl = e.target.closest("[data-act]");
    if (!actEl) return;
    const act = actEl.dataset.act;
    if (act === "new") { openJob(null); return; }
    if (act === "page") { jobPager.go(Number(actEl.dataset.page)); renderJobs(); afterPageChange($("#admin-job-list")); return; }
    if (act === "clear-search") { jobQuery = ""; $("#job-search").value = ""; clearFilters(); renderJobs(); $("#job-search").focus(); return; }
    const row = actEl.closest(".list__row");
    const j = row && jobs.find((x) => x.id === row.dataset.id);
    if (!j) return;
    if (act === "menu") { e.stopPropagation(); toggleMenu(actEl, actEl.nextElementSibling); return; }
    closeMenu();
    if (act === "edit") openJob(j);
    if (act === "publish") setJobStatus(j, "open");
    if (act === "close") setJobStatus(j, "closed");
    if (act === "duplicate") {
      const copy = { ...j, description: window.GSS_descriptionOf ? window.GSS_descriptionOf(j) : j.description, id: `${slug(j.title)}-${Date.now().toString(36)}`, title: `${j.title} (copy)`, status: "draft", applicants: 0, posted: today(), _new: true };
      jobs.unshift(copy); saveJobs(); jobFilter = "all"; renderJobs(); toast("Job duplicated as a draft");
    }
    if (act === "delete") deleteJob(j);
  });

  const deleteJob = (j) => {
    const idx = jobs.indexOf(j);
    jobs.splice(idx, 1); saveJobs(); renderJobs();
    toast(`${j.title} deleted`, () => { jobs.splice(idx, 0, j); saveJobs(); renderJobs(); });
  };

  /* ---------- Job form lives on its own page ---------- */
  const openJob = (j) => { location.href = j ? `admin-job.html?id=${encodeURIComponent(j.id)}` : "admin-job.html"; };

  /* ==========================================================================
     Applicants
     Sample applicants are made up to match each job's applicant count, once.
     Real ones come from the apply form on job.html (see js/cv-store.js).
     ========================================================================== */
  const A = window.GSS_applicants;
  const SEEDED = "gss-admin-applicants-seeded";
  const FIRST = ["Maria", "Joshua", "Angela", "Paolo", "Kristine", "Mark", "Jasmine", "Carlo", "Bea", "Miguel", "Patricia", "Ramon", "Camille", "Jerome", "Andrea", "Rafael", "Nicole", "Gabriel", "Trisha", "Enzo", "Joanna", "Kevin", "Rhea", "Luis"];
  const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza", "Torres", "Villanueva", "Ramos", "Aquino", "Castillo", "Navarro", "Flores", "Dela Cruz", "Fernandez", "Gonzales", "Lim", "Tan", "Ocampo", "Pascual"];
  const MAILS = ["gmail.com", "gmail.com", "yahoo.com", "outlook.com"];
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash = (str) => [...str].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

  const sampleApplicants = (j, n) => {
    const r = rng(hash(j.id));
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    const start = new Date(`${j.posted}T09:00:00`).getTime();
    const span = Math.max(Date.now() - start, 86400000);
    return Array.from({ length: n }, (_, i) => {
      const first = pick(FIRST); const last = pick(LAST);
      const doc = r() < 0.2;
      return {
        id: `s-${j.id}-${i}`, jobId: j.id, jobTitle: j.title, first, last, sample: true,
        email: `${first}.${last}${r() < 0.5 ? Math.floor(r() * 90 + 10) : ""}@${pick(MAILS)}`.toLowerCase().replace(/\s+/g, ""),
        at: new Date(start + r() * span).toISOString(),
        file: { name: `${first}_${last.replace(/\s+/g, "")}_CV.${doc ? "docx" : "pdf"}`, size: Math.round(120000 + r() * 2300000), type: doc ? "docx" : "pdf" },
      };
    });
  };

  // Each posted job gets its sample applicants once. SEEDED remembers which jobs are done,
  // so new jobs (like the past roles) get theirs without touching the others.
  const loadApplicants = () => {
    const list = (A && A.list()) || [];
    const seededVal = store.get(SEEDED);
    const seeded = new Set(Array.isArray(seededVal) ? seededVal : []);
    let changed = false;
    jobs.filter((j) => j.status !== "draft" && !seeded.has(j.id)).forEach((j) => {
      seeded.add(j.id); changed = true;
      if (list.some((p) => p.jobId === j.id && p.sample)) return;
      // Jobs saved without a count get a made-up one, kept on the job so every page agrees
      if (j.applicants == null) j.applicants = 6 + (Math.abs(hash(j.id)) % 30);
      const need = (Number(j.applicants) || 0) - list.filter((p) => p.jobId === j.id).length;
      if (need > 0) list.push(...sampleApplicants(j, need));
    });
    if (changed) { saveJobs(); store.set(SEEDED, [...seeded]); if (A) A.save(list); }
    return list;
  };
  let applicants = loadApplicants();
  const newestApplicants = () => applicants.slice().sort((a, b) => b.at.localeCompare(a.at));

  const appPager = makePager(25);
  let appJob = "";
  let appQuery = "";
  // Applied date filter: from and to, either can be left empty
  const appDate = { from: "", to: "" };
  const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const matchesApplied = (p) => {
    const day = localDay(p.at);
    return (!appDate.from || day >= appDate.from) && (!appDate.to || day <= appDate.to);
  };
  const appFilterCount = () => (appDate.from || appDate.to ? 1 : 0);
  const renderAppFilters = () => {
    $("#app-from").value = appDate.from; $("#app-to").value = appDate.to;
    const max = localDay(new Date().toISOString());
    $("#app-from").max = appDate.to || max; $("#app-to").max = max; $("#app-to").min = appDate.from;
    const n = appFilterCount();
    const count = $("#app-filter-count");
    count.hidden = !n; count.textContent = n;
    $("#app-filter-btn").classList.toggle("is-active", n > 0);
    $("#app-filter-btn").setAttribute("aria-label", n ? `Filters, ${n} on` : "Filters");
    $("#app-flt-clear").disabled = !n;
  };
  const fmtSize = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  const extOf = (name) => (name.split(".").pop() || "").toUpperCase();
  const jobTitleOf = (p) => (jobs.find((j) => j.id === p.jobId) || {}).title || p.jobTitle;

  // The job picker lists every job that's been posted (open or closed), as on the Jobs page
  const renderApplicantJobs = () => {
    const counts = {};
    applicants.forEach((p) => { counts[p.jobId] = (counts[p.jobId] || 0) + 1; });
    const posted = jobs.filter((j) => j.status !== "draft").sort((a, b) => a.title.localeCompare(b.title));
    const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map((j) =>
      `<option value="${esc(j.id)}">${esc(j.title)} (${counts[j.id] || 0})</option>`).join("")}</optgroup>` : "";
    $("#app-job").innerHTML = `<option value="">All jobs (${applicants.length})</option>` +
      group("Open", posted.filter((j) => j.status === "open")) + group("Closed", posted.filter((j) => j.status === "closed"));
    $("#app-job").value = posted.some((j) => j.id === appJob) ? appJob : "";
    if (!$("#app-job").value) appJob = "";
  };

  const renderApplicants = () => {
    renderApplicantJobs(); renderAppFilters();
    const q = appQuery.trim().toLowerCase();
    const shown = newestApplicants()
      .filter((p) => !appJob || p.jobId === appJob)
      .filter(matchesApplied)
      .filter((p) => !q || `${p.first} ${p.last} ${p.email}`.toLowerCase().includes(q));
    const list = $("#applicant-list");

    if (!shown.length) {
      const filtered = appFilterCount() > 0;
      const what = q && filtered ? "your search and filters" : q ? "your search" : "these filters";
      list.innerHTML = q || filtered ? `
        <div class="empty">
          ${ICON.people}
          <h3>No applicants match ${what}</h3>
          <p>Try ${q ? "a different name or email" : "a different date"}, or clear ${q && filtered ? "them" : q ? "the search" : "the filters"}.</p>
          <button class="btn btn--line" type="button" data-act="clear-app-search">Clear ${q && filtered ? "search and filters" : q ? "search" : "filters"}</button>
        </div>` : `
        <div class="empty">
          ${ICON.people}
          <h3>No applicants yet</h3>
          <p>When someone applies for a job on your careers page, they'll show here with their CV.</p>
        </div>`;
      return;
    }

    const page = appPager.slice(shown, JSON.stringify([appJob, q, appDate]));
    list.innerHTML = `
      <div class="list__head" aria-hidden="true">
        <span>Job</span><span>Name</span><span class="col-email">Email</span><span class="col-applied">Applied</span><span>CV</span>
      </div>
      ${page.map((p) => `
        <div class="list__row" data-id="${esc(p.id)}">
          <div class="cell-muted cell-job" title="${esc(jobTitleOf(p))}">${esc(jobTitleOf(p))}</div>
          <div class="cell-person">
            <span class="avatar" style="--av:${avColor(p.email)}" aria-hidden="true">${esc(initials(`${p.first} ${p.last}`))}</span>
            <strong class="cell-name">${esc(p.first)} ${esc(p.last)}</strong>
          </div>
          <div class="cell-muted col-email"><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></div>
          <div class="cell-muted col-applied">${fmtDate(p.at.slice(0, 10))}</div>
          <div>
            <button class="cv-file" type="button" data-act="cv" title="${esc(p.file.name)}, ${fmtSize(p.file.size)}" aria-label="Download ${esc(p.first)} ${esc(p.last)}'s CV, ${esc(p.file.name)}, ${fmtSize(p.file.size)}">
              <span class="cv-file__name" aria-hidden="true"><span class="cv-file__stem">${esc(p.file.name.replace(/\.[^.]+$/, ""))}</span><span class="cv-file__ext">.${esc(extOf(p.file.name).toLowerCase())}</span></span>
              <span class="cv-file__dl" aria-hidden="true">${ICON.download}</span>
            </button>
          </div>
        </div>`).join("")}
      ${pagerHtml(shown.length, appPager.page, appPager.size, "Applicants")}`;
  };

  const downloadCv = async (p) => {
    let blob = null;
    if (!p.sample && A) { try { blob = await A.getFile(p.id); } catch (e) { blob = null; } }
    if (!blob) {
      if (!p.sample) { toast("This CV isn't saved in this browser"); return; }
      blob = A.placeholderPdf([`${p.first} ${p.last}`, p.email, `Applied for ${jobTitleOf(p)}`, "Sample CV for the GSS prototype"]);
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = p.sample ? p.file.name.replace(/\.docx$/, ".pdf") : p.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  $("#app-job").addEventListener("change", (e) => {
    appJob = e.target.value;
    history.replaceState(null, "", appJob ? `#applicants/${encodeURIComponent(appJob)}` : "#applicants");
    renderApplicants();
  });
  const appFilterBtn = $("#app-filter-btn");
  const appFilterPanel = $("#app-filters");
  appFilterBtn.addEventListener("click", () => {
    const open = appFilterPanel.hidden;
    appFilterPanel.hidden = !open;
    appFilterBtn.setAttribute("aria-expanded", String(open));
    if (open) $("#app-from").focus();
  });
  appFilterPanel.addEventListener("change", (e) => {
    if (e.target.id === "app-from") appDate.from = e.target.value;
    if (e.target.id === "app-to") appDate.to = e.target.value;
    renderApplicants();
  });
  $("#app-flt-clear").addEventListener("click", () => {
    Object.assign(appDate, { from: "", to: "" }); renderApplicants(); $("#app-from").focus();
  });
  $("#app-search").addEventListener("input", (e) => { appQuery = e.target.value; renderApplicants(); });
  $("#applicant-list").addEventListener("click", (e) => {
    const actEl = e.target.closest("[data-act]");
    if (!actEl) return;
    if (actEl.dataset.act === "clear-app-search") { appQuery = ""; $("#app-search").value = ""; Object.assign(appDate, { from: "", to: "" }); renderApplicants(); $("#app-search").focus(); return; }
    if (actEl.dataset.act === "page") { appPager.go(Number(actEl.dataset.page)); renderApplicants(); afterPageChange($("#applicant-list")); return; }
    if (actEl.dataset.act === "cv") {
      const p = applicants.find((x) => x.id === actEl.closest(".list__row").dataset.id);
      if (p) downloadCv(p);
    }
  });

  /* ---------- Dialog closing ---------- */
  [$("#config-modal"), $("#config-delete-modal"), $("#reset-modal")].forEach((d) => {
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.closest("[data-close]")) d.close();
    });
  });

  /* ==========================================================================
     System configuration
     ========================================================================== */
  const CONFIG_ITEMS = [
    {
      id: "categories", key: "categories", jobField: "category",
      name: "Job categories", one: "category",
      desc: "Group your jobs. Candidates see the category on every job and can filter by it.",
      placeholder: "For example, Healthcare",
      icon: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
    },
    {
      id: "work-types", key: "workTypes", jobField: "type",
      name: "Work types", one: "work type",
      desc: "How someone is employed in the role, like full-time or contract.",
      placeholder: "For example, Project-based",
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>',
    },
    {
      id: "locations", key: "locations", jobField: "location",
      name: "Locations", one: "location",
      desc: "Where someone works in the role. Candidates see it on every job.",
      placeholder: "",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    },
  ];
  let config = window.GSS_loadConfig ? window.GSS_loadConfig() : { categories: [], workTypes: [], locations: [] };
  let settingsItem = CONFIG_ITEMS[0].id;
  const saveConfig = () => store.set(KEYS.config, config);
  const canEditSettings = () => ["owner", "admin"].includes(me().role);
  // Locations are { country, region, city }; every other list holds plain names
  const isPlaceItem = (item) => item.key === "locations";
  const labelOf = (item, v) => (isPlaceItem(item) ? window.GSS_locationLabel(v) : v);
  const usage = (item, value) => jobs.filter((j) => j[item.jobField] === labelOf(item, value)).length;
  const countOf = (n, one) => `${n} ${n === 1 ? one : one.endsWith("y") ? `${one.slice(0, -1)}ies` : `${one}s`}`;
  const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  const IC = {
    pencil: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4"/></svg>',
    trash: ICON.trash,
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  };

  /* Settings has two groups in its side nav: System configuration (the job
     form's lists) and User management (who can sign in, and their role). */
  const USERS = {
    id: "users", name: "Users",
    icon: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.8a3 3 0 0 1 0 5.4M17.5 14.2A5.5 5.5 0 0 1 20.5 19"/></svg>',
  };
  const navLink = (id, icon, name, meta) => `
      <a href="#settings/${id}" class="settings__link" ${id === settingsItem ? 'aria-current="page"' : ""}>
        <span class="settings__icon" aria-hidden="true">${icon}</span>
        <span class="settings__text"><strong>${name}</strong><span>${meta}</span></span>
      </a>`;
  const usersMeta = () => {
    const invited = team.filter((p) => p.status === "invited").length;
    return `${plural(team.length, "user")}${invited ? `, ${invited} invited` : ""}`;
  };

  const renderSettings = () => {
    const editable = canEditSettings();
    $("#settings-nav").innerHTML = `
      <div class="settings__group" role="group" aria-labelledby="settings-g-config">
        <p class="settings__label" id="settings-g-config">System configuration</p>
        ${CONFIG_ITEMS.map((c) => navLink(c.id, c.icon, c.name, countOf(config[c.key].length, c.one))).join("")}
      </div>
      <div class="settings__group" role="group" aria-labelledby="settings-g-users">
        <p class="settings__label" id="settings-g-users">User management</p>
        ${navLink(USERS.id, USERS.icon, USERS.name, usersMeta())}
      </div>`;

    if (settingsItem === USERS.id) { if (profileId) renderProfile(); else renderUsers(editable); return; }
    const item = CONFIG_ITEMS.find((c) => c.id === settingsItem);
    const values = config[item.key];
    $("#settings-panel").innerHTML = `
      <div class="settings__head">
        <div>
          <h2>${item.name}</h2>
          <p>${item.desc}</p>
        </div>
        ${editable ? `<button class="btn btn--navy" type="button" data-act="add">${IC.plus}Add ${item.one}</button>` : ""}
      </div>
      ${editable ? "" : `
      <p class="settings__readonly">Only owners and admins can change these.</p>`}
      ${values.length ? `
      <ol class="config-list" id="config-list">
        ${values.map((v, i) => {
          const used = usage(item, v);
          const label = labelOf(item, v);
          return `
          <li class="config-row" data-i="${i}">
            ${isPlaceItem(item) ? `
            <span class="config-row__place">
              <span class="config-row__name">${esc(v.city)}</span>
              <span class="config-row__meta">${esc(v.region)}, ${esc(v.country)}</span>
            </span>` : `
            <span class="config-row__name">${esc(v)}</span>`}
            ${editable ? `
            <span class="config-row__actions">
              <button class="icon-btn" type="button" data-act="rename" aria-label="Edit ${esc(label)}" title="Edit">${IC.pencil}</button>
              <button class="icon-btn icon-btn--danger" type="button" data-act="delete" aria-label="Delete ${esc(label)}"
                ${used ? `aria-disabled="true" title="Used by ${plural(used, "job")}. Move ${used === 1 ? "it" : "them"} to another ${item.one} first."` : ""}>${IC.trash}</button>
            </span>` : ""}
          </li>`;
        }).join("")}
      </ol>` : `
      <div class="empty empty--small">
        <h3>No ${item.name.toLowerCase()} yet</h3>
        <p>${editable ? `Add your first ${item.one}. It'll show up in the job form straight away.` : `Owners and admins can add ${item.name.toLowerCase()}.`}</p>
      </div>`}`;
  };

  /* Add and edit happen in one modal. editing is the row index, or null to add. */
  const cModal = $("#config-modal");
  const cForm = $("#config-form");
  const cInput = $("#config-name");
  let editing = null;
  const setConfigError = (msg) => {
    cInput.setAttribute("aria-invalid", msg ? "true" : "false");
    $("#config-name-error").textContent = msg;
    ["country", "region", "city"].forEach((k) => setPlaceError(k, ""));
  };
  const openConfigModal = (item, i = null) => {
    editing = i;
    const cap = item.one[0].toUpperCase() + item.one.slice(1);
    const value = i === null ? "" : config[item.key][i];
    const used = i === null ? 0 : usage(item, value);
    $("#config-modal-title").textContent = i === null ? `Add ${item.one}` : `Edit ${item.one}`;
    $("#config-modal-sub").textContent = i === null
      ? "It'll show up in the job form straight away."
      : `Renaming changes it everywhere it's shown, including on your careers page.`;
    $("#config-submit").textContent = i === null ? `Add ${item.one}` : "Save changes";
    const place = isPlaceItem(item);
    $("#config-name-field").hidden = place;
    $("#config-place").hidden = !place;
    const note = place ? $("#config-place-note") : $("#config-name-note");
    note.hidden = !used;
    note.textContent = used ? `${plural(used, "job")} will update to the new ${place ? "location" : "name"}.` : "";
    setConfigError("");
    if (place) {
      if (i === null) $("#config-modal-sub").textContent = "Pick the country, then its region, then the city.";
      setPlace(value || {});
      cModal.showModal();
      pCountry.focus();
      return;
    }
    cInput.value = value;
    cInput.placeholder = item.placeholder;
    $('label[for="config-name"]').textContent = `${cap} name`;
    cModal.showModal();
    cInput.focus(); cInput.select();
  };
  cInput.addEventListener("input", () => setConfigError(""));

  /* ---------- Location: country → region → city ----------
     Each list is fed by the choice before it, so a city always belongs to
     the region shown, and the region to the country. */
  const GEO = window.GSS_GEO || [];
  const pCountry = $("#config-country");
  const pRegion = $("#config-region");
  const pCity = $("#config-city");
  const PLACE_SELECTS = { country: pCountry, region: pRegion, city: pCity };
  const setPlaceError = (k, msg) => {
    PLACE_SELECTS[k].setAttribute("aria-invalid", msg ? "true" : "false");
    $(`#config-${k}-error`).textContent = msg;
  };
  const countryOf = () => GEO.find((c) => c.name === pCountry.value);
  const regionOf = () => (countryOf()?.regions || []).find((r) => r.name === pRegion.value);
  const options = (prompt, names, current) =>
    `<option value="">${prompt}</option>` +
    names.map((n) => `<option${n === current ? " selected" : ""}>${esc(n)}</option>`).join("");
  // Fill one list and say why it's empty when the one before isn't chosen yet
  const fillPlace = (select, hintId, parent, names, current, hint) => {
    select.innerHTML = options(parent ? `Select ${select.id.replace("config-", "")}` : "—", names, current);
    select.disabled = !parent;
    $(hintId).hidden = !!parent;
    $(hintId).textContent = hint;
  };
  const fillRegions = (current = "") => {
    const c = countryOf();
    fillPlace(pRegion, "#config-region-hint", c, c ? c.regions.map((r) => r.name) : [], current, "Choose a country first.");
  };
  const fillCities = (current = "") => {
    const r = regionOf();
    fillPlace(pCity, "#config-city-hint", r, r ? r.cities.map((x) => x.name) : [], current,
      countryOf() ? "Choose a region first." : "Choose a country and region first.");
  };
  function setPlace(v) {
    pCountry.innerHTML = options("Select country", GEO.map((c) => c.name), v.country);
    fillRegions(v.region);
    fillCities(v.city);
  }
  pCountry.addEventListener("change", () => { setPlaceError("country", ""); fillRegions(); fillCities(); });
  pRegion.addEventListener("change", () => { setPlaceError("region", ""); fillCities(); });
  pCity.addEventListener("change", () => setPlaceError("city", ""));

  const dModal = $("#config-delete-modal");
  let deleting = null;
  const openDeleteModal = (item, i) => {
    deleting = i;
    const value = labelOf(item, config[item.key][i]);
    $("#config-delete-title").textContent = `Delete ${item.one}?`;
    $("#config-delete-sub").textContent = `"${value}" will be removed from the job form. No jobs use it, so nothing else changes.`;
    $("#config-delete-submit").textContent = `Delete ${item.one}`;
    dModal.showModal();
    $("#config-delete-submit").focus();
  };
  $("#config-delete-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const item = CONFIG_ITEMS.find((c) => c.id === settingsItem);
    const list = config[item.key];
    const i = deleting;
    const value = list[i];
    dModal.close();
    if (value === undefined) return;
    list.splice(i, 1);
    saveConfig(); renderSettings();
    toast(`${labelOf(item, value)} deleted`, () => { list.splice(i, 0, value); saveConfig(); renderSettings(); });
  });

  const validateValue = (item, value, ignoreIndex = -1) => {
    if (!value.trim()) return `Enter a ${item.one} name.`;
    if (value.trim().length > 60) return "Keep it under 60 characters.";
    if (config[item.key].some((v, i) => i !== ignoreIndex && sameText(v, value))) return `"${value.trim()}" is already in the list.`;
    return "";
  };

  cForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const item = CONFIG_ITEMS.find((c) => c.id === settingsItem);
    const ignore = editing === null ? -1 : editing;
    let next;
    if (isPlaceItem(item)) {
      next = { country: pCountry.value, region: pRegion.value, city: pCity.value };
      // Only the first gap is flagged: the lists after it are still locked
      const missing = ["country", "region", "city"].find((k) => !next[k]);
      if (missing) { setPlaceError(missing, `Select a ${missing}.`); PLACE_SELECTS[missing].focus(); return; }
      const dupe = config.locations.some((l, k) => k !== ignore && l.country === next.country && l.region === next.region && l.city === next.city);
      if (dupe) { setPlaceError("city", `${next.city} is already in the list.`); pCity.focus(); return; }
    } else {
      next = cInput.value.trim();
      const err = validateValue(item, next, ignore);
      if (err) { setConfigError(err); cInput.focus(); return; }
    }
    const nextLabel = labelOf(item, next);
    if (editing === null) {
      config[item.key].push(next);
      saveConfig(); cModal.close(); renderSettings();
      toast(`${nextLabel} added`);
      return;
    }
    const i = editing;
    const old = config[item.key][i];
    const oldName = labelOf(item, old);
    cModal.close();
    if (JSON.stringify(next) === JSON.stringify(old)) return;
    const affected = jobs.filter((j) => j[item.jobField] === oldName);
    config[item.key][i] = next;
    affected.forEach((j) => { j[item.jobField] = nextLabel; });
    saveConfig(); saveJobs(); renderSettings(); renderJobs();
    toast(`${isPlaceItem(item) ? "Changed" : "Renamed"} to ${nextLabel}${affected.length ? ` and updated ${plural(affected.length, "job")}` : ""}`, () => {
      config[item.key][i] = old;
      affected.forEach((j) => { j[item.jobField] = oldName; });
      saveConfig(); saveJobs(); renderSettings(); renderJobs();
    });
  });

  /* ---------- User management ----------
     A table of everyone with access: name and email, birthday, company
     position, role and status. Add and Edit share one modal. */
  const owners = () => team.filter((p) => p.role === "owner").length;
  const aRole = (id) => `${/^[aeiou]/i.test(roleName(id)) ? "an" : "a"} ${roleName(id).toLowerCase()}`;
  let userQuery = "";

  function renderUsers(editable) {
    $("#settings-panel").innerHTML = `
      <div class="settings__head">
        <div>
          <h2>User management</h2>
          <p>Manage your team members and what their role lets them do.</p>
        </div>
      </div>
      ${editable ? "" : `
      <p class="settings__readonly">Only owners and admins can add or edit users.</p>`}
      <div class="users-bar">
        <h3>All users <span class="num" id="user-count">(${team.length})</span></h3>
        <div class="users-bar__end">
          <label class="search">
            <span class="sr-only">Search users</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>
            <input class="input" type="search" id="user-search" placeholder="Search by name, email or position" value="${esc(userQuery)}">
          </label>
          ${editable ? `<a class="btn btn--navy" href="#settings/users/new">${IC.plus}Add user</a>` : ""}
        </div>
      </div>
      <div class="user-table" id="user-table" role="table" aria-label="Users"></div>`;
    renderUserRows(editable);
  }

  function renderUserRows(editable = canEditSettings()) {
    const q = userQuery.trim().toLowerCase();
    const shown = team.filter((p) => !q || [p.name, p.email, p.position, roleName(p.role)].some((v) => (v || "").toLowerCase().includes(q)));
    $("#user-count").textContent = q ? `(${shown.length} of ${team.length})` : `(${team.length})`;
    $("#user-table").innerHTML = `
      <div class="user-table__head" role="row">
        <span role="columnheader">Name</span>
        <span role="columnheader" class="col-birthday">Birthday</span>
        <span role="columnheader">Company position</span>
        <span role="columnheader">Role</span>
        <span role="columnheader">Status</span>
        <span role="columnheader"><span class="sr-only">Actions</span></span>
      </div>
      ${shown.length ? shown.map((p) => {
        const isMe = p.email === session.email;
        return `
        <div class="user-row${p._new ? " is-new" : ""}" role="row" data-id="${esc(p.id)}">
          <div class="cell-person" role="cell">
            <span class="avatar" style="--av:${avColor(p.email)}" aria-hidden="true">${esc(initials(p.name))}</span>
            <div class="cell-title"><strong>${esc(p.name)}${isMe ? ' <span class="user-row__you">(you)</span>' : ""}</strong><span>${esc(p.email)}</span></div>
          </div>
          <div class="cell-muted col-birthday num" role="cell">${p.birthday ? fmtDate(p.birthday) : "—"}</div>
          <div class="user-row__position" role="cell"><span class="user-row__label">Position</span>${esc(p.position || "—")}</div>
          <div class="user-row__role" role="cell"><span class="user-row__label">Role</span>${esc(roleName(p.role))}</div>
          <div role="cell"><span class="status status--${p.status}" title="${esc(p.seen)}">${p.status === "active" ? "Active" : "Invited"}</span></div>
          <div class="user-row__act" role="cell">
            ${editable || isMe ? `<a class="btn btn--quiet user-row__edit" href="#settings/users/${encodeURIComponent(p.id)}" aria-label="Edit ${esc(p.name)}">${IC.pencil}Edit</a>` : ""}
          </div>
        </div>`;
      }).join("") : `
        <div class="empty empty--small">
          <h3>No users match "${esc(userQuery.trim())}"</h3>
          <p>Try a name, an email or a position.</p>
        </div>`}`;
    team.forEach((p) => delete p._new);
  }

  /* ---------- User profile: one page for adding someone and editing them ---------- */
  let profileId = "";
  const branches = () => config.locations.map((l) => window.GSS_locationLabel(l));
  const req = '<span class="req" aria-hidden="true">*</span>';
  const pField = (id, label, control, wide = "") => `
    <div class="field${wide}">
      <label for="user-${id}">${label} ${req}</label>
      ${control}
      <p class="field__error" id="user-${id}-error" role="alert"></p>
    </div>`;
  const pInput = (id, value, attrs) => `<input class="input" id="user-${id}" name="${id}" value="${esc(value)}" required aria-describedby="user-${id}-error" ${attrs}>`;

  function renderProfile() {
    const p = profileId === "new" ? null : team.find((x) => x.id === profileId);
    const isMe = p && p.email === session.email;
    const canEdit = canEditSettings();
    const lastOwner = p && p.role === "owner" && owners() === 1;
    const locked = !canEdit && !isMe;
    const roleLock = isMe ? "You can't change your own role." : lastOwner ? "There needs to be at least one owner." : !canEdit ? "Only owners and admins can change roles." : "";
    // Owners are only made by promoting someone who's already here
    const roles = p ? ROLES : ROLES.filter((r) => r.id !== "owner");
    const role = p ? p.role : "";
    const bl = branches();
    const branchOpts = p && p.branch && !bl.includes(p.branch) ? [...bl, p.branch] : bl;
    const dis = locked ? "disabled" : "";
    $("#settings-panel").innerHTML = `
      <form id="user-form" class="profile" novalidate autocomplete="off">
        <a class="profile__back" href="#settings/users"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 4-4 4 4 4"/></svg>All users</a>
        <div class="settings__head profile__head">
          <div>
            <h2>${p ? "User profile" : "Add user"}</h2>
            <p>${p
              ? `${p.status === "invited" ? `<span class="status status--invited">Invited</span> ${esc(p.seen)}.` : `<span class="status status--active">Active</span> Last seen ${esc(p.seen.toLowerCase())}.`}`
              : "We'll email them a link to set their password and sign in."}</p>
          </div>
          <div class="profile__actions">
            <a class="btn btn--line" href="#settings/users">Cancel</a>
            ${locked ? "" : `<button class="btn btn--navy" type="submit">${p ? "Save" : "Add user"}</button>`}
          </div>
        </div>
        ${locked ? `<p class="settings__readonly">Only owners and admins can edit other users.</p>` : ""}

        <div class="profile__card">
          <p class="profile__req">Fields marked ${req} are required.</p>
          <div class="profile__grid">
            ${pField("first", "First name", pInput("first", p ? p.firstName : "", `maxlength="40" placeholder="Enter first name" autocomplete="off" ${dis}`))}
            ${pField("last", "Last name", pInput("last", p ? p.lastName : "", `maxlength="40" placeholder="Enter last name" autocomplete="off" ${dis}`))}
          </div>
          <hr class="profile__rule">
          <div class="profile__grid">
            ${pField("email", "Email", pInput("email", p ? p.email : "", `type="email" maxlength="120" placeholder="Enter email" ${isMe ? "readonly" : ""} ${dis}`))}
            ${pField("birthday", "Birthday", pInput("birthday", p ? p.birthday : "", `type="date" max="${today()}" ${dis}`))}
            ${pField("position", "Company position", pInput("position", p ? p.position : "", `maxlength="60" placeholder="Enter company position" ${dis}`))}
            <div class="field">
              <label for="user-role">Role ${req}</label>
              <select class="select" id="user-role" name="role" required aria-describedby="user-role-error user-role-hint" ${roleLock ? "disabled" : ""}>
                <option value="">Select role</option>
                ${roles.map((r) => `<option value="${r.id}" ${r.id === role ? "selected" : ""}>${r.name}</option>`).join("")}
              </select>
              <p class="field__hint" id="user-role-hint">${roleLock || (ROLES.find((r) => r.id === role) || {}).desc || ""}</p>
              <p class="field__error" id="user-role-error" role="alert"></p>
            </div>
            <div class="field">
              <label for="user-branch">Branch ${req}</label>
              <select class="select" id="user-branch" name="branch" required aria-describedby="user-branch-error user-branch-hint" ${dis}>
                <option value="">Select branch</option>
                ${branchOpts.map((b) => `<option ${p && b === p.branch ? "selected" : ""}>${esc(b)}</option>`).join("")}
              </select>
              <p class="field__hint" id="user-branch-hint">Branches come from <a href="#settings/locations">Locations</a>.</p>
              <p class="field__error" id="user-branch-error" role="alert"></p>
            </div>
          </div>
        </div>

        ${p && !isMe && canEdit ? `
        <div class="profile__danger">
          <button type="button" class="btn btn--danger" data-act="remove" ${lastOwner ? 'disabled title="There needs to be at least one owner"' : ""}>${ICON.trash}Remove user</button>
          ${p.status === "invited"
            ? `<button type="button" class="btn btn--line" data-act="resend">${ICON.mail}Resend invite</button>`
            : `<button type="button" class="btn btn--line" data-act="reset-password">${ICON.key}Reset password</button>`}
        </div>` : ""}
      </form>`;
    const first = $("#user-first");
    if (first && !first.disabled) first.focus({ preventScroll: true });
  }

  const profileErrors = (form, p) => {
    const v = (k) => form.elements[k].value.trim();
    const next = {
      firstName: v("first"), lastName: v("last"), email: v("email").toLowerCase(),
      birthday: v("birthday"), position: v("position"), role: v("role") || (p ? p.role : ""), branch: v("branch"),
    };
    const err = (k, msg) => setFieldError(form.elements[k], msg);
    if (!next.firstName) err("first", "Enter their first name.");
    if (!next.lastName) err("last", "Enter their last name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) err("email", "Enter an email like name@company.com.");
    else if (team.some((x) => x !== p && x.email.toLowerCase() === next.email)) err("email", "Someone with this email already has access.");
    if (!next.birthday) err("birthday", "Enter their birthday.");
    else if (next.birthday > today()) err("birthday", "Birthday can't be in the future.");
    if (!next.position) err("position", "Enter their company position.");
    if (!next.role) err("role", "Choose a role.");
    if (!next.branch) err("branch", "Choose a branch.");
    return next;
  };

  $("#settings-panel").addEventListener("submit", (e) => {
    if (e.target.id !== "user-form") return;
    e.preventDefault();
    const form = e.target;
    const p = profileId === "new" ? null : team.find((x) => x.id === profileId);
    const next = profileErrors(form, p);
    const bad = form.querySelector('[aria-invalid="true"]');
    if (bad) { bad.focus(); return; }
    next.name = `${next.firstName} ${next.lastName}`;
    if (!p) {
      team.push({ id: `u${Date.now()}`, ...next, status: "invited", seen: "Invite sent just now", _new: true });
      saveTeam(); userQuery = ""; location.hash = "#settings/users";
      toast(`${next.name} added. Invite sent to ${next.email}`);
      return;
    }
    const prev = { ...p };
    const roleChanged = next.role !== p.role;
    Object.assign(p, next);
    saveTeam();
    if (p.email === session.email) renderMe();
    location.hash = "#settings/users";
    toast(roleChanged ? `${p.firstName} is now ${aRole(p.role)}` : `${p.name}'s profile saved`, () => {
      Object.assign(p, prev); saveTeam(); renderSettings(); if (p.email === session.email) renderMe();
    });
  });
  $("#settings-panel").addEventListener("change", (e) => {
    if (e.target.id === "user-role") { setFieldError(e.target, ""); $("#user-role-hint").textContent = (ROLES.find((r) => r.id === e.target.value) || {}).desc || ""; }
    if (e.target.id === "user-branch") setFieldError(e.target, "");
  });

  /* Reset password asks first, then sends the link */
  let resetBtn = null;
  $("#reset-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const p = team.find((x) => x.id === profileId);
    $("#reset-modal").close();
    if (!p) return;
    if (resetBtn && resetBtn.isConnected) { resetBtn.disabled = true; resetBtn.innerHTML = `${ICON.check}Reset link sent`; }
    toast(`Password reset link sent to ${p.email}`);
  });

  $("#settings-panel").addEventListener("input", (e) => {
    if (e.target.id === "user-search") { userQuery = e.target.value; renderUserRows(); return; }
    if (e.target.closest("#user-form") && e.target.getAttribute("aria-invalid") === "true") setFieldError(e.target, "");
  });
  const usersClick = (e) => {
    const act = e.target.closest("[data-act]");
    const p = team.find((x) => x.id === profileId);
    if (!act || !p) return;
    if (act.dataset.act === "resend") { p.seen = "Invite sent just now"; saveTeam(); renderSettings(); toast(`Invite sent again to ${p.email}`); }
    if (act.dataset.act === "reset-password") {
      resetBtn = act;
      $("#reset-sub").innerHTML = `We'll send a password reset link to <strong>${esc(p.email)}</strong>. Their current password keeps working until they use it.`;
      $("#reset-modal").showModal();
      $("#reset-submit").focus();
    }
    if (act.dataset.act === "remove") {
      const idx = team.indexOf(p);
      team.splice(idx, 1); saveTeam(); location.hash = "#settings/users";
      toast(`${p.name} removed`, () => { team.splice(idx, 0, p); saveTeam(); renderSettings(); });
    }
  };

  $("#settings-panel").addEventListener("click", (e) => {
    if (settingsItem === USERS.id) { usersClick(e); return; }
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const item = CONFIG_ITEMS.find((c) => c.id === settingsItem);
    const list = config[item.key];
    const row = btn.closest(".config-row");
    const i = row ? Number(row.dataset.i) : -1;
    const act = btn.dataset.act;

    if (act === "add") { openConfigModal(item); return; }
    if (act === "rename") { openConfigModal(item, i); return; }
    if (act === "delete") {
      const value = list[i];
      const used = usage(item, value);
      if (used) {
        toast(`${labelOf(item, value)} is used by ${plural(used, "job")}. Move ${used === 1 ? "it" : "them"} to another ${item.one} first.`);
        return;
      }
      openDeleteModal(item, i);
    }
  });

  /* ---------- Go ---------- */
  const renderAll = () => { renderMe(); renderJobs(); renderApplicants(); renderSettings(); };
  renderAll();
  route();

  // Confirmation passed from the job form page
  try {
    const msg = sessionStorage.getItem("gss-admin-flash");
    if (msg) { sessionStorage.removeItem("gss-admin-flash"); toast(msg); }
  } catch (e) { /* ignore */ }
})();
