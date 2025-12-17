cat > productoRoutes.js << 'EOF'
const express = require('express');
const router = express.Router();
const pool = require('./db');

// Crear tabla productos
const crearTablaProductos = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS productos (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        precio DECIMAL(10, 2) NOT NULL
      );
    `);
    console.log("✅ Tabla 'productos' lista");
  } catch (err) {
    console.error("❌ Error tabla productos:", err);
  }
};
crearTablaProductos();

// RUTAS
router.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM productos');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { nombre, precio } = req.body;
    const result = await pool.query(
      'INSERT INTO productos (nombre, precio) VALUES ($1, $2) RETURNING *',
      [nombre, precio]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear producto' });
  }
});

module.exports = router;
EOF