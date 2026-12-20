// Quote-brief links: a reserved-cluster requirement encoded in a URL that opens
// the /clusters/ request form prefilled. An agent builds the link and hands it
// to the human buyer, who adds contact details and submits. Pure functions, no
// network or DOM, shared by the MCP Worker (build) and the form (parse).
//
// The link never carries contact details: buildBriefUrl refuses text that looks
// like an email address or phone number, and parseBriefParams drops it.

export const BRIEF_BASE_URL = "https://omegagradient.com/clusters/";
export const BRIEF_ANCHOR = "request";

// Must match the <option> values of #clusterRequestForm in clusters/index.html.
export const GPU_MODELS = ["H100", "H200", "B200", "B300", "GB200 NVL72", "GB300 NVL72"];
export const FLEXIBLE_GPU = "Flexible / advise";
export const TERM_BANDS = ["Days / scheduled block", "1–3 months", "3–12 months", "1–3 years", "3+ years", "Flexible / advise"];
export const WORKLOADS = {
  pretraining: "Pre-training",
  finetuning: "Post-training / fine-tuning",
  inference: "Inference / reasoning",
  hpc: "HPC / scientific computing",
  mixed: "Mixed"
};
// Must match the "How did you find us?" option values on the form.
export const ASSISTANTS = ["chatgpt", "claude", "perplexity", "other"];

export const LIMITS = { gpuCount: 1_000_000, termMonths: 120, region: 160, start: 160, notes: 1200, url: 4000 };

const GPU_ALIASES = new Map([
  ["GB200", "GB200 NVL72"], ["GB300", "GB300 NVL72"],
  ["GB200NVL72", "GB200 NVL72"], ["GB300NVL72", "GB300 NVL72"],
  ["GB200 NVL72", "GB200 NVL72"], ["GB300 NVL72", "GB300 NVL72"]
]);

const clean = (value, max) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function normalizeGpuModel(value) {
  const text = clean(value, 60).toUpperCase().replace(/^NVIDIA\s+/, "").replace(/[-_]+/g, " ");
  if (!text) return "";
  if (["FLEXIBLE", "ANY", "ADVISE", "FLEXIBLE / ADVISE"].includes(text)) return FLEXIBLE_GPU;
  const alias = GPU_ALIASES.get(text) || GPU_ALIASES.get(text.replace(/\s+/g, ""));
  if (alias) return alias;
  return GPU_MODELS.includes(text) ? text : "";
}

// Lower bound inclusive: 3 months reads as "3–12 months", 12 as "1–3 years".
export function termBand(months) {
  const m = Number(months);
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 1) return TERM_BANDS[0];
  if (m < 3) return TERM_BANDS[1];
  if (m < 12) return TERM_BANDS[2];
  if (m < 36) return TERM_BANDS[3];
  return TERM_BANDS[4];
}

// "email", "phone" or "" for text that should not travel in a URL.
export function findContactDetails(text) {
  const value = String(text ?? "");
  if (/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i.test(value)) return "email";
  // Dates are set aside first ("2027-03 - 2027-06" is a window, not a number).
  // Quantities and prices have fewer than ten digits in one run of digits and
  // separators; a phone number has ten to fifteen.
  const undated = value.replace(/\b(?:19|20)\d{2}-\d{1,2}(?:-\d{1,2})?\b/g, " ");
  for (const candidate of undated.match(/\+?\d[\d\s().-]{7,}\d/g) || []) {
    const digits = candidate.replace(/\D/g, "").length;
    const separated = candidate.startsWith("+") || /[\s().-]/.test(candidate);
    if (separated && digits >= 10 && digits <= 15) return "phone";
  }
  return "";
}

function wholeNumber(value, name, max, issues, { min = 1 } = {}) {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  if (!Number.isInteger(n) || n < min || n > max) {
    issues.push(`${name} must be a whole number from ${min} to ${max}.`);
    return null;
  }
  return n;
}

