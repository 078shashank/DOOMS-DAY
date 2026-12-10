import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;
let bundledFallbackConfig: Partial<FirebaseAppletConfig> = {};

export function setBundledFirebaseConfigFallback(cfg: Partial<FirebaseAppletConfig>): void {
  bundledFallbackConfig = cfg || {};
  cachedConfig = null;
}

function readBundledConfigFile(): Partial<FirebaseAppletConfig> {
  const candidates: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(
      path.resolve(currentDir, '../firebase-applet-config.json'),
      path.resolve(currentDir, '../../firebase-applet-config.json')
    );
  } catch {
    // Ignore if import.meta.url is unavailable
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf-8');
        return JSON.parse(raw) as Partial<FirebaseAppletConfig>;
      }
    } catch {
      // Try next candidate
    }
  }
  return bundledFallbackConfig;
}

function cleanEnv(val?: string): string {
  return (val || '').trim();
}

export function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const base = { ...bundledFallbackConfig, ...readBundledConfigFile() };

  const projectId =
    cleanEnv(process.env.VITE_FIREBASE_PROJECT_ID) ||
    cleanEnv(process.env.FIREBASE_PROJECT_ID) ||
    cleanEnv(base.projectId);

  cachedConfig = {
    projectId,
    appId: cleanEnv(process.env.VITE_FIREBASE_APP_ID) || cleanEnv(base.appId),
    apiKey: cleanEnv(process.env.VITE_FIREBASE_API_KEY) || cleanEnv(base.apiKey),
    authDomain:
      cleanEnv(process.env.VITE_FIREBASE_AUTH_DOMAIN) ||
      cleanEnv(base.authDomain) ||
      (projectId ? `${projectId}.firebaseapp.com` : ''),
    firestoreDatabaseId:
      cleanEnv(process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID) ||
      cleanEnv(process.env.FIREBASE_FIRESTORE_DATABASE_ID) ||
      cleanEnv(base.firestoreDatabaseId) ||
      '(default)',
    storageBucket:
      cleanEnv(process.env.VITE_FIREBASE_STORAGE_BUCKET) || cleanEnv(base.storageBucket),
    messagingSenderId:
      cleanEnv(process.env.VITE_FIREBASE_MESSAGING_SENDER_ID) || cleanEnv(base.messagingSenderId),
  };
  return cachedConfig;
}

export function getFirestoreBaseUrl(): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

export function getFullDocName(docPath: string): string {
  const cfg = getFirebaseConfig();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const normalized = docPath.replace(/^\/+/, '');
  return `projects/${cfg.projectId}/databases/${dbId}/documents/${normalized}`;
}

// Firestore REST Value Serialization

export type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

