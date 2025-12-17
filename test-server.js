cat > test_server.js << 'EOF'
const http = require('http');
const server = http.createServer((req, res) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ 
    status: 'ok',
    message: '¡Servidor funcionando!',
    timestamp: new Date().toISOString(),
    method: req.method,
    url: req.url
  }));
});

server.listen(3000, '0.0.0.0', () => {
  console.log('=========================================');
  console.log('🚀 SERVIDOR DE PRUEBA INICIADO');
  console.log('📍 http://localhost:3000');
  console.log('📡 Accesible desde: 0.0.0.0:3000');
  console.log('=========================================');
  console.log('\n📱 PRUEBA INMEDIATA:');
  console.log('1. Abre tu NAVEGADOR en: http://localhost:3000');
  console.log('2. En Postman: GET http://localhost:3000/test');
  console.log('3. Con curl: curl http://localhost:3000/');
});
EOF