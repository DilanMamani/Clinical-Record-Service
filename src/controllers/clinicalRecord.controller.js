const pool = require('../db/pool');

async function auditLog(action, entityType, entityId, description) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (service_name, action, description, entity_type, entity_id)
       VALUES ('clinical-record-service', $1, $2, $3, $4)`,
      [action, description, entityType, entityId || null]
    );
  } catch (_) {}
}

// POST /clinical-records
async function createRecord(req, res) {
  const { patient_id, blood_type, allergies, chronic_diseases } = req.body;

  if (!patient_id) {
    return res.status(400).json({ error: 'patient_id es requerido' });
  }

  const existing = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patient_id]
  );
  if (existing.rows.length > 0) {
    return res.status(409).json({
      error: 'El paciente ya tiene un historial clínico registrado',
      record_id: existing.rows[0].id,
    });
  }

  const { rows } = await pool.query(
    `INSERT INTO clinical_records (patient_id, blood_type, allergies, chronic_diseases)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [patient_id, blood_type || null, allergies || null, chronic_diseases || null]
  );

  await auditLog('HISTORIAL_CREADO', 'clinical_record', rows[0].id,
    `Historial clínico creado para paciente ${patient_id}`);

  res.status(201).json(rows[0]);
}

// GET /clinical-records/patient/:patientId
async function getRecordByPatient(req, res) {
  const { patientId } = req.params;

  const record = await pool.query(
    'SELECT * FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado para este paciente' });
  }

  const recordId = record.rows[0].id;

  const [notes, medications, labResults] = await Promise.all([
    pool.query(
      `SELECT cn.*, u.full_name AS doctor_name
       FROM clinical_notes cn
       LEFT JOIN users u ON u.id = cn.doctor_id
       WHERE cn.record_id = $1
       ORDER BY cn.created_at DESC`,
      [recordId]
    ),
    pool.query(
      'SELECT * FROM medications WHERE record_id = $1 ORDER BY created_at DESC',
      [recordId]
    ),
    pool.query(
      'SELECT * FROM lab_results WHERE patient_id = $1 ORDER BY received_at DESC',
      [patientId]
    ),
  ]);

  await auditLog('HISTORIAL_CONSULTADO', 'clinical_record', recordId,
    `Historial consultado para paciente ${patientId}`);

  res.json({
    record: record.rows[0],
    notes: notes.rows,
    medications: medications.rows,
    lab_results: labResults.rows,
  });
}

// GET /clinical-records/patient/:patientId/summary
async function getSummary(req, res) {
  const { patientId } = req.params;

  const record = await pool.query(
    'SELECT * FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial no encontrado' });
  }

  const recordId = record.rows[0].id;

  const [lastNote, activeMeds, lastLab, patient] = await Promise.all([
    pool.query(
      `SELECT cn.diagnosis, cn.note, cn.created_at, u.full_name AS doctor_name
       FROM clinical_notes cn
       LEFT JOIN users u ON u.id = cn.doctor_id
       WHERE cn.record_id = $1
       ORDER BY cn.created_at DESC LIMIT 1`,
      [recordId]
    ),
    pool.query(
      `SELECT name, dosage, frequency FROM medications
       WHERE record_id = $1 AND (end_date IS NULL OR end_date >= current_date)
       ORDER BY created_at DESC`,
      [recordId]
    ),
    pool.query(
      `SELECT test_name, result_value, result_unit, reference_range, received_at
       FROM lab_results WHERE patient_id = $1 ORDER BY received_at DESC LIMIT 5`,
      [patientId]
    ),
    pool.query(
      'SELECT full_name, dni, phone, email FROM users WHERE id = $1',
      [patientId]
    ),
  ]);

  res.json({
    patient: patient.rows[0] || null,
    clinical_record: record.rows[0],
    last_diagnosis: lastNote.rows[0] || null,
    active_medications: activeMeds.rows,
    recent_lab_results: lastLab.rows,
  });
}

// GET /clinical-records/:patientId/notes
async function getNotes(req, res) {
  const { patientId } = req.params;

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    `SELECT cn.*, u.full_name AS doctor_name
     FROM clinical_notes cn
     LEFT JOIN users u ON u.id = cn.doctor_id
     WHERE cn.record_id = $1
     ORDER BY cn.created_at DESC`,
    [record.rows[0].id]
  );

  res.json(rows);
}

