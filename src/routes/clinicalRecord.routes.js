const { Router } = require('express');
const ctrl = require('../controllers/clinicalRecord.controller');

const router = Router();

router.post('/', ctrl.createRecord);

router.get('/patient/:patientId', ctrl.getRecordByPatient);
router.get('/patient/:patientId/summary', ctrl.getSummary);

router.put('/:patientId', ctrl.updateRecord);

router.get('/:patientId/notes', ctrl.getNotes);
router.post('/:patientId/notes', ctrl.addNote);

router.post('/:patientId/diagnoses', ctrl.addDiagnosis);

router.post('/:patientId/medications', ctrl.addMedication);
router.get('/:patientId/medications', ctrl.getMedications);

router.get('/:patientId/lab-results', ctrl.getLabResults);
router.post('/:patientId/lab-results', ctrl.addLabResult);

module.exports = router;
