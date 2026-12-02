/* ==========================================================================
   Apply for a job modal
   The "Apply for this job" button on a job page opens it. The mailto link
   stays as the button's href, so the page still works without JavaScript.
   This is a prototype: on send it shows a confirmation instead of uploading.
   ========================================================================== */
(() => {
  const modal = document.getElementById("apply-modal");
  if (!modal || typeof modal.showModal !== "function") return;

  const MAX_BYTES = 5 * 1024 * 1024;
  const TYPES = { pdf: "PDF", doc: "DOC", docx: "DOCX" };

  const form = document.getElementById("apply-form");
  const done = document.getElementById("apply-done");
  const doneText = document.getElementById("apply-done-text");
  const title = document.getElementById("apply-title");
  const drop = document.getElementById("a-drop");
  const input = document.getElementById("a-cv");
  const fileBox = document.getElementById("a-file");
  const f = (name) => form.elements.namedItem(name);
  const TEXT = ["first", "last", "email"];

  let job = null;
  let cv = null;

  const setError = (el, msg) => {
    el.setAttribute("aria-invalid", msg ? "true" : "false");
    document.getElementById(`${el.id}-error`).textContent = msg;
  };
  const setCvError = (msg) => {
    drop.classList.toggle("is-invalid", !!msg);
    fileBox.classList.toggle("is-invalid", !!msg);
    setError(input, msg);
  };

  const fmtSize = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  const extOf = (name) => (name.split(".").pop() || "").toLowerCase();

  const showFile = (file) => {
    cv = file;
    drop.hidden = !!file;
    fileBox.hidden = !file;
    if (!file) { input.value = ""; return; }
    document.getElementById("a-file-type").textContent = TYPES[extOf(file.name)];
    document.getElementById("a-file-name").textContent = file.name;
    document.getElementById("a-file-size").textContent = fmtSize(file.size);
  };

  const takeFile = (file) => {
    if (!file) return;
    if (!TYPES[extOf(file.name)]) {
      showFile(null);
      setCvError(`${file.name} isn't a PDF, DOC or DOCX file. Save your CV in one of those formats and try again.`);
      return;
    }
    if (file.size > MAX_BYTES) {
      showFile(null);
      setCvError(`${file.name} is ${fmtSize(file.size)}. Choose a file up to 5 MB.`);
      return;
    }
    setCvError("");
    showFile(file);
  };

  const open = (e) => {
    const btn = e.target.closest("[data-apply]");
    if (!btn) return;
    e.preventDefault();
    job = { id: btn.dataset.jobId, title: btn.dataset.jobTitle };
    title.textContent = `Apply for ${job.title}`;
    form.reset();
    TEXT.forEach((n) => setError(f(n), ""));
    setCvError("");
    showFile(null);
    form.hidden = false;
    done.hidden = true;
    modal.showModal();
    f("first").focus();
  };
  document.addEventListener("click", open);

  input.addEventListener("change", () => takeFile(input.files[0]));
  document.getElementById("a-file-remove").addEventListener("click", () => { showFile(null); input.focus(); });

  // Drag and drop onto the upload box
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("is-over")));
  drop.addEventListener("drop", (e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); });
  // A file dropped anywhere else in the modal shouldn't open in the browser
  modal.addEventListener("dragover", (e) => e.preventDefault());
  modal.addEventListener("drop", (e) => e.preventDefault());

  TEXT.forEach((n) => f(n).addEventListener("input", () => setError(f(n), "")));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const first = f("first").value.trim();
    const last = f("last").value.trim();
    const email = f("email").value.trim();
    let ok = true;
    if (!first) { setError(f("first"), "Add your first name."); ok = false; }
    if (!last) { setError(f("last"), "Add your last name."); ok = false; }
    if (!email) { setError(f("email"), "Add your email so we can reply."); ok = false; }
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError(f("email"), "Enter an email like name@example.com."); ok = false; }
    if (!cv) { if (!drop.classList.contains("is-invalid")) setCvError("Add your CV."); ok = false; }
    if (!ok) { (form.querySelector('input[aria-invalid="true"]:not([type="file"])') || input).focus(); return; }

    // Save the application and its CV for the admin's Applicants page
    const A = window.GSS_applicants;
    if (A) {
      const id = `a${Date.now().toString(36)}`;
      const all = A.list() || [];
      all.push({ id, jobId: job.id, jobTitle: job.title, first, last, email, at: new Date().toISOString(),
        file: { name: cv.name, size: cv.size, type: cv.type }, stored: true });
      A.save(all);
      A.putFile(id, cv).catch(() => {
        const rec = (A.list() || []).find((x) => x.id === id);
        if (rec) { rec.stored = false; A.save(A.list().map((x) => (x.id === id ? rec : x))); }
      });
    }

    // Count the application on the admin's copy of the job, when there is one
    try {
      const saved = JSON.parse(localStorage.getItem("gss-admin-jobs") || "null");
      const j = Array.isArray(saved) && saved.find((x) => x.id === job.id);
      if (j) { j.applicants = (Number(j.applicants) || 0) + 1; localStorage.setItem("gss-admin-jobs", JSON.stringify(saved)); }
    } catch (err) { /* private mode: skip */ }
    const count = document.getElementById("job-applicants");
    if (count) {
      const n = Number(count.dataset.count) + 1;
      count.dataset.count = n;
      count.querySelector("span").innerHTML = `<strong>${n}</strong> people have applied`;
    }

    doneText.textContent = `Thanks, ${first}. We've got your CV for ${job.title} and will reply to ${email}.`;
    form.hidden = true;
    done.hidden = false;
    done.focus();
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-apply-close]")) modal.close();
  });
})();
