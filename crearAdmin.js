require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('./db'); // tu conexión a PostgreSQL

async function crearAdmin() {
  try {
    const nombre = 'Admin';
    const email = 'admin@gmail.com';
    const password = '12345'; // la contraseña del admin
    const rol = 'admin';

    // Generar hash de la contraseña
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Insertar en la DB
    const result = await pool.query(
      `INSERT INTO usuarios (nombre, email, password, rol)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nombre, email, rol, created_at`,
      [nombre, email, hashedPassword, rol]
    );

    console.log('✅ Admin creado:', result.rows[0]);
    process.exit(0);

  } catch (err) {
    console.error('❌ Error creando admin:', err);
    process.exit(1);
  }
}

crearAdmin();
