const panel = document.querySelector('#panel');
const dialog = document.querySelector('#detail');
const statusOptions = ['Not contacted','Approved','Replied','Bounced','Opted out','Closed — no response'];
let data, view = 'overview', query = '', filter = '', selected;

const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const button = (text, fn, cls) => {
  const node = element('button', text, cls);
  node.type = 'button';
  node.onclick = fn;
  return node;
};
function sourceLink(url, label) {
  try {
    const target = new URL(url);
    if (!['https:', 'http:'].includes(target.protocol)) return null;
    const link = element('a', label);
    link.href = target.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch { return null; }
}
function notify(text, error = false) {
  const notice = document.querySelector('#notice');
  notice.textContent = text;
  notice.dataset.error = error;
  notice.hidden = false;
}
let loadFailure;
const settingsUrl = 'https://vercel.com/sajjadch290-9394/corvin-web-crm/settings/environment-variables';
const metricNames = ['Prospects', 'Drafts to review', 'Follow-ups due', 'Replies'];
async function refresh() {
  const panelState = await fetch('/api/state');
  const result = await panelState.json().catch(() => ({}));
  if (!panelState.ok) {
    loadFailure = result;
    render();
    return false;
  }
  loadFailure = null;
  data = result;
  render();
  if (dialog.open && selected) showLead(selected);
  return true;
}
function renderUnavailable() {
  const setup = element('section',undefined,'setup');
  const icon = element('span','i','setup-icon');
  icon.setAttribute('aria-hidden','true');
  const copy = element('div');
  const missing = loadFailure.code === 'database_not_configured';
  copy.append(element('h2',missing ? 'Connect your database' : 'Workspace data unavailable'),
    element('p',missing ? 'Add DATABASE_URL to your Vercel Production environment and redeploy to load your leads, drafts, and activity.' :
      (loadFailure.error || 'The CRM could not load its records. Try refreshing the connection.')));
  const actions = element('div',undefined,'actions');
  if (missing) actions.append(sourceLink(settingsUrl,'Open Vercel settings'));
  actions.append(button('Retry connection',retry,'plain'));
  copy.append(actions);
  setup.append(icon,copy);
  panel.replaceChildren(setup);
}
async function retry() {
  panel.setAttribute('aria-busy','true');
  try { await refresh(); }
  catch { loadFailure = {}; render(); }
}
async function post(path, payload) {
  try {
    const response = await fetch('/api/' + path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    if (await refresh()) notify(result.message);
    return true;
  } catch (error) {
    notify(error.message, true);
    if (dialog.open) document.querySelector('#detail-message').textContent = error.message;
    return false;
  }
}
function canApproveDraft(lead) {
  const row = lead.source;
  return !lead.last_contact && row[7] && row[16] && row[17] &&
    ['Not contacted','Approved'].includes(lead.status);
}

function approveDraftButton(lead, cls) {
  const label = lead.status === 'Approved' ? 'Save to mailbox Drafts' : 'Approve draft';
  return button(label, async event => {
    const trigger = event.currentTarget;
    trigger.disabled = true;
    try {
      await post('lead', {id:lead.id, action:'approve'});
    } finally {
      trigger.disabled = false;
    }
  }, cls);
}

function categories() {
  return [
    ['Prospects',data.leads.length],
    ['Drafts to review',data.leads.filter(x => x.source[17] && x.status === 'Not contacted').length],
    ['Follow-ups due',data.leads.filter(x => x.status === 'Sent' && x.followup && x.followup <= data.today).length],
    ['Replies',data.leads.filter(x => x.status === 'Replied').length]
  ];
}
function render() {
  panel.setAttribute('aria-busy','false');
  document.querySelector('#new-lead').disabled = Boolean(loadFailure);
  const metrics = data && !loadFailure ? categories() : metricNames.map(name => [name,'—']);
  document.querySelector('#metrics').replaceChildren(...metrics.map(([name,n]) => {
    const card = element('div', undefined, 'metric');
    card.dataset.pending = Boolean(loadFailure);
    card.append(element('strong',n),element('span',name));
    return card;
  }));
  panel.replaceChildren();
  if (loadFailure) { renderUnavailable(); return; }
  const lahore = view === 'lahore-barbers';
  document.querySelector('#metrics').hidden = lahore;
  document.querySelector('#new-lead').hidden = lahore;
  if (lahore) {
    const wrap = element('div', undefined, 'scroll');
    const table = element('table');
    const head = table.createTHead().insertRow();
    for (const label of ['Shop name', 'Website', 'Phone number']) head.append(element('th', label));
    const body = table.createTBody();
    for (const [name, website, phone] of data.lahore_barbers || []) {
      const row = body.insertRow();
      row.insertCell().textContent = name;
      row.insertCell().append(sourceLink(website, 'Open website') || 'No website verified');
      row.insertCell().textContent = phone;
    }
    wrap.append(table);
    panel.append(wrap);
    return;
  }
  if (view === 'overview') {
    const grid = element('div', undefined, 'overview-grid');
    const groups = [
      ['Ready for review', data.leads.filter(x => x.source[17] && x.status === 'Not contacted'), 'drafts', x => x.source[16]],
      ['Upcoming follow-ups', data.leads.filter(x => x.status === 'Sent' && x.followup).sort((a,b) => a.followup.localeCompare(b.followup)), 'followups', x => x.followup]
    ];
    for (const [title, leads, route, description] of groups) {
      const section = element('section', undefined, 'overview-box');
      section.append(element('h2', title));
      for (const lead of leads.slice(0,5)) {
        const row = element('div', undefined, 'overview-row');
        row.append(button(lead.source[1], () => showLead(lead.id), 'link'), element('span', description(lead), 'muted'));
        section.append(row);
      }
      if (!leads.length) section.append(element('p','Nothing queued here yet.','muted'));
      section.append(button('View queue', () => document.querySelector('[data-view="' + route + '"]').click(), 'plain'));
      grid.append(section);
    }
    panel.append(grid);
    return;
  }
  if (view === 'settings') {
    for (const [name,text,route,last] of [
      ['Google Sheets','Imports Houston leads, research, and drafts from the existing discovery workflow.','sheets',data.sheets],
      ['Namecheap Private Email','Syncs inbox replies and Sent messages for sajjad@corvinweb.com. Only messages that match a single lead are recorded.','inbox',data.inbox]
    ]) {
      const row = element('div',undefined,'connection');
      row.append(element('h2',name),element('p',text),element('p',last ? 'Last sync ' + last : 'Live sync has not run yet.','muted'));
      const tools = element('div', undefined, 'actions');
      const sync = button('Sync now', async e => {
        const target = e.currentTarget;
        target.disabled = true;
        await post(route, {});
        target.disabled = false;
      });
      if (route === 'sheets') {
        sync.disabled = !data.sheets_configured;
        tools.append(sync, sourceLink(data.sheet_url, 'Open Houston lead sheet'));
        if (!data.sheets_configured) {
          row.append(element('p','Share the lead sheet with your Google service account as Viewer, then configure the Google workload identity provider and service account email in Vercel.','muted'));
          tools.append(sourceLink(settingsUrl, 'Open Vercel settings'));
        }
      } else {
        tools.append(sync);
      }
      row.append(tools);
      panel.append(row);
    }
    return;
  }
  if (view === 'inbox' || view === 'activity') {
    const events = view === 'inbox' ? data.activity.filter(x => x.kind === 'Inbox message') : data.activity;
    for (const item of events) {
      const event = element('div',undefined,'event');
      const lead = data.leads.find(x => x.id === item.lead);
      event.append(lead ? button(lead.source[1],() => showLead(item.lead),'link') : element('h3',item.kind),element('div',item.kind + ' · ' + item.at,'muted'),element('p',item.detail));
      panel.append(event);
    }
    if (!events.length) panel.append(element('p','No matched replies yet.','empty'));
    return;
  }
  const toolbar = element('div',undefined,'toolbar');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Search shop, contact or email';
  search.setAttribute('aria-label','Search leads');
  search.value = query;
  search.oninput = () => {query = search.value; drawRows();};
  const select = element('select');
  select.setAttribute('aria-label','Filter outreach status');
  for (const status of ['', ...statusOptions.slice(0,2),'Sent',...statusOptions.slice(2)]) {
    const option = element('option',status || 'All outreach statuses');
    option.value = status;
    select.append(option);
  }
  select.value = filter;
  select.onchange = () => {filter = select.value; drawRows();};
  toolbar.append(search,select);
  const sentView = view === 'followups';
  const sentByLead = new Map();
  if (sentView) {
    const sentActivity = data.activity.filter(item => item.kind === 'Sent email')
      .sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
    for (const item of sentActivity) {
      if (!sentByLead.has(item.lead)) sentByLead.set(item.lead, []);
      sentByLead.get(item.lead).push(item);
    }
  }
  if (view === 'followups') {
    const sync = button('Sync mailbox', async event => {
      const trigger = event.currentTarget;
      trigger.disabled = true;
      await post('inbox', {});
      trigger.disabled = false;
    });
    toolbar.append(sync);
  }
  const wrap = element('div',undefined,'scroll');
  const table = element('table');
  const head = table.createTHead().insertRow();
  const columns = sentView ? ['Business','Email','Status','Outreach','Follow-up','Message'] :
    ['Business','Email','Research','Outreach','Follow-up','Draft','Approval'];
  for (const label of columns) head.append(element('th',label));
  const body = table.createTBody();
  wrap.append(table);
  panel.append(toolbar,wrap);
  function drawRows() {
    const leads = data.leads.filter(x => {
      const row = x.source;
      return (!filter || filter === x.status) && (view !== 'drafts' || (row[17] && x.status === 'Not contacted')) &&
        (view !== 'followups' || (x.last_contact || sentByLead.has(x.id))) &&
        [row[1],row[5],row[7]].some(v => v.toLowerCase().includes(query.trim().toLowerCase()));
    });
    if (view === 'followups') leads.sort((a,b) => (a.followup || '9999').localeCompare(b.followup || '9999') || b.last_contact.localeCompare(a.last_contact));
    body.replaceChildren(...leads.map(x => {
      const row = element('tr');
      const shop = element('td');
      shop.append(button(x.source[1],() => showLead(x.id),'link'),element('div',x.source[2],'muted'));
      const stage = element('td');
      stage.append(element('span',x.status,'tag'));
      const followup = element('td',x.followup && x.followup <= data.today ? 'Due · ' + x.followup : x.followup || '—');
      const address = element('td',x.source[7] || '—');
      if (sentView) {
        const messages = sentByLead.get(x.id) || [];
        const status = element('td');
        status.append(element('span','Sent','state'), element('div',
          messages.length ? formatSentTime(messages[0].at) : x.last_contact, 'muted'));
        status.firstChild.dataset.good = true;
        const message = element('td',undefined,'draft-action');
        message.append(messages.length ? button('View message', () => showSentMessages(x, messages), 'plain') : '—');
        row.append(shop,address,status,stage,followup,message);
        return row;
      }
      const research = element('td');
      const label = element('span', x.source[11] || '—', 'state');
      label.dataset.good = x.source[11] === 'Draft ready';
      research.append(label);
      const draft = element('td', undefined, 'draft-action');
      draft.append(x.source[17] ? button('View draft', () => showLead(x.id, true), 'plain') : '—');
      const approval = element('td', undefined, 'draft-action');
      approval.append(canApproveDraft(x) && x.status === 'Not contacted' ? approveDraftButton(x) :
        x.status === 'Approved' ? 'Approved' : '—');
      row.append(shop,address,research,stage,followup,draft,approval);
      return row;
    }));
    if (!leads.length) {
      const empty = body.insertRow().insertCell();
      empty.colSpan = head.cells.length;
      empty.textContent = 'No leads match this view.';
    }
  }
  drawRows();
}

function formatSentTime(timestamp) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Chicago', year:'numeric', month:'short', day:'numeric',
    hour:'numeric', minute:'2-digit', timeZoneName:'short'
  }).format(new Date(timestamp));
}

