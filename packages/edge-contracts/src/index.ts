import { z } from "zod";

// Snapshot of @iot-monitor/shared@1.0.0 from the local Station Edge repository.
// Source and provenance are recorded in README.md and docs/EDGE_CONTRACT.md.
export const StationIdSchema = z.string().trim().min(1, "STATION_ID is required").max(64, "STATION_ID must be at most 64 characters").regex(/^[A-Za-z0-9_-]+$/, "STATION_ID may only contain alphanumeric characters, hyphens, and underscores");
export type StationId = z.infer<typeof StationIdSchema>;

export const StationStatusSchema = z.enum(["Online", "Offline", "Maintenance"]);
export type StationStatus = z.infer<typeof StationStatusSchema>;

export const SerialConnectionStateSchema = z.enum(["connected", "connecting", "disconnected"]);
export type SerialConnectionState = z.infer<typeof SerialConnectionStateSchema>;

export const AirQualitySchema = z.enum(["Good", "Moderate", "Poor", "Very Poor"]);
export const RelayStateSchema = z.union([z.literal(0), z.literal(1)]);
export const RawSensorPacketSchema = z.object({
  gas: z.number().nonnegative().finite(),
  baseline: z.number().nonnegative().finite(),
  temperature: z.number().min(-40).max(80).finite(),
  humidity: z.number().min(0).max(100).finite(),
  quality: AirQualitySchema,
  relay: RelayStateSchema,
});
export type RawSensorPacket = z.infer<typeof RawSensorPacketSchema>;

export const MqttTelemetryMessageSchema = z.object({
  schemaVersion: z.literal(1),
  eventId: z.string().min(1),
  stationId: StationIdSchema,
  sequence: z.number().int().positive(),
  capturedAt: z.string().datetime(),
  readings: RawSensorPacketSchema,
});
export type MqttTelemetryMessage = z.infer<typeof MqttTelemetryMessageSchema>;

export const MqttStatusMessageSchema = z.object({
  schemaVersion: z.literal(1),
  stationId: StationIdSchema,
  timestamp: z.string().datetime(),
  appVersion: z.string().min(1),
  serialState: SerialConnectionStateSchema,
  operationalState: StationStatusSchema,
  lastReadingAt: z.string().datetime().nullable(),
});
export type MqttStatusMessage = z.infer<typeof MqttStatusMessageSchema>;

export const MqttTelemetryAckSchema = z.object({
  eventId: z.string().min(1),
  stationId: StationIdSchema,
  status: z.literal("stored"),
  storedAt: z.string().datetime(),
});
export type MqttTelemetryAck = z.infer<typeof MqttTelemetryAckSchema>;

export function getStationTopics(stationId: StationId) {
  const validated = StationIdSchema.parse(stationId);
  return {
    telemetry: `stations/${validated}/telemetry`,
    status: `stations/${validated}/status`,
    telemetryAck: `stations/${validated}/telemetry-ack`,
  };
}
