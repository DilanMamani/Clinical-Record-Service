require('dotenv').config();
const app = require('./app');
const pool = require('./db/pool');

const PORT = process.env.PORT || 4004;

async function start() {
  await pool.query('SELECT 1');
  console.log('Conexión a PostgreSQL establecida');

  app.listen(PORT, () => {
    console.log(`Clinical Record Service corriendo en http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Error al iniciar el servicio:', err.message);
  process.exit(1);
});
