import 'dotenv/config';

const required = [
  'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_STORAGE_BUCKET',
  'UPI_VPA', 'UPI_PAYEE_NAME', 'ADMIN_TOKEN', 'AGENT_TOKEN'
];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
}

export const config = {
  port: Number(process.env.PORT || 4000),
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  storageBucket: process.env.SUPABASE_STORAGE_BUCKET,
  upi: {
    vpa: process.env.UPI_VPA,
    payeeName: process.env.UPI_PAYEE_NAME,
    merchantCode: process.env.UPI_MERCHANT_CODE || '',
    note: process.env.UPI_TRANSACTION_NOTE || 'Print order payment'
  },
  adminToken: process.env.ADMIN_TOKEN,
  agentToken: process.env.AGENT_TOKEN,
  bwRate: Number(process.env.PRICE_BW_PER_SIDE_PAISE || 200),
  colorRate: Number(process.env.PRICE_COLOR_PER_SIDE_PAISE || 500),
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 20)
};
