'use strict';

const showSubordinateEditor = (() => {
  const editor = $('#subordinateEditor');
  const owner = $('#subordinateOwner');
  const date = $('#subordinateDate');
  const level = $('#subordinateLevel');
  const uid = $('#subordinateUid');
  const summary = $('#subordinateSummary');
  const records = $('#subordinateRecords');
  const addRecord = $('#addSubordinate');
  const status = $('#subordinateStatus');
  const pages = $('#subordinatePages');
  const summaryFields = [
    ['recahrge_count', 'Deposit number', '1'],
    ['recahrge_amount_sum', 'Deposit amount', 'any'],
    ['bet_count_sum', 'Number of bettors', '1'],
    ['bet_amount_sum', 'Total bet', 'any'],
    ['first_recahrge_count', 'Number of people making first deposit', '1'],
    ['first_recahrge_amount_sum', 'First deposit amount', 'any']
  ];
  const recordFields = [
    ['level', 'Level', '1', 1],
    ['recharge_amount', 'Deposit amount', 'any'],
    ['bet_amount', 'Bet amount', 'any'],
    ['commission_amount', 'Commission', 'any'],
    ['search_time', 'Time', null]
  ];

  let report;
  let request = 0;


  function message(element, text) {
    element.textContent = text;
    element.hidden = !text;
  }

  function fieldInput(field, label, step, row, className) {
    const type = step ? `type="number" min="${['level', 'subordinate_uid'].includes(field) ? 1 : 0}" step="${step}" required` : 'type="text"';
    const value = row?.[field] ?? (step ? 0 : '');
    return `<input class="${className}" aria-label="${label}" name="${field}" ${type} value="${esc(value)}">`;
  }

  function renderRecord(row, isNew = false) {
    const fields = isNew ? [['subordinate_uid', 'Subordinate UID', '1'], ...recordFields] : recordFields;
    const title = isNew ? 'New subordinate' : `UID:${esc(row.subordinate_uid)}`;
    return `<form class="subordinate-record" data-record="${isNew ? '' : esc(row.id)}">
      <span class="subordinate-record-title">${title}</span>
      ${fields.map(([field, label, step]) =>
        `<label class="subordinate-record-line"><span>${label}</span>${fieldInput(field, label, step, row, 'subordinate-record-value')}</label>`
      ).join('')}
      ${isNew ? '<button type="button" class="subordinate-save" data-cancel-record>Cancel</button>' : ''}
      <button class="subordinate-save">${isNew ? 'Add record' : 'Save record'}</button>
    </form>`;
  }

  function render() {
    summary.innerHTML = summaryFields.map(([field, label, step]) =>
      `<label class="subordinate-metric">${fieldInput(field, label, step, report.summary, 'subordinate-value')}<span>${label}</span></label>`
    ).join('') + '<button class="subordinate-save">Save summary</button>';
    records.innerHTML = report.records.map(row => renderRecord(row)).join('');
    addRecord.hidden = false;
    addRecord.disabled = false;
    summary.hidden = false;
    pages.hidden = report.pageCount < 2;
    $('#subordinatePageLabel').textContent = `${report.page} / ${report.pageCount}`;
    $('#subordinatePrev').disabled = report.page <= 1;
    $('#subordinateNext').disabled = report.page >= report.pageCount;
  }

  async function load(filters, success = '') {
    const current = ++request;
    summary.hidden = true;
    addRecord.hidden = true;
    pages.hidden = true;
    records.replaceChildren();
    message(status, 'Loading report…');
    try {
      const loaded = await api('subordinate-report', filters);
      if (current !== request) return;
      report = loaded;
      owner.value = report.userId;
      date.value = report.date;
      level.replaceChildren(new Option('All', '-1'), ...report.levels.map(value => new Option('Level ' + value, value)));
      level.value = (filters.level ?? -1).toString();
      if (!level.value) level.value = '-1';
      render();
      message(status, success || (report.records.length ? '' : 'No subordinate records for these filters.'));
    } catch (error) {
      if (current === request) message(status, error.message);
    }
  }

  function filters(page = 1) {
    return {
      userId: report?.userId,
      date: date.value,
      level: Number(level.value),
      uid: uid.value ? uid.valueAsNumber : null,
      page
    };
  }

  async function save(form, table, rowId) {
    const activeReport = report;
    const version = request;
    const data = Object.fromEntries([...form.querySelectorAll('input')].map(input =>
      [input.name, input.type === 'number' ? input.valueAsNumber : input.value]
    ));
    const controls = [...form.elements];
    controls.forEach(control => control.disabled = true);
    message(status, 'Saving...');
    try {
      const result = rowId == null
        ? await api('insert', {table, data: {owner_user_id: activeReport.userId, report_date: activeReport.date, ...data}})
        : await api('update', {table, key: {id: rowId}, data});
      if (result.changes === 0) throw new Error('This entry no longer exists. Reload the report.');
      if (version !== request) return;
      if (form === summary) {
        activeReport.summary = {...data, id: rowId ?? result.lastInsertRowid};
      }
      if (table === 'team_daily_records' && rowId == null) {
        uid.value = data.subordinate_uid;
        await load({userId: activeReport.userId, date: activeReport.date, uid: data.subordinate_uid}, 'Subordinate added.');
        return;
      }
      message(status, 'Changes saved.');
    } catch (error) {
      if (version === request) message(status, error.message);
    } finally {
      controls.forEach(control => control.disabled = false);
    }
  }

  summary.addEventListener('submit', event => {
    event.preventDefault();
    save(summary, 'team_daily_summaries', report.summary?.id);
  });
  records.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    save(form, 'team_daily_records', form.dataset.record ? Number(form.dataset.record) : null);
  });

  records.addEventListener('click', event => {
    const cancel = event.target.closest('[data-cancel-record]');
    if (!cancel) return;
    cancel.closest('form').remove();
    addRecord.disabled = false;
    addRecord.focus();
  });

  addRecord.onclick = () => {
    addRecord.disabled = true;
    records.insertAdjacentHTML('afterbegin', renderRecord({
      subordinate_uid: uid.value ? uid.valueAsNumber : '',
      level: Number(level.value) > 0 ? Number(level.value) : 1,
      search_time: report.date
    }, true));
    records.querySelector('[name="subordinate_uid"]').focus();
  };

  $('#subordinateBack').onclick = () => {
    request++;
    goToAdminHome();
  };
  $('#subordinateOwnerForm').onsubmit = event => {
    event.preventDefault();
    report = undefined;
    uid.value = '';
    date.value = '';
    level.value = '-1';
    load({userId: owner.valueAsNumber});
  };
  $('#subordinateSearch').onsubmit = event => {
    event.preventDefault();
    if (report) load(filters());
  };
  date.onchange = () => {
    if (report && date.value) load({...filters(), level: -1});
  };
  level.onchange = () => { if (report) load(filters()); };
  $('#subordinatePrev').onclick = () => load(filters(report.page - 1));
  $('#subordinateNext').onclick = () => load(filters(report.page + 1));

  return () => {
    editor.classList.remove('hidden');
    $('#dashboard').classList.add('subordinate-open');
    owner.focus();
    load(report ? filters(report.page) : {});
  };
})();