// Returns { ok: true, url, brief, notes } or { ok: false, issues }.
// spec: { gpu_model, gpu_count, gpu_count_max, term_months, region, start, workload, notes, assistant }
export function buildBriefUrl(spec = {}, { source = "agent", medium = "mcp", campaign = "quote-brief" } = {}) {
  const issues = [];
  const notes = [];
  const brief = {};

  const requestedModel = clean(spec.gpu_model, 60);
  if (!requestedModel) issues.push(`gpu_model is required: one of ${GPU_MODELS.join(", ")}, or "flexible".`);
  else {
    const model = normalizeGpuModel(requestedModel);
    if (model) brief.gpu_model = model;
    else {
      brief.gpu_model = FLEXIBLE_GPU;
      notes.push(`"${requestedModel}" is not a reserved-cluster platform on the request form, so the GPU platform is set to "${FLEXIBLE_GPU}" and the requested model is kept in the notes.`);
    }
  }

  const count = wholeNumber(spec.gpu_count, "gpu_count", LIMITS.gpuCount, issues);
  if (count === null && !issues.some((issue) => issue.startsWith("gpu_count"))) issues.push("gpu_count is required: the number of GPUs (not nodes or racks).");
  const countMax = wholeNumber(spec.gpu_count_max, "gpu_count_max", LIMITS.gpuCount, issues);
  if (count !== null && countMax !== null && countMax < count) issues.push("gpu_count_max must be greater than or equal to gpu_count.");
  if (count !== null) brief.gpu_count = countMax !== null && countMax > count ? `${count}-${countMax}` : String(count);

  const term = wholeNumber(spec.term_months, "term_months", LIMITS.termMonths, issues, { min: 0 });
  if (term !== null) brief.term_months = term;

  for (const [key, max] of [["region", LIMITS.region], ["start", LIMITS.start]]) {
    const value = clean(spec[key], max + 1);
    if (value.length > max) issues.push(`${key} must be ${max} characters or fewer.`);
    else if (value) brief[key] = value;
  }

  if (spec.workload !== undefined && spec.workload !== null && spec.workload !== "") {
    const workload = clean(spec.workload, 40).toLowerCase();
    if (Object.hasOwn(WORKLOADS, workload)) brief.workload = workload;
    else issues.push(`workload must be one of ${Object.keys(WORKLOADS).join(", ")}.`);
  }

  if (spec.assistant !== undefined && spec.assistant !== null && spec.assistant !== "") {
    const assistant = clean(spec.assistant, 40).toLowerCase();
    if (ASSISTANTS.includes(assistant)) brief.via = assistant;
    else issues.push(`assistant must be one of ${ASSISTANTS.join(", ")}.`);
  }

  let text = clean(spec.notes, LIMITS.notes + 1);
  if (text.length > LIMITS.notes) issues.push(`notes must be ${LIMITS.notes} characters or fewer.`);
  if (requestedModel && brief.gpu_model === FLEXIBLE_GPU && normalizeGpuModel(requestedModel) !== FLEXIBLE_GPU) {
    text = `Requested GPU: ${requestedModel}.${text ? ` ${text}` : ""}`.slice(0, LIMITS.notes);
  }
  if (text) brief.notes = text;

  for (const key of ["region", "start", "notes"]) {
    const kind = findContactDetails(brief[key]);
    if (kind) issues.push(`${key} looks like it contains ${kind === "email" ? "an email address" : "a phone number"}. Leave contact details out: the buyer enters them on the form.`);
  }

  if (issues.length) return { ok: false, issues };

  const params = new URLSearchParams();
  for (const key of ["gpu_model", "gpu_count", "term_months", "region", "start", "workload", "notes", "via"]) {
    if (brief[key] !== undefined) params.set(key, String(brief[key]));
  }
  // The site's attribution module keeps these three as the session's source.
  params.set("utm_source", source);
  params.set("utm_medium", medium);
  params.set("utm_campaign", campaign);
  const url = `${BRIEF_BASE_URL}?${params.toString()}#${BRIEF_ANCHOR}`;
  if (url.length > LIMITS.url) return { ok: false, issues: [`The brief is too long for a link (${url.length} characters, limit ${LIMITS.url}). Shorten notes.`] };
  return { ok: true, url, brief, notes };
}

// Reads a brief from location.search. Unknown or malformed values are dropped.
export function parseBriefParams(search) {
  const params = new URLSearchParams(String(search ?? ""));
  const out = { hasBrief: false, gpu: "", gpuCount: "", term: "", termMonths: null, region: "", start: "", workload: "", notes: "", via: "" };

  out.gpu = normalizeGpuModel(params.get("gpu_model"));

  const count = clean(params.get("gpu_count"), 40).replace(/,/g, "");
  const range = /^(\d{1,7})(?:\s?[-–]\s?(\d{1,7}))?$/.exec(count);
  if (range && Number(range[1]) >= 1 && Number(range[1]) <= LIMITS.gpuCount && (!range[2] || (Number(range[2]) >= Number(range[1]) && Number(range[2]) <= LIMITS.gpuCount))) {
    out.gpuCount = range[2] && range[2] !== range[1] ? `${Number(range[1])}–${Number(range[2])}` : String(Number(range[1]));
  }

  const termRaw = clean(params.get("term_months"), 8);
  if (/^\d{1,3}$/.test(termRaw) && Number(termRaw) <= LIMITS.termMonths) {
    out.termMonths = Number(termRaw);
    out.term = termBand(out.termMonths);
  }

  const workload = clean(params.get("workload"), 40).toLowerCase();
  if (Object.hasOwn(WORKLOADS, workload)) out.workload = WORKLOADS[workload];

  const via = clean(params.get("via"), 40).toLowerCase();
  if (ASSISTANTS.includes(via)) out.via = via;

  for (const [key, field, max] of [["region", "region", LIMITS.region], ["start", "start", LIMITS.start], ["notes", "notes", LIMITS.notes]]) {
    const value = clean(params.get(key), max);
    if (value && !findContactDetails(value)) out[field] = value;
  }

  out.hasBrief = Boolean(out.gpuCount || out.termMonths !== null || out.region || out.start || out.workload || out.notes);
  return out;
}

// Text for the form's free-text box: the exact term (the select only holds a band) plus the notes.
export function briefRequirementsText(brief) {
  const lines = [];
  if (brief.termMonths !== null && brief.termMonths !== undefined) lines.push(brief.termMonths === 0 ? "Term: under one month" : `Term: ${brief.termMonths} month${brief.termMonths === 1 ? "" : "s"}`);
  if (brief.notes) lines.push(brief.notes);
  return lines.join("\n");
}
