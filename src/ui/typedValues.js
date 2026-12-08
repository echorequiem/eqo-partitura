// typedValues.js — the value of a slider ("70%", "×2.00", "5 s") can be typed: a click on it turns it into a small
// number field; Enter or leaving the field sets the slider (kept within its range and step) through its own
// input / change events, so everything a drag does happens; Escape leaves the value as it was.
//
// Every <input type="range" id="X-range"> whose value is shown in <span id="X-val"> gets this.

const decimalsOf = (step) => {
  const s = String(step || "1");
  return s.includes(".") ? s.split(".")[1].length : 0;
};

function openEditor(range, span) {
  if (range.disabled || span.hidden) return;
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.className = "d-input typed-value";
  input.value = span.textContent.trim();
  input.setAttribute("aria-label", span.closest("[title]") ? span.closest("[title]").title : "");
  span.hidden = true;
  span.after(input);
  input.focus();
  input.select();
  let done = false;
  const close = (commit) => {
    if (done) return;
    done = true;
    const raw = input.value.replace(",", ".").replace(/[^\d.+-]/g, "");
    input.remove();
    span.hidden = false;
    if (!commit) return;
    const v = Number(raw);
    if (raw === "" || !Number.isFinite(v)) return;
    const min = range.min === "" ? -Infinity : Number(range.min);
    const max = range.max === "" ? Infinity : Number(range.max);
    const step = range.step === "any" || range.step === "" ? 1 : Number(range.step);
    let next = Math.min(max, Math.max(min, v));
    if (step > 0 && Number.isFinite(min)) next = min + Math.round((next - min) / step) * step;
    next = Number(next.toFixed(decimalsOf(range.step)));
    if (String(next) === String(Number(range.value))) return;
    range.value = String(next);
    range.dispatchEvent(new Event("input", { bubbles: true }));
    range.dispatchEvent(new Event("change", { bubbles: true }));
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // typed digits are not shortcuts
    if (e.key === "Enter") { e.preventDefault(); close(true); }
    else if (e.key === "Escape") { e.preventDefault(); close(false); }
  });
  input.addEventListener("blur", () => close(true));
  // the field sits inside the slider's <label>: a click in it must not move the focus to the slider
  input.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
}

/** Makes the shown value of every slider typeable. */
export function enableTypedValues(root = document) {
  for (const range of root.querySelectorAll('input[type="range"][id$="-range"]')) {
    const span = root.getElementById ? root.getElementById(range.id.replace(/-range$/, "-val")) : null;
    if (!span || span.dataset.typed) continue;
    span.dataset.typed = "1";
    const holder = span.closest("b") || span;
    holder.classList.add("typed-value-host");
    holder.setAttribute("data-i18n-title", "typeValueHint");
    holder.tabIndex = 0;
    holder.addEventListener("click", (e) => {
      e.preventDefault(); // not the label's default: focusing the slider
      e.stopPropagation();
      if (!span.hidden) openEditor(range, span);
    });
    holder.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !span.hidden) { e.preventDefault(); e.stopPropagation(); openEditor(range, span); }
    });
  }
}
