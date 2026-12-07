import { closeSync, readFileSync, writeFileSync } from "node:fs";
import { WaylandClient, type Pointer } from "./wayland-client.ts";

const MANAGER = "ext_data_control_manager_v1";
const MIME_TYPES = ["text/html", "text/plain", "text/plain;charset=utf-8"] as const;

function clipboardProtocol(client: WaylandClient, seatType: Pointer) {
  const offer = client.define(client.interface(), "ext_data_control_offer_v1",
    [["receive", "sh", null, null], ["destroy"]], [["offer", "s", null]]);
  const source = client.define(client.interface(), "ext_data_control_source_v1",
    [["offer", "s", null], ["destroy"]], [["send", "sh", null, null], ["cancelled"]]);
  const device = client.define(client.interface(), "ext_data_control_device_v1",
    [["set_selection", "?o", source], ["destroy"], ["set_primary_selection", "?o", source]],
    [["data_offer", "n", offer], ["selection", "?o", offer], ["finished"], ["primary_selection", "?o", offer]]);
  const manager = client.define(client.interface(), MANAGER,
    [["create_data_source", "n", source], ["get_data_device", "no", device, seatType], ["destroy"]], []);
  return { device, manager, source };
}

function availableGlobals(client: WaylandClient, display: Pointer): { registry: Pointer; manager: number; seat: number } {
  const registry = client.request(display, 1, [0], client.globalInterface("wl_registry"));
  let manager: number | undefined;
  let seat: number | undefined;
  client.listen(registry, (event, args) => {
    if (event !== 0) return;
    const name = client.decode(args, 1, "char *");
    if (name === MANAGER) manager ??= client.decode(args, 0, "uint32_t");
    if (name === "wl_seat") seat ??= client.decode(args, 0, "uint32_t");
  });
  client.roundtrip(display);
  if (manager === undefined || seat === undefined) throw new Error("Wayland data control or a seat is unavailable.");
  return { registry, manager, seat };
}

function formatsFromInput(): Map<string, Buffer> {
  const payload: Record<string, unknown> = JSON.parse(readFileSync(0, "utf8"));
  return new Map(MIME_TYPES.map((mime) => {
    const value = payload[mime];
    if (typeof value !== "string") throw new Error(`Missing clipboard format ${mime}.`);
    return [mime, Buffer.from(value, "base64")];
  }));
}

function ownClipboard(client: WaylandClient, display: Pointer, formats: ReadonlyMap<string, Buffer>): void {
  const seatType = client.globalInterface("wl_seat");
  const protocol = clipboardProtocol(client, seatType);
  const globals = availableGlobals(client, display);
  const seat = client.bind(globals.registry, globals.seat, "wl_seat", seatType);
  const manager = client.bind(globals.registry, globals.manager, MANAGER, protocol.manager);
  const device = client.request(manager, 1, [0, seat], protocol.device);
  const source = client.request(manager, 0, [0], protocol.source);
  let active = true;
  client.listen(device, (event, args) => {
    if (event === 2) active = false;
    else if (event === 1 || event === 3) {
      const offer = client.decode(args, 0, "void *");
      if (offer) client.request(offer, 1, [], null, true);
    }
  });
  client.listen(source, (event, args) => {
    if (event === 1) {
      active = false;
      return;
    }
    const mime = client.decode(args, 0, "char *");
    const fd = client.decode(args, 1, "int32_t");
    try {
      const bytes = formats.get(mime);
      if (bytes) writeFileSync(fd, bytes);
    } catch { /* A receiver may cancel its transfer. */ }
    finally { closeSync(fd); }
  });
  for (const mime of formats.keys()) client.textRequest(source, 0, mime);
  client.request(device, 0, [source]);
  client.roundtrip(display);
  if (!active) throw new Error("Wayland refused the clipboard selection.");
  // Synchronous writes remain visible to the parent even during native dispatch.
  writeFileSync(1, "READY\n");
  while (active && client.dispatch(display)) { /* Serve both clipboard formats until replaced. */ }
}

if (import.meta.main) {
  try {
    const formats = formatsFromInput();
    const client = new WaylandClient();
    const display = client.open();
    try { ownClipboard(client, display, formats); } finally { client.close(display); }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
