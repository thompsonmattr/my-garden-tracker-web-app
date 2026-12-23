// ==========================================================
// notes.js: the Garden Notes journal.
//
// Room to grow: planting calendars, frost dates and weather could each
// become their own file and add a panel to the Garden Notes page. They
// could also use each note's date and category, for example to show last
// year's pest notes when that month comes around again.
// ==========================================================

// To add a category, add a line here. The form and filter update themselves.
// "value" is what gets saved, so don't change the value of an existing one.
const NOTE_CATEGORIES = [
  { value: "season", label: "Seasonal observation" },
  { value: "weather", label: "Weather" },
  { value: "pests", label: "Pest problem" },
  { value: "fertilizer", label: "Fertilizer" },
  { value: "lesson", label: "Lesson learned" },
];

// Every note. app.js fills this when the app opens.
let notes = [];

let editingNoteId = null; // null means the form is adding a new note
let deletingNoteId = null;

const noteList = document.getElementById("note-list");
const noteFilter = document.getElementById("note-filter");
const noteFormDialog = document.getElementById("note-form-dialog");
const noteForm = document.getElementById("note-form");
const deleteNoteDialog = document.getElementById("delete-note-dialog");

function findNote(noteId) {
  return notes.find((note) => note.id === noteId);
}

function getCategoryLabel(categoryValue) {
  return NOTE_CATEGORIES.find((category) => category.value === categoryValue).label;
}


// ---------- Drawing the screen ----------

function renderNotes() {
  const chosenCategory = noteFilter.value; // "all", or a category value

  const visibleNotes = notes
    .filter((note) => chosenCategory === "all" || note.category === chosenCategory)
    .sort((a, b) => b.date.localeCompare(a.date)); // Newest first

  noteList.innerHTML = visibleNotes.map(createNoteCard).join("");

  // There are two kinds of empty: no notes at all, or none in this category.
  document.getElementById("notes-empty").hidden = notes.length > 0;
  document.getElementById("note-filter-row").hidden = notes.length === 0;
  document.getElementById("notes-none-match").hidden = notes.length === 0 || visibleNotes.length > 0;
}

function createNoteCard(note) {
  const id = escapeHtml(note.id);
  const label = getCategoryLabel(note.category);
  const date = formatDate(note.date);

  return `
    <article class="note-card">
      <div class="note-heading">
        <h2>${date}</h2>
        <p class="note-category">${label}</p>
      </div>
      <p class="full-notes">${escapeHtml(note.text)}</p>
      <div class="note-actions">
        <button type="button" class="button button-quiet" data-edit-note="${id}"
          aria-label="Edit ${label} note from ${date}">Edit</button>
        <button type="button" class="button button-quiet button-danger-text" data-delete-note="${id}"
          aria-label="Delete ${label} note from ${date}">Delete</button>
      </div>
    </article>`;
}


// ---------- Adding and editing ----------
// One form does both jobs, just like the plant form.

function openNoteForm(noteId = null) {
  editingNoteId = noteId;
  noteForm.reset();
  clearFormErrors(noteForm);

  const fields = noteForm.elements;
  fields.noteDate.max = getToday();

  if (noteId) {
    const note = findNote(noteId);
    fields.noteDate.value = note.date;
    fields.noteCategory.value = note.category;
    fields.noteText.value = note.text;
  } else {
    fields.noteDate.value = getToday();
    // If you are looking at one category, start the new note in it.
    if (noteFilter.value !== "all") {
      fields.noteCategory.value = noteFilter.value;
    }
  }

  document.getElementById("note-form-title").textContent = noteId ? "Edit note" : "Add a note";
  document.getElementById("note-form-submit").textContent = noteId ? "Save changes" : "Add note";
  noteFormDialog.showModal();
}

function saveNoteForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const fields = noteForm.elements;
  const noteFromForm = {
    date: fields.noteDate.value,
    category: fields.noteCategory.value,
    text: fields.noteText.value.trim(),
  };

  if (!checkNoteForm(noteFromForm)) {
    return;
  }

  // If the filter would hide this note, show all notes so you can see it.
  if (noteFilter.value !== noteFromForm.category) {
    noteFilter.value = "all";
  }

  noteFormDialog.close();

  if (editingNoteId) {
    Object.assign(findNote(editingNoteId), noteFromForm);
    updateGarden("Note updated.");
  } else {
    notes.push({ id: createId(), ...noteFromForm });
    updateGarden("Note added.");
  }
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkNoteForm(note) {
  clearFormErrors(noteForm);
  const fields = noteForm.elements;

  if (!note.date) {
    showFormError(fields.noteDate, "Choose a date.");
  } else if (note.date > getToday()) {
    showFormError(fields.noteDate, "This date is in the future. Choose today or earlier.");
  } else if (note.date < "1950-01-01") {
    showFormError(fields.noteDate, "Check the year. It looks too early.");
  }

  if (!note.text) {
    showFormError(fields.noteText, "Write something in your note.");
  }

  return !focusFirstError(noteForm);
}


// ---------- Deleting ----------

function askToDeleteNote(noteId) {
  deletingNoteId = noteId;
  const note = findNote(noteId);
  document.getElementById("delete-note-name").textContent =
    `${getCategoryLabel(note.category)}, ${formatDate(note.date)}`;
  deleteNoteDialog.showModal();
}

function deleteNote() {
  notes = notes.filter((note) => note.id !== deletingNoteId);
  deleteNoteDialog.close();
  updateGarden("Note deleted.");
}


// ---------- Connecting the buttons ----------

noteList.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (button?.dataset.editNote) openNoteForm(button.dataset.editNote);
  if (button?.dataset.deleteNote) askToDeleteNote(button.dataset.deleteNote);
});

noteForm.addEventListener("submit", saveNoteForm);
noteFilter.addEventListener("change", renderNotes);
document.getElementById("add-note").addEventListener("click", () => openNoteForm());
document.getElementById("confirm-delete-note").addEventListener("click", deleteNote);

// Fill both category menus from the list at the top of this file.
const categoryOptions = NOTE_CATEGORIES
  .map((category) => `<option value="${category.value}">${category.label}</option>`)
  .join("");
noteForm.elements.noteCategory.innerHTML = categoryOptions;
noteFilter.innerHTML = `<option value="all">All notes</option>${categoryOptions}`;
