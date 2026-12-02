/* ==========================================================================
   Applications and CV files, shared by the apply form and the admin
   Application details live in localStorage. The CV files themselves go in
   IndexedDB, because localStorage is too small for a 5 MB file.
   This is a prototype: everything stays in this browser.
   ========================================================================== */
(() => {
  const KEY = "gss-admin-applicants";
  const DB = "gss-cvs";

  const list = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return Array.isArray(v) ? v : null; } catch (e) { return null; }
  };
  const save = (arr) => { try { localStorage.setItem(KEY, JSON.stringify(arr)); } catch (e) { /* private mode */ } };

  const withStore = (mode, fn) => new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("No IndexedDB")); return; }
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("files", mode);
      const req = fn(tx.objectStore("files"));
      tx.oncomplete = () => { open.result.close(); resolve(req && req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });

  const putFile = (id, file) => withStore("readwrite", (s) => s.put(file, id));
  const getFile = (id) => withStore("readonly", (s) => s.get(id));
  const clearFiles = () => withStore("readwrite", (s) => s.clear());

  // A one-page PDF standing in for a sample applicant's CV
  const placeholderPdf = (lines) => {
    const clean = (t) => String(t).replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7E]/g, "");
    const text = lines.map((l, i) => `BT /F1 ${i ? 12 : 20} Tf 72 ${720 - i * 28} Td (${clean(l)}) Tj ET`).join("\n");
    const objs = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let out = "%PDF-1.4\n";
    const offsets = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Blob([out], { type: "application/pdf" });
  };

  window.GSS_applicants = { KEY, list, save, putFile, getFile, clearFiles, placeholderPdf };
})();
