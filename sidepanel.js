/* Meeting Timer — Side Panel Controller */

'use strict';

// --- DOM References ---

const setupState = document.getElementById('setupState');
const activeState = document.getElementById('activeState');
const completedState = document.getElementById('completedState');
const endBtn = document.getElementById('endBtn');
const notifBanner = document.getElementById('notifBanner');
const notifText = document.getElementById('notifText');
const notifAction = document.getElementById('notifAction');

// Setup
const templateSelect = document.getElementById('templateSelect');
const deleteTemplateBtn = document.getElementById('deleteTemplateBtn');
const saveTemplateBtn = document.getElementById('saveTemplateBtn');
const meetingTitle = document.getElementById('meetingTitle');
const agendaItems = document.getElementById('agendaItems');
const emptyState = document.getElementById('emptyState');
const addItemBtn = document.getElementById('addItemBtn');
const summaryBar = document.getElementById('summaryBar');
const summaryText = document.getElementById('summaryText');
const startBtn = document.getElementById('startBtn');
const saveTemplateForm = document.getElementById('saveTemplateForm');
const templateNameInput = document.getElementById('templateNameInput');
const confirmSaveTemplate = document.getElementById('confirmSaveTemplate');
const cancelSaveTemplate = document.getElementById('cancelSaveTemplate');

// Active
const itemPosition = document.getElementById('itemPosition');
const currentItemName = document.getElementById('currentItemName');
const countdown = document.getElementById('countdown');
const pausedBadge = document.getElementById('pausedBadge');
const progressBar = document.getElementById('progressBar');
const pauseBtn = document.getElementById('pauseBtn');
const extendBtn = document.getElementById('extendBtn');
const nextBtn = document.getElementById('nextBtn');
const totalElapsed = document.getElementById('totalElapsed');
const activeAgendaList = document.getElementById('activeAgendaList');

// Completed
const completedTotalTime = document.getElementById('completedTotalTime');
const completedItems = document.getElementById('completedItems');
const ratePrompt = document.getElementById('ratePrompt');
const rateLink = document.getElementById('rateLink');
const dismissRate = document.getElementById('dismissRate');
const newMeetingBtn = document.getElementById('newMeetingBtn');
const reuseBtn = document.getElementById('reuseBtn');

// --- State ---

let currentState = null;
let templates = [];
let lastMeetingItems = null;
let rateData = { usageCount: 0, rateDismissed: false };
let pollInterval = null;

// --- Utilities ---

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function sendMsg(msg) {
  return chrome.runtime.sendMessage(msg);
}

// --- Initialization ---

async function init() {
  const response = await sendMsg({ action: 'getState' });
  currentState = response.state;
  templates = response.templates || [];
  rateData = response.rateData || { usageCount: 0, rateDismissed: false };

  renderTemplateDropdown();
  renderView();

  // Start polling for state updates during active meetings
  startPolling();
}

function startPolling() {
  if (pollInterval) return;
  pollInterval = setInterval(async function() {
    if (!currentState || currentState.completed) return;
    const response = await sendMsg({ action: 'getState' });
    currentState = response.state;
    rateData = response.rateData || rateData;
    renderView();
  }, 500);
}

function stopPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}

// --- Listen for broadcasts from background ---

chrome.runtime.onMessage.addListener(function(message) {
  if (message.action === 'stateUpdate') {
    currentState = message.state;
    renderView();
  }
});

// --- Rendering ---

function renderView() {
  if (!currentState) {
    showSetup();
  } else if (currentState.completed) {
    showCompleted();
  } else {
    showActive();
  }
}

function showSetup() {
  setupState.classList.remove('hidden');
  activeState.classList.add('hidden');
  completedState.classList.add('hidden');
  endBtn.classList.add('hidden');
  stopPolling();
}

function showActive() {
  setupState.classList.add('hidden');
  activeState.classList.remove('hidden');
  completedState.classList.add('hidden');
  endBtn.classList.remove('hidden');
  startPolling();
  renderActiveState();
}

function showCompleted() {
  setupState.classList.add('hidden');
  activeState.classList.add('hidden');
  completedState.classList.remove('hidden');
  endBtn.classList.add('hidden');
  stopPolling();
  renderCompletedState();
}

