/* Meeting Timer — Background Service Worker
   Manages timer state, notifications, badge, and message handling. */

'use strict';

let timerInterval = null;

// --- Utility ---

function generateId() {
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// --- State Management ---

async function getState() {
  const data = await chrome.storage.local.get('activeMeeting');
  return data.activeMeeting || null;
}

async function setState(meeting) {
  await chrome.storage.local.set({ activeMeeting: meeting });
}

async function clearState() {
  await chrome.storage.local.remove('activeMeeting');
}

// --- Badge ---

function updateBadge(meeting) {
  if (!meeting) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  const current = meeting.currentItemIndex + 1;
  const total = meeting.items.length;
  chrome.action.setBadgeText({ text: current + '/' + total });

  if (meeting.timerRunning) {
    chrome.action.setBadgeBackgroundColor({ color: '#2563EB' });
  } else {
    chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
  }
}

// --- Notifications ---

function notifyTransition(completedName, nextName) {
  chrome.notifications.create(generateId(), {
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: 'Meeting Timer',
    message: completedName + ' complete — next: ' + nextName
  });
}

function notifyMeetingComplete(totalSeconds) {
  chrome.notifications.create(generateId(), {
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title: 'Meeting Timer',
    message: 'Meeting complete! Total time: ' + formatTime(totalSeconds)
  });
}

// --- Timer Tick ---

async function tick() {
  const meeting = await getState();
  if (!meeting || !meeting.timerRunning) {
    stopInterval();
    return;
  }

  const now = Date.now();
  const lastTick = meeting.lastTickTimestamp || now;
  const missedSeconds = Math.max(1, Math.round((now - lastTick) / 1000));

  const item = meeting.items[meeting.currentItemIndex];
  if (!item) {
    stopInterval();
    return;
  }

  item.elapsedSeconds = (item.elapsedSeconds || 0) + missedSeconds;
  meeting.totalElapsedSeconds = (meeting.totalElapsedSeconds || 0) + missedSeconds;
  meeting.lastTickTimestamp = now;

  // Check if current item time is up
  if (item.elapsedSeconds >= item.plannedSeconds) {
    item.actualSeconds = item.elapsedSeconds;
    item.status = 'completed';

    const nextIndex = meeting.currentItemIndex + 1;
    if (nextIndex < meeting.items.length) {
      const nextItem = meeting.items[nextIndex];
      nextItem.status = 'active';
      nextItem.elapsedSeconds = 0;
      meeting.currentItemIndex = nextIndex;
      notifyTransition(item.name, nextItem.name);
    } else {
      meeting.timerRunning = false;
      meeting.completed = true;
      stopInterval();
      notifyMeetingComplete(meeting.totalElapsedSeconds);
    }
  }

  await setState(meeting);
  updateBadge(meeting);
  broadcastState(meeting);
}

// --- Interval Management ---

function startInterval() {
  if (timerInterval) return;
  timerInterval = setInterval(tick, 1000);
  // Keepalive alarm as fallback
  chrome.alarms.create('timer-keepalive', { periodInMinutes: 1 });
}

function stopInterval() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  chrome.alarms.clear('timer-keepalive');
}

// --- Broadcast state to open UIs ---

function broadcastState(meeting) {
  const msg = { action: 'stateUpdate', state: meeting };
  chrome.runtime.sendMessage(msg).catch(function() {
    // No listeners — that's fine
  });
}

// --- Resume on service worker start ---

async function resumeIfActive() {
  const meeting = await getState();
  if (meeting && meeting.timerRunning && !meeting.completed) {
    startInterval();
    updateBadge(meeting);
  } else if (meeting && !meeting.timerRunning) {
    updateBadge(meeting);
  }
}

resumeIfActive();

// --- Alarm handler (keepalive fallback) ---

chrome.alarms.onAlarm.addListener(function(alarm) {
  if (alarm.name === 'timer-keepalive') {
    // Just accessing state is enough to keep service worker alive
    getState().then(function(meeting) {
      if (meeting && meeting.timerRunning && !timerInterval) {
        startInterval();
      }
    });
  }
});

// --- Message Handler ---

chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
  handleMessage(message).then(sendResponse);
  return true; // keep channel open for async response
});

