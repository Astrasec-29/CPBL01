const SUBJECTS = ['Maths', 'Physics', 'Chemistry', 'C Prog', 'English'];

const message = document.getElementById('message');
const result = document.getElementById('result');
const sectionSelect = document.getElementById('section-select');

function getSection() {
  return sectionSelect.value;
}

document.getElementById('logout').addEventListener('click', async () => {
  try {
    const response = await fetch('/api/logout', { method: 'POST' });

    if (!response.ok) {
      throw new Error('Unable to log out. Please try again.');
    }

    window.location.replace('/');
  } catch (error) {
    showMessage(error.message || 'Unable to reach the server.', true);
  }
});

// Store chart instances
const charts = {};

// Escape HTML for safety
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Show messages
function showMessage(text, isError) {
  message.textContent = text;
  message.className = isError ? 'error' : 'success';
}

// API request
async function request(url, options = {}) {
  let response;

  try {
    response = await fetch(url, options);
  } catch (err) {
    throw new Error('Cannot reach server. Is node server.js running?');
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Server error: ' + response.status);
  }

  if (data.error) {
    throw new Error(data.error);
  }

  if (!Array.isArray(data.lines)) {
    if (data.message) return data;
    throw new Error('Invalid server response.');
  }

  if (data.lines.length > 0 &&
      data.lines[0].startsWith('ERROR|')) {
    throw new Error(data.lines[0].split('|')[1]);
  }

  return data.lines;
}

// Convert records into student objects
function getStudents(lines) {
  return lines.map(line => {
    const f = line.split('|');

    if (f.length < 11) return null;

    return {
      usn: f[0],
      name: f[1],
      marks: f.slice(2, 7).map(Number),
      total: Number(f[7]),
      average: Number(f[8]),
      percent: Number(f[9]),
      status: f[10].trim().toUpperCase()
    };
  }).filter(s => s &&
    s.marks.every(Number.isFinite) &&
    Number.isFinite(s.total) &&
    Number.isFinite(s.average)
  );
}

function updateSummary(lines) {
  const students = getStudents(lines);
  const passing = students.filter(student => student.status === 'PASS').length;
  const average = students.length
    ? students.reduce((sum, student) => sum + student.average, 0) / students.length
    : 0;

  document.getElementById('total-students').textContent = students.length;
  document.getElementById('passing-students').textContent = passing;
  document.getElementById('failing-students').textContent = students.length - passing;
  document.getElementById('class-average').textContent =
    students.length ? `${average.toFixed(1)}%` : '0%';
}

// Destroy old charts
function destroyChart(name) {
  if (charts[name]) {
    charts[name].destroy();
    delete charts[name];
  }
}

// Create chart
function createChart(name, canvasId, config) {
  const canvas = document.getElementById(canvasId);

  if (!canvas) {
    console.error('Canvas not found:', canvasId);
    return;
  }

  if (typeof Chart === 'undefined') {
    console.error('Chart.js is not loaded.');
    return;
  }

  destroyChart(name);
  charts[name] = new Chart(canvas, config);
}

// 1. Student Performance Chart
function renderPerformanceChart(students) {
  createChart('performance', 'performanceChart', {
    type: 'bar',

    data: {
      labels: students.map(s => s.name),

      datasets: [{
        label: 'Average Marks',
        data: students.map(s => s.average),
        backgroundColor: '#3498db',
        borderColor: '#2980b9',
        borderWidth: 1
      }]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      scales: {
        y: {
          beginAtZero: true,
          max: 100
        }
      }
    }
  });
}

// 2. Subject Average Chart
function renderSubjectChart(students) {
  const averages = SUBJECTS.map((subject, index) => {
    if (!students.length) return 0;

    const total = students.reduce(
      (sum, s) => sum + s.marks[index], 0
    );

    return Number((total / students.length).toFixed(2));
  });

  createChart('subject', 'subjectChart', {
    type: 'bar',

    data: {
      labels: SUBJECTS,

      datasets: [{
        label: 'Subject Average',
        data: averages,

        backgroundColor: [
          '#3498db',
          '#2ecc71',
          '#f1c40f',
          '#9b59b6',
          '#e67e22'
        ]
      }]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      scales: {
        y: {
          beginAtZero: true,
          max: 100
        }
      }
    }
  });
}

