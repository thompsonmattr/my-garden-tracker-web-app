// ==========================================================
// helpers.js: small tools that the other files share.
// ==========================================================


// ---------- Dates ----------
// We store dates as text like "2026-03-14" (year-month-day). That is
// what date boxes use, and it also sorts correctly.

// Turns a Date into text like "2026-03-14", using your local time.
function toDateText(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0"); // January is 0
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getToday() {
  return toDateText(new Date());
}

// Turns "2026-03-14" back into a Date. We split it up ourselves because
// new Date("2026-03-14") uses London time, which is the day before in the US.
function fromDateText(dateText) {
  const [year, month, day] = dateText.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// "2026-03-14" becomes "Mar 14, 2026".
function formatDate(dateText) {
  return fromDateText(dateText).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Counts whole days from a past date until today.
function daysSince(dateText) {
  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  const difference = fromDateText(getToday()) - fromDateText(dateText);
  // Rounding handles the 23 and 25 hour days when the clocks change.
  return Math.round(difference / millisecondsPerDay);
}


// ---------- Text ----------

// Makes typed text safe to place inside HTML. Without this, a note such
// as "soil temp <60" could be mistaken for HTML code and break the page.
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}


// ---------- IDs ----------

// Makes a unique label for each record, so two plants with the same
// name never get mixed up.
function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}


// ---------- Form errors ----------

// Each box we check has a matching error line, such as id="plantName-error".
function showFormError(field, text) {
  field.setAttribute("aria-invalid", "true");
  document.getElementById(`${field.name}-error`).textContent = text;
}

function clearFormErrors(form) {
  form.querySelectorAll("[aria-invalid]").forEach((field) => {
    field.removeAttribute("aria-invalid");
  });
  form.querySelectorAll(".field-error").forEach((errorLine) => {
    errorLine.textContent = "";
  });
}

// Moves the cursor to the first box that needs fixing.
// Returns true if it found one, or false if the form is fine.
function focusFirstError(form) {
  const firstProblem = form.querySelector("[aria-invalid]");
  if (firstProblem) {
    firstProblem.focus();
  }
  return firstProblem !== null;
}


// ---------- Success messages ----------

let messageTimer;

// Shows a short message at the bottom of the screen for a few seconds.
function showMessage(text) {
  const messageElement = document.getElementById("message");
  messageElement.textContent = text;
  messageElement.classList.add("is-visible");

  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => {
    messageElement.classList.remove("is-visible");
  }, 3500);
}
