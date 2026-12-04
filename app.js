const milestones = [
  { date: '2026-12-07T20:00:00+07:00', day: '07/12', title: 'Tiến hành bốc thăm Secret Santa', icon: '🔀' },
  { date: '2026-12-10T23:59:00+07:00', day: '10/12', title: 'Hạn cuối hoàn thành wishlist', icon: '📝' },
  { date: '2026-12-20T23:59:00+07:00', day: '20/12', title: 'Hạn cuối gửi quà về địa điểm tập trung', icon: '🎁' },
  { date: '2026-12-24T18:00:00+07:00', day: '24/12', title: 'Cùng nhau mở quà và khám phá Secret Santa!', icon: '🎉' }
];
const iconState = { days: document.querySelector('#days'), hours: document.querySelector('#hours'), minutes: document.querySelector('#minutes'), seconds: document.querySelector('#seconds') };
const timeline = document.querySelector('#timeline');
const form = document.querySelector('#joinForm');
const wishlistSection = document.querySelector('#wishlist');
const drawStage = document.querySelector('#drawStage');
const drawWheel = document.querySelector('#drawWheel');
const wheelWrap = document.querySelector('#wheelWrap');
const spinButton = document.querySelector('#spinButton');
const spinResultDialog = document.querySelector('#spinResultDialog');
const recipientPanel = document.querySelector('#recipientPanel');
const message = document.querySelector('#formMessage');
const signedIn = document.querySelector('#signedIn');
const profileLabel = document.querySelector('#profileLabel');
const formTitle = document.querySelector('#formTitle');
const toast = document.querySelector('#toast');
const apiUrl = 'https://script.google.com/macros/s/AKfycbxDsDvHM84HoBmy2mDpLfzZwFB7wrD3ncgQFnkOTOvUPnmMByA40MVMbd3uk5xzXSxd/exec';
const profileKey = 'secret-santa-profile-v1';
const sessionKey = 'secret-santa-current-email-v1';
const homeScreen = document.querySelector('#homeScreen');
const appContent = document.querySelector('#appContent');
const loginDialog = document.querySelector('#loginDialog');
const registerDialog = document.querySelector('#registerDialog');
const profileDialog = document.querySelector('#profileDialog');
const introDialog = document.querySelector('#introDialog');
let drawPoller = null;
let drawStateLoading = false;
let spinInProgress = false;
let awaitingResultAck = false;
let renderedProfileEmail = null;
let wheelParticipants = [];
let pendingRecipient = null;

function enterApp() {
  homeScreen.hidden = true;
  appContent.hidden = false;
  if (!drawStage.hidden) refreshDrawState();
}