function renderActiveState() {
  const meeting = currentState;
  if (!meeting) return;

  const item = meeting.items[meeting.currentItemIndex];
  const currentIdx = meeting.currentItemIndex + 1;
  const totalItems = meeting.items.length;

  itemPosition.textContent = 'Item ' + currentIdx + ' of ' + totalItems;
  currentItemName.textContent = item.name;

  // Countdown: time remaining (can go negative — show overtime)
  const remaining = Math.max(0, item.plannedSeconds - item.elapsedSeconds);
  countdown.textContent = formatTime(remaining);

  // Pulsing when paused
  if (meeting.timerRunning) {
    countdown.classList.remove('pulsing');
    pausedBadge.classList.add('hidden');
    pauseBtn.textContent = 'Pause';
  } else {
    countdown.classList.add('pulsing');
    pausedBadge.classList.remove('hidden');
    pauseBtn.textContent = 'Resume';
  }

  // Progress bar
  const progress = item.plannedSeconds > 0
    ? Math.min(100, (item.elapsedSeconds / item.plannedSeconds) * 100)
    : 100;
  progressBar.style.width = progress + '%';

  // Change progress bar color when overtime
  if (item.elapsedSeconds > item.plannedSeconds) {
    progressBar.style.background = '#EF4444';
  } else {
    progressBar.style.background = '#2563EB';
  }

  // Total elapsed
  const totalPlanned = meeting.items.reduce(function(sum, i) { return sum + i.plannedSeconds; }, 0);
  totalElapsed.textContent = 'Meeting time: ' + formatTime(meeting.totalElapsedSeconds) + ' / ' + formatTime(totalPlanned);

  // Agenda list
  renderActiveAgendaList(meeting);
}

function renderActiveAgendaList(meeting) {
  // Clear existing
  while (activeAgendaList.firstChild) {
    activeAgendaList.removeChild(activeAgendaList.firstChild);
  }

  meeting.items.forEach(function(item) {
    var row = document.createElement('div');
    row.className = 'active-agenda-item status-' + item.status;

    // Status icon
    var iconSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    iconSvg.setAttribute('width', '16');
    iconSvg.setAttribute('height', '16');
    iconSvg.setAttribute('viewBox', '0 0 16 16');
    iconSvg.classList.add('item-status-icon');

    if (item.status === 'completed') {
      var circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '7');
      circle.setAttribute('fill', '#16A34A');
      iconSvg.appendChild(circle);
      var check = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      check.setAttribute('points', '4.5,8 7,10.5 11.5,5.5');
      check.setAttribute('fill', 'none');
      check.setAttribute('stroke', '#FFFFFF');
      check.setAttribute('stroke-width', '1.5');
      check.setAttribute('stroke-linecap', 'round');
      check.setAttribute('stroke-linejoin', 'round');
      iconSvg.appendChild(check);
    } else if (item.status === 'active') {
      var circleA = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circleA.setAttribute('cx', '8');
      circleA.setAttribute('cy', '8');
      circleA.setAttribute('r', '7');
      circleA.setAttribute('fill', '#2563EB');
      iconSvg.appendChild(circleA);
      var play = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      play.setAttribute('points', '6,4.5 6,11.5 12,8');
      play.setAttribute('fill', '#FFFFFF');
      iconSvg.appendChild(play);
    } else {
      var circleU = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circleU.setAttribute('cx', '8');
      circleU.setAttribute('cy', '8');
      circleU.setAttribute('r', '6.5');
      circleU.setAttribute('fill', 'none');
      circleU.setAttribute('stroke', '#E2E8F0');
      circleU.setAttribute('stroke-width', '1.5');
      iconSvg.appendChild(circleU);
    }

    row.appendChild(iconSvg);

    // Name
    var nameSpan = document.createElement('span');
    nameSpan.className = 'active-item-name';
    nameSpan.textContent = item.name;
    row.appendChild(nameSpan);

    // Time
    var timeSpan = document.createElement('span');
    timeSpan.className = 'active-item-time';
    if (item.status === 'completed') {
      timeSpan.textContent = formatTime(item.plannedSeconds) + ' \u2192 ' + formatTime(item.actualSeconds || 0);
    } else if (item.status === 'active') {
      timeSpan.textContent = formatTime(item.plannedSeconds) + ' (running)';
    } else {
      timeSpan.textContent = formatTime(item.plannedSeconds);
    }
    row.appendChild(timeSpan);

    activeAgendaList.appendChild(row);
  });
}

