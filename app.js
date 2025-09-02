/*
  AI Personal Assistant - Vanilla JS
  - Data model, storage, rendering
  - Voice recognition (Web Speech API) and synthesis
  - Task CRUD, schedule, reminders, conflicts
*/

(() => {
  "use strict";

  // ----------------------------- Utilities -----------------------------
  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const formatDateKey = (d) => d.toISOString().slice(0, 10); // YYYY-MM-DD
  const parseDateTimeLocal = (dateStr, timeStr) => {
    // Returns a Date in local time
    const [y, m, d] = dateStr.split("-").map(Number);
    const [hh, mm] = timeStr.split(":").map(Number);
    const dt = new Date();
    dt.setFullYear(y, m - 1, d);
    dt.setHours(hh, mm, 0, 0);
    return dt;
  };
  const toTimeString = (date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const toDateLabel = (date) => date.toLocaleDateString([], { year: "numeric", month: "short", day: "2-digit", weekday: "short" });
  const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

  // ----------------------------- Storage -----------------------------
  const STORAGE_KEY = "ai_assistant_tasks_v1";
  const SETTINGS_KEY = "ai_assistant_settings_v1";

  /**
   * Task shape
   * id: string
   * title: string
   * description: string
   * priority: "High" | "Medium" | "Low"
   * due: number (ms timestamp)
   * createdAt: number
   * completed: boolean
   */

  const loadTasks = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const tasks = JSON.parse(raw);
      return Array.isArray(tasks) ? tasks : [];
    } catch (_) {
      return [];
    }
  };
  const saveTasks = (tasks) => localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));

  const loadSettings = () => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : { voiceGender: "female" };
    } catch (_) {
      return { voiceGender: "female" };
    }
  };
  const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

  // ----------------------------- State -----------------------------
  let state = {
    tasks: loadTasks(),
    settings: loadSettings(),
    voices: [],
    currentRecognition: null,
  };

  // Sorting: incomplete first, then earliest due date, then creation time
  const sortTasks = (tasks) => tasks.slice().sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.due !== b.due) return a.due - b.due;
    return a.createdAt - b.createdAt;
  });

  // ----------------------------- DOM Refs -----------------------------
  const refs = {
    voiceSelect: q("#voiceSelect"),
    micBtn: q("#micBtn"),
    toggleViewBtn: q("#toggleViewBtn"),
    ackFeed: q("#ackFeed"),
    commandForm: q("#commandForm"),
    commandInput: q("#commandInput"),
    taskForm: q("#taskForm"),
    taskId: q("#taskId"),
    title: q("#title"),
    date: q("#date"),
    time: q("#time"),
    priority: q("#priority"),
    description: q("#description"),
    resetTaskBtn: q("#resetTaskBtn"),
    clearAllBtn: q("#clearAllBtn"),
    todayList: q("#todayList"),
    dashboardView: q("#dashboardView"),
    calendarView: q("#calendarView"),
    calendarContainer: q("#calendarContainer"),
  };

  // ----------------------------- Acknowledgements -----------------------------
  const pushAck = (text, options = {}) => {
    const item = document.createElement("div");
    item.className = "ack-item";
    const dot = document.createElement("span");
    dot.className = "dot";
    const span = document.createElement("span");
    span.textContent = text;
    if (options.ariaLive) item.setAttribute("aria-live", options.ariaLive);
    item.append(dot, span);
    refs.ackFeed.prepend(item);
  };

  // ----------------------------- Speech Synthesis -----------------------------
  const synth = window.speechSynthesis;
  const speak = (text) => {
    if (!("speechSynthesis" in window)) return;
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickVoiceByGender(state.settings.voiceGender);
    if (voice) utter.voice = voice;
    utter.rate = 1;
    utter.pitch = state.settings.voiceGender === "male" ? 0.9 : 1.1;
    synth.cancel();
    synth.speak(utter);
  };

  const pickVoiceByGender = (gender) => {
    if (!state.voices.length) return null;
    const isMale = gender === "male";
    const match = state.voices.find(v => isMale ? /male|dan|en-us.+(m|male)/i.test(v.name) : /female|susan|en-us.+(f|female)/i.test(v.name));
    return match || state.voices.find(v => v.lang && v.lang.toLowerCase().startsWith("en")) || state.voices[0];
  };

  const populateVoices = () => {
    state.voices = synth.getVoices();
    refs.voiceSelect.innerHTML = "";
    const desiredFirst = ["female", "male"];
    const voiceOptions = state.voices
      .filter(v => v.lang && v.lang.toLowerCase().startsWith("en"))
      .concat(state.voices.filter(v => !(v.lang && v.lang.toLowerCase().startsWith("en"))));
    voiceOptions.forEach((v, idx) => {
      const opt = document.createElement("option");
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      refs.voiceSelect.appendChild(opt);
    });
    // Preselect based on gender setting
    const pre = pickVoiceByGender(state.settings.voiceGender);
    if (pre) refs.voiceSelect.value = pre.name;
  };
  if ("speechSynthesis" in window) {
    populateVoices();
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  refs.voiceSelect?.addEventListener("change", () => {
    const selected = state.voices.find(v => v.name === refs.voiceSelect.value);
    if (selected) {
      // Infer gender heuristically from name; persist chosen gender group if matches
      const isMale = /male|dan|en-us.+(m|male)|david|mark|john|brian|mike/i.test(selected.name);
      state.settings.voiceGender = isMale ? "male" : "female";
      saveSettings(state.settings);
      pushAck(`Voice set to ${selected.name}`);
      speak(`Voice set to ${isMale ? "male" : "female"}`);
    }
  });

  // ----------------------------- Speech Recognition -----------------------------
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canRecognize = !!Recognition;

  const startRecognition = () => {
    if (!canRecognize) {
      pushAck("Speech recognition not supported in this browser.");
      speak("Speech recognition not supported in this browser.");
      return;
    }
    if (state.currentRecognition) return;
    const rec = new Recognition();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results[0][0].transcript;
      pushAck(`Heard: ${transcript}`);
      handleCommand(transcript);
    };
    rec.onend = () => {
      refs.micBtn.setAttribute("aria-pressed", "false");
      refs.micBtn.textContent = "🎤 Start";
      state.currentRecognition = null;
    };
    rec.onerror = () => {
      refs.micBtn.setAttribute("aria-pressed", "false");
      refs.micBtn.textContent = "🎤 Start";
      state.currentRecognition = null;
    };
    state.currentRecognition = rec;
    refs.micBtn.setAttribute("aria-pressed", "true");
    refs.micBtn.textContent = "⏹ Stop";
    rec.start();
  };
  const stopRecognition = () => {
    if (state.currentRecognition) {
      state.currentRecognition.stop();
    }
  };

  refs.micBtn?.addEventListener("click", () => {
    if (state.currentRecognition) stopRecognition(); else startRecognition();
  });

  // ----------------------------- Tasks and Conflicts -----------------------------
  const createTask = ({ title, description = "", priority = "Medium", due }) => ({
    id: crypto.randomUUID(),
    title: title.trim(),
    description: description.trim(),
    priority,
    due: +due,
    createdAt: Date.now(),
    completed: false,
  });

  const upsertTask = (task) => {
    const idx = state.tasks.findIndex(t => t.id === task.id);
    if (idx >= 0) state.tasks[idx] = task; else state.tasks.push(task);
    state.tasks = sortTasks(state.tasks);
    saveTasks(state.tasks);
    render();
  };
  const deleteTask = (id) => {
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveTasks(state.tasks);
    render();
  };
  const clearAllTasks = () => {
    state.tasks = [];
    saveTasks(state.tasks);
    render();
  };

  const findConflicts = (tasks) => {
    const map = new Map();
    for (const t of tasks) {
      const key = t.due;
      map.set(key, (map.get(key) || 0) + 1);
    }
    const conflicts = new Set();
    for (const [key, count] of map.entries()) if (count > 1) conflicts.add(+key);
    return conflicts;
  };

  const alertIfConflict = (task) => {
    const countSameDue = state.tasks.filter(t => t.due === task.due).length;
    if (countSameDue > 1) {
      const msg = `Warning: ${task.title} conflicts with another task at the same time.`;
      pushAck(msg);
      speak(msg);
    }
  };

  // ----------------------------- Rendering -----------------------------
  const render = () => {
    renderDashboard();
    renderCalendar();
    scheduleAllReminders();
  };

  const renderDashboard = () => {
    const todayKey = formatDateKey(new Date());
    refs.todayList.innerHTML = "";
    const tasks = state.tasks.filter(t => formatDateKey(new Date(t.due)) === todayKey);
    const conflicts = findConflicts(tasks);
    for (const t of tasks) refs.todayList.appendChild(renderTaskItem(t, conflicts));
    if (!tasks.length) {
      const li = document.createElement("li");
      li.className = "task-item";
      li.innerHTML = `<div class="task-main"><div class="task-title">No tasks for today</div><div class="task-meta">Add a task via voice or the form.</div></div>`;
      refs.todayList.appendChild(li);
    }
  };

  const renderTaskItem = (task, conflictsSet) => {
    const li = document.createElement("li");
    li.className = "task-item";
    li.setAttribute("data-id", task.id);
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.completed;
    checkbox.ariaLabel = `Mark ${task.title} ${task.completed ? "incomplete" : "complete"}`;
    checkbox.addEventListener("change", () => {
      task.completed = checkbox.checked;
      upsertTask(task);
    });

    const main = document.createElement("div");
    main.className = "task-main";
    const title = document.createElement("div");
    title.className = "task-title";
    title.textContent = task.title;
    const meta = document.createElement("div");
    meta.className = "task-meta";
    const timeChip = document.createElement("span");
    timeChip.className = "chip";
    timeChip.textContent = `${toDateLabel(new Date(task.due))} • ${toTimeString(new Date(task.due))}`;
    const prChip = document.createElement("span");
    prChip.className = `chip ${task.priority.toLowerCase()}`;
    prChip.textContent = task.priority;
    if (conflictsSet?.has(task.due)) {
      const conflict = document.createElement("span");
      conflict.className = "chip conflict";
      conflict.textContent = "Conflict";
      meta.append(timeChip, prChip, conflict);
    } else {
      meta.append(timeChip, prChip);
    }
    if (task.description) {
      const desc = document.createElement("div");
      desc.className = "task-meta";
      desc.textContent = task.description;
      main.append(title, meta, desc);
    } else {
      main.append(title, meta);
    }

    const actions = document.createElement("div");
    actions.className = "task-actions";
    const editBtn = document.createElement("button");
    editBtn.className = "icon-btn";
    editBtn.title = "Edit";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => populateFormForEdit(task));
    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn";
    delBtn.title = "Delete";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      deleteTask(task.id);
      pushAck(`Deleted task: ${task.title}`);
      speak(`Deleted task ${task.title}`);
    });
    actions.append(editBtn, delBtn);

    li.append(checkbox, main, actions);
    return li;
  };

  const groupByDate = (tasks) => {
    const groups = new Map();
    for (const t of tasks) {
      const key = formatDateKey(new Date(t.due));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    for (const [k, arr] of groups) groups.set(k, sortTasks(arr));
    return new Map([...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  };

  const renderCalendar = () => {
    refs.calendarContainer.innerHTML = "";
    const tasks = state.tasks;
    const groups = groupByDate(tasks);
    for (const [dateKey, arr] of groups.entries()) {
      const conflicts = findConflicts(arr);
      const holder = document.createElement("div");
      holder.className = "date-group";
      const header = document.createElement("div");
      header.className = "date-header";
      const d = new Date(dateKey);
      const title = document.createElement("div");
      title.className = "date-title";
      title.textContent = d.toLocaleDateString([], { weekday: "long", year: "numeric", month: "short", day: "numeric" });
      const sub = document.createElement("div");
      sub.className = "date-sub";
      sub.textContent = `${arr.length} task${arr.length === 1 ? "" : "s"}`;
      header.append(title, sub);
      const list = document.createElement("ul");
      list.className = "task-list";
      arr.forEach(t => list.appendChild(renderTaskItem(t, conflicts)));
      holder.append(header, list);
      refs.calendarContainer.appendChild(holder);
    }
    if (!tasks.length) {
      const empty = document.createElement("div");
      empty.className = "date-group";
      empty.textContent = "No tasks yet. Add one to get started.";
      refs.calendarContainer.appendChild(empty);
    }
  };

  const populateFormForEdit = (task) => {
    refs.taskId.value = task.id;
    refs.title.value = task.title;
    const d = new Date(task.due);
    refs.date.value = formatDateKey(d);
    refs.time.value = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    refs.priority.value = task.priority;
    refs.description.value = task.description || "";
    refs.title.focus();
  };

  // ----------------------------- Form Handlers -----------------------------
  refs.taskForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = refs.title.value.trim();
    const date = refs.date.value;
    const time = refs.time.value;
    const priority = refs.priority.value;
    const description = refs.description.value.trim();
    if (!title || !date || !time) return;
    const due = parseDateTimeLocal(date, time);
    const existingId = refs.taskId.value;
    if (existingId) {
      const existing = state.tasks.find(t => t.id === existingId);
      if (existing) {
        existing.title = title;
        existing.priority = priority;
        existing.description = description;
        existing.due = +due;
        upsertTask(existing);
        pushAck(`Updated task: ${title} at ${toTimeString(due)} on ${toDateLabel(due)}`);
        speak(`Updated task ${title}`);
        alertIfConflict(existing);
      }
    } else {
      const t = createTask({ title, description, priority, due });
      upsertTask(t);
      pushAck(`Added task: ${title} at ${toTimeString(due)} on ${toDateLabel(due)}`);
      speak(`Added task ${title}`);
      alertIfConflict(t);
    }
    refs.taskForm.reset();
    refs.taskId.value = "";
  });

  refs.resetTaskBtn?.addEventListener("click", () => {
    refs.taskForm.reset();
    refs.taskId.value = "";
  });

  refs.clearAllBtn?.addEventListener("click", () => {
    if (confirm("Clear all tasks?")) {
      clearAllTasks();
      pushAck("All tasks cleared.");
      speak("All tasks cleared");
    }
  });

  // ----------------------------- Command Parsing -----------------------------
  const handleCommand = (raw) => {
    const text = String(raw || "").trim();
    if (!text) return;
    // Voice switch
    const mVoice = text.match(/change voice to (male|female)/i);
    if (mVoice) {
      state.settings.voiceGender = mVoice[1].toLowerCase();
      saveSettings(state.settings);
      const v = pickVoiceByGender(state.settings.voiceGender);
      if (v) refs.voiceSelect.value = v.name;
      const msg = `Voice changed to ${state.settings.voiceGender}`;
      pushAck(msg);
      speak(msg);
      return;
    }

    // Clear all
    if (/^clear all tasks$/i.test(text) || /^clear tasks$/i.test(text)) {
      clearAllTasks();
      pushAck("All tasks cleared.");
      speak("All tasks cleared");
      return;
    }

    // Check tasks for a date: today/tomorrow/specific date
    const checkRe = /check (?:my )?tasks(?: for)? (today|tomorrow|\d{4}-\d{2}-\d{2}|\w+ \d{1,2}(?:, \d{4})?)/i;
    const mCheck = text.match(checkRe);
    if (mCheck) {
      const when = parseNaturalDate(mCheck[1]);
      if (when) {
        const key = formatDateKey(when);
        const list = state.tasks.filter(t => formatDateKey(new Date(t.due)) === key);
        const names = list.map(t => t.title);
        const msg = names.length ? `You have ${list.length} task${list.length===1?"":"s"}: ${names.join(", ")}` : "No tasks found.";
        pushAck(msg);
        speak(msg);
      }
      return;
    }

    // Add / Schedule
    if (/^(add task|schedule)\b/i.test(text)) {
      const parsed = parseAddOrSchedule(text);
      if (parsed) {
        const t = createTask(parsed);
        upsertTask(t);
        const msg = `Added task ${t.title} for ${toTimeString(new Date(t.due))} on ${toDateLabel(new Date(t.due))}`;
        pushAck(msg);
        speak(msg);
        alertIfConflict(t);
      } else {
        pushAck("Sorry, I could not parse that add/schedule command.");
        speak("Sorry, I could not parse that.");
      }
      return;
    }

    // Delete
    const delMatch = text.match(/delete task (.+)/i);
    if (delMatch) {
      const title = delMatch[1].trim();
      const found = fuzzyFindByTitle(title);
      if (found) {
        deleteTask(found.id);
        pushAck(`Deleted task: ${found.title}`);
        speak(`Deleted task ${found.title}`);
      } else {
        pushAck("Task not found to delete.");
        speak("Task not found.");
      }
      return;
    }

    // Edit time
    const editMatch = text.match(/edit task (.+?) to (.+)/i);
    if (editMatch) {
      const title = editMatch[1].trim();
      const timePhrase = editMatch[2].trim();
      const found = fuzzyFindByTitle(title);
      if (found) {
        const when = parseNaturalDateTime(timePhrase, new Date(found.due));
        if (when) {
          found.due = +when;
          upsertTask(found);
          const msg = `Updated ${found.title} to ${toTimeString(when)} on ${toDateLabel(when)}`;
          pushAck(msg);
          speak(msg);
          alertIfConflict(found);
        }
      } else {
        pushAck("Task not found to edit.");
        speak("Task not found.");
      }
      return;
    }

    // Reschedule
    const resMatch = text.match(/reschedule (.+?) to (.+)/i);
    if (resMatch) {
      const title = resMatch[1].trim();
      const timePhrase = resMatch[2].trim();
      const found = fuzzyFindByTitle(title);
      if (found) {
        const when = parseNaturalDateTime(timePhrase, new Date());
        if (when) {
          found.due = +when;
          upsertTask(found);
          const msg = `Rescheduled ${found.title} to ${toTimeString(when)} on ${toDateLabel(when)}`;
          pushAck(msg);
          speak(msg);
          alertIfConflict(found);
        }
      } else {
        pushAck("Task not found to reschedule.");
        speak("Task not found.");
      }
      return;
    }

    pushAck("Command not recognized. Try: Add task buy groceries at 5 pm today");
    speak("Command not recognized");
  };

  refs.commandForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = refs.commandInput.value.trim();
    if (text) handleCommand(text);
    refs.commandInput.value = "";
  });

  // ----------------------------- Natural Language Parsing -----------------------------
  const parseAddOrSchedule = (text) => {
    // Examples: "Add task buy groceries at 5 pm today"
    //           "Schedule meeting tomorrow at 10 am"
    const addRe = /^(?:add task|schedule)\s+(.*)$/i;
    const m = text.match(addRe);
    if (!m) return null;
    const rest = m[1];
    // Try to split title and time using " at " or " to " or " on " keywords
    let title = rest;
    let whenPhrase = "";
    const splitters = [" at ", " on ", " for ", " to "];
    for (const s of splitters) {
      const idx = rest.toLowerCase().lastIndexOf(s);
      if (idx > 0) {
        title = rest.slice(0, idx);
        whenPhrase = rest.slice(idx + s.length);
        break;
      }
    }
    if (!whenPhrase) {
      // Fallback: end contains a time word like today/tomorrow or hh:mm
      const m2 = rest.match(/(today|tomorrow|next \w+|\d{1,2}(:\d{2})?\s*(am|pm)?|\d{4}-\d{2}-\d{2}).*$/i);
      if (m2) {
        title = rest.slice(0, m2.index).trim();
        whenPhrase = m2[0];
      }
    }
    title = title.trim();
    const when = parseNaturalDateTime(whenPhrase, new Date());
    if (!when) return null;
    return { title, description: "", priority: "Medium", due: when };
  };

  const fuzzyFindByTitle = (query) => {
    const ql = query.toLowerCase();
    return state.tasks.find(t => t.title.toLowerCase().includes(ql)) || null;
  };

  const parseNaturalDate = (phrase) => {
    const now = new Date();
    const low = String(phrase).toLowerCase().trim();
    if (low === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (low === "tomorrow") {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    // YYYY-MM-DD
    const mIso = low.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (mIso) {
      const [_, y, m, d] = mIso;
      return new Date(Number(y), Number(m) - 1, Number(d));
    }
    // e.g., next monday
    const mNext = low.match(/^next\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/);
    if (mNext) {
      const target = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].indexOf(mNext[1]);
      const d = new Date(now);
      const diff = (7 - d.getDay() + target) % 7 || 7; // at least next week
      d.setDate(d.getDate() + diff);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    // e.g., March 12, 2025
    const dt = Date.parse(phrase);
    if (!Number.isNaN(dt)) {
      const d = new Date(dt);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    return null;
  };

  const parseNaturalDateTime = (phrase, baseDate) => {
    const base = baseDate ? new Date(baseDate) : new Date();
    const low = String(phrase).toLowerCase().trim();
    // Extract date words
    let date = parseNaturalDate(low) || new Date(base.getFullYear(), base.getMonth(), base.getDate());
    // Extract time: hh[:mm] [am|pm]
    let hour = base.getHours();
    let minute = 0;
    const mTime = low.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (mTime) {
      hour = clamp(parseInt(mTime[1], 10), 0, 23);
      minute = mTime[2] ? clamp(parseInt(mTime[2], 10), 0, 59) : 0;
      const ampm = mTime[3]?.toLowerCase();
      if (ampm === "pm" && hour < 12) hour += 12;
      if (ampm === "am" && hour === 12) hour = 0;
    } else if (/noon/.test(low)) {
      hour = 12; minute = 0;
    } else if (/midnight/.test(low)) {
      hour = 0; minute = 0;
    }
    const d = new Date(date);
    d.setHours(hour, minute, 0, 0);
    return d;
  };

  // ----------------------------- Reminders -----------------------------
  let reminderTimers = [];
  const clearReminderTimers = () => {
    reminderTimers.forEach(id => clearTimeout(id));
    reminderTimers = [];
  };
  const scheduleAllReminders = () => {
    clearReminderTimers();
    const now = Date.now();
    for (const t of state.tasks) {
      if (t.completed) continue;
      const pre = t.due - 5 * 60 * 1000;
      if (pre > now) reminderTimers.push(setTimeout(() => remind(t, true), pre - now));
      if (t.due > now) reminderTimers.push(setTimeout(() => remind(t, false), t.due - now));
    }
  };
  const remind = (task, isPre) => {
    const msg = isPre ? `Reminder: ${task.title} in 5 minutes` : `Due now: ${task.title}`;
    pushAck(msg);
    speak(msg);
    // Browser notification (optional, if granted)
    if ("Notification" in window) {
      if (Notification.permission === "granted") new Notification("AI Assistant", { body: msg });
      else if (Notification.permission !== "denied") Notification.requestPermission();
    }
  };

  // ----------------------------- Toggle Views -----------------------------
  refs.toggleViewBtn?.addEventListener("click", () => {
    const isCalendar = !refs.calendarView.hasAttribute("hidden");
    if (isCalendar) {
      refs.calendarView.setAttribute("hidden", "");
      refs.dashboardView.removeAttribute("hidden");
      refs.toggleViewBtn.textContent = "Calendar";
      refs.toggleViewBtn.setAttribute("aria-pressed", "false");
    } else {
      refs.dashboardView.setAttribute("hidden", "");
      refs.calendarView.removeAttribute("hidden");
      refs.toggleViewBtn.textContent = "Dashboard";
      refs.toggleViewBtn.setAttribute("aria-pressed", "true");
    }
  });

  // ----------------------------- Init -----------------------------
  const initDefaultDateTime = () => {
    const now = new Date();
    refs.date.value = formatDateKey(now);
    refs.time.value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  };

  const boot = () => {
    initDefaultDateTime();
    state.tasks = sortTasks(state.tasks);
    render();
    pushAck("Assistant ready. Try: 'Add task buy groceries at 5 pm today'.");
    if (!("speechSynthesis" in window)) pushAck("Speech synthesis not supported in this browser.");
    if (!canRecognize) pushAck("Speech recognition not supported in this browser.");
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleAllReminders();
  });

  window.addEventListener("load", boot);
})();

