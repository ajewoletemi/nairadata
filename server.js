// NairaData Backend — VTpass + Paystack
// Deploy: Render -> New Web Service -> Node -> Start: node server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const app = express();
app.use(cors());
app.use(express.json());

const VTPASS_BASE = process.env.VTPASS_BASE_URL || 'https://sandbox.vtpass.com/api'; // change to https://api.vtpass.com/api for LIVE
const VTPASS_API_KEY = process.env.VTPASS_API_KEY;
const VTPASS_SECRET = process.env.VTPASS_SECRET_KEY;
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
const PORT = process.env.PORT || 3000;

// Health check - frontend shows LIVE/OFFLINE
app.get('/api/health', (req, res) => {
  res.json({
    status: 'LIVE ✅',
    vtpass: VTPASS_API_KEY ? 'Connected' : 'Missing Key',
    paystack: PAYSTACK_SECRET ? 'Connected' : 'Missing Key',
    mode: VTPASS_BASE.includes('sandbox') ? 'SANDBOX (test)' : 'LIVE (real money)'
  });
});

// --- VTPASS: Buy Airtime / Data / Bills ---
app.post('/api/buy', async (req, res) => {
  try {
    const { type, network, phone, amount, planCode, billType, billNo } = req.body;
    const request_id = 'ND' + Date.now() + Math.floor(Math.random()*1000);

    let serviceID = '';
    let variation_code = '';
    let billersCode = phone;

    // Map frontend to VTpass serviceIDs
    if (type === 'airtime') {
      serviceID = network + '-airtime'; // mtn-airtime, glo-airtime, airtel-airtime, etisalat-airtime
      variation_code = '';
    } else if (type === 'data') {
      serviceID = network + '-data'; // mtn-data, glo-data, airtel-data
      variation_code = planCode; // e.g. mtn-1gb — MUST match VTpass variation codes in your VTpass dashboard
      // For real use, fetch real variations from: GET /api/service-variations?serviceID=mtn-data
    } else if (type === 'bill') {
      serviceID = billType; // dstv, gotv, ikedc, etc.
      billersCode = billNo;
      variation_code = '';
    }

    const payload = {
      request_id,
      serviceID,
      billersCode,
      variation_code,
      amount,
      phone
    };

    console.log('VTpass request:', payload);

    const response = await axios.post(`${VTPASS_BASE}/pay`, payload, {
      headers: {
        'api-key': VTPASS_API_KEY,
        'secret-key': VTPASS_SECRET,
        'Content-Type': 'application/json'
      }
    });

    const data = response.data;
    console.log('VTpass response:', data);

    // VTpass returns code 000 = success, 001 = pending
    if (data.code === '000' || data.code === '001') {
      return res.json({ success: true, ref: request_id, vtpass: data });
    } else {
      return res.json({ success: false, message: data.response_description || 'VTpass failed', vtpass: data });
    }
  } catch (err) {
    console.error('VTpass error:', err.response?.data || err.message);
    return res.status(500).json({ success: false, message: err.response?.data?.response_description || err.message });
  }
});

// --- PAYSTACK: Verify payment after customer pays ---
app.post('/api/verify-paystack', async (req, res) => {
  try {
    const { reference } = req.body;
    const response = await axios.get(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` }
    });
    const data = response.data;
    if (data.status && data.data.status === 'success') {
      return res.json({ success: true, amount: data.data.amount / 100, email: data.data.customer.email });
    } else {
      return res.json({ success: false, message: 'Payment not successful' });
    }
  } catch (err) {
    console.error('Paystack verify error:', err.response?.data || err.message);
    return res.status(500).json({ success: false, message: 'Verify failed' });
  }
});

// --- VTPASS: Get real data plans (use this to replace hardcoded PLANS) ---
app.get('/api/plans/:network', async (req, res) => {
  try {
    const serviceID = req.params.network + '-data';
    const response = await axios.get(`${VTPASS_BASE}/service-variations?serviceID=${serviceID}`, {
      headers: { 'api-key': VTPASS_API_KEY, 'secret-key': VTPASS_SECRET }
    });
    res.json(response.data);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.listen(PORT, () => console.log(`NairaData backend LIVE on port ${PORT} | VTpass: ${VTPASS_BASE}`));