function readCurrent() {
  const email = localStorage.getItem(sessionKey);
  try {
    const profile = JSON.parse(localStorage.getItem(profileKey) || 'null');
    return profile && profile.email === email ? profile : null;
  } catch { return null; }
}
function saveCurrent(profile) {
  localStorage.setItem(sessionKey, profile.email);
  localStorage.setItem(profileKey, JSON.stringify(profile));
}
async function apiRequest(payload) {
  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error('Google Apps Script trả về lỗi.');
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('Phản hồi từ Apps Script không phải JSON. Kiểm tra deployment /exec.');
    if (error.message && error.message.includes('Apps Script')) throw error;
    throw new Error('Không thể kết nối. Kiểm tra quyền Web app và thử lại.');
  }
}
let updateCheckInProgress = false;
let updateReloadPending = false;
let updateReloadTimer = null;
function sameAssetVersion(currentUrl, latestUrl) {
  const current = new URL(currentUrl, document.baseURI);
  const latest = new URL(latestUrl, document.baseURI);
  return current.pathname === latest.pathname && current.search === latest.search;
}
async function checkForAppUpdate() {
  if (document.hidden || updateCheckInProgress) return;
  updateCheckInProgress = true;
  try {
    const response = await fetch(window.location.href, { cache: 'no-store' });
    if (!response.ok) return;
    const latestDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
    const currentStyles = [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.href);
    const latestStyles = [...latestDocument.querySelectorAll('link[rel="stylesheet"]')].map(link => new URL(link.getAttribute('href'), response.url).href);
    const currentScript = document.querySelector('script[src*="app.js"]')?.src;
    const latestScript = latestDocument.querySelector('script[src*="app.js"]')?.getAttribute('src');
    const styleVersionsMatch = currentStyles.length === latestStyles.length
      && currentStyles.every((url, index) => sameAssetVersion(url, latestStyles[index]));
    const scriptVersionsMatch = Boolean(currentScript && latestScript && sameAssetVersion(currentScript, new URL(latestScript, response.url).href));
    if (styleVersionsMatch && scriptVersionsMatch) return;
    updateReloadPending = true;
    reloadForAppUpdateWhenSafe();
  } catch {
    // An offline or blocked version check should not interrupt the current session.
  } finally {
    updateCheckInProgress = false;
  }
}
function canReloadForAppUpdate() {
  if (document.hidden || spinInProgress || awaitingResultAck || document.querySelector('dialog[open]')) return false;
  if (form.hidden) return true;
  const person = readCurrent();
  if (!person) return false;
  const savedWishlist = Array.isArray(person.wishlist) ? person.wishlist : [];
  return ['wish1', 'wish2', 'wish3'].every((name, index) => form.elements[name].value.trim() === (savedWishlist[index] || ''));
}
function reloadForAppUpdateWhenSafe() {
  if (!updateReloadPending || updateReloadTimer) return;
  if (canReloadForAppUpdate()) {
    window.location.reload();
    return;
  }
  updateReloadTimer = setTimeout(() => {
    updateReloadTimer = null;
    reloadForAppUpdateWhenSafe();
  }, 15000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkForAppUpdate();
});
window.addEventListener('focus', checkForAppUpdate);
function localDateLabel(date) {
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(date);
}
function renderTimeline() {
  const now = Date.now();
  const upcomingIndex = milestones.findIndex(item => new Date(item.date).getTime() > now);
  timeline.innerHTML = milestones.map((item, index) => {
    const done = new Date(item.date).getTime() <= now;
    const active = index === upcomingIndex;
    const state = done ? 'ĐÃ QUA' : active ? 'SẮP TỚI' : '';
    return `<article class="milestone ${active ? 'active' : ''} ${done ? 'done' : ''}"><span class="milestone-state">${state}</span><span class="milestone-icon">${item.icon}</span><div><div class="milestone-date">${item.day}</div><div class="milestone-title">${item.title}</div></div></article>`;
  }).join('');
  if (upcomingIndex === -1) {
    document.querySelector('#nextTitle').textContent = 'Hẹn gặp lại mùa Secret Santa sau!';
    document.querySelector('#nextDate').textContent = 'Mùa lễ hội 2026 đã khép lại';
    Object.values(iconState).forEach(node => node.textContent = '00');
    return;
  }
  const next = milestones[upcomingIndex];
  document.querySelector('#nextTitle').textContent = next.title;
  document.querySelector('#nextDate').textContent = localDateLabel(new Date(next.date));
}
function updateCountdown() {
  const next = milestones.find(item => new Date(item.date).getTime() > Date.now());
  if (!next) return;
  const seconds = Math.max(0, Math.floor((new Date(next.date).getTime() - Date.now()) / 1000));
  iconState.days.textContent = String(Math.floor(seconds / 86400)).padStart(2, '0');
  iconState.hours.textContent = String(Math.floor(seconds % 86400 / 3600)).padStart(2, '0');
  iconState.minutes.textContent = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
  iconState.seconds.textContent = String(seconds % 60).padStart(2, '0');
}
function renderAccount() {
  const person = readCurrent();
  if (!person || person.email !== renderedProfileEmail) {
    if (spinResultDialog.open) spinResultDialog.close();
    pendingRecipient = null;
    awaitingResultAck = false;
    recipientPanel.hidden = true;
    document.querySelector('.draw-card').hidden = false;
    spinButton.hidden = false;
    drawWheel.classList.remove('spinning');
    drawWheel.style.transform = 'rotate(0deg)';
    renderedProfileEmail = person?.email || null;
  }
  if (!person) {
    form.hidden = true;
    signedIn.hidden = true;
    wishlistSection.hidden = true;
    drawStage.hidden = true;
    stopDrawPolling();
    profileLabel.textContent = '';
    return;
  }
  signedIn.hidden = true;
  profileLabel.textContent = person.nickname;
  const wishlist = Array.isArray(person.wishlist) ? person.wishlist : [];
  const wishlistComplete = wishlist.length === 3 && wishlist.every(Boolean);
  wishlistSection.hidden = wishlistComplete;
  form.hidden = wishlistComplete;
  drawStage.hidden = !wishlistComplete;
  recipientPanel.hidden = true;
  document.querySelector('.draw-card').hidden = false;
  form.elements.nickname.value = person.nickname;
  form.elements.email.value = person.email;
  form.elements.nickname.readOnly = true;
  form.elements.email.readOnly = true;
  wishlist.forEach((wish, index) => form.elements[`wish${index + 1}`].value = wish || '');
  document.querySelector('#profileFullName').textContent = person.fullName || '';
  document.querySelector('#profileNickname').textContent = person.nickname || '';
  document.querySelector('#profileEmail').textContent = person.email || '';
  if (wishlistComplete) startDrawPolling();
  else stopDrawPolling();
}

