// index.js
const express = require('express');
const cors = require('cors');
const pool = require('./db');
require('dotenv').config();
const path = require('path');

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');

const { authenticateToken, authorizeRoles } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ======================================
// SWAGGER
// ======================================
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// ======================================
// INICIALIZAR TABLAS
// ======================================
const iniciarDB = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS productos (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        precio DECIMAL(10, 2) NOT NULL,
        activo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        rol VARCHAR(20) DEFAULT 'cliente',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS boletas (
        id SERIAL PRIMARY KEY,
        usuario_id INTEGER NOT NULL,
        total DECIMAL(10,2) NOT NULL DEFAULT 0,
        fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
      );
    `);

    await pool.query(`
  CREATE TABLE IF NOT EXISTS detalle_boleta (
    id SERIAL PRIMARY KEY,
    boleta_id INTEGER NOT NULL,
    producto_id INTEGER NOT NULL,
    cantidad INTEGER NOT NULL,
    precio_unitario DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (boleta_id) REFERENCES boletas(id),
    FOREIGN KEY (producto_id) REFERENCES productos(id)
  );
`);


    console.log("Tablas 'productos' y 'usuarios' verificadas.");
  } catch (err) {
    console.error("Error al inicializar DB:", err);
  }
};

iniciarDB();

// ======================================
// AUTH
// ======================================
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email y password son requeridos' });

    const userResult = await pool.query('SELECT * FROM usuarios WHERE email=$1', [email]);
    if (userResult.rows.length === 0) return res.status(401).json({ error: 'Usuario no encontrado' });

    const user = userResult.rows[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: 'Contraseña incorrecta' });

    const token = jwt.sign(
      { id: user.id, nombre: user.nombre, rol: user.rol },
      process.env.JWT_SECRET || 'mi_secreto',
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    res.json({
      success: true,
      token,
      usuario: { id: user.id, nombre: user.nombre, email: user.email, rol: user.rol }
    });
  } catch (error) {
    console.error('Error POST /auth/login:', error);
    res.status(500).json({ error: 'Error al hacer login' });
  }
});

// ======================================
// USUARIOS
// ======================================

/**
 * @swagger
 * /usuarios:
 *   get:
 *     summary: Obtener todos los usuarios (solo admins)
 *     tags: [Usuarios]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de usuarios
 *       401:
 *         description: No autorizado
 *       403:
 *         description: Acceso denegado
 */

// GET /usuarios - solo admins
app.get('/usuarios', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const result = await pool.query('SELECT id, nombre, email, rol, created_at FROM usuarios ORDER BY id');
    res.json(result.rows);
  } catch (error) {
    console.error('Error GET /usuarios:', error);
    res.status(500).json({ error: 'Error al obtener usuarios' });
  }
});

/**
 * @swagger
 * /usuarios/{id}:
 *   put:
 *     summary: Actualizar un usuario (solo admins)
 *     tags: [Usuarios]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID del usuario
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               nombre:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               rol:
 *                 type: string
 *     responses:
 *       200:
 *         description: Usuario actualizado
 *       400:
 *         description: Error en datos
 *       401:
 *         description: No autorizado
 *       404:
 *         description: Usuario no encontrado
 */

// PUT /usuarios/:id - solo admins
app.put('/usuarios/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, email, password, rol } = req.body;

    // Validar datos
    if (!nombre || !email || !rol) {
      return res.status(400).json({ error: 'Nombre, email y rol son requeridos' });
    }

    // Verificar si se quiere actualizar el email a uno que ya existe en otro usuario
    const emailCheck = await pool.query('SELECT id FROM usuarios WHERE email=$1 AND id<>$2', [email, id]);
    if (emailCheck.rows.length > 0) {
      return res.status(400).json({ error: 'El email ya está registrado' });
    }

    let hashedPassword = password;
    if (password) {
      const salt = await bcrypt.genSalt(10);
      hashedPassword = await bcrypt.hash(password, salt);
    } else {
      // Mantener la password existente si no se envía
      const existingUser = await pool.query('SELECT password FROM usuarios WHERE id=$1', [id]);
      hashedPassword = existingUser.rows[0].password;
    }

    const result = await pool.query(
      'UPDATE usuarios SET nombre=$1, email=$2, password=$3, rol=$4 WHERE id=$5 RETURNING id, nombre, email, rol, created_at',
      [nombre, email, hashedPassword, rol, id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error PUT /usuarios/:id:', error);
    res.status(500).json({ error: 'Error al actualizar usuario' });
  }
});

/**
 * @swagger
 * /usuarios:
 *   post:
 *     summary: Crear un usuario (solo admins)
 *     tags: [Usuarios]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - nombre
 *               - email
 *               - password
 *             properties:
 *               nombre:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               rol:
 *                 type: string
 *                 description: Rol del usuario (cliente o admin)
 *     responses:
 *       201:
 *         description: Usuario creado
 *       400:
 *         description: Error en datos
 *       401:
 *         description: No autorizado
 */

// POST /usuarios - solo admins
app.post('/usuarios', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { nombre, email, password, rol } = req.body;
    if (!nombre || !email || !password) return res.status(400).json({ error: 'Nombre, email y password son requeridos' });

    const emailCheck = await pool.query('SELECT id FROM usuarios WHERE email=$1', [email]);
    if (emailCheck.rows.length > 0) return res.status(400).json({ error: 'El email ya está registrado' });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const result = await pool.query(
      'INSERT INTO usuarios (nombre, email, password, rol) VALUES ($1,$2,$3,$4) RETURNING id,nombre,email,rol,created_at',
      [nombre, email, hashedPassword, rol || 'cliente']
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error POST /usuarios:', error);
    res.status(500).json({ error: 'Error al crear usuario' });
  }
});

/**
 * @swagger
 * /usuarios/{id}:
 *   delete:
 *     summary: Eliminar un usuario (solo admins)
 *     tags: [Usuarios]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID del usuario a eliminar
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Usuario eliminado correctamente
 *       401:
 *         description: No autorizado
 *       404:
 *         description: Usuario no encontrado
 */

// DELETE /usuarios/:id - solo admins
app.delete('/usuarios/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    
    // Verificar si el usuario existe
    const usuarioExistente = await pool.query('SELECT * FROM usuarios WHERE id=$1', [id]);
    if (usuarioExistente.rows.length === 0) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    await pool.query('DELETE FROM usuarios WHERE id=$1', [id]);
    
    res.json({ 
      success: true, 
      message: 'Usuario eliminado correctamente', 
      usuario_id: id 
    });
    
  } catch (error) {
    console.error('Error DELETE /usuarios/:id:', error);
    res.status(500).json({ error: 'Error al eliminar usuario' });
  }
});

// ======================================
// PRODUCTOS
// ======================================

/**
 * @swagger
 * /productos:
 *   get:
 *     summary: Obtener todos los productos
 *     tags: [Productos]
 *     responses:
 *       200:
 *         description: Lista de productos
 */

// GET /productos - todos los usuarios autenticados pueden ver
app.get('/productos', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM productos ORDER BY id');
    res.json(result.rows);
  } catch (error) {
    console.error('Error GET /productos:', error);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});

/**
 * @swagger
 * /productos:
 *   post:
 *     summary: Crear un nuevo producto (solo admins)
 *     tags: [Productos]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - nombre
 *               - precio
 *             properties:
 *               nombre:
 *                 type: string
 *               precio:
 *                 type: number
 *     responses:
 *       201:
 *         description: Producto creado exitosamente
 *       400:
 *         description: Datos incompletos o inválidos
 *       500:
 *         description: Error al crear producto
 */

// POST /productos - solo admins
app.post('/productos', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { nombre, precio } = req.body;
    if (!nombre || precio == null) return res.status(400).json({ error: 'Nombre y precio son requeridos' });

    const result = await pool.query('INSERT INTO productos (nombre, precio) VALUES ($1,$2) RETURNING *', [nombre, parseFloat(precio)]);
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Error POST /productos:', error);
    res.status(500).json({ error: 'Error al crear producto' });
  }
});

/**
 * @swagger
 * /productos/{id}/simple:
 *   put:
 *     summary: Actualizar un producto (solo admins)
 *     tags: [Productos]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID del producto a actualizar
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - nombre
 *               - precio
 *             properties:
 *               nombre:
 *                 type: string
 *               precio:
 *                 type: number
 *     responses:
 *       200:
 *         description: Producto actualizado exitosamente
 *       400:
 *         description: Datos incompletos o inválidos
 *       404:
 *         description: Producto no encontrado
 *       500:
 *         description: Error al actualizar producto
 */

// PUT /productos/:id/simple - solo admins
app.put('/productos/:id/simple', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, precio } = req.body;
    if (!nombre || precio == null) return res.status(400).json({ error: 'Nombre y precio son requeridos' });

    const result = await pool.query(
       'UPDATE productos SET nombre=$1, precio=$2 WHERE id=$3 RETURNING *',
      [nombre, parseFloat(precio), id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error PUT /productos/:id/simple:', error);
    res.status(500).json({ error: 'Error al actualizar producto' });
  }
});

/**
 * @swagger
 * /productos/{id}:
 *   delete:
 *     summary: Eliminar un producto (solo admins)
 *     tags: [Productos]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID del producto
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Producto eliminado
 *       404:
 *         description: Producto no encontrado
 *       500:
 *         description: Error al eliminar producto
 */

// DELETE /productos/:id - solo admins
app.delete('/productos/:id', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const productoExistente = await pool.query('SELECT * FROM productos WHERE id=$1', [id]);
    if (productoExistente.rows.length === 0) return res.status(404).json({ error: 'Producto no encontrado' });

    await pool.query('DELETE FROM productos WHERE id=$1', [id]);
    res.json({ success: true, message: 'Producto eliminado correctamente', producto_id: id });
  } catch (error) {
    console.error('Error DELETE /productos/:id:', error);
    res.status(500).json({ error: 'Error al eliminar producto' });
  }
});

/**
 * @swagger
 * /productos/{id}:
 *   get:
 *     summary: Obtener un producto específico por ID
 *     tags: [Productos]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID del producto
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Producto encontrado exitosamente
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: integer
 *                 nombre:
 *                   type: string
 *                 precio:
 *                   type: number
 *                 activo:
 *                   type: boolean
 *       404:
 *         description: Producto no encontrado
 *       500:
 *         description: Error del servidor
 */

// GET /productos/:id - obtener un producto específico
app.get('/productos/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query('SELECT * FROM productos WHERE id=$1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error GET /productos/:id:', error);
    res.status(500).json({ error: 'Error al obtener producto' });
  }
});

// ======================================
// BOLETAS
// ======================================

/**
 * @swagger
 * /compras:
 *   post:
 *     summary: Crear una boleta (solo clientes)
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - items
 *             properties:
 *               items:
 *                 type: array
 *                 description: Lista de productos y cantidades
 *                 items:
 *                   type: object
 *                   required:
 *                     - producto_id
 *                     - cantidad
 *                   properties:
 *                     producto_id:
 *                       type: integer
 *                     cantidad:
 *                       type: integer
 *     responses:
 *       201:
 *         description: Compra realizada correctamente
 *       400:
 *         description: Carrito vacío o datos incorrectos
 *       401:
 *         description: No autorizado
 */

// POST /compras - CLIENTE
app.post('/compras', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  const client = await pool.connect();

  try {
    const { items } = req.body;
    // items = [{ producto_id, cantidad }]
    const usuarioId = req.user.id;

    if (!items || items.length === 0) {
      return res.status(400).json({ error: 'Carrito vacío' });
    }

    await client.query('BEGIN');

    // 1️⃣ Crear boleta
    const boletaRes = await client.query(
      'INSERT INTO boletas (usuario_id, total) VALUES ($1, 0) RETURNING id',
      [usuarioId]
    );

    const boletaId = boletaRes.rows[0].id;
    let total = 0;

    // 2️⃣ Procesar productos
    for (const item of items) {
      const prodRes = await client.query(
        'SELECT precio FROM productos WHERE id=$1',
        [item.producto_id]
      );

      if (prodRes.rows.length === 0) {
        throw new Error(`Producto ${item.producto_id} no existe`);
      }

      const precio = prodRes.rows[0].precio;
      const subtotal = precio * item.cantidad;
      total += subtotal;

      await client.query(
        `INSERT INTO detalle_boleta
         (boleta_id, producto_id, cantidad, precio_unitario)
         VALUES ($1,$2,$3,$4)`,
        [boletaId, item.producto_id, item.cantidad, precio]
      );
    }

    // 3️⃣ Actualizar total
    await client.query(
      'UPDATE boletas SET total=$1 WHERE id=$2',
      [total, boletaId]
    );

    await client.query('COMMIT');

    res.status(201).json({
      message: 'Compra realizada correctamente',
      boleta_id: boletaId,
      total
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error POST /compras:', error);
    res.status(500).json({ error: 'Error al procesar compra' });
  } finally {
    client.release();
  }
});

/**
 * @swagger
 * /boletas:
 *   get:
 *     summary: Obtener todas las boletas (solo admins)
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de boletas
 *       401:
 *         description: No autorizado
 *       403:
 *         description: Acceso denegado
 */

// GET /boletas - ADMIN
app.get('/boletas', authenticateToken, authorizeRoles('admin'), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT b.*, u.nombre, u.email
      FROM boletas b
      JOIN usuarios u ON u.id = b.usuario_id
      ORDER BY b.fecha DESC
    `);

    res.json(result.rows);
  } catch (error) {
    console.error('Error GET /boletas:', error);
    res.status(500).json({ error: 'Error al obtener boletas' });
  }
});

