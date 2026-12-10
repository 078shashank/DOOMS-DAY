import type { IncomingMessage, ServerResponse } from 'http';
import defaultFirebaseConfig from '../firebase-applet-config.json';
import { setBundledFirebaseConfigFallback } from './firestoreRest.js';
import { createApiApp } from './createApiApp.js';

setBundledFirebaseConfigFallback(defaultFirebaseConfig);

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return app(req as never, res as never);
}