function showSentMessages(lead, messages) {
  selected = undefined;
  const target = document.querySelector('#detail-body');
  target.replaceChildren(element('h2','Sent messages'), element('p',lead.source[1],'muted'));
  for (const [index, item] of messages.entries()) {
    const entry = element('details');
    const [subject, ...body] = item.detail.split('\n\n');
    entry.open = index === 0;
    entry.append(element('summary',subject || '(No subject)'), element('p',formatSentTime(item.at),'muted'),
      element('div',body.join('\n\n') || 'No plain-text message body available.','draft'));
    target.append(entry);
  }
  dialog.showModal();
}

const signatureWebsite = 'https://www.corvinweb.com/';
function draftWithSignature(body) {
  const draft = element('div');
  draft.style.cssText = 'font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;overflow-wrap:anywhere';
  const lines = body.trimEnd().split(/\r?\n/);
  lines.forEach((line, index) => {
    if (index) draft.append(document.createElement('br'));
    draft.append(document.createTextNode(line));
  });
  const signature = element('div');
  signature.style.cssText = 'font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55';
  signature.append(element('div', 'Best regards,'), document.createElement('br'));
  const name = element('div');
  name.append(element('strong', 'Sajjad'));
  const company = element('div', 'CORVINWEB | ');
  const website = sourceLink(signatureWebsite, 'www.corvinweb.com');
  website.style.cssText = 'font:inherit;text-decoration:underline';
  company.append(website);
  signature.append(name, company);
  draft.append(document.createElement('br'), document.createElement('br'), signature);
  return draft;
}

