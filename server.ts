import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // In-memory state for the fun global counter
  let globalClicks = 142083; // Start with a fun baseline
  const clients = new Set<express.Response>();

  // SSE Endpoint for real-time updates
  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    clients.add(res);

    // Send initial state
    res.write(`data: ${JSON.stringify({ type: 'init', globalClicks })}\n\n`);

    req.on('close', () => {
      clients.delete(res);
    });
  });

  // Click submission endpoint
  app.post('/api/click', (req, res) => {
    const { count = 1, lat, lng } = req.body;
    globalClicks += count;
    
    // Broadcast click event and coordinates to all connected clients
    const eventData = JSON.stringify({ type: 'click', count, globalClicks, lat, lng });
    clients.forEach(client => {
      client.write(`data: ${eventData}\n\n`);
    });
    
    res.json({ success: true, globalClicks });
  });

  // Simulate global traffic (other people around the world petting)
  setInterval(() => {
    if (clients.size > 0) {
      const fakeClicks = Math.floor(Math.random() * 3) + 1;
      globalClicks += fakeClicks;
      
      // Random land-approximate coordinates
      const lat = (Math.random() - 0.5) * 120; // -60 to 60
      const lng = (Math.random() - 0.5) * 360; // -180 to 180
      
      const eventData = JSON.stringify({ 
        type: 'click', 
        count: fakeClicks, 
        globalClicks, 
        lat, 
        lng, 
        isFake: true 
      });
      
      clients.forEach(client => {
        client.write(`data: ${eventData}\n\n`);
      });
    }
  }, 1200);

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
