// ==========================================================
// app.js: starts the app and handles moving between pages.
//
// All the pages already exist in index.html. We show one and
// hide the rest, so the browser never has to load a new page.
// ==========================================================

// index.html adds "?v=1.4" to each file name. A new number tells browsers
// to fetch the new files instead of using their saved copies. This reads
// the number back, so the Backup page can show it.
const APP_VERSION = new URL(document.currentScript.src).searchParams.get("v");

const pages = document.querySelectorAll(".page");
const navLinks = document.querySelectorAll(".nav-link");

// Shows the page named in the web address. For example, an
// address ending in "#tasks" shows the section with id="tasks".
function showCurrentPage() {
  let pageName = window.location.hash.replace("#", "");

  // If the address has no page name, or one we don't know, use the dashboard.
  const pageExists = Array.from(pages).some((page) => page.id === pageName);
  if (!pageExists) {
    pageName = "dashboard";
  }

  pages.forEach((page) => {
    page.hidden = page.id !== pageName;
  });

  // Highlight the matching menu link. aria-current also tells
  // screen readers which page is open.
  navLinks.forEach((link) => {
    if (link.getAttribute("href") === "#" + pageName) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  window.scrollTo(0, 0);
}

// Writes today's date at the top of the dashboard.
function showTodaysDate() {
  const dateElement = document.getElementById("today-date");
  dateElement.textContent = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

// Loads the saved garden and draws it on the screen.
function openSavedGarden() {
  const garden = loadGarden();
  plants = garden.plants;
  harvests = garden.harvests;
  tasks = garden.tasks;
  notes = garden.notes;
  plans = garden.plans;
  renderGarden();
}

// Redraws everything that depends on your data.
function renderGarden() {
  renderPlants();
  renderTasks();
  renderNotes();
  renderPlans();
  renderBackup();
}

// Call this after every change. The success message appears only if the
// save really worked. If it didn't, storage.js shows a warning instead.
// Leave the message out for tiny changes, such as moving a bed.
function updateGarden(successMessage) {
  renderGarden();
  if (saveGarden() && successMessage) {
    showMessage(successMessage);
  }
}

// Clicking a menu link changes the "#" part of the address.
// The browser announces that change, and we respond to it here.
window.addEventListener("hashchange", showCurrentPage);

// Any button marked data-close-dialog closes the pop-up it sits in.
document.addEventListener("click", (event) => {
  const closeButton = event.target.closest("[data-close-dialog]");
  if (closeButton) {
    closeButton.closest("dialog").close();
  }
});

// If the app is open in two tabs, a change in one also updates the other.
// Otherwise the older tab could save over your newer changes.
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY) {
    // Close pop-ups first: their plant may have changed or been deleted.
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    openSavedGarden();
  }
});

// The Back button can bring back an old copy of this page. The weather app
// may have added a task since, so load the garden again.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    openSavedGarden();
  }
});

// If the app was left open overnight, dates like "Due today" are out of
// date. Coming back to the tab refreshes them.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    showTodaysDate();
    renderGarden();
  }
});

// Run once when the app first opens.
document.getElementById("app-version").textContent = `Version ${APP_VERSION}`;
showTodaysDate();
openSavedGarden();
showCurrentPage();
