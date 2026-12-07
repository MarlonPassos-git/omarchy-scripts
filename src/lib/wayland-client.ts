import koffi from "koffi";

export type Pointer = bigint;

const INTERFACE = koffi.struct({
  name: "void *", version: "int", method_count: "int", methods: "void *", event_count: "int", events: "void *",
});
const MESSAGE = koffi.struct({ name: "void *", signature: "void *", types: "void *" });
const DISPATCHER = koffi.proto("int", ["const void *", "void *", "uint32_t", "const void *", "const void *"]);
const POINTER_SIZE = koffi.sizeof("uintptr_t");

export type Message = readonly [name: string, signature?: string, ...interfaces: (Pointer | null)[]];

export class WaylandClient {
  private readonly library = koffi.load("libwayland-client.so.0");
  private readonly storage: Buffer[] = [];
  private readonly listeners: Pointer[] = [];
  private readonly marshal = this.library.func("void *wl_proxy_marshal_array_flags(void *, uint32_t, const void *, uint32_t, uint32_t, const void *)");
  private readonly addDispatcher = this.library.func("wl_proxy_add_dispatcher", "int", [
    "void *", koffi.pointer(DISPATCHER), "const void *", "void *",
  ]);
  private readonly displayConnect = this.library.func("void *wl_display_connect(const char *)");
  private readonly displayDisconnect = this.library.func("void wl_display_disconnect(void *)");
  private readonly displayDispatch = this.library.func("int wl_display_dispatch(void *)");
  private readonly displayRoundtrip = this.library.func("int wl_display_roundtrip(void *)");

  globalInterface(name: string): Pointer {
    return this.library.symbol(`${name}_interface`);
  }

  open(): Pointer {
    const display: Pointer | null = this.displayConnect(null);
    if (!display) throw new Error("Could not connect to Wayland.");
    return display;
  }

  interface(): Buffer {
    return this.keep(Buffer.alloc(INTERFACE.size));
  }

  define(layout: Buffer, name: string, methods: readonly Message[], events: readonly Message[]): Pointer {
    koffi.encode(layout, INTERFACE, {
      name: this.string(name), version: 1,
      method_count: methods.length, methods: this.messages(methods),
      event_count: events.length, events: this.messages(events),
    });
    return koffi.address(layout);
  }

  request(proxy: Pointer, opcode: number, args: readonly (Pointer | number)[] = [], interfaceType: Pointer | null = null, destroy = false): Pointer {
    const pending = this.marshal(proxy, opcode, interfaceType, 1, Number(destroy), args.length ? this.arguments(args) : null);
    if (interfaceType && !pending) throw new Error(`Could not create Wayland object for request ${opcode}.`);
    return pending ?? 0n;
  }

  bind(registry: Pointer, id: number, name: string, interfaceType: Pointer): Pointer {
    const label = Buffer.from(`${name}\0`);
    return this.request(registry, 0, [id, koffi.address(label), 1, 0], interfaceType);
  }

  textRequest(proxy: Pointer, opcode: number, text: string): void {
    const value = Buffer.from(`${text}\0`);
    this.request(proxy, opcode, [koffi.address(value)]);
  }

  listen(proxy: Pointer, handler: (event: number, args: Pointer) => void): void {
    const listener = koffi.register((_implementation: Pointer, _proxy: Pointer, event: number, _message: Pointer, args: Pointer) => {
      handler(event, args);
      return 0;
    }, koffi.pointer(DISPATCHER));
    this.listeners.push(listener);
    if (this.addDispatcher(proxy, listener, null, null) < 0) throw new Error("Could not listen for Wayland events.");
  }

  roundtrip(display: Pointer): void {
    if (this.displayRoundtrip(display) < 0) throw new Error("Wayland disconnected.");
  }

  dispatch(display: Pointer): boolean {
    return this.displayDispatch(display) >= 0;
  }

  close(display: Pointer): void {
    this.displayDisconnect(display);
    for (const listener of this.listeners) koffi.unregister(listener);
  }

  decode(args: Pointer, index: number, type: "char *"): string;
  decode(args: Pointer, index: number, type: "uint32_t" | "int32_t"): number;
  decode(args: Pointer, index: number, type: "void *"): Pointer | null;
  decode(args: Pointer, index: number, type: "char *" | "uint32_t" | "int32_t" | "void *"): string | number | Pointer | null {
    return koffi.decode(args, index * POINTER_SIZE, type);
  }

  private keep(buffer: Buffer): Buffer {
    this.storage.push(buffer);
    return buffer;
  }

  private string(value: string): Pointer {
    return koffi.address(this.keep(Buffer.from(`${value}\0`)));
  }

  private arguments(values: readonly (Pointer | number)[]): Buffer {
    const memory = Buffer.alloc(POINTER_SIZE * values.length);
    for (const [index, value] of values.entries()) koffi.encode(memory, index * POINTER_SIZE, "uintptr_t", value);
    return memory;
  }

  private messages(definitions: readonly Message[]): Pointer | null {
    if (!definitions.length) return null;
    const table = this.keep(Buffer.alloc(MESSAGE.size * definitions.length));
    for (const [index, [name, signature = "", ...refs]] of definitions.entries()) {
      const types = signature.length ? this.keep(this.arguments(refs.map((ref) => ref ?? 0))) : null;
      koffi.encode(table, index * MESSAGE.size, MESSAGE, {
        name: this.string(name), signature: this.string(signature), types: types ? koffi.address(types) : null,
      });
    }
    return koffi.address(table);
  }
}
