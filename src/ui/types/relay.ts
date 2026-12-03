export type NotificationType = "success" | "info" | "error";

export interface ProbeStatus {
  ok: boolean;
  latencyMs?: number;
  error?: string;
  probing?: boolean;
}

export interface KnownRelay {
  url: string;
  label?: string;
  addedAt?: string;
}

export interface RelayUpdatePayload {
  enabled?: boolean;
  url?: string;
  label?: string;
  action?: "add" | "remove";
  relays?: KnownRelay[];
}

export interface RelayStateResponse {
  enabled: boolean;
  url: string;
  relays: KnownRelay[];
  securityMode?: "normal" | "strict";
  locked?: boolean;
  warp?: WarpStateResponse;
}

export interface WarpStateResponse {
  enabled: boolean;
  active: boolean;
  running: boolean;
  installed: boolean;
  autoHop: boolean;
  proactive: boolean;
  maxHops: number;
  customProxy: boolean;
  proactiveDetail: string;
  proactiveReason?: string;
  lastIp?: string | null;
  lastError?: string | null;
  securityMode?: "normal" | "strict";
  locked?: boolean;
}

export interface WarpUpdatePayload {
  enabled?: boolean;
  proactive?: boolean;
  autoHop?: boolean;
  maxHops?: number;
  proxyUrl?: string | null;
  action?: "hop" | "setup" | "stop";
}