export function toFirestoreValue(val: unknown): FsValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      return { integerValue: '0' };
    }
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    if (val.length === 0) {
      return { arrayValue: {} };
    }
    return {
      arrayValue: {
        values: val.map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export function fromFirestoreValue(val: FsValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

export interface FsDocumentRaw {
  name: string;
  fields?: Record<string, FsValue>;
  createTime?: string;
  updateTime?: string;
}

export function fromFirestoreDoc<T = Record<string, unknown>>(doc: FsDocumentRaw): T & { id: string } {
  const segments = doc.name.split('/');
  const id = segments[segments.length - 1] || '';
  const out: Record<string, unknown> = { id };
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out as T & { id: string };
}

export class FirestoreRestError extends Error {
  status: number;
  details: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.details = details;
  }
}

function buildHeaders(idToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  return headers;
}

async function parseError(res: Response): Promise<FirestoreRestError> {
  let body: unknown = null;
  let message = `Firestore REST error (${res.status})`;
  try {
    body = await res.json();
    if (Array.isArray(body) && body[0]?.error?.message) {
      message = body[0].error.message;
    } else if (body && typeof body === 'object' && 'error' in body) {
      const errObj = (body as { error?: { message?: string } }).error;
      if (errObj?.message) message = errObj.message;
    }
  } catch {
    // ignore JSON parse errors
  }
  return new FirestoreRestError(res.status, message, body);
}

export async function fsGetDoc<T = Record<string, unknown>>(
  docPath: string,
  idToken?: string
): Promise<(T & { id: string }) | null> {
  const url = `${getFirestoreBaseUrl()}/${docPath.replace(/^\/+/, '')}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(idToken),
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw await parseError(res);
  }
  const raw = (await res.json()) as FsDocumentRaw;
  return fromFirestoreDoc<T>(raw);
}

export async function fsRunQuery<T = Record<string, unknown>>(
  parentPath: string,
  structuredQuery: Record<string, unknown>,
  idToken?: string
): Promise<(T & { id: string })[]> {
  const base = getFirestoreBaseUrl();
  const normalizedParent = parentPath.replace(/^\/+|\/+$/g, '');
  const url = normalizedParent
    ? `${base}/${normalizedParent}:runQuery`
    : `${base}:runQuery`;

  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(idToken),
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    throw await parseError(res);
  }

  const rows = (await res.json()) as { document?: FsDocumentRaw }[];
  const results: (T & { id: string })[] = [];
  for (const row of rows) {
    if (row.document) {
      results.push(fromFirestoreDoc<T>(row.document));
    }
  }
  return results;
}

export interface FsWrite {
  update?: {
    name: string;
    fields: Record<string, FsValue>;
  };
  delete?: string;
  updateMask?: { fieldPaths: string[] };
  updateTransforms?: {
    fieldPath: string;
    setToServerValue: 'REQUEST_TIME';
  }[];
  currentDocument?: { exists: boolean };
}

export function buildCreateWrite(
  docPath: string,
  data: Record<string, unknown>,
  serverTimestampFields: string[] = ['createdAt', 'updatedAt']
): FsWrite {
  const cleaned: Record<string, unknown> = { ...data };
  for (const tsField of serverTimestampFields) {
    delete cleaned[tsField];
  }
  return {
    update: {
      name: getFullDocName(docPath),
      fields: toFirestoreFields(cleaned),
    },
    currentDocument: { exists: false },
    updateTransforms: serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    })),
  };
}

export function buildUpdateWrite(
  docPath: string,
  patch: Record<string, unknown>,
  serverTimestampFields: string[] = ['updatedAt']
): FsWrite {
  const cleaned: Record<string, unknown> = { ...patch };
  for (const tsField of serverTimestampFields) {
    delete cleaned[tsField];
  }
  const fields = toFirestoreFields(cleaned);
  const fieldPaths = Object.keys(fields);
  const write: FsWrite = {
    update: {
      name: getFullDocName(docPath),
      fields,
    },
    updateMask: { fieldPaths },
    currentDocument: { exists: true },
  };
  if (serverTimestampFields.length > 0) {
    write.updateTransforms = serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));
  }
  return write;
}

export function buildDeleteWrite(docPath: string): FsWrite {
  return {
    delete: getFullDocName(docPath),
  };
}

export async function fsBeginTransaction(idToken: string): Promise<string> {
  const url = `${getFirestoreBaseUrl()}:beginTransaction`;
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(idToken),
    body: JSON.stringify({
      options: {
        readWrite: {},
      },
    }),
  });
  if (!res.ok) {
    throw await parseError(res);
  }
  const data = (await res.json()) as { transaction: string };
  return data.transaction;
}

export async function fsRollback(transaction: string, idToken: string): Promise<void> {
  const url = `${getFirestoreBaseUrl()}:rollback`;
  await fetch(url, {
    method: 'POST',
    headers: buildHeaders(idToken),
    body: JSON.stringify({ transaction }),
  }).catch(() => {});
}

function summarizeWritesForDiagnostics(writes: FsWrite[]): string[] {
  return writes.slice(0, 8).map((w) => {
    if (w.delete) {
      const idx = w.delete.indexOf('/documents/');
      return `DELETE ${idx >= 0 ? w.delete.slice(idx + 11) : w.delete}`;
    }
    if (w.update) {
      const idx = w.update.name.indexOf('/documents/');
      const rel = idx >= 0 ? w.update.name.slice(idx + 11) : w.update.name;
      const op = w.currentDocument?.exists === false ? 'CREATE' : 'UPDATE';
      const keys = w.updateMask?.fieldPaths?.join(',') || Object.keys(w.update.fields || {}).join(',');
      return `${op} ${rel} [${keys}]`;
    }
    return 'WRITE';
  });
}

export async function fsCommit(
  writes: FsWrite[],
  idToken: string,
  transaction?: string
): Promise<void> {
  if (writes.length === 0) return;
  const url = `${getFirestoreBaseUrl()}:commit`;
  const body: Record<string, unknown> = { writes };
  if (transaction) {
    body.transaction = transaction;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(idToken),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await parseError(res);
    err.details = {
      ...(typeof err.details === 'object' && err.details !== null ? (err.details as Record<string, unknown>) : {}),
      writeSummary: summarizeWritesForDiagnostics(writes),
    };
    throw err;
  }
}

/**
 * Commits writes in chunks of 400 (Firestore limit is 500 writes per commit).
 */
export async function fsCommitChunked(writes: FsWrite[], idToken: string): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
    const chunk = writes.slice(i, i + CHUNK_SIZE);
    await fsCommit(chunk, idToken);
  }
}