// 3. Pass vs Fail Chart
function renderPassFailChart(students) {
  const passed = students.filter(
    s => s.status === 'PASS'
  ).length;

  const failed = students.filter(
    s => s.status === 'FAIL'
  ).length;

  createChart('passFail', 'passFailChart', {
    type: 'pie',

    data: {
      labels: ['Passed', 'Failed'],

      datasets: [{
        data: [passed, failed],

        backgroundColor: [
          '#2ecc71',
          '#e74c3c'
        ],

        borderWidth: 2
      }]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false
    }
  });
}

// 4. Top 5 Students Chart
function renderTopStudentsChart(students) {
  const topStudents = [...students]
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .reverse();

  createChart('topStudents', 'topStudentsChart', {
    type: 'bar',

    data: {
      labels: topStudents.map(s => s.name),

      datasets: [{
        label: 'Total Marks',
        data: topStudents.map(s => s.total),
        backgroundColor: '#9b59b6'
      }]
    },

    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,

      scales: {
        x: {
          beginAtZero: true
        }
      }
    }
  });
}

// Display all charts
function renderCharts(lines) {
  const students = getStudents(lines);

  if (!students.length) {
    Object.keys(charts).forEach(destroyChart);
    return;
  }

  renderPerformanceChart(students);
  renderSubjectChart(students);
  renderPassFailChart(students);
  renderTopStudentsChart(students);
}

// =================================
// DISPLAY TABLE WITH DELETE ICON
// =================================

function renderTable(lines) {

  if (lines.length === 0) {
    result.innerHTML = '<p>No records yet.</p>';
    return;
  }

  let html = `
    <table>
      <thead>
        <tr>
          <th>USN</th>
          <th>Name</th>
  `;

  for (const subject of SUBJECTS) {
    html += `<th>${subject}</th>`;
  }

  html += `
          <th>Total</th>
          <th>Average</th>
          <th>Percent</th>
          <th>Result</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody>
  `;

  for (const line of lines) {

    const fields = line.split('|');

    if (fields.length < 11) continue;

    const usn = fields[0];

    html += '<tr>';

    fields.forEach((cell, index) => {

      const isResult = index === fields.length - 1;

      const cssClass = isResult
        ? (cell.trim() === 'PASS' ? 'pass' : 'fail')
        : '';

      html += `
        <td class="${cssClass}">
          ${escapeHtml(cell)}
        </td>
      `;
    });

    // New Action column with delete button
    html += `
      <td>
        <button
          type="button"
          class="delete-student"
          data-usn="${escapeHtml(usn)}"
          title="Delete student"
          aria-label="Delete student ${escapeHtml(fields[1])} (${escapeHtml(usn)})"
          style="
            background:#e74c3c;
            color:white;
            border:none;
            padding:5px 9px;
            border-radius:5px;
            cursor:pointer;
          "
        >
          🗑️
        </button>
      </td>
    `;

    html += '</tr>';
  }

  html += `
      </tbody>
    </table>
  `;

  result.innerHTML = html;
}

// =================================
// STATISTICS
// =================================

