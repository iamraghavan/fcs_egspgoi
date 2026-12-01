import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PushNotificationManager } from "@/components/push-notification-manager";
import { usePushNotifications } from "@/hooks/use-push-notifications";

jest.mock("@/hooks/use-push-notifications", () => ({ usePushNotifications: jest.fn() }));
jest.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: jest.fn() }) }));

const pushState = {
  isSupported: true,
  isConfigured: true,
  isSubscribed: false,
  permission: "denied" as NotificationPermission,
  isProcessing: false,
  error: null,
  subscribeUser: jest.fn(),
  unsubscribeUser: jest.fn(),
  refreshPermission: jest.fn(),
};

describe("device notification setup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (usePushNotifications as jest.Mock).mockReturnValue({ ...pushState });
  });

  it("shows browser and device instructions when notifications are blocked", () => {
    render(<PushNotificationManager />);
    expect(screen.getByText(/Notifications are blocked for this site/i)).toBeInTheDocument();
    expect(screen.getByText(/site controls beside the address bar/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enable Push Notifications" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Check permission again/i }));
    expect(pushState.refreshPermission).toHaveBeenCalled();
  });

  it("can show a device sample without a Firebase registration", async () => {
    const showNotification = jest.fn().mockResolvedValue(undefined);
    const register = jest.fn().mockResolvedValue({ showNotification });
    Object.defineProperty(globalThis, "Notification", { configurable: true, value: { permission: "granted" } });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    (usePushNotifications as jest.Mock).mockReturnValue({
      ...pushState,
      permission: "granted",
      error: { kind: "service", message: "Push service unavailable" },
    });

    render(<PushNotificationManager />);
    fireEvent.click(screen.getByRole("button", { name: /Show sample on this device/i }));
    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        "CreditWise sample notification",
        expect.objectContaining({ body: expect.stringContaining("Device alerts are enabled") }),
      ),
    );
    expect(register).toHaveBeenCalledWith("/notification-preview-sw.js", { scope: "/notification-preview/" });
  });
});