/**
 * @swagger
 * /boletas/mias:
 *   get:
 *     summary: Obtener boletas del usuario autenticado (solo clientes)
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista de boletas del cliente
 *       401:
 *         description: No autorizado
 */

// GET /boletas/mias - CLIENTE
app.get('/boletas/mias', authenticateToken, authorizeRoles('cliente'), async (req, res) => {
  try {
    const usuarioId = req.user.id;

    const result = await pool.query(
      'SELECT * FROM boletas WHERE usuario_id=$1 ORDER BY fecha DESC',
      [usuarioId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Error GET /boletas/mias:', error);
    res.status(500).json({ error: 'Error al obtener boletas' });
  }
});

/**
 * @swagger
 * /boletas/{id}:
 *   get:
 *     summary: Obtener una boleta específica
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID de la boleta
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Detalle de la boleta
 *       401:
 *         description: No autorizado
 *       403:
 *         description: Acceso denegado
 *       404:
 *         description: Boleta no encontrada
 */

// GET /boletas/:id
app.get('/boletas/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const boletaRes = await pool.query(
      'SELECT * FROM boletas WHERE id=$1',
      [id]
    );

    if (boletaRes.rows.length === 0) {
      return res.status(404).json({ error: 'Boleta no encontrada' });
    }

    const boleta = boletaRes.rows[0];

    // Si es cliente, solo puede ver su boleta
    if (req.user.rol === 'cliente' && boleta.usuario_id !== req.user.id) {
      return res.status(403).json({ error: 'No autorizado' });
    }

    const detalleRes = await pool.query(`
      SELECT d.*, p.nombre
      FROM detalle_boleta d
      JOIN productos p ON p.id = d.producto_id
      WHERE d.boleta_id=$1
    `, [id]);

    res.json({
      boleta,
      detalle: detalleRes.rows
    });

  } catch (error) {
    console.error('Error GET /boletas/:id:', error);
    res.status(500).json({ error: 'Error al obtener boleta' });
  }
});

