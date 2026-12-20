import fs from "node:fs";
import path from "node:path";
import type { MockStorageAdapter } from "./repository.js";
import type { DemoSeedBundle } from "./seed-data.js";

export function createJsonFileStorageAdapter(filePath: string): MockStorageAdapter {
  return {
    load(): DemoSeedBundle | null {
      try {
        if (!fs.existsSync(filePath)) return null;
        const raw = fs.readFileSync(filePath, "utf8");
        if (!raw.trim()) return null;
        return JSON.parse(raw) as DemoSeedBundle;
      } catch {
        return null;
      }
    },
    save(state: DemoSeedBundle): void {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
      fs.renameSync(tmp, filePath);
    },
  };
}
