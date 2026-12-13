// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as faviconCache from "@/lib/favicon-cache";
import { WorkspaceTabIcon } from "./tab-meta";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WorkspaceTabIcon SSOT semua kondisi (Fase 33.4)", () => {
  it("chat: logo resmi untuk Anthropic/OpenAI/Gemini, inisial rapi (bukan Bot) untuk DeepSeek/Groq, Sparkles bila kosong", () => {
    const anthropic = render(<WorkspaceTabIcon kind="chat" providerId="anthropic" />);
    expect(anthropic.container.querySelector('[data-provider-logo="anthropic"]')).not.toBeNull();
    anthropic.unmount();

    const openai = render(<WorkspaceTabIcon kind="chat" providerId="openai" />);
    expect(openai.container.querySelector('[data-provider-logo="openai"]')).not.toBeNull();
    openai.unmount();

    const gemini = render(<WorkspaceTabIcon kind="chat" providerId="gemini" />);
    expect(gemini.container.querySelector('[data-provider-logo="gemini"]')).not.toBeNull();
    gemini.unmount();

    const deepseek = render(<WorkspaceTabIcon kind="chat" providerId="deepseek" />);
    const dsRoot = deepseek.container.querySelector('[data-provider-logo="deepseek"]')!;
    expect(dsRoot).not.toBeNull();
    expect(dsRoot.textContent).toBe("D");
    expect(deepseek.container.querySelector("svg.lucide-bot")).toBeNull();
    deepseek.unmount();

    const groq = render(<WorkspaceTabIcon kind="chat" providerId="groq" />);
    expect(groq.container.querySelector('[data-provider-logo="groq"]')?.textContent).toBe("G");
    expect(groq.container.querySelector("svg.lucide-bot")).toBeNull();
    groq.unmount();

    const unconfigured = render(<WorkspaceTabIcon kind="chat" />);
    expect(unconfigured.container.querySelector("svg.lucide-sparkles")).not.toBeNull();
  });

  it("bot-chat & bot-settings: avatar bot, fallback onError, dan lencana gear pembeda di bot-settings", () => {
    const botChat = render(
      <WorkspaceTabIcon kind="bot-chat" botAvatarUrl="data:image/png;base64,AAAA" />,
    );
    const botImg = botChat.container.querySelector<HTMLImageElement>("img[data-tab-bot-avatar]")!;
    expect(botImg).not.toBeNull();
    expect(botChat.container.querySelector("[data-tab-settings-badge]")).toBeNull();
    fireEvent.error(botImg);
    expect(botChat.container.querySelector("svg.lucide-bot")).not.toBeNull();
    botChat.unmount();

    const botCfgWithAvatar = render(
      <WorkspaceTabIcon kind="bot-settings" botAvatarUrl="data:image/png;base64,AAAA" />,
    );
    expect(botCfgWithAvatar.container.querySelector("[data-tab-bot-settings-icon]")).not.toBeNull();
    expect(botCfgWithAvatar.container.querySelector("img[data-tab-bot-avatar]")).not.toBeNull();
    expect(botCfgWithAvatar.container.querySelector("[data-tab-settings-badge] svg.lucide-settings")).not.toBeNull();
    fireEvent.error(botCfgWithAvatar.container.querySelector("img[data-tab-bot-avatar]")!);
    expect(botCfgWithAvatar.container.querySelector("svg.lucide-settings")).not.toBeNull();
    botCfgWithAvatar.unmount();

    const botCfgPlain = render(<WorkspaceTabIcon kind="bot-settings" />);
    expect(botCfgPlain.container.querySelector("svg.lucide-settings")).not.toBeNull();
  });

  it("terminal: PowerShell, Git Bash, WSL, CMD, dan Agent CLI (Claude/Codex/Gemini/Hermes/OpenClaw)", () => {
    const pwsh = render(<WorkspaceTabIcon kind="terminal" shellId="pwsh" />);
    expect(pwsh.container.querySelector('[data-provider-logo="powershell"] svg')).not.toBeNull();
    pwsh.unmount();

    const gitBash = render(<WorkspaceTabIcon kind="terminal" shellId="git-bash" />);
    expect(gitBash.container.querySelector('[data-provider-logo="git"] svg')).not.toBeNull();
    gitBash.unmount();

    const wsl = render(<WorkspaceTabIcon kind="terminal" shellId="wsl" />);
    expect(wsl.container.querySelector('[data-provider-logo="wsl"] svg')).not.toBeNull();
    wsl.unmount();

    const cmd = render(<WorkspaceTabIcon kind="terminal" shellId="cmd" />);
    expect(cmd.container.querySelector("svg.lucide-terminal")).not.toBeNull();
    cmd.unmount();

    for (const cli of ["claude", "codex", "gemini", "hermes", "openclaw"]) {
      const view = render(<WorkspaceTabIcon kind="terminal" shellId="agent-cli" agentCliId={cli} />);
      expect(view.container.querySelector(`[data-provider-logo="${cli}"]`), cli).not.toBeNull();
      view.unmount();
    }

    const unknownCli = render(
      <WorkspaceTabIcon kind="terminal" shellId="agent-cli" agentCliId="custom-agent" />,
    );
    expect(unknownCli.container.querySelector("svg.lucide-terminal")).not.toBeNull();
  });

  it("browser: dormant & works://new-tab tidak fetch favicon; https publik memanggil loadLocalFavicon & fallback inisial; localhost/http langsung inisial", async () => {
    const spy = vi.spyOn(faviconCache, "loadLocalFavicon").mockResolvedValue("blob:https://works/icon");

    const dormantView = render(
      <WorkspaceTabIcon kind="browser" url="https://example.com" dormant={true} />,
    );
    expect(dormantView.container.querySelector("svg.lucide-globe")).not.toBeNull();
    expect(spy).not.toHaveBeenCalled();
    dormantView.unmount();

    const newTabView = render(
      <WorkspaceTabIcon kind="browser" url="works://new-tab" dormant={false} />,
    );
    expect(newTabView.container.querySelector("svg.lucide-globe")).not.toBeNull();
    expect(spy).not.toHaveBeenCalled();
    newTabView.unmount();

    const localhostView = render(
      <WorkspaceTabIcon kind="browser" url="http://localhost:3000" dormant={false} />,
    );
    expect(localhostView.container.querySelector('[data-tab-browser-initial="localhost"]')?.textContent).toBe("L");
    expect(spy).not.toHaveBeenCalled();
    localhostView.unmount();

    const liveView = render(
      <WorkspaceTabIcon kind="browser" url="https://example.com/docs" dormant={false} />,
    );
    expect(spy).toHaveBeenCalledWith("/api/favicon?domain=example.com");
    await waitFor(() => {
      expect(liveView.container.querySelector('img[data-tab-browser-favicon="example.com"]')).not.toBeNull();
    });
    // Error gambar jatuh ke lencana inisial domain
    fireEvent.error(liveView.container.querySelector('img[data-tab-browser-favicon="example.com"]')!);
    expect(liveView.container.querySelector('[data-tab-browser-initial="example.com"]')?.textContent).toBe("E");
    liveView.unmount();

    spy.mockResolvedValueOnce(null);
    const failedFetchView = render(
      <WorkspaceTabIcon kind="browser" url="https://docs.dev" dormant={false} />,
    );
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith("/api/favicon?domain=docs.dev");
    });
    expect(failedFetchView.container.querySelector('[data-tab-browser-initial="docs.dev"]')?.textContent).toBe("D");
  });

  it("file-preview: PDF merah, DOCX biru, XLSX hijau, TS/YAML kode, dan fallback FileText tanpa ekstensi", () => {
    const pdf = render(<WorkspaceTabIcon kind="file-preview" filePath="D:/docs/spec.pdf" />);
    expect(pdf.container.querySelector("svg path")?.getAttribute("fill")).toBe("#E0524F");
    expect(pdf.container.querySelector("svg text")?.textContent).toBe("PDF");
    pdf.unmount();

    const docx = render(<WorkspaceTabIcon kind="file-preview" filePath="proposal.docx" />);
    expect(docx.container.querySelector("svg path")?.getAttribute("fill")).toBe("#2B6CB0");
    docx.unmount();

    const xlsx = render(<WorkspaceTabIcon kind="file-preview" filePath="budget.xlsx" />);
    expect(xlsx.container.querySelector("svg path")?.getAttribute("fill")).toBe("#2F855A");
    xlsx.unmount();

    const ts = render(<WorkspaceTabIcon kind="file-preview" filePath="src/index.ts" />);
    expect(ts.container.querySelector("svg path")?.getAttribute("fill")).toBe("#4A5568");
    ts.unmount();

    const fallback = render(<WorkspaceTabIcon kind="file-preview" title="File preview" />);
    expect(fallback.container.querySelector("svg.lucide-file-text")).not.toBeNull();
  });

  it("side-chat memakai ikon MessageSquare", () => {
    const side = render(<WorkspaceTabIcon kind="side-chat" />);
    expect(side.container.querySelector("svg.lucide-message-square")).not.toBeNull();
  });
});