function renderStats(lines) {
  let html = '<div class="card">';

  for (const line of lines) {
    const f = line.split('|');

    if (f[0] === 'TOP') {
      html += `<p><b>Topper:</b> ${escapeHtml(f[1])}
        (Total ${escapeHtml(f[2])}, ${escapeHtml(f[3])}%)</p>`;

    } else if (f[0] === 'HIGH') {
      html += `<p><b>${escapeHtml(f[1])} highest:</b>
        ${escapeHtml(f[2])} (${escapeHtml(f[3])})</p>`;

    } else if (f[0] === 'LOW') {
      html += `<p><b>${escapeHtml(f[1])} lowest:</b>
        ${escapeHtml(f[2])} (${escapeHtml(f[3])})</p>`;

    } else if (f[0] === 'BAND') {
      html += `<p>Grade ${escapeHtml(f[1])}:
        ${escapeHtml(f[2])} student(s)</p>`;

    } else if (f[0] === 'PASSFAIL') {
      html += `<p>Passed: ${escapeHtml(f[1])}
        &nbsp; Failed: ${escapeHtml(f[2])}</p>`;
    }
  }

  html += '</div>';
  document.getElementById('stats-result').innerHTML = html;
}

function renderStudentReports(lines) {
  const students = getStudents(lines);
  const reportResult = document.getElementById('report-result');

  if (!students.length) {
    reportResult.innerHTML = '<div class="empty-state">No matching student reports found.</div>';
    return 0;
  }

  reportResult.innerHTML = students.map(student => {
    const subjects = SUBJECTS.map((subject, index) => `
      <div class="report-subject">
        <span>${escapeHtml(subject)}</span>
        <strong>${escapeHtml(student.marks[index])}<small> / 100</small></strong>
      </div>
    `).join('');
    const statusClass = student.status === 'PASS' ? 'pass' : 'fail';

    return `
      <article class="student-report">
        <div class="report-header">
          <div>
            <p class="eyebrow">STUDENT ACADEMIC REPORT</p>
            <h3>${escapeHtml(student.name)}</h3>
            <p class="report-usn">USN: ${escapeHtml(student.usn)}</p>
          </div>
          <span class="report-status ${statusClass}">${escapeHtml(student.status)}</span>
        </div>
        <div class="report-subjects">${subjects}</div>
        <div class="report-summary">
          <div><span>Total marks</span><strong>${escapeHtml(student.total)} <small>/ 500</small></strong></div>
          <div><span>Average</span><strong>${escapeHtml(student.average)}%</strong></div>
          <div><span>Percentage</span><strong>${escapeHtml(student.percent)}%</strong></div>
        </div>
      </article>
    `;
  }).join('');

  return students.length;
}

// =================================
// ADD STUDENT
// =================================

document.getElementById('add-form')
  .addEventListener('submit', async event => {

    event.preventDefault();

    const marks = [
      ...document.querySelectorAll('.mark')
    ].map(input => input.value);

    try {

      await request('/api/students', {
        method: 'POST',

        headers: {
          'Content-Type': 'application/json'
        },

        body: JSON.stringify({
          usn: document.getElementById('usn').value,
          name: document.getElementById('name').value,
          marks: marks,
          section: getSection()
        })
      });

      showMessage('Student added successfully!', false);

      event.target.reset();

      document.getElementById('show-all').click();

    } catch (err) {
      showMessage(err.message, true);
    }
  });

// =================================
// SHOW ALL STUDENTS
// =================================

document.getElementById('show-all')
  .addEventListener('click', async () => {

    try {

      const lines = await request(
        `/api/students?section=${encodeURIComponent(getSection())}`
      );

      updateSummary(lines);
      renderTable(lines);
      renderCharts(lines);

      showMessage('', false);

    } catch (err) {
      showMessage(err.message, true);
    }
  });

// =================================
// SEARCH STUDENTS
// =================================

document.getElementById('search-form')
  .addEventListener('submit', async event => {

    event.preventDefault();

    const type = document.getElementById('search-type').value;
    const text = document.getElementById('search-text').value.trim();

    try {

      const lines = await request(
        `/api/search?type=${encodeURIComponent(type)}&q=${encodeURIComponent(text)}&section=${encodeURIComponent(getSection())}`
      );

      renderTable(lines);
      renderCharts(lines);

      showMessage('', false);

    } catch (err) {
      showMessage(err.message, true);
    }
  });

// =================================
// SHOW STATISTICS
// =================================

