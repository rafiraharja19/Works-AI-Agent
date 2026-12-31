import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/provider-logo";
import { CannotOpenRow, useUnreadable } from "@/components/secret-key-warning";
import { GoogleDriveIcon } from "@/components/files/google-drive-icon";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, FormRow, PaneCard, Row, inputClass, useAction } from "@/components/kit";
import { PaneBlock, PaneNote, PaneQuery } from "@/components/settings/pane-form";
import { ApiError, apiJson } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { setGoogleStatus } from "@/lib/files/google/status";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export type GoogleSaveFolder = { id: string; name: string };

export type GoogleSettingsStatus = {
  oauth_client: {
    configured: boolean;
    hint: string | null;
    used_by: string[];
  };
  gmail: {
    client_configured: boolean;
    connected: boolean;
    login_in_progress: boolean;
    address: string;
    error: { code: string; message: string } | null;
  };
  drive: {
    configured: boolean;
    picker_key_configured: boolean;
    picker_key_hint: string | null;
    app_id: string | null;
    connected: boolean;
    login_in_progress: boolean;
    account_email: string | null;
    save_folder: GoogleSaveFolder | null;
    error: { code: string; message: string } | null;
  };
};

const FIELD_INPUT = cn(inputClass, "font-mono text-footnote");

function driveFieldError(error: unknown): { pickerKey?: string; appId?: string; message: string } {
  if (error instanceof ApiError) {
    if (error.code === "picker_key_rejected") {
      return { pickerKey: error.message || "Google rejected this key. Check that the Picker API is enabled for it.", message: error.message };
    }
    if (error.code === "invalid_app_id") {
      return { appId: error.message || "App ID must be your numeric Google Cloud project number.", message: error.message };
    }
    return { message: error.message };
  }
  return { message: error instanceof Error ? error.message : "Could not save Google Drive settings." };
}