function renderCompletedState() {
  const meeting = currentState;
  if (!meeting) return;

  const totalPlanned = meeting.items.reduce(function(sum, i) { return sum + i.plannedSeconds; }, 0);
  const totalActual = meeting.totalElapsedSeconds;
  completedTotalTime.textContent = 'Planned: ' + formatTime(totalPlanned) + ' | Actual: ' + formatTime(totalActual);

  // Store items for reuse
  lastMeetingItems = meeting.items.map(function(i) {
    return { name: i.name, minutes: Math.round(i.plannedSeconds / 60) };
  });

  // Per-item cards
  while (completedItems.firstChild) {
    completedItems.removeChild(completedItems.firstChild);
  }

  meeting.items.forEach(function(item) {
    var card = document.createElement('div');
    card.className = 'completed-item-card';

    var nameEl = document.createElement('div');
    nameEl.className = 'completed-item-name';
    nameEl.textContent = item.name;
    card.appendChild(nameEl);

    var timesRow = document.createElement('div');
    timesRow.className = 'completed-item-times';

    var timesText = document.createElement('span');
    var actual = item.actualSeconds || 0;
    timesText.textContent = 'Planned: ' + formatTime(item.plannedSeconds) + ' | Actual: ' + formatTime(actual);
    timesRow.appendChild(timesText);

    // Variance badge
    var diff = actual - item.plannedSeconds;
    var badge = document.createElement('span');
    badge.className = 'variance-badge';

    if (diff <= 0) {
      badge.classList.add('variance-under');
      badge.textContent = diff === 0 ? '0s' : diff + 's';
    } else {
      var overPercent = item.plannedSeconds > 0 ? (diff / item.plannedSeconds) : 1;
      if (overPercent > 0.3) {
        badge.classList.add('variance-severe');
      } else {
        badge.classList.add('variance-moderate');
      }
      if (diff >= 60) {
        badge.textContent = '+' + Math.floor(diff / 60) + ':' + String(diff % 60).padStart(2, '0');
      } else {
        badge.textContent = '+' + diff + 's';
      }
    }
    timesRow.appendChild(badge);
    card.appendChild(timesRow);
    completedItems.appendChild(card);
  });

  // Rate prompt
  if (rateData.usageCount >= 5 && !rateData.rateDismissed) {
    ratePrompt.classList.remove('hidden');
    rateLink.href = 'https://chromewebstore.google.com/detail/' + chrome.runtime.id;
  } else {
    ratePrompt.classList.add('hidden');
  }
}

// --- Template Rendering ---

function renderTemplateDropdown() {
  // Clear existing options beyond the default
  while (templateSelect.options.length > 1) {
    templateSelect.remove(1);
  }

  templates.forEach(function(tpl) {
    var opt = document.createElement('option');
    opt.value = tpl.id;
    opt.textContent = tpl.name;
    templateSelect.appendChild(opt);
  });

  updateDeleteTemplateVisibility();
}

function updateDeleteTemplateVisibility() {
  if (templateSelect.value) {
    deleteTemplateBtn.classList.remove('hidden');
  } else {
    deleteTemplateBtn.classList.add('hidden');
  }
}

// --- Agenda Items Management ---

function getItemRows() {
  return agendaItems.querySelectorAll('.agenda-item-row');
}

