import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import crypto from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { config } from './config.js';
import { supabase, makeUpiQr } from './services.js';
import { safeEqualHex, makeOrderNumber, calculatePrice, parsePageRange } from './utils.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: config.frontendOrigin }));
app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buffer) => {
    // Payment verification is handled by the UPI merchant review flow in this MVP.
  }
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'application/pdf' &&
      (file.originalname || '').toLowerCase().endsWith('.pdf');
    cb(ok ? null : new Error('Only PDF files are supported in this MVP.'), ok);
  }
});

function requireAdmin(req, res, next) {
  const token = req.header('x-admin-token') || '';
  const a = Buffer.from(token), b = Buffer.from(config.adminToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized admin request' });
  next();
}

function requireAgent(req, res, next) {
  const token = req.header('x-agent-token') || '';
  const a = Buffer.from(token);
  const b = Buffer.from(config.agentToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Unauthorized print agent' });
  }
  next();
}

async function getOrder(id) {
  const { data, error } = await supabase.from('print_orders').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/orders', upload.single('document'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'PDF document is required.' });

    let settings;
    try { settings = JSON.parse(req.body.settings || '{}'); }
    catch { return res.status(400).json({ error: 'Invalid print settings.' }); }

    let pageCount;
    try {
      const parsedPdf = await PDFDocument.load(req.file.buffer, { ignoreEncryption: false });
      pageCount = parsedPdf.getPageCount();
    } catch {
      return res.status(400).json({ error: 'The uploaded PDF is invalid, encrypted, or cannot be parsed.' });
    }
    if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 1000) {
      return res.status(400).json({ error: 'PDF must contain between 1 and 1000 pages.' });
    }

    const normalized = {
      paper_size: ['A4', 'A3', 'Letter'].includes(settings.paper_size) ? settings.paper_size : 'A4',
      color_mode: settings.color_mode === 'color' ? 'color' : 'bw',
      sides: settings.sides === 'double' ? 'double' : 'single',
      orientation: settings.orientation === 'landscape' ? 'landscape' : 'portrait',
      copies: Math.max(1, Math.min(100, Number(settings.copies || 1))),
      pages: parsePageRange(settings.pages || 'all', pageCount),
      pages_per_sheet: [1, 2, 4].includes(Number(settings.pages_per_sheet)) ? Number(settings.pages_per_sheet) : 1
    };

    const amountPaise = calculatePrice(normalized, pageCount, config);
    const id = crypto.randomUUID();
    const orderNumber = makeOrderNumber();
    const objectKey = `orders/${id}/original.pdf`;

    const { error: storageError } = await supabase.storage
      .from(config.storageBucket)
      .upload(objectKey, req.file.buffer, {
        contentType: 'application/pdf',
        upsert: false
      });
    if (storageError) throw storageError;

    const { data: order, error } = await supabase.from('print_orders').insert({
      id,
      order_number: orderNumber,
      original_filename: req.file.originalname.slice(0, 180),
      object_key: objectKey,
      mime_type: 'application/pdf',
      file_size_bytes: req.file.size,
      page_count: pageCount,
      print_settings: normalized,
      amount_paise: amountPaise,
      status: 'payment_pending'
    }).select('*').single();

    if (error) {
      await supabase.storage.from(config.storageBucket).remove([objectKey]);
      throw error;
    }

    const transactionRef = orderNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 22);
    const upiParams = new URLSearchParams({
      pa: config.upi.vpa,
      pn: config.upi.payeeName,
      am: (amountPaise / 100).toFixed(2),
      cu: 'INR',
      tn: `${config.upi.note} ${orderNumber}`,
      tr: transactionRef
    });
    if (config.upi.merchantCode) upiParams.set('mc', config.upi.merchantCode);
    const upiUri = `upi://pay?${upiParams.toString()}`;
    const upiQrDataUrl = await makeUpiQr(upiUri);

    res.status(201).json({
      orderId: id, orderNumber, amountPaise, currency: 'INR',
      paymentMethod: 'upi', upiVpa: config.upi.vpa,
      payeeName: config.upi.payeeName, upiUri, upiQrDataUrl,
      settings: normalized
    });
  } catch (err) { next(err); }
});

// A submitted UTR is only a claim. It does not prove settlement or queue a print job.
app.post('/api/payments/submit-reference', async (req, res, next) => {
  try {
    const orderId = String(req.body?.orderId || '');
    const reference = String(req.body?.transactionRef || '').trim();
    if (!/^[A-Za-z0-9-]{8,40}$/.test(reference)) return res.status(400).json({ error: 'Enter a valid UPI reference (8–40 letters/numbers).' });
    const { data, error } = await supabase.from('print_orders').update({
      upi_transaction_ref: reference, status: 'payment_review',
      payment_rejection_reason: null, updated_at: new Date().toISOString()
    }).eq('id', orderId).eq('status', 'payment_pending').select('id,order_number,status').maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ error: 'Order not found or reference already submitted.' });
    res.json({ submitted: true, ...data });
  } catch (err) { next(err); }
});

