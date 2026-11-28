// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleSection, type GoogleSettingsStatus } from "@/components/settings/google-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { ConfirmHost } from "@/lib/confirm";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const EMPTY: GoogleSettingsStatus = {
  oauth_client: { configured: false, hint: null, used_by: [] },
  gmail: { client_configured: false, connected: false, login_in_progress: false, address: "", error: null },
  drive: {
    configured: false,
    picker_key_configured: false,
    picker_key_hint: null,
    app_id: null,
    connected: false,
    login_in_progress: false,
    account_email: null,
    save_folder: null,
    error: null,
  },
};

const CLIENT_FROM_GMAIL: GoogleSettingsStatus = {
  ...EMPTY,
  oauth_client: { configured: true, hint: "1234…apps.googleusercontent.com", used_by: ["Gmail"] },
  gmail: { ...EMPTY.gmail, client_configured: true, connected: true, address: "you@gmail.com" },
};

const DRIVE_READY: GoogleSettingsStatus = {
  ...CLIENT_FROM_GMAIL,
  drive: {
    ...EMPTY.drive,
    configured: true,
    picker_key_configured: true,
    picker_key_hint: "AIza…k3Qw",
    app_id: "123456789012",
    save_folder: { id: "fld-1", name: "Works › Exports" },
  },
};

const DRIVE_CONNECTED: GoogleSettingsStatus = {
  ...DRIVE_READY,
  oauth_client: { ...DRIVE_READY.oauth_client, used_by: ["Gmail", "Google Drive"] },
  drive: {
    ...DRIVE_READY.drive,
    connected: true,
    account_email: "you@gmail.com",
  },
};

const FAKE_KEY = "AIzaSyFakePickerKey0123456789abcdefk3Qw";