function updateSummary() {
  var rows = getItemRows();
  if (rows.length === 0) {
    emptyState.classList.remove('hidden');
    summaryBar.classList.add('hidden');
    startBtn.disabled = true;
    return;
  }

  emptyState.classList.add('hidden');
  var totalMinutes = 0;
  rows.forEach(function(row) {
    var minInput = row.querySelector('.item-minutes-input');
    totalMinutes += parseInt(minInput.value, 10) || 0;
  });

  summaryText.textContent = rows.length + ' items \u00B7 ' + totalMinutes + ' min total';
  summaryBar.classList.remove('hidden');

  // Enable start only if all items have names and minutes
  var allValid = true;
  rows.forEach(function(row) {
    var nameInput = row.querySelector('.item-name-input');
    var minInput = row.querySelector('.item-minutes-input');
    var nameEmpty = !nameInput.value.trim();
    var minInvalid = !parseInt(minInput.value, 10);

    if (nameEmpty) {
      nameInput.classList.add('input-error');
      allValid = false;
    } else {
      nameInput.classList.remove('input-error');
    }

    if (minInvalid) {
      minInput.classList.add('input-error');
      allValid = false;
    } else {
      minInput.classList.remove('input-error');
    }
  });
  startBtn.disabled = !allValid;

  // Show/hide helper text
  var startHelper = document.getElementById('startHelper');
  if (startHelper) {
    if (!allValid && rows.length > 0) {
      startHelper.textContent = 'Complete all items to start';
      startHelper.classList.remove('hidden');
    } else {
      startHelper.classList.add('hidden');
    }
  }
}

function createItemRow(name, minutes) {
  var row = document.createElement('div');
  row.className = 'agenda-item-row';
  row.draggable = true;

  // Drag handle
  var handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.textContent = '\u2630';
  row.appendChild(handle);

  // Name input
  var nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'item-name-input';
  nameInput.placeholder = 'Item name';
  nameInput.value = name || '';
  nameInput.addEventListener('input', updateSummary);
  row.appendChild(nameInput);

  // Minutes input
  var minInput = document.createElement('input');
  minInput.type = 'number';
  minInput.className = 'item-minutes-input';
  minInput.min = '1';
  minInput.max = '60';
  minInput.value = minutes || '5';
  minInput.addEventListener('input', function() {
    var val = parseInt(minInput.value, 10);
    if (val > 60) minInput.value = 60;
    if (val < 1 && minInput.value !== '') minInput.value = 1;
    updateSummary();
  });
  row.appendChild(minInput);

  // Min label
  var minLabel = document.createElement('span');
  minLabel.className = 'item-min-label';
  minLabel.textContent = 'min';
  row.appendChild(minLabel);

  // Delete button
  var delBtn = document.createElement('button');
  delBtn.className = 'item-delete-btn';
  delBtn.textContent = '\u00D7';
  delBtn.addEventListener('click', function() {
    row.remove();
    updateSummary();
  });
  row.appendChild(delBtn);

  // Drag events
  row.addEventListener('dragstart', function(e) {
    e.dataTransfer.effectAllowed = 'move';
    row.style.opacity = '0.5';
    draggedRow = row;
  });

  row.addEventListener('dragend', function() {
    row.style.opacity = '1';
    draggedRow = null;
    // Remove all drag-over classes
    getItemRows().forEach(function(r) { r.classList.remove('drag-over'); });
  });

  row.addEventListener('dragover', function(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    row.classList.add('drag-over');
  });

  row.addEventListener('dragleave', function() {
    row.classList.remove('drag-over');
  });

  row.addEventListener('drop', function(e) {
    e.preventDefault();
    row.classList.remove('drag-over');
    if (draggedRow && draggedRow !== row) {
      var allRows = Array.from(getItemRows());
      var dragIdx = allRows.indexOf(draggedRow);
      var dropIdx = allRows.indexOf(row);
      if (dragIdx < dropIdx) {
        agendaItems.insertBefore(draggedRow, row.nextSibling);
      } else {
        agendaItems.insertBefore(draggedRow, row);
      }
    }
  });

  return row;
}

var draggedRow = null;

function addItem(name, minutes) {
  var row = createItemRow(name, minutes);
  agendaItems.appendChild(row);
  updateSummary();
  // Focus the name input if it's empty
  if (!name) {
    row.querySelector('.item-name-input').focus();
  }
}

function collectAgendaItems() {
  var items = [];
  getItemRows().forEach(function(row) {
    var nameInput = row.querySelector('.item-name-input');
    var minInput = row.querySelector('.item-minutes-input');
    var name = nameInput.value.trim();
    var minutes = parseInt(minInput.value, 10);
    if (name && minutes) {
      items.push({ name: name, minutes: minutes });
    }
  });
  return items;
}