// POST /clinical-records/:patientId/notes
async function addNote(req, res) {
  const { patientId } = req.params;
  const { doctor_id, note, diagnosis, appointment_id } = req.body;

  if (!doctor_id || !note) {
    return res.status(400).json({ error: 'doctor_id y note son requeridos' });
  }

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    `INSERT INTO clinical_notes (record_id, doctor_id, appointment_id, note, diagnosis)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [record.rows[0].id, doctor_id, appointment_id || null, note, diagnosis || null]
  );

  await auditLog('NOTA_CLINICA_REGISTRADA', 'clinical_note', rows[0].id,
    `Nota registrada para paciente ${patientId}`);

  res.status(201).json(rows[0]);
}

// POST /clinical-records/:patientId/diagnoses
async function addDiagnosis(req, res) {
  const { patientId } = req.params;
  const { doctor_id, diagnosis, note, appointment_id } = req.body;

  if (!doctor_id || !diagnosis) {
    return res.status(400).json({ error: 'doctor_id y diagnosis son requeridos' });
  }

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    `INSERT INTO clinical_notes (record_id, doctor_id, appointment_id, note, diagnosis)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [record.rows[0].id, doctor_id, appointment_id || null, note || diagnosis, diagnosis]
  );

  await auditLog('DIAGNOSTICO_REGISTRADO', 'clinical_note', rows[0].id,
    `Diagnóstico "${diagnosis}" registrado para paciente ${patientId}`);

  res.status(201).json(rows[0]);
}

// POST /clinical-records/:patientId/medications
async function addMedication(req, res) {
  const { patientId } = req.params;
  const { name, dosage, frequency, start_date, end_date } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'name es requerido' });
  }

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    `INSERT INTO medications (record_id, name, dosage, frequency, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [record.rows[0].id, name, dosage || null, frequency || null, start_date || null, end_date || null]
  );

  await auditLog('MEDICAMENTO_REGISTRADO', 'medication', rows[0].id,
    `Medicamento "${name}" registrado para paciente ${patientId}`);

  res.status(201).json(rows[0]);
}

// GET /clinical-records/:patientId/medications
async function getMedications(req, res) {
  const { patientId } = req.params;

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    'SELECT * FROM medications WHERE record_id = $1 ORDER BY created_at DESC',
    [record.rows[0].id]
  );

  res.json(rows);
}

// PUT /clinical-records/:patientId
async function updateRecord(req, res) {
  const { patientId } = req.params;
  const { blood_type, allergies, chronic_diseases } = req.body;

  const record = await pool.query(
    'SELECT id FROM clinical_records WHERE patient_id = $1',
    [patientId]
  );

  if (record.rows.length === 0) {
    return res.status(404).json({ error: 'Historial clínico no encontrado' });
  }

  const { rows } = await pool.query(
    `UPDATE clinical_records
     SET blood_type      = COALESCE($1, blood_type),
         allergies       = COALESCE($2, allergies),
         chronic_diseases = COALESCE($3, chronic_diseases)
     WHERE patient_id = $4 RETURNING *`,
    [blood_type || null, allergies || null, chronic_diseases || null, patientId]
  );

  await auditLog('HISTORIAL_ACTUALIZADO', 'clinical_record', rows[0].id,
    `Historial de paciente ${patientId} actualizado`);

  res.json(rows[0]);
}

// GET /clinical-records/:patientId/lab-results
async function getLabResults(req, res) {
  const { patientId } = req.params;

  const { rows } = await pool.query(
    'SELECT * FROM lab_results WHERE patient_id = $1 ORDER BY received_at DESC',
    [patientId]
  );

  res.json(rows);
}

// POST /clinical-records/:patientId/lab-results
async function addLabResult(req, res) {
  const { patientId } = req.params;
  const { lab_name, test_name, result_value, result_unit, reference_range } = req.body;

  if (!test_name || !result_value) {
    return res.status(400).json({ error: 'test_name y result_value son requeridos' });
  }

  const { rows } = await pool.query(
    `INSERT INTO lab_results (patient_id, lab_name, test_name, result_value, result_unit, reference_range)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [patientId, lab_name || 'Laboratorio', test_name, result_value, result_unit || null, reference_range || null]
  );

  await auditLog('LAB_RESULT_REGISTRADO', 'lab_result', rows[0].id,
    `Resultado de laboratorio "${test_name}" registrado para paciente ${patientId}`);

  res.status(201).json(rows[0]);
}

module.exports = {
  createRecord,
  getRecordByPatient,
  getSummary,
  getNotes,
  addNote,
  addDiagnosis,
  addMedication,
  getMedications,
  updateRecord,
  getLabResults,
  addLabResult,
};
