import { nativeShiftChannels, type NativeShiftTone } from "../_shared/native-shift-alerts.ts";

type Device = { profileId: string; token: string; provider: "apns" | "fcm" };
type ClaimedShift = {
  profileId: string;
  ruleKey: "NEW_SHIFT_POSTED";
  expiresAt: number;
  shiftTone?: NativeShiftTone;
  scheduleSoundEnabled: boolean;
  device: Device;
};
type DeliveryConfig = {
  apns?: { environment: "production" | "sandbox"; bearer: string };
  fcm?: { projectId: string; bearer: string };
};
type ClaimAuthorizedShift = (jobId: string) => Promise<ClaimedShift | null>;

const title = "New shift available";
const body = "Open Orellis to view available shifts.";
const topic = "org.orellis.care";
const authorization = (bearer: string) => ({ authorization: `Bearer ${bearer}`, "content-type": "application/json" });
const usableBearer = (token?: string) => Boolean(token && /^[\x21-\x7E]+$/.test(token));

// Unwired: the service-only caller must supply short-lived provider credentials
// and a claim from a trusted queue; never take notification or device data from a
// request body. The claim must verify consent, account/device ownership, the
// existing visible recipient notification, unread status and a still-open shift.
export async function deliverNativeShiftPush(
  jobId: string,
  config?: DeliveryConfig,
  claimAuthorizedShift?: ClaimAuthorizedShift,
  transport: typeof fetch = fetch,
) {
  const apns = config?.apns;
  const fcm = config?.fcm;
  const apnsReady = apns && ["production", "sandbox"].includes(apns.environment) && usableBearer(apns.bearer);
  const fcmReady = fcm && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(fcm.projectId) && usableBearer(fcm.bearer);
  if (!claimAuthorizedShift || (!apnsReady && !fcmReady)) return { status: "not-configured" } as const;
  try {
    const claim = await claimAuthorizedShift(jobId);
    const now = Date.now();
    if (!claim || claim.ruleKey !== "NEW_SHIFT_POSTED" || !claim.profileId || claim.profileId !== claim.device.profileId ||
        !Number.isFinite(claim.expiresAt) || claim.expiresAt <= now) return { status: "not-authorized" } as const;
    const tone = claim.shiftTone ?? (claim.scheduleSoundEnabled ? "SIGNATURE" : "OFF");
    if (!Object.hasOwn(nativeShiftChannels, tone)) return { status: "not-authorized" } as const;
    const channel = nativeShiftChannels[tone];
    const expiry = Math.min(claim.expiresAt, now + 5 * 60 * 1000);
    let url: string;
    let headers: Record<string, string>;
    let payload: object;
    if (claim.device.provider === "apns") {
      if (!apnsReady) return { status: "not-configured" } as const;
      if (!/^(?:[a-f0-9]{2}){16,256}$/i.test(claim.device.token)) return { status: "not-authorized" } as const;
      const host = apns.environment === "production" ? "api.push.apple.com" : "api.sandbox.push.apple.com";
      url = `https://${host}/3/device/${claim.device.token}`;
      headers = { ...authorization(apns.bearer), "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "apns-expiration": String(Math.floor(expiry / 1000)) };
      payload = { aps: { alert: { title, body }, ...(channel.file ? { sound: channel.file } : {}) } };
    } else if (claim.device.provider === "fcm") {
      if (!fcmReady) return { status: "not-configured" } as const;
      if (!/^[A-Za-z0-9_:-]{16,4096}$/.test(claim.device.token)) return { status: "not-authorized" } as const;
      url = `https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`;
      headers = authorization(fcm.bearer);
      payload = { message: {
        token: claim.device.token,
        notification: { title, body },
        android: { priority: "high", ttl: `${Math.floor((expiry - now) / 1000)}s`, notification: {
          channel_id: channel.id, visibility: "PRIVATE",
          ...(channel.file ? { sound: channel.file.replace(/\.wav$/, "") } : {}),
        } },
      } };
    } else return { status: "not-authorized" } as const;
    const response = await transport(url, {
      method: "POST", headers, body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel().catch(() => {});
    return response.ok ? { status: "accepted" } as const : { status: "provider-rejected", code: response.status } as const;
  } catch {
    // Provider errors may contain device tokens or credentials. Never surface them.
    return { status: "unavailable" } as const;
  }
}
