async function fetchTasks() {
  const res = await fetch(/api/tasks);
  return await res.json();
}

function addMessage(text, who) {
  const el = document.createElement(div);
  el.className = `message ${who}`;
  el.textContent = text;
  document.getElementById(messages).appendChild(el);
  el.scrollIntoView({ behavior: smooth, block: end });
}

async function renderTasks() {
  const list = document.getElementById(task-list);
  list.innerHTML = ;
  const tasks = await fetchTasks();
  for (const t of tasks) {
    const li = document.createElement(li);
    li.className = task-item;
    const cb = document.createElement(input);
    cb.type = checkbox;
    cb.checked = t.completed;
    cb.onchange = async () => {
      await fetch(`/api/tasks/${t.id}`, { method: PATCH, headers: { Content-Type: application/json }, body: JSON.stringify({ completed: cb.checked }) });
      renderTasks();
    };
    const span = document.createElement(span);
    span.className = title;
    span.textContent = t.title + (t.due_date ? ` (due ${new Date(t.due_date).toLocaleString()})` : );
    const del = document.createElement(button);
    del.textContent = Delete;
    del.onclick = async () => {
      await fetch(`/api/tasks/${t.id}`, { method: DELETE });
      renderTasks();
    };
    li.appendChild(cb);
    li.appendChild(span);
    li.appendChild(del);
    list.appendChild(li);
  }
}

async function sendMessage() {
  const input = document.getElementById(message-input);
  const text = input.value.trim();
  if (!text) return;
  addMessage(text, user);
  input.value = ;
  const res = await fetch(/api/chat, { method: POST, headers: { Content-Type: application/json }, body: JSON.stringify({ message: text })});
  const data = await res.json();
  addMessage(data.reply, bot);
  renderTasks();
}

document.getElementById(send).onclick = sendMessage;
document.getElementById(message-input).addEventListener(keydown, (e) => { if (e.key === Enter) sendMessage(); });

renderTasks();
