// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TelegramIcon, WhatsAppIcon } from "@/components/icons/channel-icons";

describe.each([
  ["WhatsAppIcon", WhatsAppIcon],
  ["TelegramIcon", TelegramIcon],
])("%s", (_name, Icon) => {
  it("uses the icon-sm token, inherits text color and is hidden from screen readers", () => {
    const { container } = render(<span style={{ color: "rgb(1, 2, 3)" }}><Icon /></span>);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("class")).toContain("icon-sm");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });

  it("accepts extra classes without losing the token", () => {
    const { container } = render(<Icon className="text-primary" />);
    expect(container.querySelector("svg")!.getAttribute("class")).toMatch(/icon-sm.*text-primary/);
  });
});

/** Gerbang: ikon lucide generik tidak boleh mewakili kanal WhatsApp/Telegram. */
describe("channel icon gate", () => {
  it.each(["sidebar-recents.tsx", "settings/remote-section.tsx", "settings/whatsapp-card.tsx"])("%s does not use MessageCircle or Send as a channel icon", (file) => {
    const source = readFileSync(resolve(process.cwd(), "src/components", file), "utf8");
    const lucide = [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"lucide-react"/g)].flatMap((m) => m[1]!.split(",").map((s) => s.trim()));
    expect(lucide).not.toContain("MessageCircle");
    expect(lucide).not.toContain("Send");
  });
});