function clearAgendaItems() {
  var rows = getItemRows();
  rows.forEach(function(r) { r.remove(); });
  updateSummary();
}

function loadItemsIntoSetup(items) {
  clearAgendaItems();
  items.forEach(function(item) {
    addItem(item.name, item.minutes);
  });
}

// --- Event Handlers ---

// Add item
addItemBtn.addEventListener('click', function() {
  addItem('', 5);
});

// Start meeting
startBtn.addEventListener('click', async function() {
  var items = collectAgendaItems();
  if (items.length === 0) return;

  var title = meetingTitle.value.trim();
  var response = await sendMsg({
    action: 'startMeeting',
    title: title,
    items: items
  });
  currentState = response.state;
  renderView();
});

// End meeting
endBtn.addEventListener('click', async function() {
  var response = await sendMsg({ action: 'endMeeting' });
  currentState = response.state;
  rateData.usageCount = (rateData.usageCount || 0) + 1;
  renderView();
});

// Pause/Resume
pauseBtn.addEventListener('click', async function() {
  var response = await sendMsg({ action: 'pauseResume' });
  currentState = response.state;
  renderView();
});

// Extend
extendBtn.addEventListener('click', async function() {
  var response = await sendMsg({ action: 'extendItem' });
  currentState = response.state;
  renderView();
});

// Next
nextBtn.addEventListener('click', async function() {
  var response = await sendMsg({ action: 'nextItem' });
  currentState = response.state;
  renderView();
});

// New meeting
newMeetingBtn.addEventListener('click', async function() {
  await sendMsg({ action: 'newMeeting' });
  currentState = null;
  clearAgendaItems();
  meetingTitle.value = '';
  renderView();
});

// Reuse agenda
reuseBtn.addEventListener('click', async function() {
  await sendMsg({ action: 'newMeeting' });
  currentState = null;
  renderView();
  if (lastMeetingItems) {
    loadItemsIntoSetup(lastMeetingItems);
  }
});

// Template select
templateSelect.addEventListener('change', function() {
  var id = templateSelect.value;
  updateDeleteTemplateVisibility();
  if (!id) return;
  var tpl = templates.find(function(t) { return t.id === id; });
  if (tpl) {
    loadItemsIntoSetup(tpl.items);
    if (tpl.name) {
      meetingTitle.value = tpl.name;
    }
  }
});

// Delete template
deleteTemplateBtn.addEventListener('click', async function() {
  var id = templateSelect.value;
  if (!id) return;
  var response = await sendMsg({ action: 'deleteTemplate', id: id });
  templates = response.templates;
  templateSelect.value = '';
  renderTemplateDropdown();
});

// Save template
saveTemplateBtn.addEventListener('click', function() {
  var items = collectAgendaItems();
  if (items.length === 0) return;
  templateNameInput.value = meetingTitle.value.trim() || '';
  saveTemplateForm.classList.remove('hidden');
  templateNameInput.focus();
});

confirmSaveTemplate.addEventListener('click', async function() {
  var name = templateNameInput.value.trim();
  if (!name) {
    templateNameInput.classList.add('input-error', 'input-shake');
    templateNameInput.focus();
    templateNameInput.addEventListener('animationend', function() {
      templateNameInput.classList.remove('input-shake');
    }, { once: true });
    return;
  }
  var items = collectAgendaItems();
  var response = await sendMsg({
    action: 'saveTemplate',
    name: name,
    items: items
  });
  templates = response.templates;
  renderTemplateDropdown();
  saveTemplateForm.classList.add('hidden');
});

cancelSaveTemplate.addEventListener('click', function() {
  saveTemplateForm.classList.add('hidden');
  templateNameInput.classList.remove('input-error');
});

templateNameInput.addEventListener('input', function() {
  templateNameInput.classList.remove('input-error');
});

// Rate prompt
dismissRate.addEventListener('click', async function() {
  ratePrompt.classList.add('hidden');
  await sendMsg({ action: 'dismissRate' });
  rateData.rateDismissed = true;
});

// --- Init ---

init();
