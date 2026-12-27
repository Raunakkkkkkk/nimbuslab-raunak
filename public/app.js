'use strict'
const $ = (id) => document.getElementById(id)
const esc = (value) =>
  String(value ?? '—').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  )
let token,
  user,
  admin,
  registering = false,
  tab = 'Machines',
  tenantId,
  busy = false,
  timer
let rates, hosts, tenants, machines, images, events, settings
const money = (n) => '₹' + Number(n).toFixed(2)
function notify(message) {
  clearTimeout(timer)
  $('notice').textContent = message
  timer = setTimeout(() => ($('notice').textContent = ''), 6500)
}
async function run(action) {
  if (busy) return
  busy = true
  document.querySelectorAll('button').forEach((b) => (b.disabled = true))
  try {
    await action()
  } catch (err) {
    notify(err.message)
  } finally {
    busy = false
    document.querySelectorAll('button').forEach((b) => (b.disabled = false))
  }
}
async function api(path, method = 'GET', body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch('/api/' + path, {
    method,
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) {
    if (token && res.status === 401) location.reload()
    throw Error(
      data?.message || 'Request failed for ' + path + ' (' + res.status + ')',
    )
  }
  return data
}
$('exit').onclick = () => location.reload()
$('toggle').onclick = () => {
  registering = !registering
  $('nameLabel').hidden = !registering
  $('person').required = registering
  $('pw').autocomplete = registering ? 'new-password' : 'current-password'
  $('title').textContent = $('submit').textContent = registering
    ? 'Create tenant account'
    : 'Sign in'
  $('toggle').textContent = registering
    ? 'Back to sign in'
    : 'Create a tenant account'
}
$('login').onsubmit = (e) => {
  e.preventDefault()
  run(async () => {
    const credentials = {
      email: $('email').value.trim(),
      password: $('pw').value,
    }
    if (registering)
      await api('auth/register', 'POST', {
        ...credentials,
        name: $('person').value,
      })
    const session = await api('auth/login', 'POST', credentials)
    token = session.token
    user = session.user
    admin = user.role === 'admin'
    $('pw').value = ''
    $('who').textContent = user.name
    $('role').textContent = admin
      ? 'Administrator / All tenants'
      : 'Tenant / My resources'
    $('gate').hidden = true
    $('desk').hidden = $('exit').hidden = false
    notify('Loading lab data…')
    await refresh()
    notify('')
  })
}
function table(head, rows) {
  if (!rows.length) return '<div class="card">No records yet.</div>'
  return (
    '<div class="scroll"><table><thead><tr>' +
    head.map((h) => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (row) =>
          '<tr>' +
          row.map((cell) => '<td>' + cell + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
const options = (items, selected) =>
  items
    .map(
      (x) =>
        '<option value="' +
        Number(x.id) +
        '" ' +
        (x.id === selected ? 'selected' : '') +
        '>' +
        esc(x.name) +
        '</option>',
    )
    .join('')
const button = (action, id, label) =>
  '<button type="button" data-action="' +
  action +
  '" data-id="' +
  id +
  '" class="' +
  (action === 'terminate' ? 'danger' : '') +
  '">' +
  label +
  '</button>'
const badge = (s) =>
  '<span class="badge ' +
  (s === 'running' ? 'running' : '') +
  '">' +
  esc(s) +
  '</span>'
async function refresh() {
  const paths = ['rates', 'vms', 'images', 'events']
  if (admin) paths.push('hosts', 'tenants', 'settings')
  ;[rates, machines, images, events, hosts, tenants, settings] =
    await Promise.all(paths.map((p) => api(p)))
  if (!admin) tenants = [user]
  if (!tenants.some((t) => t.id === tenantId)) tenantId = tenants[0]?.id
  const running = machines.filter((v) => v.status === 'running')
  const stats = [
    ['Running VMs', running.length],
    ['Allocated vCPU', running.reduce((n, v) => n + v.vcpu, 0)],
    ['RAM in use', running.reduce((n, v) => n + v.ram_gb, 0) + ' GB'],
    admin
      ? ['Placement', settings.placement_policy]
      : ['Stopped VMs', machines.filter((v) => v.status === 'stopped').length],
  ]
  $('summary').innerHTML = stats
    .map(
      ([k, v]) =>
        '<div class="metric"><small>' +
        k +
        '</small><b>' +
        esc(v) +
        '</b></div>',
    )
    .join('')
  await render()
}
async function render() {
  const tabs = admin
    ? ['Machines', 'Hosts', 'Billing', 'Events']
    : ['Machines', 'Billing', 'Events']
  $('tabs').innerHTML = tabs
    .map(
      (t) =>
        '<button class="' +
        (tab === t ? 'active' : '') +
        '" data-tab="' +
        t +
        '">' +
        t +
        '</button>',
    )
    .join('')
  const view = $('view')
  if (tab === 'Machines') {
    const form =
      '<form id="create" class="card"><h3>Launch a virtual machine</h3><div class="fields">' +
      '<label>Machine name<input name="machine" placeholder="Python lab" maxlength="100" required></label>' +
      (admin
        ? '<label>Tenant<select name="tenant" required>' +
          options(tenants) +
          '</select></label>'
        : '') +
      '<label>OS image<select name="image" required>' +
      options(images) +
      '</select></label>' +
      '<label>vCPU<input type="number" name="cpu" min="1" value="2" required></label>' +
      '<label>RAM (GB)<input type="number" name="ram" min="1" value="4" required></label></div>' +
      '<div class="row"><span id="estimate" class="muted"></span><button class="primary">Launch VM</button></div></form>'
    const rows = machines.map((v) => {
      let actions = ''
      if (v.status !== 'terminated') {
        actions =
          v.status === 'running'
            ? button('stop', v.id, 'Stop')
            : button('start', v.id, 'Start')
        if (admin && v.status === 'running') {
          const targets = hosts.filter(
            (h) => h.powered_on && h.id !== v.host_id,
          )
          if (targets.length)
            actions +=
              '<select aria-label="Destination host" id="dest' +
              v.id +
              '">' +
              options(targets) +
              '</select>' +
              button('migrate', v.id, 'Migrate')
        }
        actions += button('terminate', v.id, 'Terminate')
      }
      return [
        '<b>' + esc(v.name) + '</b><br>' + esc(v.os_name),
        esc(v.tenant_name),
        esc(v.host_name),
        v.vcpu + ' vCPU · ' + v.ram_gb + ' GB',
        badge(v.status),
        '<div class="actions">' + actions + '</div>',
      ]
    })
    view.innerHTML =
      (tenants.length
        ? form
        : '<p>Sign out and create a tenant account first.</p>') +
      '<h2 style="margin-top:24px">Virtual machines</h2>' +
      table(['Name / OS', 'Tenant', 'Host', 'Size', 'State', 'Controls'], rows)
    const f = $('create')
    if (!f) return
    f.oninput = () => {
      const cost =
        rates.vcpuPerHour * Number(f.elements.cpu.value) +
        rates.ramPerGBHour * Number(f.elements.ram.value)
      $('estimate').textContent =
        'Estimated running cost · ' + money(cost) + '/hour'
    }
    f.oninput()
    f.onsubmit = (e) => {
      e.preventDefault()
      run(async () => {
        const d = Object.fromEntries(new FormData(f))
        const out = await api('vms', 'POST', {
          name: d.machine,
          tenant_id: Number(d.tenant || user.id),
          image_id: Number(d.image),
          vcpu: Number(d.cpu),
          ram: Number(d.ram),
        })
        await refresh()
        notify('Launched on ' + out.host)
      })
    }
  } else if (tab === 'Hosts') {
    view.innerHTML =
      '<div class="row"><h2>Physical hosts</h2><label>Placement policy<select id="policy"><option value="best-fit">Best-Fit</option><option value="first-fit">First-Fit</option></select></label></div>' +
      '<div class="grid">' +
      hosts
        .map(
          (h) =>
            '<div class="card"><div class="row"><h3>' +
            esc(h.name) +
            '</h3>' +
            badge(h.powered_on ? 'running' : 'off') +
            '</div><p>' +
            h.physical_cores +
            ' physical cores · ' +
            h.running_vms +
            ' active VMs</p>' +
            '<b>vCPU · ' +
            h.used_vcpu +
            ' / ' +
            h.total_vcpu +
            '</b><progress value="' +
            h.cpu_usage +
            '" max="100"></progress>' +
            h.free_vcpu +
            ' free · ' +
            h.cpu_usage +
            '% used<br><br>' +
            '<b>RAM · ' +
            h.used_ram +
            ' / ' +
            h.total_ram +
            ' GB</b><progress class="ram" value="' +
            h.ram_usage +
            '" max="100"></progress>' +
            h.free_ram +
            ' GB free · ' +
            h.ram_usage +
            '% used</div>',
        )
        .join('') +
      '</div>'
    $('policy').value = settings.placement_policy
    $('policy').onchange = (e) =>
      run(async () => {
        try {
          await api('settings', 'PATCH', { placement_policy: e.target.value })
        } finally {
          await refresh()
        }
        notify('Updated placement policy')
      })
  } else if (tab === 'Events') {
    view.innerHTML =
      '<h2>Latest events</h2>' +
      table(
        ['Local time', 'Machine', 'Event', 'From', 'To'],
        events.map((e) => [
          esc(new Date(e.event_time).toLocaleString()),
          esc(e.vm_name),
          badge(e.event_type),
          esc(e.source_host),
          esc(e.destination_host),
        ]),
      )
  } else {
    view.innerHTML = '<p>Loading bill…</p>'
    if (!tenantId) {
      view.textContent = 'No tenants yet.'
      return
    }
    const b = await api('tenants/' + tenantId + '/bill')
    view.innerHTML =
      '<div class="row"><h2>Usage bill</h2>' +
      (admin
        ? '<label>Tenant<select id="customer">' +
          options(tenants, tenantId) +
          '</select></label>'
        : '') +
      '</div>' +
      '<div class="card"><small>Accrued total · ' +
      esc(b.tenant.name) +
      '</small><h1>' +
      money(b.total_bill) +
      '</h1>CPU ' +
      money(b.total_cpu_cost) +
      ' · RAM ' +
      money(b.total_ram_cost) +
      '<p>Running time only. Refresh to update. Rates per hour are ' +
      money(b.rates.vcpuPerHour) +
      ' per vCPU and ' +
      money(b.rates.ramPerGBHour) +
      ' per GB.</p></div>' +
      table(
        ['Machine', 'State', 'Running time', 'CPU', 'RAM', 'Total'],
        b.machines.map((m) => [
          esc(m.name),
          badge(m.status),
          m.running_seconds + ' s',
          money(m.cpu_cost),
          money(m.ram_cost),
          money(m.total_cost),
        ]),
      )
    if (admin)
      $('customer').onchange = (e) => {
        tenantId = Number(e.target.value)
        run(render)
      }
  }
}
$('refresh').onclick = () => run(refresh)
$('tabs').onclick = (e) => {
  if (e.target.dataset.tab)
    run(async () => {
      tab = e.target.dataset.tab
      await refresh()
    })
}
$('view').onclick = (e) => {
  const { action, id } = e.target.dataset
  if (!action) return
  if (
    action === 'terminate' &&
    !confirm('Terminate this VM permanently? Billing history will remain.')
  )
    return
  run(async () => {
    const payload = { action }
    if (action === 'migrate') payload.target_host = Number($('dest' + id).value)
    const result = await api('vms/' + id, 'PATCH', payload)
    await refresh()
    notify(result.message)
  })
}
