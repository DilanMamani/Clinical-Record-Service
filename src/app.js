const express = require('express');
const cors = require('cors');
const clinicalRecordRoutes = require('./routes/clinicalRecord.routes');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({
    service: 'clinical-record-service',
    status: 'ok',
    port: process.env.PORT || 4004,
    version: '1.0.0',
    endpoints: [
      'POST   /clinical-records',
      'GET    /clinical-records/patient/:patientId',
      'GET    /clinical-records/patient/:patientId/summary',
      'PUT    /clinical-records/:patientId',
      'GET    /clinical-records/:patientId/notes',
      'POST   /clinical-records/:patientId/notes',
      'POST   /clinical-records/:patientId/diagnoses',
      'GET    /clinical-records/:patientId/medications',
      'POST   /clinical-records/:patientId/medications',
    ],
  });
});

app.use('/clinical-records', clinicalRecordRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor', detail: err.message });
});

module.exports = app;
