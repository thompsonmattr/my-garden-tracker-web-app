# My Garden Tracker

A simple web app for keeping track of a backyard vegetable garden.

## How to open it

Double-click `index.html`. It opens in your web browser. Nothing to install.

## Where your data lives

Your garden is saved in the browser you use to open the app, on that computer
only. Clearing the browser's site data erases it.

Use **Backup > Export Data** regularly to download a copy, and **Import Data**
to restore it or move your garden to another browser. A backup contains your
personal garden records, so don't add it to this repository.

## What each file does

| File | Job |
|---|---|
| `index.html` | The structure of the page |
| `css/styles.css` | Colors, spacing and phone/tablet layouts |
| `js/helpers.js` | Small shared tools for dates and messages |
| `js/storage.js` | Saves your garden in the browser and loads it |
| `js/plants.js` | Add, view, edit and delete plants |
| `js/harvests.js` | Harvest records and totals |
| `js/tasks.js` | Garden to-do list |
| `js/notes.js` | Garden Notes journal |
| `js/plans.js` | Garden plans: lay out beds, plots and containers |
| `js/crops.js` | Vegetable list and spacing math |
| `js/beds.js` | Plan the crops in one bed |
| `js/seasons.js` | When each crop is in the ground, and clearing out |
| `js/spots.js` | The timeline of each square, row or container plant |
| `js/status.js` | What is growing now, and what to plant next |
| `js/print.js` | Print a garden plan |
| `js/backup.js` | Export and import |
| `js/app.js` | Starts the app and switches between pages |

## Publishing a change

Raise the number after `?v=` on every file in `index.html`. It tells browsers
to fetch the new files. The Backup page shows the number in use.

## Progress

- [x] Step 1: Plan
- [x] Step 2: Basic layout
- [x] Step 3: Add, edit and delete plants
- [x] Step 4: Save data in the browser
- [x] Step 5: Harvest tracker
- [x] Step 6: Task tracker
- [x] Step 7: Garden notes
- [x] Step 8: Export and import
- [x] Garden planner A: lay out beds and spaces
- [x] Garden planner B: crops and spacing
- [x] Garden planner C: connect plans to My Garden
- [x] Garden planner D: planted and planned beds
- [x] Garden planner E: months, so crops can share a spot
- [x] Garden planner F: every spot has its own timeline
- [ ] Step 9: Polish and mobile
- [ ] Step 10: Full test