app.get('/api/admin/payment-reviews', requireAdmin, async (_req, res, next) => {
  try {
    const { data, error } = await supabase.from('print_orders')
      .select('id,order_number,original_filename,amount_paise,upi_transaction_ref,created_at')
      .eq('status', 'payment_review').order('created_at', { ascending: true }).limit(100);
    if (error) throw error;
    res.json({ orders: data || [] });
  } catch (err) { next(err); }
});

// Admin must compare the UTR, amount and credited transaction in the merchant bank statement.
app.post('/api/admin/orders/:id/verify-payment', requireAdmin, async (req, res, next) => {
  try {
    const approved = req.body?.approved === true;
    const note = String(req.body?.note || '').slice(0, 300);
    const order = await getOrder(req.params.id);
    if (order.status !== 'payment_review') return res.status(409).json({ error: 'Order is not awaiting payment review.' });
    const now = new Date().toISOString();
    const patch = approved ? {
      status: 'queued', paid_at: now, payment_verified_at: now,
      payment_verified_by: 'admin', queued_at: now,
      payment_rejection_reason: null,
      agent_message: 'UPI payment manually verified. Added to print queue.', updated_at: now
    } : {
      status: 'payment_rejected',
      payment_rejection_reason: note || 'Payment could not be verified.',
      agent_message: note || 'Payment could not be verified.', updated_at: now
    };
    const { data, error } = await supabase.from('print_orders').update(patch)
      .eq('id', order.id).eq('status', 'payment_review')
      .select('id,order_number,status').maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ error: 'Order status changed; refresh and retry.' });
    res.json({ ok: true, order: data });
  } catch (err) { next(err); }
});

app.get('/api/orders/:id', async (req, res, next) => {
  try {
    const order = await getOrder(req.params.id);
    // Public status endpoint intentionally returns no private storage key or payment secrets.
    res.json({
      orderId: order.id,
      orderNumber: order.order_number,
      status: order.status,
      filename: order.original_filename,
      amountPaise: order.amount_paise,
      currency: order.currency,
      settings: order.print_settings,
      agentMessage: order.agent_message,
      paymentRejectionReason: order.payment_rejection_reason
    });
  } catch (err) { next(err); }
});

// Agent claims one queued job. The update condition prevents two agents claiming the same job.
app.post('/api/agent/claim', requireAgent, async (req, res, next) => {
  try {
    const agentId = String(req.body?.agent_id || 'printer-agent').slice(0, 100);
    const { data: candidate, error } = await supabase.from('print_orders')
      .select('*').eq('status', 'queued').order('queued_at', { ascending: true }).limit(1).maybeSingle();
    if (error) throw error;
    if (!candidate) return res.json({ job: null });

    const { data: claimed, error: claimError } = await supabase.from('print_orders')
      .update({ status: 'printing', agent_id: agentId, updated_at: new Date().toISOString() })
      .eq('id', candidate.id).eq('status', 'queued').select('*').maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) return res.json({ job: null });

    const { data: signed, error: signedError } = await supabase.storage
      .from(config.storageBucket)
      .createSignedUrl(claimed.object_key, 180);
    if (signedError) throw signedError;
    const url = signed.signedUrl;
    res.json({
      job: {
        id: claimed.id,
        orderNumber: claimed.order_number,
        filename: claimed.original_filename,
        downloadUrl: url,
        settings: claimed.print_settings
      }
    });
  } catch (err) { next(err); }
});

app.post('/api/agent/jobs/:id/result', requireAgent, async (req, res, next) => {
  try {
    const success = req.body?.success === true;
    const message = String(req.body?.message || '').slice(0, 500);
    const { data, error } = await supabase.from('print_orders').update({
      status: success ? 'submitted' : 'failed',
      agent_message: message || (success ? 'Submitted to operating system print queue.' : 'Print submission failed.'),
      updated_at: new Date().toISOString()
    }).eq('id', req.params.id).eq('status', 'printing').select('id,status').maybeSingle();
    if (error) throw error;
    if (!data) return res.status(409).json({ error: 'Job not found or no longer in printing state.' });
    res.json({ ok: true, status: data.status });
  } catch (err) { next(err); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err instanceof multer.MulterError ? 400 : 500;
  res.status(status).json({ error: status === 400 ? err.message : 'Server error. Check backend logs.' });
});

app.listen(config.port, () => console.log(`Pay-to-Print API listening on port ${config.port}`));
