// Shared contract: every server channel ID must be created by the native app.
// Versioned IDs preserve existing Android system notification settings.
export const nativeShiftChannels = {
  SIGNATURE: { id: 'orellis_available_shift_signature_v1', name: 'Available shifts · Orellis Signature', file: 'orellis_signature.wav' },
  SOFT: { id: 'orellis_available_shift_soft_v1', name: 'Available shifts · Soft Chime', file: 'orellis_soft.wav' },
  CLASSIC: { id: 'orellis_available_shift_classic_v1', name: 'Available shifts · Classic Ping', file: 'orellis_classic.wav' },
  OFF: { id: 'orellis_available_shift_silent_v1', name: 'Available shifts · Silent', file: null },
} as const;
export type NativeShiftTone = keyof typeof nativeShiftChannels;