document.getElementById('show-stats')
  .addEventListener('click', async () => {

    try {

      const lines = await request(
        `/api/stats?section=${encodeURIComponent(getSection())}`
      );

      renderStats(lines);

      showMessage('', false);

    } catch (err) {
      showMessage(err.message, true);
    }
  });

// =================================
// STUDENT REPORTS
// =================================

document.getElementById('report-search-form')
  .addEventListener('submit', async event => {

    event.preventDefault();

    const type = document.getElementById('report-search-type').value;
    const text = document.getElementById('report-search-text').value.trim();
    const reportMessage = document.getElementById('report-message');
    const reportResult = document.getElementById('report-result');

    if (!text) {
      reportResult.innerHTML = '';
      reportMessage.textContent = 'Enter a USN or student name to search.';
      reportMessage.className = 'report-message error';
      return;
    }

    try {
      const lines = await request(
        `/api/search?type=${encodeURIComponent(type)}&q=${encodeURIComponent(text)}&section=${encodeURIComponent(getSection())}`
      );
      const count = renderStudentReports(lines);
      reportMessage.textContent = count
        ? `${count} student report${count === 1 ? '' : 's'} found.`
        : 'No matching student reports found.';
      reportMessage.className = 'report-message';
    } catch (err) {
      reportResult.innerHTML = '';
      reportMessage.textContent = err.message;
      reportMessage.className = 'report-message error';
    }
  });

// =================================
// DELETE STUDENT FUNCTIONALITY
// =================================

result.addEventListener('click', async event => {

  const button = event.target.closest('.delete-student');

  if (!button) return;

  const usn = button.dataset.usn;

  // Confirmation before deletion
  const confirmDelete = confirm(
    `Are you sure you want to permanently delete student with USN ${usn}?`
  );

  if (!confirmDelete) return;

  button.disabled = true;

  try {

    // Send DELETE request to server
    await request(
      `/api/students/${encodeURIComponent(usn)}?section=${encodeURIComponent(getSection())}`,
      {
        method: 'DELETE'
      }
    );

    showMessage(
      `Student with USN ${usn} deleted successfully!`,
      false
    );

    // Refresh table and all four charts
    document.getElementById('show-all').click();

  } catch (err) {

    showMessage(err.message, true);

    button.disabled = false;

  }

});

// =================================
// LOAD RECORDS WHEN PAGE OPENS
// =================================

document.addEventListener('DOMContentLoaded', () => {

  const navLinks = [...document.querySelectorAll('.nav-link')];
  const breadcrumb = document.querySelector('.breadcrumb strong');
  const panels = [...document.querySelectorAll('.panel-view')];
  const panelNames = {
    overview: 'Overview',
    students: 'Student records',
    'add-student': 'Add a student',
    analytics: 'Analytics',
    reports: 'Reports'
  };

  function showPanel(panelId) {
    if (!panelNames[panelId]) return;

    panels.forEach(panel => {
      panel.hidden = panel.id !== panelId;
    });

    navLinks.forEach(link => {
      link.classList.toggle('active', link.getAttribute('href') === `#${panelId}`);
    });

    breadcrumb.textContent = panelNames[panelId];
  }

  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', event => {
      const panelId = link.getAttribute('href').slice(1);
      if (!panelNames[panelId]) return;

      event.preventDefault();
      if (window.location.hash === `#${panelId}`) {
        showPanel(panelId);
      } else {
        window.location.hash = panelId;
      }
    });
  });

  window.addEventListener('hashchange', () => {
    showPanel(window.location.hash.slice(1) || 'overview');
  });

  showPanel(window.location.hash.slice(1) || 'overview');
  document.getElementById('show-all').click();

});

sectionSelect.addEventListener('change', () => {
  document.getElementById('search-text').value = '';
  document.getElementById('report-search-text').value = '';
  document.getElementById('report-result').innerHTML = '';
  document.getElementById('report-message').textContent =
    'Search for a student to view their report.';
  document.getElementById('report-message').className = 'report-message';
  document.getElementById('stats-result').innerHTML = '';
  document.getElementById('show-all').click();
});
