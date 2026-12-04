import { createServer } from '../apps/morph-retail/node_modules/vite/dist/node/index.js';
import { resolve } from 'node:path';
const base=process.cwd();
for (const name of ['morph-retail','morph-command']) {
 const root=resolve(base,'apps',name); process.chdir(root);
 const server=await createServer({root,configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{host:'127.0.0.1',port:0}});
 try {await server.listen();const address=server.httpServer.address();if(!address || typeof address==='string')throw Error('Missing loopback listener');
 for(const path of ['/','/src/main.tsx']) {const response=await fetch(`http://127.0.0.1:${address.port}${path}`);if(response.status!==200)throw Error(`${name}: ${response.status}`);await response.text();}
 console.log(`PASS ${name}: Vite startup, HTML and TSX transform`);
 } finally {server.httpServer.closeAllConnections();await server.close();process.chdir(base);}
}