export function GoogleSection() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["google-settings"],
    queryFn: () => apiJson<GoogleSettingsStatus>("/api/google"),
    refetchInterval: (state) => (state.state.data?.drive.login_in_progress ? 3_000 : false),
  });
  const { busy, run } = useAction();
  // Bagikan status ke sumber/sink Drive (lampiran dan simpan) agar muncul/hilang tanpa muat ulang.
  useEffect(() => {
    if (query.data) setGoogleStatus(query.data);
  }, [query.data]);

  // OAuth client form
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [showGuide, setShowGuide] = useState(false);

  // Initial Google Drive setup form
  const [pickerKey, setPickerKey] = useState("");
  const [appId, setAppId] = useState("");
  const [pickerKeyError, setPickerKeyError] = useState<string | null>(null);
  const [appIdError, setAppIdError] = useState<string | null>(null);
  const [savingDrive, setSavingDrive] = useState(false);

  // Configured Drive inline editors
  const [editingKey, setEditingKey] = useState(false);
  const [replaceKey, setReplaceKey] = useState("");
  const [replaceKeyError, setReplaceKeyError] = useState<string | null>(null);
  const [editingAppId, setEditingAppId] = useState(false);
  const [editAppId, setEditAppId] = useState("");
  const [editAppIdError, setEditAppIdError] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderId, setFolderId] = useState("");

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["google-settings"] }),
      queryClient.invalidateQueries({ queryKey: ["email"] }),
      queryClient.invalidateQueries({ queryKey: ["secrets"] }),
    ]);

  const unreadable = useUnreadable();
  const data = query.data;
  const clientSet = Boolean(data?.oauth_client.configured);
  const driveSet = Boolean(data?.drive.configured);
  const driveConnected = Boolean(data?.drive.connected);
  const hasKeyError = Boolean(pickerKeyError || appIdError || replaceKeyError || editAppIdError || data?.drive.error);
  const usedByText =
    data && data.oauth_client.used_by.length > 0 ? data.oauth_client.used_by.join(" · ") : "Not connected to any feature yet";

  async function saveInitialDrive(event: React.FormEvent) {
    event.preventDefault();
    setPickerKeyError(null);
    setAppIdError(null);
    setSavingDrive(true);
    try {
      await apiJson<GoogleSettingsStatus>("/api/google/drive", {
        method: "PUT",
        json: { picker_api_key: pickerKey.trim(), app_id: appId.trim() },
      });
      setPickerKey("");
      setAppId("");
      toast.success("Google Drive keys saved");
      await refresh();
    } catch (error) {
      const parsed = driveFieldError(error);
      if (parsed.pickerKey) setPickerKeyError(parsed.pickerKey);
      if (parsed.appId) setAppIdError(parsed.appId);
      if (!parsed.pickerKey && !parsed.appId) toast.error(parsed.message);
    } finally {
      setSavingDrive(false);
    }
  }

  async function saveReplacedKey(event: React.FormEvent) {
    event.preventDefault();
    setReplaceKeyError(null);
    setSavingDrive(true);
    try {
      await apiJson<GoogleSettingsStatus>("/api/google/drive", {
        method: "PUT",
        json: { picker_api_key: replaceKey.trim() },
      });
      setReplaceKey("");
      setEditingKey(false);
      toast.success("Picker API key updated");
      await refresh();
    } catch (error) {
      const parsed = driveFieldError(error);
      if (parsed.pickerKey) setReplaceKeyError(parsed.pickerKey);
      else toast.error(parsed.message);
    } finally {
      setSavingDrive(false);
    }
  }

  async function saveEditedAppId(event: React.FormEvent) {
    event.preventDefault();
    setEditAppIdError(null);
    setSavingDrive(true);
    try {
      await apiJson<GoogleSettingsStatus>("/api/google/drive", {
        method: "PUT",
        json: { app_id: editAppId.trim() },
      });
      setEditingAppId(false);
      toast.success("App ID updated");
      await refresh();
    } catch (error) {
      const parsed = driveFieldError(error);
      if (parsed.appId) setEditAppIdError(parsed.appId);
      else toast.error(parsed.message);
    } finally {
      setSavingDrive(false);
    }
  }

  const disabled = busy || savingDrive;

  return (
    <div className="flex flex-col gap-3">
      <PaneCard title="Google sign-in" icon={<BrandLogo name="google" />}>
        <PaneQuery query={query}>
          <CannotOpenRow label="Saved OAuth client" show={unreadable.secrets.has("gmail_oauth_client_id") || unreadable.secrets.has("gmail_oauth_client_secret")} />
          {data ? (
            clientSet ? (
              <>
                <PaneNote>
                  One OAuth client for every Google feature in Works. Gmail (Remote › Email) and Google Drive both sign in with it.
                </PaneNote>
                <Row label="OAuth client" description={`Desktop app · ${data.oauth_client.hint ?? "Saved"}`}>
                  <Badge tone="good">Saved</Badge>
                  <Button
                    size={24}
                    variant="secondary"
                    disabled={disabled}
                    onClick={async () => {
                      if (
                        await confirmAction("The saved Google OAuth client, Gmail sign-in, and Google Drive sign-in are deleted.", {
                          title: "Remove Google client?",
                          confirmLabel: "Remove",
                          destructive: true,
                        })
                      ) {
                        if (await run(() => apiJson("/api/google/oauth-client", { method: "DELETE" }), "Google client removed")) {
                          await refresh();
                        }
                      }
                    }}
                  >
                    Remove
                  </Button>
                </Row>
                <Row label="Used by" description={usedByText} />
              </>
            ) : (
              <>
                <PaneNote>
                  One OAuth client for every Google feature in Works. Create it in your own Google Cloud project as type{" "}
                  <span className="font-semibold text-foreground">Desktop app</span> and publish the consent screen so the sign-in does not
                  expire after 7 days.
                </PaneNote>
                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (
                      await run(
                        () =>
                          apiJson("/api/google/oauth-client", {
                            method: "PUT",
                            json: { client_id: clientId.trim(), client_secret: clientSecret.trim() },
                          }),
                        "Google client saved",
                      )
                    ) {
                      setClientId("");
                      setClientSecret("");
                      setShowGuide(false);
                      await refresh();
                    }
                  }}
                >
                  <FormRow label="Google client ID" description="Ends with .apps.googleusercontent.com" htmlFor="google-client-id">
                    <input
                      id="google-client-id"
                      className={FIELD_INPUT}
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="123456789012-abc.apps.googleusercontent.com"
                    />
                  </FormRow>
                  <FormRow label="Google client secret" description="Stored encrypted and never shown again." htmlFor="google-client-secret">
                    <input
                      id="google-client-secret"
                      className={FIELD_INPUT}
                      type="password"
                      value={clientSecret}
                      onChange={(event) => setClientSecret(event.target.value)}
                      autoComplete="off"
                    />
                  </FormRow>
                  {showGuide ? (
                    <PaneBlock>
                      <ol className="list-decimal space-y-1 pl-4 text-footnote leading-[1.45] text-muted-foreground">
                        <li>Open Google Cloud Console, go to APIs &amp; Services › Credentials, and create an OAuth client ID of type Desktop app.</li>
                        <li>Set the OAuth consent screen publishing status to In production so refresh tokens do not expire after 7 days.</li>
                        <li>Enable the Google Drive API and Google Picker API, then create an API key restricted to the Google Picker API.</li>
                      </ol>
                    </PaneBlock>
                  ) : null}
                  <PaneBlock className="flex items-center justify-end gap-2">
                    <Button size={24} variant="plain" aria-expanded={showGuide} onClick={() => setShowGuide((open) => !open)}>
                      How to create it
                    </Button>
                    <Button
                      size={24}
                      type="submit"
                      variant="secondary"
                      disabled={disabled || clientId.trim().length < 10 || clientSecret.trim().length < 6}
                    >
                      Save client
                    </Button>
                  </PaneBlock>
                </form>
              </>
            )
          ) : null}
        </PaneQuery>
      </PaneCard>

      <PaneCard title="Google Drive" icon={<GoogleDriveIcon aria-hidden="true" className="icon-md shrink-0" />}>
        <PaneNote>
          Pick files from Drive in the attach menu and save downloads to Drive. Works only sees files you pick or files it saves (scope
          drive.file).
        </PaneNote>
        <PaneQuery query={query}>
          <CannotOpenRow label="Saved Google Drive sign-in" show={unreadable.secrets.has("drive_refresh_token") && !driveConnected} />
          <CannotOpenRow label="Saved Picker API key" show={unreadable.secrets.has("google_picker_api_key")} />
          {data ? (
            !driveSet ? (
              <form onSubmit={saveInitialDrive}>
                <FormRow label="Picker API key" description="An API key restricted to the Google Picker API." htmlFor="google-picker-api-key">
                  <input
                    id="google-picker-api-key"
                    type="password"
                    className={cn(FIELD_INPUT, pickerKeyError && "border border-destructive")}
                    aria-invalid={Boolean(pickerKeyError)}
                    aria-describedby={pickerKeyError ? "google-picker-key-error" : undefined}
                    value={pickerKey}
                    onChange={(event) => {
                      setPickerKey(event.target.value);
                      if (pickerKeyError) setPickerKeyError(null);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="AIzaSy…"
                  />
                  {pickerKeyError ? (
                    <p id="google-picker-key-error" role="alert" className="text-footnote text-destructive-text">
                      {pickerKeyError}
                    </p>
                  ) : null}
                </FormRow>
                <FormRow label="App ID" description="Your Google Cloud project number." htmlFor="google-drive-app-id">
                  <input
                    id="google-drive-app-id"
                    inputMode="numeric"
                    className={cn(FIELD_INPUT, appIdError && "border border-destructive")}
                    aria-invalid={Boolean(appIdError)}
                    aria-describedby={appIdError ? "google-drive-app-id-error" : undefined}
                    value={appId}
                    onChange={(event) => {
                      setAppId(event.target.value);
                      if (appIdError) setAppIdError(null);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="123456789012"
                  />
                  {appIdError ? (
                    <p id="google-drive-app-id-error" role="alert" className="text-footnote text-destructive-text">
                      {appIdError}
                    </p>
                  ) : null}
                </FormRow>
                {!clientSet ? (
                  <PaneBlock>
                    <div role="status" className="rounded-control bg-info-bg px-2.5 py-2 text-footnote text-info">
                      Save the Google sign-in client first.
                    </div>
                  </PaneBlock>
                ) : null}
                <PaneBlock className="flex justify-end">
                  <Button
                    size={24}
                    type="submit"
                    variant="secondary"
                    disabled={disabled || !clientSet || !pickerKey.trim() || !appId.trim()}
                  >
                    Save
                  </Button>
                </PaneBlock>
              </form>
            ) : (
              <>
                <Row
                  label="Status"
                  description={
                    driveConnected
                      ? data.drive.account_email
                        ? `${data.drive.account_email} · signed in for this session`
                        : "Signed in for this session"
                      : "Keys saved. You sign in the first time you use Drive."
                  }
                >
                  <Badge tone={driveConnected ? "good" : "neutral"}>{driveConnected ? "Connected" : "Ready"}</Badge>
                  {driveConnected ? (
                    <Button
                      size={24}
                      variant="secondary"
                      disabled={disabled}
                      onClick={async () => {
                        if (
                          await confirmAction("Works signs out of Google Drive until you connect again. Gmail stays connected.", {
                            title: "Sign out of Google Drive?",
                            confirmLabel: "Sign out",
                          })
                        ) {
                          if (await run(() => apiJson("/api/google/drive/disconnect", { method: "POST" }), "Signed out of Google Drive")) {
                            await refresh();
                          }
                        }
                      }}
                    >
                      Sign out
                    </Button>
                  ) : (
                    <Button
                      size={24}
                      variant="secondary"
                      disabled={disabled}
                      onClick={async () => {
                        const started = { url: "" };
                        if (
                          await run(
                            async () =>
                              void (started.url = (
                                await apiJson<{ auth_url: string }>("/api/google/drive/connect", { method: "POST" })
                              ).auth_url),
                          )
                        ) {
                          window.open(started.url, "_blank", "noopener");
                          await refresh();
                        }
                      }}
                    >
                      {data.drive.login_in_progress ? "Open the Google page again" : "Connect now"}
                    </Button>
                  )}
                </Row>
                {data.drive.error ? (
                  <PaneNote role="alert" className="text-destructive-text">
                    {data.drive.error.message}
                  </PaneNote>
                ) : null}
                <Row label="Picker API key" description={`${data.drive.picker_key_hint ?? "Saved"} · stored encrypted`}>
                  <Button
                    size={24}
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                      setEditingKey((open) => !open);
                      setReplaceKey("");
                      setReplaceKeyError(null);
                    }}
                  >
                    {editingKey ? "Cancel" : "Replace"}
                  </Button>
                </Row>
                {editingKey ? (
                  <form onSubmit={saveReplacedKey}>
                    <FormRow label="New Picker API key" htmlFor="google-replace-picker-key">
                      <input
                        id="google-replace-picker-key"
                        type="password"
                        className={cn(FIELD_INPUT, replaceKeyError && "border border-destructive")}
                        aria-invalid={Boolean(replaceKeyError)}
                        aria-describedby={replaceKeyError ? "google-replace-key-error" : undefined}
                        value={replaceKey}
                        onChange={(event) => {
                          setReplaceKey(event.target.value);
                          if (replaceKeyError) setReplaceKeyError(null);
                        }}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="AIzaSy…"
                      />
                      {replaceKeyError ? (
                        <p id="google-replace-key-error" role="alert" className="text-footnote text-destructive-text">
                          {replaceKeyError}
                        </p>
                      ) : null}
                    </FormRow>
                    <PaneBlock className="flex justify-end">
                      <Button size={24} type="submit" variant="secondary" disabled={disabled || !replaceKey.trim()}>
                        Save key
                      </Button>
                    </PaneBlock>
                  </form>
                ) : null}
                <Row label="App ID" description={data.drive.app_id ?? ""}>
                  <Button
                    size={24}
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                      setEditingAppId((open) => !open);
                      setEditAppId(data.drive.app_id ?? "");
                      setEditAppIdError(null);
                    }}
                  >
                    {editingAppId ? "Cancel" : "Edit"}
                  </Button>
                </Row>
                {editingAppId ? (
                  <form onSubmit={saveEditedAppId}>
                    <FormRow label="Edit App ID" htmlFor="google-edit-app-id">
                      <input
                        id="google-edit-app-id"
                        inputMode="numeric"
                        className={cn(FIELD_INPUT, editAppIdError && "border border-destructive")}
                        aria-invalid={Boolean(editAppIdError)}
                        aria-describedby={editAppIdError ? "google-edit-app-id-error" : undefined}
                        value={editAppId}
                        onChange={(event) => {
                          setEditAppId(event.target.value);
                          if (editAppIdError) setEditAppIdError(null);
                        }}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      {editAppIdError ? (
                        <p id="google-edit-app-id-error" role="alert" className="text-footnote text-destructive-text">
                          {editAppIdError}
                        </p>
                      ) : null}
                    </FormRow>
                    <PaneBlock className="flex justify-end">
                      <Button size={24} type="submit" variant="secondary" disabled={disabled || !editAppId.trim()}>
                        Save App ID
                      </Button>
                    </PaneBlock>
                  </form>
                ) : null}
                <Row label="Save destination" description={data.drive.save_folder?.name || "My Drive"}>
                  <Button
                    size={24}
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => {
                      setEditingFolder((open) => !open);
                      setFolderName(data.drive.save_folder?.name ?? "");
                      setFolderId(data.drive.save_folder?.id ?? "");
                    }}
                  >
                    {editingFolder ? "Cancel" : "Change…"}
                  </Button>
                </Row>
                {editingFolder ? (
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (
                        await run(
                          () =>
                            apiJson("/api/google/drive/folder", {
                              method: "PUT",
                              json: { id: folderId.trim(), name: folderName.trim() || null },
                            }),
                          folderName.trim() ? "Save destination updated" : "Save destination reset to My Drive",
                        )
                      ) {
                        setEditingFolder(false);
                        await refresh();
                      }
                    }}
                  >
                    <FormRow label="Folder name" description="Leave empty to save to My Drive root." htmlFor="google-folder-name">
                      <input
                        id="google-folder-name"
                        className={inputClass}
                        value={folderName}
                        onChange={(event) => setFolderName(event.target.value)}
                        placeholder="Works › Exports"
                      />
                    </FormRow>
                    <FormRow label="Folder ID (optional)" htmlFor="google-folder-id">
                      <input
                        id="google-folder-id"
                        className={FIELD_INPUT}
                        value={folderId}
                        onChange={(event) => setFolderId(event.target.value)}
                        spellCheck={false}
                        placeholder="Drive folder ID"
                      />
                    </FormRow>
                    <PaneBlock className="flex items-center justify-end gap-2">
                      {data.drive.save_folder ? (
                        <Button
                          size={24}
                          variant="plain"
                          disabled={disabled}
                          onClick={async () => {
                            if (
                              await run(
                                () => apiJson("/api/google/drive/folder", { method: "PUT", json: { id: "", name: null } }),
                                "Save destination reset to My Drive",
                              )
                            ) {
                              setEditingFolder(false);
                              await refresh();
                            }
                          }}
                        >
                          Reset to My Drive
                        </Button>
                      ) : null}
                      <Button size={24} type="submit" variant="secondary" disabled={disabled}>
                        Save destination
                      </Button>
                    </PaneBlock>
                  </form>
                ) : null}
                <PaneBlock className="flex justify-end">
                  <Button
                    size={24}
                    variant="plain"
                    className="text-destructive-text"
                    disabled={disabled}
                    onClick={async () => {
                      if (
                        await confirmAction(
                          "The saved Picker API key, App ID, save destination, and Google Drive sign-in are deleted. Your Google sign-in client and Gmail stay connected.",
                          {
                            title: "Remove Google Drive keys?",
                            confirmLabel: "Remove",
                            destructive: true,
                          },
                        )
                      ) {
                        if (await run(() => apiJson("/api/google/drive", { method: "DELETE" }), "Google Drive keys removed")) {
                          setEditingKey(false);
                          setEditingAppId(false);
                          setEditingFolder(false);
                          await refresh();
                        }
                      }
                    }}
                  >
                    Remove Drive keys
                  </Button>
                </PaneBlock>
              </>
            )
          ) : null}
        </PaneQuery>
      </PaneCard>

      <PaneCard title="Checklist">
        <PaneBlock>
          <ul className="space-y-1.5 text-footnote" aria-label="Google Drive setup checklist">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("w-3.5 text-center", clientSet ? "text-success" : "text-muted-foreground")}>
                {clientSet ? "✓" : "○"}
              </span>
              <span className="sr-only">{clientSet ? "Completed:" : "Not completed:"}</span>
              <span>OAuth client (Desktop app) saved</span>
            </li>
            <li className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "w-3.5 text-center",
                  driveSet ? "text-success" : hasKeyError ? "font-semibold text-destructive-text" : "text-muted-foreground",
                )}
              >
                {driveSet ? "✓" : hasKeyError ? "!" : "○"}
              </span>
              <span className="sr-only">{driveSet ? "Completed:" : hasKeyError ? "Needs attention:" : "Not completed:"}</span>
              <span>Picker API key and App ID saved</span>
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("w-3.5 text-center", driveConnected ? "text-success" : "text-muted-foreground")}>
                {driveConnected ? "✓" : "○"}
              </span>
              <span className="sr-only">{driveConnected ? "Completed:" : "Not completed:"}</span>
              <span>Signed in to Google Drive</span>
            </li>
          </ul>
        </PaneBlock>
      </PaneCard>
    </div>
  );
}
