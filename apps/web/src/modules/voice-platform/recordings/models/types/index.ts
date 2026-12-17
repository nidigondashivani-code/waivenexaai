/** `GET voice/recordings/summary`: totals for the Recordings page header. */
export interface RecordingsSummary {
  count: number;
  bytes: number;
  minutes: number;
  /** From the platform voice settings. */
  retentionDays: number;
  redactPii: boolean;
  recordingEnabled: boolean;
  format: "mp3" | "wav";
}