describe("GoogleSection (D8 states)", () => {
  it("empty state: shows OAuth client form, disabled Drive Save with callout, and 3 unchecked checklist items", async () => {
    const calls = stubBackend({
      "GET /api/google": EMPTY,
      "PUT /api/google/oauth-client": CLIENT_FROM_GMAIL,
    });
    renderWithApp(<GoogleSection />);

    expect(await screen.findByText("Save the Google sign-in client first.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Google sign-in" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Google Drive" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Checklist" })).toBeTruthy();

    const driveSave = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(driveSave.disabled).toBe(true);

    // Toggle "How to create it" guide
    fireEvent.click(screen.getByRole("button", { name: "How to create it" }));
    expect(screen.getByText(/Google Cloud Console/)).toBeTruthy();

    // Save OAuth client
    const idInput = screen.getByLabelText("Google client ID") as HTMLInputElement;
    const secretInput = screen.getByLabelText("Google client secret") as HTMLInputElement;
    expect(secretInput.type).toBe("password");
    fireEvent.change(idInput, { target: { value: "123456789012-abc.apps.googleusercontent.com" } });
    fireEvent.change(secretInput, { target: { value: "GOCSPX-fake-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Save client" }));

    await waitFor(() =>
      expect(calls.find((c) => c.key === "PUT /api/google/oauth-client")?.body).toEqual({
        client_id: "123456789012-abc.apps.googleusercontent.com",
        client_secret: "GOCSPX-fake-secret",
      }),
    );
    expect(window.localStorage.length).toBe(0);
  });

  it("client-from-Gmail state & rejected Picker key: shows inline field error and ! in Checklist", async () => {
    stubBackend({
      "GET /api/google": CLIENT_FROM_GMAIL,
      "PUT /api/google/drive": () =>
        new Response(
          JSON.stringify({
            detail: { code: "picker_key_rejected", message: "Google rejected this key. Check that the Picker API is enabled for it." },
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
    });
    renderWithApp(<GoogleSection />);

    expect(await screen.findByText("Desktop app · 1234…apps.googleusercontent.com")).toBeTruthy();
    expect(screen.getByText("Gmail")).toBeTruthy();
    expect(screen.queryByText("Save the Google sign-in client first.")).toBeNull();

    const keyInput = screen.getByLabelText("Picker API key") as HTMLInputElement;
    const appIdInput = screen.getByLabelText("App ID") as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: "AIzaSyWrong" } });
    fireEvent.change(appIdInput, { target: { value: "123456789012" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Google rejected this key. Check that the Picker API is enabled for it.")).toBeTruthy();
    expect(keyInput.getAttribute("aria-invalid")).toBe("true");
    const checklist = screen.getByRole("list", { name: "Google Drive setup checklist" });
    expect(within(checklist).getByText("Needs attention:")).toBeTruthy();
    expect(window.localStorage.length).toBe(0);
  });

  it("ready state: supports Connect now, Replace key, Edit App ID, Change folder, and Remove Drive keys", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let current = DRIVE_READY;
    const calls = stubBackend({
      "GET /api/google": () => current,
      "POST /api/google/drive/connect": { auth_url: "https://accounts.google.com/o/oauth2/v2/auth?scope=drive.file", expires_in: 300 },
      "PUT /api/google/drive": (init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        current = {
          ...current,
          drive: {
            ...current.drive,
            picker_key_hint: body.picker_api_key ? "AIza…z9Xy" : current.drive.picker_key_hint,
            app_id: body.app_id ?? current.drive.app_id,
          },
        };
        return current;
      },
      "PUT /api/google/drive/folder": (init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        current = {
          ...current,
          drive: { ...current.drive, save_folder: body.name ? { id: body.id ?? "", name: body.name } : null },
        };
        return current;
      },
      "DELETE /api/google/drive": () => {
        current = CLIENT_FROM_GMAIL;
        return current;
      },
    });

    renderWithApp(
      <>
        <ConfirmHost />
        <GoogleSection />
      </>,
    );

    expect(await screen.findByText("Ready")).toBeTruthy();
    expect(screen.getByText("AIza…k3Qw · stored encrypted")).toBeTruthy();
    expect(screen.getByText("123456789012")).toBeTruthy();
    expect(screen.getByText("Works › Exports")).toBeTruthy();

    // Connect now
    fireEvent.click(screen.getByRole("button", { name: "Connect now" }));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(expect.stringContaining("drive.file"), "_blank", "noopener"));

    // Replace Picker API key
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    fireEvent.change(screen.getByLabelText("New Picker API key"), { target: { value: FAKE_KEY } });
    fireEvent.click(screen.getByRole("button", { name: "Save key" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/google/drive")?.body).toEqual({ picker_api_key: FAKE_KEY }));

    // Edit App ID
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Edit App ID"), { target: { value: "999888777666" } });
    fireEvent.click(screen.getByRole("button", { name: "Save App ID" }));
    await waitFor(() => expect(calls.filter((c) => c.key === "PUT /api/google/drive").pop()?.body).toEqual({ app_id: "999888777666" }));

    // Change destination folder
    fireEvent.click(screen.getByRole("button", { name: "Change…" }));
    fireEvent.change(screen.getByLabelText("Folder name"), { target: { value: "Reports" } });
    fireEvent.click(screen.getByRole("button", { name: "Save destination" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/google/drive/folder")?.body).toEqual({ id: "fld-1", name: "Reports" }));

    // Remove Drive keys (with confirmation dialog)
    fireEvent.click(screen.getByRole("button", { name: "Remove Drive keys" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Remove Google Drive keys?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.some((c) => c.key === "DELETE /api/google/drive")).toBe(true));
    openSpy.mockRestore();
  });

  it("connected state: shows Connected badge, account email, Used by Gmail · Google Drive, and Sign out", async () => {
    let current = DRIVE_CONNECTED;
    const calls = stubBackend({
      "GET /api/google": () => current,
      "POST /api/google/drive/disconnect": () => {
        current = DRIVE_READY;
        return current;
      },
    });
    renderWithApp(
      <>
        <ConfirmHost />
        <GoogleSection />
      </>,
    );

    expect(await screen.findByText("Connected")).toBeTruthy();
    expect(screen.getByText("you@gmail.com · signed in for this session")).toBeTruthy();
    expect(screen.getByText("Gmail · Google Drive")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Sign out of Google Drive?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/google/drive/disconnect")).toBe(true));
  });

  it("opens Google segment inside ProvidersSection via initialSegment='google'", async () => {
    stubBackend({
      "GET /api/providers": { providers: [] },
      "GET /api/models": { models: [] },
      "GET /api/google": EMPTY,
    });
    renderWithApp(<ProvidersSection initialSegment="google" />);
    expect(await screen.findByRole("heading", { name: "Google sign-in" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Google" }).getAttribute("aria-checked")).toBe("true");
  });
});
