// Prefills the reserved-cluster request form from a quote-brief link.
// Loaded as a module on /clusters/ after reserved-clusters.js. It only fills
// fields the visitor can see and edit; it never submits anything.
import { briefRequirementsText, parseBriefParams } from "./quote-brief.mjs";

const form = document.querySelector("#clusterRequestForm");
const brief = form ? parseBriefParams(window.location.search) : { hasBrief: false };

if (form && brief.hasBrief) {
  const setSelect = (name, value) => {
    const select = form.querySelector(`select[name="${name}"]`);
    if (!select || !value) return;
    if (Array.from(select.options).some((option) => option.value === value)) select.value = value;
  };
  const setText = (name, value) => {
    const field = form.querySelector(`[name="${name}"]`);
    if (field && value && !field.value) field.value = value;
  };

  setSelect("gpu", brief.gpu);
  setText("gpu-count", brief.gpuCount);
  setText("region", brief.region);
  setText("start-date", brief.start);
  setSelect("term", brief.term);
  setSelect("workload", brief.workload);
  setText("requirements", briefRequirementsText(brief));
  setSelect("discovery-source", brief.via);

  const status = document.querySelector("#clusterRequestStatus");
  if (status && !status.textContent) {
    status.textContent = "This form was prefilled from a shared brief. Check the details, add your contact details, then send.";
    status.dataset.tone = "neutral";
  }
}
