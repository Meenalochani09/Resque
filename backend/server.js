require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 3000;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '*').split(',').map(v => v.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS'));
  }
}));
app.use(express.json({ limit: '1mb' }));

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY in backend/.env');
  process.exit(1);
}

// Keep the service-role key on the server only. Never put it in index.html or Vercel frontend variables.
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const toClientCase = row => ({
  id: row.id,
  ward: row.ward,
  st: row.street,
  cat: row.category,
  sc: row.score,
  tier: row.tier,
  n: row.people_count,
  tr: row.trust_score,
  w: row.wait_minutes,
  s: row.status,
  why: row.score_reasons || [],
  unit: row.assigned_unit || 'Unassigned',
  ud: row.unit_details || 'Awaiting responder assignment',
  txt: row.description,
  m: row.merged_reports,
  need: row.need
});

function toDbCase(data) {
  return {
    ward: data.ward || 'Unspecified ward',
    street: data.st || data.street || 'Location pending verification',
    category: data.cat || data.category || 'Rescue',
    score: Number.isFinite(Number(data.sc ?? data.score)) ? Number(data.sc ?? data.score) : 50,
    tier: data.tier || 'T-2',
    people_count: Number(data.n ?? data.people_count) || 1,
    trust_score: Number(data.tr ?? data.trust_score) || 50,
    wait_minutes: Number(data.w ?? data.wait_minutes) || 0,
    status: data.s || data.status || 'Awaiting',
    score_reasons: Array.isArray(data.why) ? data.why : [],
    assigned_unit: data.unit || 'Unassigned',
    unit_details: data.ud || 'Awaiting responder assignment',
    description: String(data.txt || data.description || '').trim(),
    merged_reports: Number(data.m ?? data.merged_reports) || 1,
    need: data.need || 'Needs assessment'
  };
}

async function writeAudit(caseId, action, details = {}) {
  const { error } = await supabase.from('audit_logs').insert({ case_id: caseId, action, details });
  if (error) console.error('Audit log warning:', error.message);
}

app.get('/api/health', async (_req, res) => {
  const { error } = await supabase.from('cases').select('id').limit(1);
  if (error) return res.status(503).json({ ok: false, database: 'disconnected', error: error.message });
  res.json({ ok: true, database: 'connected', service: 'ResQLink API' });
});

app.get('/api/cases', async (_req, res) => {
  const { data, error } = await supabase.from('cases').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map(toClientCase));
});

app.get('/api/cases/:id', async (req, res) => {
  const { data, error } = await supabase.from('cases').select('*').eq('id', req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Case not found' });
  res.json(toClientCase(data));
});

app.post('/api/messages', async (req, res) => {
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Message text is required' });
  if (text.length > 5000) return res.status(400).json({ error: 'Message must be 5000 characters or fewer' });

  const casePayload = toDbCase({
    ward: req.body.ward || 'Location pending verification',
    st: req.body.street || 'Location pending verification',
    cat: req.body.category || 'Rescue',
    sc: req.body.score ?? 70,
    tier: req.body.tier || 'T-1',
    n: req.body.people_count || 1,
    tr: req.body.trust_score || 50,
    w: 0,
    s: 'Awaiting',
    why: [['Initial report received', 0]],
    unit: 'Unassigned',
    ud: 'Responder assignment pending officer review',
    txt: text,
    m: 1,
    need: req.body.need || 'New distress report — assessment required'
  });

  const { data, error } = await supabase.from('cases').insert(casePayload).select('*').single();
  if (error) return res.status(500).json({ error: error.message });
  await supabase.from('messages').insert({ case_id: data.id, channel: req.body.channel || 'web-demo', message_text: text });
  await writeAudit(data.id, 'case_created_from_message', { channel: req.body.channel || 'web-demo' });
  res.status(201).json(toClientCase(data));
});

app.patch('/api/cases/:id', async (req, res) => {
  const allowed = ['Awaiting', 'En route', 'Verify first', 'Resolved', 'Accepted', 'Reached', 'Cannot reach'];
  const status = String(req.body.status || '').trim();
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid case status' });

  const { data, error } = await supabase.from('cases')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', req.params.id).select('*').maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Case not found' });
  await writeAudit(data.id, 'status_changed', { status });
  res.json(toClientCase(data));
});

app.get('/api/responders', async (_req, res) => {
  const { data, error } = await supabase.from('responders').select('*').order('name');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post('/api/dispatches', async (req, res) => {
  const caseId = Number(req.body.case_id);
  const responderId = req.body.responder_id;
  if (!caseId || !responderId) return res.status(400).json({ error: 'case_id and responder_id are required' });
  const { data, error } = await supabase.from('dispatches')
    .insert({ case_id: caseId, responder_id: responderId, status: 'Assigned', notes: req.body.notes || null })
    .select('*, responders(*)').single();
  if (error) return res.status(500).json({ error: error.message });
  await writeAudit(caseId, 'responder_assigned', { responder_id: responderId });
  res.status(201).json(data);
});

app.get('/api/dashboard', async (_req, res) => {
  const { data, error } = await supabase.from('cases').select('id,status,score,category');
  if (error) return res.status(500).json({ error: error.message });
  res.json({
    total_cases: data.length,
    open_cases: data.filter(c => c.status !== 'Resolved').length,
    awaiting_approval: data.filter(c => c.status === 'Awaiting').length,
    critical_cases: data.filter(c => c.score >= 85 && c.status !== 'Resolved').length,
    resolved_cases: data.filter(c => c.status === 'Resolved').length
  });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error' });
});

app.listen(PORT, () => console.log(`ResQLink API running on port ${PORT}`));