function stopDrawPolling() {
  if (drawPoller) clearInterval(drawPoller);
  drawPoller = null;
}
function startDrawPolling() {
  if (drawPoller) return;
  refreshDrawState();
  drawPoller = setInterval(() => {
    if (!document.hidden) refreshDrawState();
  }, 10000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !drawStage.hidden) refreshDrawState();
});
async function refreshDrawState() {
  if (drawStateLoading || appContent.hidden || drawStage.hidden || spinInProgress || awaitingResultAck) return;
  const person = readCurrent();
  if (!person) return;
  drawStateLoading = true;
  try {
    const state = await apiRequest({ action: 'getDrawState', email: person.email });
    if (!state.ok) throw new Error(state.error?.message || 'Không thể kiểm tra trạng thái vòng quay.');
    const open = Boolean(state.open);
    const hasSpun = Boolean(state.hasSpun);
    drawStage.classList.toggle('is-locked', !open && !hasSpun);
    wheelWrap.classList.toggle('is-locked', !open && !hasSpun);
    document.querySelector('#wheelLock').hidden = open || hasSpun;
    if (open && Array.isArray(state.participants)) renderWheelNames(state.participants);
    if (hasSpun) {
      spinButton.hidden = true;
      const saved = await apiRequest({ action: 'spin', email: person.email });
      if (saved.ok) showRecipientPanel(saved.recipient);
      return;
    }
    spinButton.hidden = false;
    spinButton.disabled = !open || spinInProgress;
    spinButton.innerHTML = open ? 'Bắt đầu quay <span>→</span>' : 'Đang chờ Admin mở vòng quay <span>→</span>';
    document.querySelector('#drawMessage').textContent = open
      ? 'Vòng quay đã sẵn sàng.'
      : (state.message || 'Vòng quay đang được giữ kín cho đến khi Admin mở.');
  } catch (error) {
    document.querySelector('#drawMessage').textContent = error.message || 'Không thể kết nối vòng quay.';
  } finally {
    drawStateLoading = false;
  }
}
function renderWheelNames(names) {
  const root = document.querySelector('#wheelNames');
  root.replaceChildren();
  const count = names.length;
  if (!count) return;
  wheelParticipants = names.map(person => typeof person === 'string' ? { nickname: person } : person);
  const colors = ['#ec4f65','#f7b849','#56a980','#55a9d3','#a774ca','#ef7f9b','#f1ba56','#55a98c'];
  const slices = names.map((_, i) => `${colors[i % colors.length]} ${i * 360 / count}deg ${(i + 1) * 360 / count}deg`).join(',');
  drawWheel.style.background = `conic-gradient(from ${-180 / count}deg,${slices})`;
  const wheelSize = drawWheel.getBoundingClientRect().width - 14;
  const outerRadius = wheelSize / 2;
  const innerRadius = wheelSize * 0.135 + 7;
  const labelWidth = Math.max(36, outerRadius - innerRadius - 8);
  const labelRadius = (outerRadius + innerRadius) / 2;
  const sliceWidth = 2 * labelRadius * Math.sin(Math.PI / count);
  const labelFontSize = Math.max(6, Math.min(10, (sliceWidth - 4) / 3.2));
  wheelParticipants.forEach((person, i) => {
    const angle = i * 360 / count;
    const radians = angle * Math.PI / 180;
    const label = document.createElement('span');
    label.className = 'wheel-name';
    const fullNickname = String(person.nickname || '');
    label.textContent = fullNickname;
    label.title = fullNickname;
    label.setAttribute('aria-label', fullNickname);
    label.style.left = `${50 + Math.sin(radians) * labelRadius / wheelSize * 100}%`;
    label.style.top = `${50 - Math.cos(radians) * labelRadius / wheelSize * 100}%`;
    label.style.width = `${labelWidth}px`;
    label.style.fontSize = `${labelFontSize}px`;
    label.style.setProperty('--label-angle', `${angle + 90}deg`);
    root.append(label);
  });
}
function showSpinResult(recipient) {
  document.querySelector('#recipientNickname').textContent = recipient.nickname || '';
  pendingRecipient = recipient;
  awaitingResultAck = true;
  spinButton.disabled = true;
  spinButton.textContent = 'Đã quay xong';
  spinResultDialog.showModal();
  drawWheel.classList.remove('spinning');
}
function showRecipientPanel(recipient) {
  if (spinResultDialog.open) spinResultDialog.close();
  pendingRecipient = null;
  awaitingResultAck = false;
  document.querySelector('#panelRecipientNickname').textContent = recipient.nickname || '';
  const list = document.querySelector('#recipientWishlist');
  list.replaceChildren();
  (recipient.wishlist || []).forEach(item => {
    const wish = document.createElement('div');
    wish.className = 'recipient-wish';
    wish.textContent = item;
    list.append(wish);
  });
  document.querySelector('.draw-card').hidden = true;
  recipientPanel.hidden = false;
  document.querySelector('#drawMessage').textContent = 'Đây là người bạn sẽ tặng quà.';
}
async function spinSecretSanta() {
  if (spinInProgress || spinButton.disabled) return;
  const person = readCurrent();
  if (!person) return;
  spinInProgress = true;
  spinButton.disabled = true;
  spinButton.textContent = 'Đang quay...';
  document.querySelector('#drawMessage').textContent = 'Chúc bạn có một mùa Secret Santa thật vui!';
  try {
    const result = await apiRequest({ action: 'spin', email: person.email });
    if (!result.ok) throw new Error(result.error?.message || 'Vòng quay chưa sẵn sàng.');
    drawWheel.classList.add('spinning');
    let recipientIndex = Number.isInteger(Number(result.recipient.wheelIndex))
      ? Number(result.recipient.wheelIndex)
      : wheelParticipants.findIndex(person => person.id === result.recipient.id);
    if (recipientIndex < 0 || recipientIndex >= wheelParticipants.length || wheelParticipants[recipientIndex]?.nickname !== result.recipient.nickname) {
      recipientIndex = wheelParticipants.findIndex(person => person.id === result.recipient.id);
    }
    if (recipientIndex < 0 || recipientIndex >= wheelParticipants.length || wheelParticipants[recipientIndex]?.nickname !== result.recipient.nickname) {
      recipientIndex = wheelParticipants.findIndex(person => person.nickname === result.recipient.nickname);
    }
    if (recipientIndex < 0) throw new Error('Không tìm được ô vòng quay trùng với kết quả. Hãy tải lại trang và thử lại.');
    const sliceAngle = 360 / wheelParticipants.length;
    const targetOffset = ((-recipientIndex * sliceAngle) % 360 + 360) % 360;
    const fullTurns = 6 * 360;
    drawWheel.style.transform = `rotate(${fullTurns + targetOffset}deg)`;
    await new Promise(resolve => setTimeout(resolve, 3600));
    showSpinResult(result.recipient);
    document.querySelector('#drawMessage').textContent = 'Đây là người bạn sẽ tặng quà.';
  } catch (error) {
    document.querySelector('#drawMessage').textContent = error.message || 'Không thể quay lúc này.';
  } finally {
    spinInProgress = false;
    if (!spinResultDialog.open) {
      spinButton.disabled = false;
      refreshDrawState();
    }
  }
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function isValidGmailAddress(value) {
  const email = String(value || '').trim().toLowerCase();
  const match = /^([a-z0-9](?:[a-z0-9.]{0,28}[a-z0-9])?)@gmail\.com$/.exec(email);
  return Boolean(match && !match[1].includes('..'));
}
function attachGmailValidation(input) {
  const validate = () => {
    const value = input.value.trim();
    input.setCustomValidity(!value || isValidGmailAddress(value) ? '' : 'Chỉ dùng Gmail hợp lệ, ví dụ tenban@gmail.com.');
  };
  input.addEventListener('input', validate);
  input.addEventListener('blur', validate);
}
['email', 'loginEmail', 'registerEmail'].forEach(id => attachGmailValidation(document.getElementById(id)));
let toastTimer;
function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2700);
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  message.textContent = '';
  message.className = 'form-message';
  if (!form.reportValidity()) return;
  const current = readCurrent();
  if (!current) {
    message.textContent = 'Hãy đăng nhập lại trước khi lưu wishlist.';
    message.classList.add('error');
    return;
  }
  const data = new FormData(form);
  const wishlist = [data.get('wish1'), data.get('wish2'), data.get('wish3')].map(value => value.trim());
  if (wishlist.some(wish => !wish)) {
    message.textContent = 'Vui lòng điền đủ cả 3 món quà.';
    message.classList.add('error');
    return;
  }
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Đang lưu...';
  try {
    const result = await apiRequest({ action: 'saveWishlist', email: current.email, wishlist });
    if (!result.ok) throw new Error(result.error?.message || 'Không thể lưu wishlist.');
    saveCurrent(result.profile);
    renderAccount();
    showToast('Wishlist đã được lưu!');
  } catch (error) {
    message.textContent = error.message || 'Không thể kết nối. Hãy thử lại.';
    message.classList.add('error');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Xác nhận <span>→</span>';
  }
});
document.querySelector('#profileButton').addEventListener('click', () => {
  const person = readCurrent();
  if (!person) return;
  document.querySelector('#profileFullName').textContent = person.fullName || '';
  document.querySelector('#profileNickname').textContent = person.nickname || '';
  document.querySelector('#profileEmail').textContent = person.email || '';
  profileDialog.showModal();
});
spinButton.addEventListener('click', spinSecretSanta);
document.querySelector('#profileClose').addEventListener('click', () => profileDialog.close());
document.querySelectorAll('.brand').forEach(brand => brand.addEventListener('click', event => {
  event.preventDefault();
  introDialog.showModal();
}));
document.querySelector('#introClose').addEventListener('click', () => introDialog.close());
introDialog.addEventListener('click', event => { if (event.target === introDialog) introDialog.close(); });
document.querySelector('#resultOk').addEventListener('click', () => {
  if (pendingRecipient) showRecipientPanel(pendingRecipient);
});
spinResultDialog.addEventListener('cancel', event => event.preventDefault());
profileDialog.addEventListener('click', event => { if (event.target === profileDialog) profileDialog.close(); });
document.querySelector('#logoutButton').addEventListener('click', () => {
  localStorage.removeItem(sessionKey);
  localStorage.removeItem(profileKey);
  profileDialog.close();
  appContent.hidden = true;
  homeScreen.hidden = false;
  renderAccount();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
document.querySelector('#registerButton').addEventListener('click', () => {
  document.querySelector('#registerMessage').textContent = '';
  document.querySelector('#registerEmail').value = '';
  document.querySelector('#registerNickname').value = '';
  document.querySelector('#registerFullName').value = '';
  registerDialog.showModal();
  setTimeout(() => document.querySelector('#registerFullName').focus(), 60);
});
document.querySelector('#loginButton').addEventListener('click', () => {
  document.querySelector('#loginMessage').textContent = '';
  document.querySelector('#loginEmail').value = '';
  loginDialog.showModal();
  setTimeout(() => document.querySelector('#loginEmail').focus(), 60);
});
document.querySelector('#loginClose').addEventListener('click', () => loginDialog.close());
loginDialog.addEventListener('click', event => { if (event.target === loginDialog) loginDialog.close(); });
document.querySelector('#registerClose').addEventListener('click', () => registerDialog.close());
registerDialog.addEventListener('click', event => { if (event.target === registerDialog) registerDialog.close(); });
document.querySelector('#registerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const fullName = document.querySelector('#registerFullName').value.trim();
  const nickname = document.querySelector('#registerNickname').value.trim();
  const email = document.querySelector('#registerEmail').value.trim().toLowerCase();
  const registerMessage = document.querySelector('#registerMessage');
  registerMessage.textContent = '';
  registerMessage.classList.remove('error');
  if (!event.currentTarget.reportValidity()) return;
  const submitButton = event.currentTarget.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Đang tạo tài khoản...';
  try {
    const result = await apiRequest({ action: 'register', fullName, nickname, email });
    if (!result.ok) throw new Error(result.error?.message || 'Không thể tạo tài khoản.');
    saveCurrent(result.profile);
    registerDialog.close();
    renderAccount();
    enterApp();
    showToast(`Chào mừng ${nickname}! Thêm wishlist của bạn nhé.`);
  } catch (error) {
    registerMessage.textContent = error.message || 'Không thể kết nối. Hãy thử lại.';
    registerMessage.classList.add('error');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Tạo tài khoản <span>→</span>';
  }
});
document.querySelector('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const email = document.querySelector('#loginEmail').value.trim().toLowerCase();
  const loginMessage = document.querySelector('#loginMessage');
  loginMessage.textContent = '';
  loginMessage.classList.remove('error');
  if (!event.currentTarget.reportValidity()) return;
  const submitButton = event.currentTarget.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Đang kiểm tra...';
  try {
    const result = await apiRequest({ action: 'login', email });
    if (!result.ok) throw new Error(result.error?.message || 'Chưa tìm thấy tài khoản.');
    saveCurrent(result.profile);
    loginDialog.close();
    renderAccount();
    enterApp();
    showToast(`Chào mừng trở lại, ${result.profile.nickname}!`);
  } catch (error) {
    loginMessage.textContent = error.message || 'Không thể kết nối. Hãy thử lại.';
    loginMessage.classList.add('error');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = 'Tiếp tục <span>→</span>';
  }
});
const resultDialog = document.querySelector('#resultDialog');
document.querySelector('#previewButton').addEventListener('click', () => resultDialog.showModal());
document.querySelector('#dialogClose').addEventListener('click', () => resultDialog.close());
resultDialog.addEventListener('click', event => { if (event.target === resultDialog) resultDialog.close(); });
renderTimeline();
updateCountdown();
renderAccount();
if (!localStorage.getItem(sessionKey)) introDialog.showModal();
async function restoreSession() {
  const email = localStorage.getItem(sessionKey);
  if (!email) return;
  const cachedProfile = readCurrent();
  if (cachedProfile) {
    renderAccount();
    enterApp();
  }
  try {
    const result = await apiRequest({ action: 'login', email });
    if (!result.ok) {
      if (result.error?.code === 'NOT_FOUND') {
        localStorage.removeItem(sessionKey);
        localStorage.removeItem(profileKey);
        appContent.hidden = true;
        homeScreen.hidden = false;
        renderAccount();
        return;
      }
      throw new Error(result.error?.message || 'Không thể xác nhận tài khoản.');
    }
    saveCurrent(result.profile);
    renderAccount();
    enterApp();
  } catch (error) {
    if (cachedProfile) {
      showToast('Đang dùng phiên đã lưu trên máy; kiểm tra Dữ liệu chưa thành công.');
    } else {
      const homeMessage = document.querySelector('#homeMessage');
      if (homeMessage) homeMessage.textContent = 'Chưa đồng bộ được tài khoản. Hãy kiểm tra kết nối rồi đăng nhập lại.';
    }
  }
}
restoreSession();
setInterval(() => {
  updateCountdown();
  const next = milestones.find(item => new Date(item.date).getTime() > Date.now());
  const currentTitle = document.querySelector('#nextTitle').textContent;
  if ((next?.title || 'Hẹn gặp lại mùa Secret Santa sau!') !== currentTitle) renderTimeline();
}, 1000);
