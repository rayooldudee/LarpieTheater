function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function initAccountSecurity(api, onChange) {
  const trigger = document.getElementById('account-security');
  if (!trigger) return;
  const dialog = element('dialog', '', { 'aria-labelledby': 'account-security-title' });
  const title = element('h2', 'Change password', { id: 'account-security-title' });
  const close = element('button', '×', { type: 'button', 'aria-label': 'Close account security' });
  const heading = element('div', '', { class: 'dialog-heading' });
  heading.append(title, close);

  const form = element('form', '', { method: 'post' });
  const description = element('p', 'Changing your password signs out your other sessions and disconnects your current watch party, if you’re in one.', { class: 'quiet' });
  const fields = element('div', '', { class: 'edit-images' });
  function passwordField(name, label, autocomplete) {
    const id = 'account-security-' + name;
    const input = element('input', '', { type: 'password', id, name, autocomplete, minlength: '12', maxlength: '128', required: '' });
    fields.append(element('label', label, { for: id }), input);
    return input;
  }
  const current = passwordField('current', 'Current password', 'current-password');
  const next = passwordField('new', 'New password (12–128 characters)', 'new-password');
  const confirm = passwordField('confirm', 'Confirm new password', 'new-password');
  const status = element('p', '', { role: 'status', class: 'quiet' });
  const actions = element('div', '', { class: 'actions' });
  const save = element('button', 'Change password', { type: 'submit', class: 'primary' });
  const done = element('button', 'Done', { type: 'button', class: 'primary', hidden: '' });
  actions.append(save, done);
  form.append(description, fields, status, actions);
  dialog.append(heading, form);
  document.body.append(dialog);

  const menu = trigger.closest('details');
  let pending = false;
  trigger.addEventListener('click', () => {
    if (menu) menu.open = false;
    dialog.showModal();
    current.focus();
  });
  close.onclick = done.onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    form.reset();
    status.textContent = '';
    description.hidden = fields.hidden = save.hidden = false;
    done.hidden = true;
    (menu?.querySelector('summary') || trigger).focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || done.hidden === false) return;
    if (next.value !== confirm.value) {
      status.textContent = 'The new passwords must match.';
      confirm.focus();
      return;
    }
    const body = { currentPassword: current.value, newPassword: next.value };
    pending = current.disabled = next.disabled = confirm.disabled = save.disabled = close.disabled = true;
    status.textContent = 'Changing password…';
    try {
      const { user } = await api('/api/auth/password', body);
      form.reset();
      description.hidden = fields.hidden = save.hidden = true;
      done.hidden = false;
      status.textContent = 'Password changed. Your other sessions were signed out.';
      done.focus();
      onChange?.(user);
    } catch (error) {
      current.value = '';
      status.textContent = error.message || 'Could not change your password.';
    } finally {
      pending = current.disabled = next.disabled = confirm.disabled = save.disabled = close.disabled = false;
      if (!fields.hidden) current.focus();
    }
  });
}
