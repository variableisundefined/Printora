import { createClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { config } from './config.js';

export const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

export async function makeUpiQr(upiUri) {
  return QRCode.toDataURL(upiUri, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320
  });
}
