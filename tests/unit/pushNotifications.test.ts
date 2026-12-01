import { describePushError } from "@/hooks/use-push-notifications";

describe("push registration guidance", () => {
  it("recognizes a browser push service failure after permission is allowed", () => {
    const result = describePushError({
      code: "messaging/token-subscribe-failed",
      message: "Registration failed - push service error",
    });
    expect(result.kind).toBe("service");
    expect(result.message).toMatch(/push service could not register/i);
  });

  it("keeps a blocked permission distinct from a push service failure", () => {
    const result = describePushError({ code: "messaging/permission-blocked", message: "Permission denied" });
    expect(result.kind).toBe("permission");
    expect(result.message).toMatch(/browser settings/i);
  });

  it("directs configuration failures to an administrator", () => {
    const result = describePushError(new Error("Push notifications are not configured for this site."));
    expect(result.kind).toBe("configuration");
    expect(result.message).toMatch(/administrator/i);
  });
});
