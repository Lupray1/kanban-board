(() => {
  'use strict';

  const STORAGE_KEY = 'workflow-line-board-v1';

  const DEFAULT_COLUMNS = [
    { id: 'queue',    name: 'Queue',        accent: '#8a8a8f' },
    { id: 'progress', name: 'In Progress',  accent: '#5b7c99' },
    { id: 'review',   name: 'Testing',   accent: '#e8a33d' },
    { id: 'done',     name: 'Resolved',      accent: '#5c8a5c' },
  ];

  const PRIORITY_COLOR = {
    low: '#5c8a5c',
    standard: '#5b7c99',
    high: '#e8a33d',
    urgent: '#c1443d',
  };

  const DEFAULT_TASKS = [
    
  ];

  /* ---------------- state ---------------- */
  let state = loadState();
  let editingTaskId = null;
  let selectedPriority = 'standard';

  function loadState(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw){
        const parsed = JSON.parse(raw);
        if(parsed.columns && parsed.tasks) return parsed;
      }
    }catch(e){ /* fall through to defaults */ }
    return { columns: DEFAULT_COLUMNS, tasks: DEFAULT_TASKS, nextId: 1007 };
  }

  function saveState(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }catch(e){ console.error('Could not save board state', e); }
  }

  /* ---------------- DOM refs ---------------- */
  const boardEl = document.getElementById('board');
  const searchInput = document.getElementById('searchInput');
  const newTaskBtn = document.getElementById('newTaskBtn');
  const resetBoardBtn = document.getElementById('resetBoardBtn');

  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalTitle = document.getElementById('modalTitle');
  const modalEyebrow = document.getElementById('modalEyebrow');
  const taskForm = document.getElementById('taskForm');
  const taskTitleInput = document.getElementById('taskTitle');
  const taskDescInput = document.getElementById('taskDesc');
  const taskColumnSelect = document.getElementById('taskColumn');
  const priorityPicker = document.getElementById('priorityPicker');
  const deleteTaskBtn = document.getElementById('deleteTaskBtn');
  const cancelBtn = document.getElementById('cancelBtn');
  const modalClose = document.getElementById('modalClose');

  /* ---------------- rendering ---------------- */
  function render(){
    const query = searchInput.value.trim().toLowerCase();
    boardEl.innerHTML = '';

    state.columns.forEach(col => {
      const tasks = state.tasks.filter(t => t.column === col.id && matchesQuery(t, query));

      const colEl = document.createElement('section');
      colEl.className = 'column';
      colEl.style.setProperty('--col-accent', col.accent);
      colEl.dataset.columnId = col.id;

      colEl.innerHTML = `
        <div class="column-head">
          <span class="column-name">${escapeHtml(col.name)}</span>
          <span class="column-count">${tasks.length}</span>
        </div>
        <div class="column-body" data-column-id="${col.id}"></div>
      `;

      const body = colEl.querySelector('.column-body');

      if(tasks.length === 0){
        const empty = document.createElement('div');
        empty.className = 'column-empty';
        empty.textContent = query ? 'NO MATCHES' : 'NO ORDERS ON THIS STATION';
        body.appendChild(empty);
      } else {
        tasks.forEach(task => body.appendChild(renderCard(task)));
      }

      attachDropZone(body);
      boardEl.appendChild(colEl);
    });
  }

  function matchesQuery(task, query){
    if(!query) return true;
    return task.title.toLowerCase().includes(query) || (task.desc || '').toLowerCase().includes(query);
  }

  function renderCard(task){
    const card = document.createElement('article');
    card.className = 'card';
    card.draggable = true;
    card.dataset.taskId = task.id;
    card.style.setProperty('--pri-color', PRIORITY_COLOR[task.priority] || PRIORITY_COLOR.standard);

    card.innerHTML = `
      <div class="card-top">
        <span class="card-id">#WO-${task.id}</span>
        <span class="card-pri">${task.priority.toUpperCase()}</span>
      </div>
      <h3 class="card-title">${escapeHtml(task.title)}</h3>
      ${task.desc ? `<p class="card-desc">${escapeHtml(task.desc)}</p>` : ''}
    `;

    card.addEventListener('click', () => openModal(task.id));

    card.addEventListener('dragstart', () => {
      card.classList.add('dragging');
      card.dataset.dragging = 'true';
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
    });

    return card;
  }

  function escapeHtml(str){
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ---------------- drag and drop ---------------- */
  function attachDropZone(body){
    body.addEventListener('dragover', e => {
      e.preventDefault();
      body.classList.add('drag-over');
      const dragging = boardEl.querySelector('.card.dragging');
      if(!dragging) return;
      const after = getDragAfterElement(body, e.clientY);
      if(after == null){
        body.appendChild(dragging);
      } else {
        body.insertBefore(dragging, after);
      }
    });

    body.addEventListener('dragleave', e => {
      if(e.target === body) body.classList.remove('drag-over');
    });

    body.addEventListener('drop', e => {
      e.preventDefault();
      body.classList.remove('drag-over');
      const dragging = boardEl.querySelector('.card.dragging');
      if(!dragging) return;
      const taskId = Number(dragging.dataset.taskId);
      const newColumnId = body.dataset.columnId;
      const task = state.tasks.find(t => t.id === taskId);
      if(task && task.column !== newColumnId){
        task.column = newColumnId;
        saveState();
      }
      render();
    });
  }

  function getDragAfterElement(container, y){
    const cards = [...container.querySelectorAll('.card:not(.dragging)')];
    return cards.reduce((closest, card) => {
      const box = card.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if(offset < 0 && offset > closest.offset){
        return { offset, element: card };
      }
      return closest;
    }, { offset: -Infinity, element: null }).element;
  }

  /* ---------------- modal ---------------- */
  function populateColumnSelect(){
    taskColumnSelect.innerHTML = state.columns
      .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join('');
  }

  function setPriority(pri){
    selectedPriority = pri;
    priorityPicker.querySelectorAll('.pri-opt').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.pri === pri);
    });
  }

  function openModal(taskId){
    populateColumnSelect();

    if(taskId){
      const task = state.tasks.find(t => t.id === taskId);
      if(!task) return;
      editingTaskId = taskId;
      modalEyebrow.textContent = `EDITING #WO-${task.id}`;
      modalTitle.textContent = 'Edit Work Order';
      taskTitleInput.value = task.title;
      taskDescInput.value = task.desc || '';
      taskColumnSelect.value = task.column;
      setPriority(task.priority);
      deleteTaskBtn.style.display = 'inline-block';
    } else {
      editingTaskId = null;
      modalEyebrow.textContent = 'NEW WORK ORDER';
      modalTitle.textContent = 'Create Work Order';
      taskForm.reset();
      taskColumnSelect.value = state.columns[0].id;
      setPriority('standard');
      deleteTaskBtn.style.display = 'none';
    }

    modalBackdrop.classList.add('open');
    setTimeout(() => taskTitleInput.focus(), 30);
  }

  function closeModal(){
    modalBackdrop.classList.remove('open');
    editingTaskId = null;
  }

  taskForm.addEventListener('submit', e => {
    e.preventDefault();
    const title = taskTitleInput.value.trim();
    if(!title) return;
    const desc = taskDescInput.value.trim();
    const column = taskColumnSelect.value;

    if(editingTaskId){
      const task = state.tasks.find(t => t.id === editingTaskId);
      Object.assign(task, { title, desc, column, priority: selectedPriority });
    } else {
      state.tasks.push({
        id: state.nextId++,
        title, desc, column,
        priority: selectedPriority,
      });
    }

    saveState();
    render();
    closeModal();
  });

  deleteTaskBtn.addEventListener('click', () => {
    if(editingTaskId == null) return;
    state.tasks = state.tasks.filter(t => t.id !== editingTaskId);
    saveState();
    render();
    closeModal();
  });

  priorityPicker.addEventListener('click', e => {
    const btn = e.target.closest('.pri-opt');
    if(btn) setPriority(btn.dataset.pri);
  });

  newTaskBtn.addEventListener('click', () => openModal(null));
  resetBoardBtn.addEventListener('click', () => {
    const confirmed = confirm('Reset the board? This will erase all saved work orders and restore the defaults.');
    if(!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    state = { columns: DEFAULT_COLUMNS, tasks: DEFAULT_TASKS, nextId: 1007 };
    saveState();
    render();
  });
  cancelBtn.addEventListener('click', closeModal);
  modalClose.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', e => {
    if(e.target === modalBackdrop) closeModal();
  });
  document.addEventListener('keydown', e => {
    if(e.key === 'Escape' && modalBackdrop.classList.contains('open')) closeModal();
  });

  searchInput.addEventListener('input', render);

  /* ---------------- init ---------------- */
  render();
})();
