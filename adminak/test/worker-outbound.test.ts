import { describe, expect, it, vi } from "vitest";
import { STORE_MARKER_HEADER } from "../worker/backup-store.js";

// The Workers runtime classes only hold what the containers library reads from them here.
vi.mock("cloudflare:workers", () => {
  class Base {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  }
  return { DurableObject: Base, WorkerEntrypoint: Base, env: {}, exports: {} };
});

type Proxy = new (ctx: unknown, env: unknown) => { fetch(request: Request): Promise<Response> };

// Imported by variable: worker/ has its own tsconfig with the Workers types, which this one does not load.
const workerEntry = "../worker/index.js";
const { AdminakContainer, ContainerProxy } = (await import(/* @vite-ignore */ workerEntry)) as { AdminakContainer: { name: string }; ContainerProxy: Proxy };

/** A request from inside the container, as the runtime hands it to the library's proxy. */
function fromContainer(url: string, bucket: unknown): Promise<Response> {
  const props = { className: AdminakContainer.name, containerId: "test", enableInternet: true };
  return new ContainerProxy({ props }, { BACKUP: bucket }).fetch(new Request(url));
}

describe("the container's route to the backup store", () => {
  it("answers backup.internal from the R2 binding, never from the internet", async () => {
    const internet = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("went to the internet"));
    try {
      const get = vi.fn(async () => null);
      const response = await fromContainer("http://backup.internal/adminak.db.gz", { get });
      // The marker is what lets the server read a 404 as "nothing stored yet" and start.
      expect(response.status).toBe(404);
      expect(response.headers.get(STORE_MARKER_HEADER)).toBe("1");
      expect(get).toHaveBeenCalledWith("adminak.db.gz");
      expect(internet).not.toHaveBeenCalled();
    } finally {
      internet.mockRestore();
    }
  });
});