/**
 * @swagger
 * /boletas/{id}:
 *   put:
 *     summary: Actualizar total de una boleta (solo admins)
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID de la boleta
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               total:
 *                 type: number
 *     responses:
 *       200:
 *         description: Boleta actualizada
 *       401:
 *         description: No autorizado
 *       404:
 *         description: Boleta no encontrada
 */

// PUT /boletas/:id - ADMIN
app.put('/boletas/:id',
  authenticateToken,
  authorizeRoles('admin'),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { total } = req.body;

      const result = await pool.query(
        'UPDATE boletas SET total=$1 WHERE id=$2 RETURNING *',
        [total, id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Boleta no encontrada' });
      }

      res.json(result.rows[0]);
    } catch (error) {
      res.status(500).json({ error: 'Error al editar boleta' });
    }
  }
);

/**
 * @swagger
 * /boletas/{id}:
 *   delete:
 *     summary: Eliminar una boleta (solo admins)
 *     tags: [Boletas]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: ID de la boleta a eliminar
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Boleta eliminada correctamente
 *       401:
 *         description: No autorizado
 *       404:
 *         description: Boleta no encontrada
 */

// DELETE /boletas/:id - ADMIN
app.delete('/boletas/:id',
  authenticateToken,
  authorizeRoles('admin'),
  async (req, res) => {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      await client.query(
        'DELETE FROM detalle_boleta WHERE boleta_id=$1',
        [req.params.id]
      );

      await client.query(
        'DELETE FROM boletas WHERE id=$1',
        [req.params.id]
      );

      await client.query('COMMIT');

      res.json({ message: 'Boleta eliminada correctamente' });
    } catch (error) {
      await client.query('ROLLBACK');
      res.status(500).json({ error: 'Error al eliminar boleta' });
    } finally {
      client.release();
    }
  }
);

// ======================================
// REGISTER - público, solo clientes
// ======================================
app.post('/register', async (req, res) => {
  try {
    const { nombre, email, password, rol } = req.body;

    // Solo se permite cliente
    if (rol && rol !== 'cliente') {
      return res.status(403).json({ error: 'No puedes registrarte como administrador' });
    }

    // Verificar email único
    const emailCheck = await pool.query('SELECT id FROM usuarios WHERE email=$1', [email]);
    if (emailCheck.rows.length > 0) return res.status(409).json({ error: 'Email ya registrado' });

    // Hashear contraseña
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const result = await pool.query(
      'INSERT INTO usuarios (nombre, email, password, rol) VALUES ($1,$2,$3,$4) RETURNING id,nombre,email,rol',
      [nombre, email, hashedPassword, 'cliente']
    );

    res.status(201).json({ message: 'Usuario registrado', usuario: result.rows[0] });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error del servidor' });
  }
});





// ======================================

// 👇 RUTA AL BUILD DEL FRONT (CARPETA EXTERNA)
app.use(express.static(path.join(__dirname, '../frontend-productos/build')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend-productos/build', 'index.html'));
});

// ======================================
// INICIAR SERVIDOR
// ======================================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});