async function copySignedDraft(body) {
  const plain = body.trimEnd() + '\n\nBest regards,\n\nSajjad\nCORVINWEB | ' + signatureWebsite;
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
    const markup = draftWithSignature(body).outerHTML;
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([markup], {type:'text/html'}),
        'text/plain': new Blob([plain], {type:'text/plain'})
      })]);
      return 'Draft and linked signature copied.';
    } catch { /* Use plain text if the browser blocks rich clipboard access. */ }
  }
  await navigator.clipboard.writeText(plain);
  return 'Draft copied as plain text with the website link.';
}

function showLead(id, focusDraft = false) {
  const lead = data.leads.find(x => x.id === id);
  if (!lead) return;
  selected = id;
  const row = lead.source;
  const target = document.querySelector('#detail-body');
  target.replaceChildren(element('h2',row[1]),element('p',row[2],'muted'),element('p',[row[5],row[6],row[7]].filter(Boolean).join(' · ')));
  const message = element('div',undefined,'muted');
  message.id = 'detail-message';
  message.setAttribute('role','status');
  target.append(message);
  const sources = element('div',undefined,'actions');
  for (const [url,label] of [[row[3],'Website'],[row[4],'Booking'],[row[8],'Contact source'],[row[9],'Decision-maker source'],[row[13],'Research source']]) {
    const link = sourceLink(url,label);
    if (link) sources.append(link);
  }
  target.append(sources);
  for (const [label,text] of [['Observation',row[12]],['Possible impact',row[14]],['Proposed fix',row[15]]]) {
    if (text) target.append(element('h3',label),element('p',text));
  }
  const draftHeading = element('h3',row[16] || 'Email draft');
  draftHeading.tabIndex = -1;
  if (row[17]) {
    const preview = draftWithSignature(row[17]);
    preview.className = 'draft';
    const copyActions = element('div', undefined, 'actions');
    copyActions.append(button('Copy draft',async () => {
      try { message.textContent = await copySignedDraft(row[17]); }
      catch { message.textContent = 'Select the draft and signature to copy them.'; }
    },'plain'));
    if (row[16]) {
      copyActions.append(button('Copy subject', async () => {
        try { await navigator.clipboard.writeText(row[16]); message.textContent = 'Subject copied.'; }
        catch { message.textContent = 'Select the subject to copy it.'; }
      },'plain'));
    }
    target.append(draftHeading,preview,copyActions);
  }
  if (['Not contacted','Approved'].includes(lead.status)) {
    const editor = element('details', undefined, 'draft-editor');
    editor.append(element('summary',row[17] ? 'Edit draft' : 'Write a draft'));
    const subject = element('input');
    subject.value = row[16] || '';
    const body = element('textarea');
    body.value = row[17] || '';
    const subjectLabel = element('label','Subject');
    const bodyLabel = element('label','Email body');
    subjectLabel.append(subject);
    bodyLabel.append(body);
    editor.append(subjectLabel,bodyLabel,button('Save draft',() => post('lead',{id,action:'draft',subject:subject.value,body:body.value})));
    target.append(editor);
  }
  target.append(element('h3','Outreach'));
  const actions = element('div',undefined,'actions');
  const allow = (label, action, status) => actions.append(button(label,async ev => {
    const trigger = ev.currentTarget;
    trigger.disabled = true;
    await post('lead',{id,action,status,detail:action === 'followup' ? followupText.value : undefined});
    trigger.disabled = false;
  }));
  if (row[17] && row[7] && ['Not contacted','Approved'].includes(lead.status)) {
    const execute = element('button','Execute');
    execute.type = 'button';
    execute.disabled = true;
    const hint = element('p','Execute requires a sending provider that permits this campaign. Approve draft saves an unsent copy in Private Email Drafts.','muted');
    hint.id = 'execute-status';
    execute.setAttribute('aria-describedby',hint.id);
    actions.append(execute);
    target.append(hint);
  }
  if (canApproveDraft(lead)) actions.append(approveDraftButton(lead));
  if (['Approved','Not contacted'].includes(lead.status) && !lead.last_contact) allow('Log initial email','initial');
  const followupText = element('textarea');
  followupText.placeholder = 'Paste the follow-up message for your records';
  followupText.setAttribute('aria-label','Follow-up message');
  if (lead.status === 'Sent' && lead.followups < 2) {
    target.append(followupText);
    allow('Log follow-up','followup');
  }
  if (!['Opted out','Bounced'].includes(lead.status)) {
    allow('Record reply','status','Replied');
    allow('Record opt-out','status','Opted out');
    allow('Record bounce','status','Bounced');
  }
  target.append(element('p',[lead.status, lead.followup && 'Next follow-up ' + lead.followup,lead.followups + '/2 follow-ups'].filter(Boolean).join(' · ')),actions);
  const note = element('textarea');
  note.placeholder = 'Add a note';
  note.setAttribute('aria-label','Add a note');
  target.append(note,button('Save note',() => post('lead',{id,action:'note',detail:note.value}),'plain'));
  target.append(element('h3','Activity'));
  const history = data.activity.filter(x => x.lead === id);
  if (!history.length) target.append(element('p','No activity yet.','muted'));
  for (const item of history) target.append(element('p',item.kind + ' · ' + item.at,'muted'),element('div',item.detail,'draft'));
  if (!dialog.open) dialog.showModal();
  if (focusDraft && row[17]) draftHeading.focus();
}
function setMenuExpanded(toggle, expanded) {
  toggle.setAttribute('aria-expanded', String(expanded));
  document.getElementById(toggle.getAttribute('aria-controls')).hidden = !expanded;
}
const menuToggles = document.querySelectorAll('.nav-toggle');
for (const toggle of menuToggles) {
  toggle.onclick = () => setMenuExpanded(toggle, toggle.getAttribute('aria-expanded') !== 'true');
}
document.querySelectorAll('nav [data-view]').forEach(node => node.onclick = () => {
  view = node.dataset.view;
  query = filter = '';
  document.querySelectorAll('nav [data-view]').forEach(button => button.setAttribute('aria-pressed',String(button===node)));
  if (['houston-barbers', 'lahore-barbers'].includes(view)) {
    for (const toggle of menuToggles) setMenuExpanded(toggle, true);
  }
  const label = node.querySelector('.nav-text').textContent;
  document.querySelector('#heading').textContent = view === 'overview' ? 'Outreach overview' : label;
  document.querySelector('#crumb').textContent = view.endsWith('-barbers') ? 'Leads / Barbers / ' + label : label;
  document.querySelector('#subtitle').hidden = view !== 'overview';
  if (data || loadFailure) render();
});
const createDialog = document.querySelector('#create-lead');
const createForm = document.querySelector('#lead-form');
document.querySelector('#new-lead').onclick = () => {
  createForm.reset();
  document.querySelector('#form-error').textContent = '';
  createDialog.showModal();
};
document.querySelector('#cancel-lead').onclick = () => createDialog.close();
createForm.onsubmit = async event => {
  event.preventDefault();
  const submit = createForm.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    if (await post('new', Object.fromEntries(new FormData(createForm)))) {
      createDialog.close();
      document.querySelector('[data-view="houston-barbers"]').click();
    } else {
      document.querySelector('#form-error').textContent = document.querySelector('#notice').textContent;
    }
  } finally { submit.disabled = false; }
};
retry();