import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import { request } from '../../celulares/servicios/mobile-devices.service';

export interface ChecklistSummary {
  id: string;
  /** Jornada, AAAA-MM-DD. */
  date: string;
  plate: string;
  inspector: string;
  completedAt: string;
  receivedAt: string;
  findings: number;
  risks: number;
  photos: number;
  photosReceived: number;
  supervisor: string | null;
}

export interface ChecklistList {
  inspections: ChecklistSummary[];
  truncated: boolean;
  /** Placas de la flota activa, tengan o no inspección. */
  vehicles: string[];
}

export type ChecklistAnswer = 'YES' | 'NO' | 'NA' | '';

export interface ChecklistControl {
  position: number;
  section: string;
  name: string;
  criterion: string;
  criticality: string;
  answer: ChecklistAnswer;
  risk: boolean;
  detail: string;
  photos: Array<{ id: string; received: boolean }>;
}

export interface ChecklistDetail {
  id: string;
  date: string;
  plate: string;
  receivedAt: string;
  startedAt: number;
  completedAt: number;
  account: string;
  departure: string;
  notes: string;
  number: number;
  reason: string;
  inspector: { name: string; dni: string; position: string; area: string };
  controls: ChecklistControl[];
  /** Trazos con coordenadas de 0 a 1. */
  signature: number[][][];
  conformity: { supervisor: string; note: string | null; signedAt: string; signature: number[][][] } | null;
}

export const fetchChecklists = (from: string, to: string, plate?: string) =>
  request<ChecklistList>(`/checklists?${new URLSearchParams({ from, to, ...(plate ? { plate } : {}) })}`);
export const fetchChecklist = (id: string) => request<ChecklistDetail>(`/checklists/${encodeURIComponent(id)}`);
export const checklistPdfUrl = (id: string) => `${API_BASE_URL}/checklists/${id}/pdf`;
export const checklistPhotoUrl = (id: string, photo: string) => `${API_BASE_URL}/checklists/${id}/photos/${photo}`;
