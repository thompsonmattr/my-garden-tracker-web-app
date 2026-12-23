// ==========================================================
// tasks.js: add, complete and delete garden tasks.
//
// The same tasks appear in two places: the Tasks page shows all of
// them, and the dashboard shows the next few that need doing.
// ==========================================================

// How many tasks the dashboard shows before pointing to the Tasks page.
const DASHBOARD_TASK_LIMIT = 6;

// Every task. app.js fills this when the app opens.
let tasks = [];

let deletingTaskId = null;

const taskFormDialog = document.getElementById("task-form-dialog");
const taskForm = document.getElementById("task-form");
const deleteTaskDialog = document.getElementById("delete-task-dialog");

function findTask(taskId) {
  return tasks.find((task) => task.id === taskId);
}

function isOverdue(task) {
  return !task.completed && task.dueDate < getToday();
}


// ---------- Drawing the screen ----------

function renderTasks() {
  // Sort by due date, soonest first. The copy ([...tasks]) leaves the
  // original list in the order the tasks were added.
  const sortedTasks = [...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const openTasks = sortedTasks.filter((task) => !task.completed);
  const overdueTasks = openTasks.filter(isOverdue);
  const upcomingTasks = openTasks.filter((task) => !isOverdue(task));
  const completedTasks = sortedTasks.filter((task) => task.completed).reverse();

  // The Tasks page
  document.getElementById("task-groups").innerHTML =
    createTaskGroup("Overdue", overdueTasks)
    + createTaskGroup("Upcoming", upcomingTasks)
    + createTaskGroup("Completed", completedTasks);
  document.getElementById("tasks-empty").hidden = tasks.length > 0;

  // The dashboard. Overdue tasks have the earliest dates, so they come first.
  document.getElementById("dashboard-tasks").innerHTML =
    createTaskList(openTasks.slice(0, DASHBOARD_TASK_LIMIT));
  document.getElementById("dashboard-tasks-more").hidden = openTasks.length === 0;
  document.getElementById("dashboard-tasks-more").textContent = `See all tasks (${openTasks.length} to do)`;
  document.getElementById("dashboard-tasks-empty").hidden = openTasks.length > 0;

  document.getElementById("stat-tasks").textContent = upcomingTasks.length;
  document.getElementById("stat-overdue").textContent = `${overdueTasks.length} overdue`;
  document.getElementById("stat-overdue").hidden = overdueTasks.length === 0;
}

function createTaskGroup(title, groupTasks) {
  if (groupTasks.length === 0) {
    return ""; // Leave out headings that have nothing under them.
  }
  return `<div class="task-group"><h2>${title}</h2>${createTaskList(groupTasks)}</div>`;
}

function createTaskList(listTasks) {
  if (listTasks.length === 0) {
    return "";
  }
  return `<ul class="task-list">${listTasks.map(createTaskRow).join("")}</ul>`;
}

function createTaskRow(task) {
  const name = escapeHtml(task.name);
  const id = escapeHtml(task.id);
  const plant = findPlant(task.plantId); // Nothing is found if no plant was chosen.
  const plantText = plant ? `<span>${escapeHtml(getPlantTitle(plant))}</span>` : "";

  return `
    <li class="${task.completed ? "is-completed" : ""}">
      <label>
        <input type="checkbox" data-toggle-task="${id}" ${task.completed ? "checked" : ""}>
        <span class="task-text">
          <strong>${name}</strong>
          ${plantText}
          <span class="${isOverdue(task) ? "is-overdue" : ""}">${describeDueDate(task)}</span>
        </span>
      </label>
      <button type="button" class="button button-quiet button-danger-text"
        data-delete-task="${id}" aria-label="Delete task: ${name}">Delete</button>
    </li>`;
}

// Describes a due date the way a person would: "Due tomorrow".
function describeDueDate(task) {
  const daysLate = daysSince(task.dueDate); // Below zero means it's in the future.

  if (task.completed) return `Was due ${formatDate(task.dueDate)}`;
  if (daysLate === 0) return "Due today";
  if (daysLate === -1) return "Due tomorrow";
  if (daysLate === 1) return "1 day overdue";
  if (daysLate > 1) return `${daysLate} days overdue`;
  return `Due ${formatDate(task.dueDate)}`;
}


// ---------- Adding a task ----------

function openTaskForm() {
  taskForm.reset();
  clearFormErrors(taskForm);

  const fields = taskForm.elements;
  fields.dueDate.value = getToday();

  // Rebuild the plant menu each time, because your plants change.
  const plantOptions = plants
    .filter((plant) => plant.stage !== "Finished")
    .map((plant) => `<option value="${escapeHtml(plant.id)}">${escapeHtml(getPlantTitle(plant))}</option>`);
  fields.taskPlant.innerHTML = `<option value="">No specific plant</option>${plantOptions.join("")}`;

  taskFormDialog.showModal();
}

function saveTaskForm(event) {
  event.preventDefault(); // Stops the browser from reloading the page.

  const fields = taskForm.elements;
  const task = {
    id: createId(),
    name: fields.taskName.value.trim(),
    plantId: fields.taskPlant.value || null, // null means "no plant"
    dueDate: fields.dueDate.value,
    completed: false,
  };

  if (!checkTaskForm(task)) {
    return;
  }

  tasks.push(task);
  taskFormDialog.close();
  updateGarden(`Task added: ${task.name}.`);
}

// Returns true if the form is ready to save. Otherwise it shows what to fix.
function checkTaskForm(task) {
  clearFormErrors(taskForm);
  const fields = taskForm.elements;

  if (!task.name) {
    showFormError(fields.taskName, "Enter a task, such as Water tomatoes.");
  }

  if (!task.dueDate) {
    showFormError(fields.dueDate, "Choose a due date.");
  } else if (!isDateText(task.dueDate) || task.dueDate < "1950-01-01") {
    showFormError(fields.dueDate, "Check the year. It doesn't look right.");
  }

  return !focusFirstError(taskForm);
}


// ---------- Completing and deleting ----------

function toggleTask(taskId) {
  const task = findTask(taskId);
  task.completed = !task.completed; // "!" flips true to false and back.
  updateGarden(task.completed ? `Done: ${task.name}.` : `Back on your list: ${task.name}.`);

  // Redrawing replaced the checkbox, so put keyboard users back where they were.
  document.querySelector(`.page:not([hidden]) [data-toggle-task="${taskId}"]`)
    ?.focus({ preventScroll: true });
}

function askToDeleteTask(taskId) {
  deletingTaskId = taskId;
  document.getElementById("delete-task-name").textContent = findTask(taskId).name;
  deleteTaskDialog.showModal();
}

function deleteTask() {
  const name = findTask(deletingTaskId).name;
  tasks = tasks.filter((task) => task.id !== deletingTaskId);
  deleteTaskDialog.close();
  updateGarden(`Task deleted: ${name}.`);
}


// ---------- Connecting the buttons ----------

// Both task lists are redrawn often, so we listen on the areas around them.
["task-groups", "dashboard-tasks"].forEach((areaId) => {
  const area = document.getElementById(areaId);

  area.addEventListener("change", (event) => {
    if (event.target.dataset.toggleTask) {
      toggleTask(event.target.dataset.toggleTask);
    }
  });

  area.addEventListener("click", (event) => {
    const button = event.target.closest("[data-delete-task]");
    if (button) {
      askToDeleteTask(button.dataset.deleteTask);
    }
  });
});

taskForm.addEventListener("submit", saveTaskForm);
document.getElementById("add-task").addEventListener("click", openTaskForm);
document.getElementById("confirm-delete-task").addEventListener("click", deleteTask);
