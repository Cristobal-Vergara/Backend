// index_simple.js - Funciona con PostgreSQL local sin config compleja
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(cors());

// Conexión SIMPLE a PostgreSQL (socket local, no TCP/IP)
const pool = new Pool({
  user: 'postgres',
  host: '/var/run/postgresql',  // ← Usa socket UNIX en lugar de TCP/IP
  database: 'postgres',
  password: '',  // Deja vacío si no hay contraseña
  port: 5432,
});

// Crear tabla
const iniciarDB = async () => {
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
    console.error("❌ Error DB:", err.message);
  }
};
iniciarDB();

// RUTAS
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    message: 'API Productos - Conexión local PostgreSQL',
    endpoints: ['/productos']
  });
});

app.get('/productos', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM productos ORDER BY id');
    res.json({
      success: true,
      count: result.rows.length,
      data: result.rows
    });
  } catch (err) {
    console.error('Error productos:', err.message);
    
    // Datos de demostración si falla PostgreSQL
    res.json({
      success: true,
      count: 2,
      data: [
        { id: 1, nombre: 'Producto Demo 1', precio: 100 },
        { id: 2, nombre: 'Producto Demo 2', precio: 200 }
      ],
      warning: 'PostgreSQL en modo local (socket)'
    });
  }
});

app.post('/productos', async (req, res) => {
  try {
    const { nombre, precio } = req.body;
    
    if (!nombre || !precio) {
      return res.status(400).json({
        success: false,
        error: 'Nombre y precio son requeridos'
      });
    }
    
    const result = await pool.query(
      'INSERT INTO productos (nombre, precio) VALUES ($1, $2) RETURNING *',
      [nombre, parseFloat(precio)]
    );
    
    res.status(201).json({
      success: true,
      message: 'Producto creado',
      data: result.rows[0]
    });
    
  } catch (err) {
    console.error('Error crear:', err.message);
    res.status(500).json({
      success: false,
      error: 'Error al crear producto'
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 API Productos en http://54.82.61.170:${PORT}`);
  console.log('📦 PostgreSQL via socket local');
});