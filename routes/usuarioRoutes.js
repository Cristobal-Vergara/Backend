cat > usuarioRoutes.js << 'EOF'
const express = require('express');
const router = express.Router();
const pool = require('./db');

// Crear tablas para usuarios
const crearTablasUsuarios = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS roles (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(50) NOT NULL UNIQUE
      );
    `);
    
    await pool.query(`
      INSERT INTO roles (id, nombre) VALUES 
      (1, 'admin'), (2, 'usuario')
      ON CONFLICT (id) DO NOTHING;
    `);
    
    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        rol_id INTEGER DEFAULT 2,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    
    console.log("✅ Tablas de usuarios listas");
  } catch (err) {
    console.error("❌ Error tablas usuarios:", err);
  }
};
crearTablasUsuarios();

// RUTAS
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT u.id, u.nombre, u.email, r.nombre as rol, u.created_at
      FROM usuarios u
      JOIN roles r ON u.rol_id = r.id
      ORDER BY u.id
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener usuarios' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nombre, email, password, rol_id } = req.body;
    
    if (!nombre || !email || !password) {
      return res.status(400).json({ error: 'Faltan campos requeridos' });
    }
    
    const result = await pool.query(
      `INSERT INTO usuarios (nombre, email, password, rol_id) 
       VALUES ($1, $2, $3, $4) 
       RETURNING id, nombre, email, rol_id, created_at`,
      [nombre, email, password, rol_id || 2]
    );
    
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email ya registrado' });
    }
    
    res.status(500).json({ error: 'Error al crear usuario' });
  }
});

module.exports = router;
EOF