const swaggerJsdoc = require('swagger-jsdoc');

const swaggerSpec = swaggerJsdoc({
  definition: {

    openapi: '3.0.0',
    info: {
      title: 'Crazy Diamond API',
      version: '1.0.0',
      description: 'Documentación de la API REST Crazy Diamond',
    },
    servers: [
      {
        url: 'http://44.223.5.205:3000', // reemplaza por tu IP pública EC2
      }, 
    ],
    // 🔹 Agregamos la seguridad
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    },
    // 🔹 Esto aplica la seguridad a todos los endpoints por defecto
    security: [
      {
        bearerAuth: []
      }
    ]
  },
  apis: ['./index.js'], // aquí Swagger buscará los comentarios @swagger
});

module.exports = swaggerSpec;
