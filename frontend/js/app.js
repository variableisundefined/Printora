const $ = (id) => document.getElementById(id);
const form = $('print-form');
const fileInput = $('document');
let selectedFile = null, detectedPages = null, currentOrderId = null;

function formatINR(paise) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
}
async function countPdfPages(file) {
  const text = await file.text();
  const matches = text.match(/\/Type\s*\/Page\b/g);
  if (!matches?.length) throw new Error('Could not read the PDF page count. Please use a normal, non-encrypted PDF.');
  return matches.length;
}
fileInput.addEventListener('change', async () => {
  selectedFile = fileInput.files[0] || null; detectedPages = null;
  $('file-error').textContent = ''; $('pay-button').disabled = true;
  if (!selectedFile) return;
  if (selectedFile.type !== 'application/pdf' || !selectedFile.name.toLowerCase().endsWith('.pdf')) {
    $('file-error').textContent = 'Please select a PDF file.'; return;
  }
  $('file-label').textContent = selectedFile.name;
  $('file-meta').classList.remove('hidden');
  $('file-meta').textContent = `${selectedFile.name} · ${(selectedFile.size / 1024 / 1024).toFixed(2)} MB`;
  try {
    detectedPages = await countPdfPages(selectedFile);
    $('page-count').textContent = detectedPages; $('pay-button').disabled = false; updateSummary();
  } catch (e) { $('file-error').textContent = e.message; $('page-count').textContent = 'Could not detect'; }
});
function readSettings() {
  return {
    paper_size: $('paper-size').value, color_mode: $('color-mode').value,
    sides: $('sides').value, orientation: $('orientation').value,
    copies: Number($('copies').value || 1), pages: $('pages').value.trim() || 'all',
    pages_per_sheet: Number($('pages-per-sheet').value)
  };
}
function updateSummary() {
  $('summary-copies').textContent = $('copies').value || '1';
  $('price').textContent = detectedPages ? 'Final amount confirmed by server at checkout' : 'Calculated after upload';
}
['copies','color-mode','sides','paper-size','orientation','pages','pages-per-sheet'].forEach(id => {
  $(id).addEventListener('change', updateSummary); $(id).addEventListener('input', updateSummary);
});
async function api(path, options = {}) {
  const response = await fetch(`${window.APP_CONFIG.API_BASE_URL}${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!selectedFile || !detectedPages) return alert('Upload a readable PDF first.');
  if (!$('confirm-preview').checked) return alert('Please confirm that you checked the document and settings.');
  const settings = readSettings();
  if (!Number.isInteger(settings.copies) || settings.copies < 1 || settings.copies > 100) return alert('Copies must be between 1 and 100.');
  const button = $('pay-button'); button.disabled = true; button.textContent = 'Preparing UPI payment…';
  try {
    const body = new FormData();
    body.append('document', selectedFile); body.append('settings', JSON.stringify(settings));
    body.append('page_count', String(detectedPages));
    const order = await api('/api/orders', { method: 'POST', body });
    currentOrderId = order.orderId;
    $('upi-panel').classList.remove('hidden');
    $('upi-qr').src = order.upiQrDataUrl;
    $('upi-payee').textContent = order.payeeName;
    $('upi-vpa').textContent = order.upiVpa;
    $('upi-amount').textContent = formatINR(order.amountPaise);
    $('upi-open').href = order.upiUri;
    $('utr-form').dataset.orderId = order.orderId;
    showStatus(order.orderId, order.orderNumber, 'UPI payment created. Pay and submit your UTR for verification.');
    $('upi-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { alert(e.message); button.disabled = false; button.textContent = 'Generate UPI payment QR'; }
});
$('utr-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await api('/api/payments/submit-reference', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: event.currentTarget.dataset.orderId, transactionRef: $('utr-input').value.trim() })
    });
    $('status-description').textContent = 'Reference submitted. Waiting for merchant payment verification; printing has not started.';
    $('utr-form').classList.add('hidden'); refreshStatus();
  } catch (e) { alert(e.message); }
});
function showStatus(id, number, description) {
  currentOrderId = id; $('status-panel').classList.remove('hidden');
  $('order-number').textContent = number; $('status-description').textContent = description; refreshStatus();
}
async function refreshStatus() {
  if (!currentOrderId) return;
  try {
    const order = await api(`/api/orders/${currentOrderId}`);
    const labels = {
      payment_pending: 'Awaiting UPI payment', payment_review: 'Payment under verification',
      payment_rejected: 'Payment not verified', paid: 'Payment confirmed', queued: 'Waiting in print queue',
      printing: 'Printing', submitted: 'Sent to printer', completed: 'Completed',
      failed: 'Printing needs attention', cancelled: 'Cancelled'
    };
    $('status-title').textContent = labels[order.status] || order.status;
    $('status-description').textContent = order.agentMessage || order.paymentRejectionReason || 'Order status updated. Refresh again in a moment.';
  } catch (e) { $('status-description').textContent = e.message; }
}
$('check-status').addEventListener('click', refreshStatus);
