// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FileTypeIcon } from "./file-type-icon";

afterEach(cleanup);

describe("FileTypeIcon", () => {
  it("merender logo PDF merah, DOCX biru, XLSX hijau, kode slate, dan ekstensi tambahan", () => {
    const cases: Array<{ name: string; label: string; color: string }> = [
      { name: "report.pdf", label: "PDF", color: "#E0524F" },
      { name: "proposal.docx", label: "DOC", color: "#2B6CB0" },
      { name: "budget.xlsx", label: "XLS", color: "#2F855A" },
      { name: "app.tsx", label: "TSX", color: "#4A5568" },
      { name: "config.yaml", label: "YAML", color: "#4A5568" },
      { name: "docker-compose.yml", label: "YML", color: "#4A5568" },
      { name: "Cargo.toml", label: "TOML", color: "#4A5568" },
      { name: "pom.xml", label: "XML", color: "#4A5568" },
      { name: "setup.ps1", label: "PS1", color: "#4A5568" },
      { name: "build.bat", label: "BAT", color: "#4A5568" },
      { name: "run.cmd", label: "CMD", color: "#4A5568" },
      { name: ".env", label: "ENV", color: "#4A5568" },
      { name: "server.log", label: "LOG", color: "#718096" },
      { name: "settings.ini", label: "INI", color: "#718096" },
      { name: "deploy.sh", label: "SH", color: "#4A5568" },
    ];

    for (const item of cases) {
      const { container, unmount } = render(<FileTypeIcon name={item.name} className="h-4 w-auto" />);
      const svg = container.querySelector("svg")!;
      expect(svg, item.name).not.toBeNull();
      expect(svg.querySelector("path")?.getAttribute("fill")).toBe(item.color);
      expect(svg.querySelector("text")?.textContent).toBe(item.label);
      unmount();
    }
    expect(fireEvent).toBeDefined();
  });
});