async function handleMessage(message) {
  switch (message.action) {

    case 'getState': {
      const meeting = await getState();
      const templates = await getTemplates();
      const rateData = await getRateData();
      return { state: meeting, templates: templates, rateData: rateData };
    }

    case 'startMeeting': {
      const items = message.items.map(function(item, index) {
        return {
          id: generateId(),
          name: item.name,
          plannedSeconds: item.minutes * 60,
          elapsedSeconds: 0,
          actualSeconds: null,
          status: index === 0 ? 'active' : 'upcoming'
        };
      });
      const meeting = {
        title: message.title || '',
        items: items,
        currentItemIndex: 0,
        timerRunning: true,
        completed: false,
        meetingStartedAt: Date.now(),
        totalElapsedSeconds: 0,
        lastTickTimestamp: Date.now()
      };
      await setState(meeting);
      updateBadge(meeting);
      startInterval();
      broadcastState(meeting);
      return { success: true, state: meeting };
    }

    case 'pauseResume': {
      const meeting = await getState();
      if (!meeting || meeting.completed) return { success: false };
      meeting.timerRunning = !meeting.timerRunning;
      if (meeting.timerRunning) {
        meeting.lastTickTimestamp = Date.now();
      }
      await setState(meeting);
      updateBadge(meeting);
      if (meeting.timerRunning) {
        startInterval();
      } else {
        stopInterval();
      }
      broadcastState(meeting);
      return { success: true, state: meeting };
    }

    case 'nextItem': {
      const meeting = await getState();
      if (!meeting || meeting.completed) return { success: false };
      const currentItem = meeting.items[meeting.currentItemIndex];
      currentItem.actualSeconds = currentItem.elapsedSeconds;
      currentItem.status = 'completed';

      const nextIndex = meeting.currentItemIndex + 1;
      if (nextIndex < meeting.items.length) {
        meeting.items[nextIndex].status = 'active';
        meeting.items[nextIndex].elapsedSeconds = 0;
        meeting.currentItemIndex = nextIndex;
        notifyTransition(currentItem.name, meeting.items[nextIndex].name);
      } else {
        meeting.timerRunning = false;
        meeting.completed = true;
        stopInterval();
        notifyMeetingComplete(meeting.totalElapsedSeconds);
      }
      await setState(meeting);
      updateBadge(meeting);
      broadcastState(meeting);
      return { success: true, state: meeting };
    }

    case 'extendItem': {
      const meeting = await getState();
      if (!meeting || meeting.completed) return { success: false };
      const item = meeting.items[meeting.currentItemIndex];
      item.plannedSeconds += 60;
      await setState(meeting);
      broadcastState(meeting);
      return { success: true, state: meeting };
    }

    case 'endMeeting': {
      const meeting = await getState();
      if (!meeting) return { success: false };
      // Mark current item as completed with actual time
      const currentItem = meeting.items[meeting.currentItemIndex];
      if (currentItem && currentItem.status === 'active') {
        currentItem.actualSeconds = currentItem.elapsedSeconds;
        currentItem.status = 'completed';
      }
      // Mark remaining items as skipped
      for (let i = meeting.currentItemIndex + 1; i < meeting.items.length; i++) {
        meeting.items[i].actualSeconds = 0;
        meeting.items[i].status = 'completed';
      }
      meeting.timerRunning = false;
      meeting.completed = true;
      stopInterval();
      await setState(meeting);
      updateBadge(meeting);
      broadcastState(meeting);
      // Increment usage count for rate prompt
      await incrementUsageCount();
      return { success: true, state: meeting };
    }

    case 'newMeeting': {
      await clearState();
      stopInterval();
      updateBadge(null);
      broadcastState(null);
      return { success: true };
    }

    case 'saveTemplate': {
      const templates = await getTemplates();
      const tpl = {
        id: generateId(),
        name: message.name,
        items: message.items,
        createdAt: Date.now()
      };
      templates.push(tpl);
      await chrome.storage.local.set({ templates: templates });
      return { success: true, templates: templates };
    }

    case 'getTemplates': {
      const templates = await getTemplates();
      return { templates: templates };
    }

    case 'deleteTemplate': {
      let templates = await getTemplates();
      templates = templates.filter(function(t) { return t.id !== message.id; });
      await chrome.storage.local.set({ templates: templates });
      return { success: true, templates: templates };
    }

    case 'dismissRate': {
      await chrome.storage.local.set({ rateDismissed: true });
      return { success: true };
    }

    default:
      return { error: 'Unknown action: ' + message.action };
  }
}

// --- Template helpers ---

async function getTemplates() {
  const data = await chrome.storage.local.get('templates');
  return data.templates || [];
}

// --- Rate prompt helpers ---

async function getRateData() {
  const data = await chrome.storage.local.get(['usageCount', 'rateDismissed']);
  return {
    usageCount: data.usageCount || 0,
    rateDismissed: data.rateDismissed || false
  };
}

async function incrementUsageCount() {
  const data = await chrome.storage.local.get('usageCount');
  const count = (data.usageCount || 0) + 1;
  await chrome.storage.local.set({ usageCount: count });
}
