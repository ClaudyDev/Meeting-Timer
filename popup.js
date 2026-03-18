/* Meeting Timer — Popup Controller */

'use strict';

var idleState = document.getElementById('idleState');
var activePopupState = document.getElementById('activePopupState');
var popupCurrentItem = document.getElementById('popupCurrentItem');
var popupTimeRemaining = document.getElementById('popupTimeRemaining');
var popupPosition = document.getElementById('popupPosition');
var openPanelBtn = document.getElementById('openPanelBtn');

function formatTime(totalSeconds) {
  var m = Math.floor(totalSeconds / 60);
  var s = totalSeconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function renderPopup(meeting) {
  if (!meeting || meeting.completed) {
    idleState.classList.remove('hidden');
    activePopupState.classList.add('hidden');
    return;
  }

  idleState.classList.add('hidden');
  activePopupState.classList.remove('hidden');

  var item = meeting.items[meeting.currentItemIndex];
  popupCurrentItem.textContent = 'Current: ' + item.name;

  var remaining = Math.max(0, item.plannedSeconds - item.elapsedSeconds);
  popupTimeRemaining.textContent = formatTime(remaining) + ' remaining';
  popupPosition.textContent = 'Item ' + (meeting.currentItemIndex + 1) + ' of ' + meeting.items.length;
}

async function init() {
  var response = await chrome.runtime.sendMessage({ action: 'getState' });
  renderPopup(response.state);
}

// Listen for state updates
chrome.runtime.onMessage.addListener(function(message) {
  if (message.action === 'stateUpdate') {
    renderPopup(message.state);
  }
});

// Open side panel
openPanelBtn.addEventListener('click', async function() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
  } catch (e) {
    try {
      const win = await chrome.windows.getCurrent();
      await chrome.sidePanel.open({ windowId: win.id });
    } catch (e2) {
      // User can open side panel manually
    }
  }
  window.close();
});

init();
