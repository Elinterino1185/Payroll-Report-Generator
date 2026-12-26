import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';

export const OWNER_ADMIN_EMAIL = 'lino.interino3rd@gmail.com';
export const SERIAL_KEYS_COLLECTION = 'serial_keys';
export const SERIAL_CODE_REGEX = /^PRG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export const SCHOOL_ID_REGEX = /^[A-Za-z0-9\-]+$/;
export const SCHOOL_NAME_MAX_LENGTH = 150;
export const SCHOOL_ID_MAX_LENGTH = 30;

// Unambiguous uppercase alphanumeric set (excludes 0, O, 1, I)
const SERIAL_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export type SerialKeyStatus = 'available' | 'used' | 'revoked';

export interface SerialKeyRecord {
  code: string;
  schoolName: string;
  schoolId: string;
  status: SerialKeyStatus;
  note: string;
  usedMachine: string;
  machineFingerprint: string;
  activationToken: string;
  activationCount: number;
  createdBy: string;
  createdAt: string | null;
  updatedAt: string | null;
  usedAt: string | null;
}

export function isOwnerAdminUser(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.emailVerified &&
      (user.email || '').toLowerCase() === OWNER_ADMIN_EMAIL
  );
}

export function normalizeSerialCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function sanitizeSchoolName(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, SCHOOL_NAME_MAX_LENGTH);
}

export function normalizeSchoolId(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, '').toUpperCase().slice(0, SCHOOL_ID_MAX_LENGTH);
}

export function createRandomSerialCode(): string {
  const bytes = new Uint8Array(12);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars = Array.from(bytes, (b) => SERIAL_ALPHABET[b % SERIAL_ALPHABET.length]);
  return `PRG-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

function sanitizeNote(raw: string): string {
  return String(raw || '').trim().slice(0, 120);
}

function formatFirestoreTimestamp(val: unknown): string | null {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export async function listSerialKeys(maxCount = 200): Promise<SerialKeyRecord[]> {
  try {
    const q = query(
      collection(db, SERIAL_KEYS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(500, maxCount)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() || {};
      const statusRaw = String(data.status || 'available');
      const status: SerialKeyStatus =
        statusRaw === 'used' || statusRaw === 'revoked' ? statusRaw : 'available';
      return {
        code: String(data.code || d.id),
        schoolName: String(data.schoolName || ''),
        schoolId: String(data.schoolId || ''),
        status,
        note: String(data.note || ''),
        usedMachine: String(data.usedMachine || ''),
        machineFingerprint: String(data.machineFingerprint || ''),
        activationToken: String(data.activationToken || ''),
        activationCount: Number(data.activationCount || 0),
        createdBy: String(data.createdBy || ''),
        createdAt: formatFirestoreTimestamp(data.createdAt),
        updatedAt: formatFirestoreTimestamp(data.updatedAt),
        usedAt: formatFirestoreTimestamp(data.usedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SERIAL_KEYS_COLLECTION);
  }
}

export async function generateSerialKeys(
  count: number,
  schoolName: string,
  schoolId: string,
  note: string
): Promise<string[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Owner sign-in is required to generate serial keys.');
  }
  const cleanSchoolName = sanitizeSchoolName(schoolName);
  if (!cleanSchoolName) {
    throw new Error('Please enter the School Name before generating serial keys.');
  }
  const cleanSchoolId = normalizeSchoolId(schoolId);
  if (!cleanSchoolId || !SCHOOL_ID_REGEX.test(cleanSchoolId)) {
    throw new Error('Please enter a valid School ID (letters, numbers, or hyphens only).');
  }
  const safeCount = Math.max(1, Math.min(500, Math.round(count)));
  const cleanNote = sanitizeNote(note);
  const generatedCodes: string[] = [];
  const seen = new Set<string>();

  while (generatedCodes.length < safeCount) {
    const code = createRandomSerialCode();
    if (!seen.has(code) && SERIAL_CODE_REGEX.test(code)) {
      seen.add(code);
      generatedCodes.push(code);
    }
  }

  try {
    const CHUNK_SIZE = 400;
    for (let start = 0; start < generatedCodes.length; start += CHUNK_SIZE) {
      const chunk = generatedCodes.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const code of chunk) {
        const ref = doc(db, SERIAL_KEYS_COLLECTION, code);
        batch.set(ref, {
          code,
          schoolName: cleanSchoolName,
          schoolId: cleanSchoolId,
          status: 'available',
          note: cleanNote,
          usedMachine: '',
          machineFingerprint: '',
          activationToken: '',
          activationCount: 0,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          usedAt: null,
        });
      }
      await batch.commit();
    }
    return generatedCodes;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, SERIAL_KEYS_COLLECTION);
  }
}

export async function updateSerialKeySchool(
  code: string,
  schoolName: string,
  schoolId: string
): Promise<void> {
  const cleanCode = normalizeSerialCode(code);
  if (!SERIAL_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid serial key format.');
  }
  const cleanSchoolName = sanitizeSchoolName(schoolName);
  if (!cleanSchoolName) {
    throw new Error('Please enter a valid School Name.');
  }
  const cleanSchoolId = normalizeSchoolId(schoolId);
  if (!cleanSchoolId || !SCHOOL_ID_REGEX.test(cleanSchoolId)) {
    throw new Error('Please enter a valid School ID (letters, numbers, or hyphens only).');
  }
  const path = `${SERIAL_KEYS_COLLECTION}/${cleanCode}`;
  try {
    await updateDoc(doc(db, SERIAL_KEYS_COLLECTION, cleanCode), {
      schoolName: cleanSchoolName,
      schoolId: cleanSchoolId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reactivateSerialKey(code: string): Promise<void> {
  const cleanCode = normalizeSerialCode(code);
  if (!SERIAL_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid serial key format.');
  }
  const path = `${SERIAL_KEYS_COLLECTION}/${cleanCode}`;
  try {
    await updateDoc(doc(db, SERIAL_KEYS_COLLECTION, cleanCode), {
      status: 'available',
      usedMachine: '',
      machineFingerprint: '',
      activationToken: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeSerialKey(code: string): Promise<void> {
  const cleanCode = normalizeSerialCode(code);
  if (!SERIAL_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid serial key format.');
  }
  const path = `${SERIAL_KEYS_COLLECTION}/${cleanCode}`;
  try {
    await updateDoc(doc(db, SERIAL_KEYS_COLLECTION, cleanCode), {
      status: 'revoked',
      machineFingerprint: '',
      activationToken: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSerialKeyNote(code: string, note: string): Promise<void> {
  const cleanCode = normalizeSerialCode(code);
  if (!SERIAL_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid serial key format.');
  }
  const path = `${SERIAL_KEYS_COLLECTION}/${cleanCode}`;
  try {
    await updateDoc(doc(db, SERIAL_KEYS_COLLECTION, cleanCode), {
      note: sanitizeNote(note),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSerialKey(code: string): Promise<void> {
  const cleanCode = normalizeSerialCode(code);
  if (!SERIAL_CODE_REGEX.test(cleanCode)) {
    throw new Error('Invalid serial key format.');
  }
  const path = `${SERIAL_KEYS_COLLECTION}/${cleanCode}`;
  try {
    await deleteDoc(doc(db, SERIAL_KEYS_COLLECTION, cleanCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
