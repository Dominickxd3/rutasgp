export const MOBILE_CONNECTIONS = ['WIFI', 'DATOS_MOVILES', 'OTRA'] as const;
export type MobileConnection = (typeof MOBILE_CONNECTIONS)[number];

/** Diagnóstico que envía la app. null = la app no pudo leer el dato (nunca se inventa). */
export interface MobileDiagnostics {
  observedAt: string;
  batteryPercent: number | null;
  charging: boolean | null;
  powerSaveMode: boolean | null;
  batteryUnrestricted: boolean | null;
  gpsServiceRunning: boolean | null;
  locationEnabled: boolean | null;
  preciseLocationGranted: boolean | null;
  backgroundLocationGranted: boolean | null;
  accuracyMeters: number | null;
  connection: MobileConnection | null;
  pendingPositions: number | null;
  storageFreeBytes: number | null;
  storageTotalBytes: number | null;
  appVersionName: string | null;
  appVersionCode: number | null;
}

export interface DeviceAssignment {
  plate: string;
  from: string;
  /** null = asignación vigente. */
  to: string | null;
  assignedBy: string | null;
}

export interface DeviceNotice {
  state: string;
  plate: string | null;
  observedAt: string;
}

/** GET /api/mobile/devices/:deviceId/activity */
export interface DeviceActivity {
  assignments: DeviceAssignment[];
  notices: DeviceNotice[];
}
